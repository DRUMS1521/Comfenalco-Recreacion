"""Motor de filtros del asistente.

En lugar de reconocer frases sueltas, la pregunta se traduce a un conjunto de
FILTROS sobre las actividades y se ejecuta una consulta. Así se pueden combinar
condiciones ("el domingo para caike en Ibagué", "finalizadas de Cortolima en
septiembre agrupadas por empresa") sin tener que enseñarle cada frase posible.

El vocabulario (ciudades, tipos de servicio, categorías, empresas y recreadores)
se lee de la base de datos, no de una lista fija en el código: si mañana aparece
una ciudad nueva, el asistente la entiende sin tocar nada. Ese vocabulario se
construye SOLO con las solicitudes visibles para el usuario autenticado.

Nota de diseño: este ejecutor es independiente de cómo se obtienen los filtros.
Si algún día se conecta un modelo de lenguaje, su única tarea sería devolver este
mismo diccionario de filtros; la consulta y la redacción no cambian.
"""
import re
import unicodedata
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.estados import (
    ESTADO_CANCELADO,
    ESTADO_DEVUELTA_RECREACION,
    ESTADO_ELIMINADO,
    ESTADO_POR_CORREGIR,
    ESTADO_VALIDACION,
)
from app.core.jornada import ahora_bogota
from app.models.solicitud import Solicitud
from app.models.user import User
from app.services.horas_utils import calc_hours, calc_hours_recreador, rango_semana
from app.services.solicitud_service import _scope_query, excluir_administrativas

MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio",
         "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]

ESTADOS = {
    "devuelta por recreacion": ESTADO_DEVUELTA_RECREACION,
    "en validacion comercial": ESTADO_VALIDACION,
    "validacion comercial": ESTADO_VALIDACION,
    "en validacion": ESTADO_VALIDACION,
    "reprogramacion por aprobar": "reprogramacion por aprobar",
    "cancelacion por aprobar": "cancelacion por aprobar",
    "programad": "programado", "programada": "programado", "programadas": "programado",
    "programados": "programado", "finalizad": "finalizado", "finalizada": "finalizado",
    "finalizadas": "finalizado", "finalizados": "finalizado", "pendiente": "pendiente",
    "pendientes": "pendiente", "por corregir": ESTADO_POR_CORREGIR, "corregir": ESTADO_POR_CORREGIR,
    "cancelad": ESTADO_CANCELADO, "cancelada": ESTADO_CANCELADO, "canceladas": ESTADO_CANCELADO,
    "cancelado": ESTADO_CANCELADO, "eliminad": ESTADO_ELIMINADO, "eliminada": ESTADO_ELIMINADO,
    "eliminadas": ESTADO_ELIMINADO, "eliminado": ESTADO_ELIMINADO,
    "anulad": "anulada", "anulada": "anulada", "anuladas": "anulada",
}

# Palabras que no pueden ser un "tema": son de la propia consulta. Sin esto,
# "cuántas por empresa" buscaba la palabra "empresa" dentro de los datos.
VACIAS = {
    "empresa", "empresas", "cliente", "clientes", "ciudad", "ciudades", "municipio",
    "recreador", "recreadores", "persona", "personas", "dia", "dias", "fecha", "fechas",
    "servicio", "servicios", "tipo", "tipos", "categoria", "categorias", "agrupado",
    "agrupada", "agrupados", "agrupadas", "agrupar", "por", "segun", "top", "ranking",
    "cuantas", "cuantos", "cantidad", "total", "totales", "sin", "excepto", "salvo",
    "menos", "mas", "orden", "primero", "primeros", "ultimos", "ultimas", "proximos",
    "proximas", "siguientes", "mes", "meses", "semana", "semanas", "anio", "anos",
    "administrativa", "administrativas", "administrativo", "administrativos",
    "dudoso", "dudosos", "dudosa", "dudosas", "real", "reales",
    "listado", "lista", "listar", "muestra", "muestrame", "dame", "quiero", "saber",
    "cuanto", "cuanta", "cuantos", "hay", "hubo", "habra", "van", "va", "hace",
    "trabajan", "trabaja", "cubre", "cubren", "asignado", "asignados", "encargado",
    "encargados", "resumen", "estadistica", "estadisticas", "reporte",
    "alerta", "alertas", "urgente", "urgentes", "faltan", "faltante", "faltantes",
} | set(MESES)


AGRUPACIONES = {
    "empresa": "empresa", "empresas": "empresa", "cliente": "empresa", "clientes": "empresa",
    "ciudad": "ciudad", "ciudades": "ciudad", "municipio": "ciudad",
    "recreador": "recreador", "recreadores": "recreador", "persona": "recreador",
    "dia": "dia", "dias": "dia", "fecha": "dia", "fechas": "dia",
    "servicio": "tipo_servicio", "servicios": "tipo_servicio",
    "tipo": "tipo_servicio", "categoria": "categoria_origen", "categoria_origen": "categoria_origen",
}

# Caché de vocabulario dentro de la misma petición (misma sesión + usuario).
_VOCAB_CACHE: Dict[Tuple[int, Optional[int]], Dict[str, List[str]]] = {}


def limpiar_cache_vocabulario() -> None:
    _VOCAB_CACHE.clear()


def _hoy() -> date:
    return ahora_bogota().date()


def _sin_acentos(texto: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", texto or "")
                   if unicodedata.category(c) != "Mn")


def norm(texto: str) -> str:
    t = _sin_acentos((texto or "").lower()).strip()
    return re.sub(r"\s+", " ", t.strip("¿?¡!.,;:\"'()[]{} ")).strip()


def _sin_franja_manana(t: str) -> str:
    """Quita 'en/por/de la mañana' para no confundirla con el día siguiente."""
    return re.sub(r"\b(?:en|por|de)\s+la\s+manana\b", " ", t)


def menciona_fecha(texto: str) -> bool:
    t = _sin_franja_manana(norm(texto))
    if any(p in t for p in ("hoy", "ayer", "pasado manana", "esta semana",
                            "proxima semana", "semana entrante", "semana pasada",
                            "semana anterior", "este mes", "mes pasado")):
        return True
    if re.search(r"\bmanana\b", t):
        return True
    if any(re.search(rf"\b{norm(d)}\b", t) for d in DIAS):
        return True
    if re.search(r"\b\d{1,2}\s+de\s+[a-z]+", t) or re.search(r"\b\d{1,2}/\d{1,2}\b", t) \
            or re.search(r"\b\d{4}-\d{2}-\d{2}\b", t):
        return True
    if any(re.search(rf"\b{norm(m)}\b", t) for m in MESES):
        return True
    if re.search(r"\b(ultimos|proximos|siguientes)\s+\d{1,2}\s+dias", t):
        return True
    return False


@dataclass
class Filtros:
    """Filtros entendidos en la pregunta (lo que se muestra como fichas en la UI)."""
    desde: Optional[date] = None
    hasta: Optional[date] = None
    etiqueta_fecha: Optional[str] = None
    estado: Optional[str] = None
    estados: Optional[List[str]] = None
    recreador_id: Optional[int] = None
    recreador_nombre: Optional[str] = None
    excluir_recreador_id: Optional[int] = None
    excluir_recreador_nombre: Optional[str] = None
    empresa: Optional[str] = None
    concepto: Optional[str] = None
    ciudad: Optional[str] = None
    categoria: Optional[str] = None
    tipo_servicio: Optional[str] = None
    agrupar_por: Optional[str] = None
    orden: Optional[str] = None          # "mas" | "menos"
    limite: int = 12
    rango: bool = False
    solicitud_id: Optional[int] = None
    fecha_explicita: bool = False

    def fichas(self) -> List[Dict[str, str]]:
        """Filtros en formato de fichas para pintarlos en el chat."""
        f = []
        if self.solicitud_id:
            f.append({"campo": "solicitud", "valor": f"#{self.solicitud_id}"})
        if self.etiqueta_fecha:
            f.append({"campo": "fecha", "valor": self.etiqueta_fecha})
        if self.recreador_nombre:
            f.append({"campo": "recreador", "valor": self.recreador_nombre})
        if self.excluir_recreador_nombre:
            f.append({"campo": "sin", "valor": self.excluir_recreador_nombre})
        if self.empresa:
            f.append({"campo": "empresa", "valor": self.empresa})
        if self.concepto:
            f.append({"campo": "tema", "valor": self.concepto})
        if self.ciudad:
            f.append({"campo": "ciudad", "valor": self.ciudad})
        if self.tipo_servicio:
            f.append({"campo": "servicio", "valor": self.tipo_servicio})
        if self.categoria:
            f.append({"campo": "categoría", "valor": self.categoria})
        if self.estado:
            f.append({"campo": "estado", "valor": self.estado})
        if self.agrupar_por:
            f.append({"campo": "agrupado por", "valor": self.agrupar_por.replace("_", " ")})
        if self.orden:
            f.append({"campo": "orden", "valor": "los que más" if self.orden == "mas" else "los que menos"})
        return f


def _consulta_visible(db: Session, user: User):
    return _scope_query(db, current_user=user)


# ── vocabulario tomado de la base (solo alcance del usuario) ─────────────────
def _vocabulario(db: Session, user: Optional[User] = None) -> Dict[str, List[str]]:
    clave = (id(db), user.id if user is not None else None)
    cached = _VOCAB_CACHE.get(clave)
    if cached is not None:
        return cached

    base = _consulta_visible(db, user) if user is not None else db.query(Solicitud)

    def distintos(columna):
        return [v[0] for v in base.with_entities(columna).distinct().all() if v[0]]

    vocab = {
        "ciudades": distintos(Solicitud.ciudad),
        "servicios": distintos(Solicitud.tipo_servicio),
        "empresas": distintos(Solicitud.empresa),
    }
    _VOCAB_CACHE[clave] = vocab
    return vocab


def _contiene(t: str, frase: str) -> bool:
    """¿Aparece la frase como palabra(s) completa(s) dentro del texto?"""
    return bool(re.search(rf"\b{re.escape(norm(frase))}\b", t))


def _mejor_coincidencia(t: str, opciones: List[str], minimo: int = 4) -> Optional[str]:
    mejor = None
    for opcion in opciones:
        n = norm(opcion)
        if len(n) >= minimo and _contiene(t, n) and (mejor is None or len(n) > len(norm(mejor))):
            mejor = opcion
    return mejor


# ── fechas ───────────────────────────────────────────────────────────────────
def _parse_iso(texto: str) -> Optional[date]:
    try:
        return date.fromisoformat(texto)
    except (TypeError, ValueError):
        return None


def _fecha_de(t: str, dia: int, mes: str, anio: Optional[str]) -> Optional[date]:
    if mes not in MESES:
        return None
    try:
        return date(int(anio) if anio else _hoy().year, MESES.index(mes) + 1, dia)
    except ValueError:
        return None


def _fechas(t: str) -> Tuple[Optional[date], Optional[date], Optional[str], bool]:
    """(desde, hasta, etiqueta, es_rango) a partir del texto.

    Si la pregunta no menciona fecha, devuelve (None, None, None, False) para no
    forzar 'hoy' en consultas generales por estado o alertas.
    """
    hoy = _hoy()
    t = _sin_franja_manana(t)

    # rangos explícitos: "del 20 al 25 de septiembre", "entre el 1 y el 15"
    m = re.search(r"\b(?:del|desde el|entre el|entre)\s+(\d{1,2})(?:\s+de\s+([a-z]+))?"
                  r"\s+(?:al|hasta el|hasta|y el|y)\s+(\d{1,2})(?:\s+de\s+([a-z]+))?", t)
    if m:
        d1, mes1, d2, mes2 = int(m.group(1)), m.group(2), int(m.group(3)), m.group(4)
        mes1 = mes1 or mes2 or MESES[hoy.month - 1]
        mes2 = mes2 or mes1
        f1 = _fecha_de(t, d1, mes1, None)
        f2 = _fecha_de(t, d2, mes2, None)
        if f1 and f2:
            if f2 < f1:
                f2 = f2.replace(year=f2.year + 1)
            return f1, f2, f"del {f1.day} al {f2.day} de {MESES[f2.month - 1]}", True

    # "últimos N días" / "próximos N días"
    m = re.search(r"\b(ultimos|proximos|siguientes)\s+(\d{1,2})\s+dias", t)
    if m:
        n = int(m.group(2))
        if m.group(1) == "ultimos":
            return hoy - timedelta(days=n - 1), hoy, f"últimos {n} días", True
        return hoy, hoy + timedelta(days=n - 1), f"próximos {n} días", True

    if "semana pasada" in t or "semana anterior" in t:
        d, h = rango_semana((hoy - timedelta(days=7)).isoformat())
        return (date.fromisoformat(d), date.fromisoformat(h), "la semana pasada", True)
    if "esta semana" in t or "semana actual" in t:
        d, h = rango_semana(hoy.isoformat())
        return date.fromisoformat(d), date.fromisoformat(h), "esta semana", True
    if "proxima semana" in t:
        d, h = rango_semana((hoy + timedelta(days=7)).isoformat())
        return date.fromisoformat(d), date.fromisoformat(h), "la próxima semana", True
    if "este mes" in t:
        primero = hoy.replace(day=1)
        ultimo = (primero + timedelta(days=32)).replace(day=1) - timedelta(days=1)
        return primero, ultimo, f"{MESES[hoy.month - 1]}", True
    if "mes pasado" in t:
        primero = (hoy.replace(day=1) - timedelta(days=1)).replace(day=1)
        ultimo = hoy.replace(day=1) - timedelta(days=1)
        return primero, ultimo, f"{MESES[ultimo.month - 1]}", True

    if "pasado manana" in t:
        f = hoy + timedelta(days=2)
        return f, f, f"pasado mañana ({_larga(f)})", False
    if re.search(r"\bmanana\b", t):
        f = hoy + timedelta(days=1)
        return f, f, f"mañana ({_larga(f)})", False
    if re.search(r"\bhoy\b", t):
        return hoy, hoy, f"hoy ({_larga(hoy)})", False
    if "ayer" in t:
        f = hoy - timedelta(days=1)
        return f, f, f"ayer ({_larga(f)})", False

    for i, dia in enumerate(DIAS):
        if re.search(rf"\b{norm(dia)}\b", t):
            f = hoy + timedelta(days=(i - hoy.weekday()) % 7)
            return f, f, _larga(f), False

    m = re.search(r"\b(\d{1,2})\s+de\s+([a-z]+)(?:\s+de\s+(\d{4}))?", t)
    if m:
        f = _fecha_de(t, int(m.group(1)), m.group(2), m.group(3))
        if f:
            return f, f, _larga(f), False

    m = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", t)
    if m:
        f = _parse_iso(m.group(1))
        if f:
            return f, f, _larga(f), False
        # Fecha ISO inválida (p. ej. 2026-02-31): se ignora, sin lanzar.
    m = re.search(r"\b(\d{1,2})/(\d{1,2})\b", t)
    if m:
        try:
            f = date(hoy.year, int(m.group(2)), int(m.group(1)))
            return f, f, _larga(f), False
        except ValueError:
            pass

    # un mes suelto ("en septiembre", "de octubre"): todo ese mes
    for i, mes in enumerate(MESES):
        if re.search(rf"\b{norm(mes)}\b", t):
            anio = hoy.year
            primero = date(anio, i + 1, 1)
            ultimo = (primero + timedelta(days=32)).replace(day=1) - timedelta(days=1)
            return primero, ultimo, f"{mes} de {anio}", True

    return None, None, None, False


def _larga(f: date) -> str:
    return f"{DIAS[f.weekday()]} {f.day} de {MESES[f.month - 1]} de {f.year}"


def _id_solicitud(t: str) -> Optional[int]:
    m = re.search(r"(?:solicitud\s*)?#\s*(\d{1,8})\b", t)
    if m:
        return int(m.group(1))
    m = re.search(r"\bsolicitud\s+(\d{1,8})\b", t)
    if m:
        return int(m.group(1))
    return None


# ── extracción de filtros ────────────────────────────────────────────────────
def extraer(db: Session, user: User, pregunta: str,
            fecha_inicio: Optional[date] = None,
            fecha_fin: Optional[date] = None,
            etiqueta_fecha: Optional[str] = None) -> Filtros:
    t = norm(pregunta)
    vocab = _vocabulario(db, user)
    filtros = Filtros()

    filtros.solicitud_id = _id_solicitud(t)

    # fecha: se conservan las ISO (antes se borraban y extraer perdía el
    # seguimiento "¿y quién va ese día?"). El concepto sí las ignora.
    d, h, etiqueta, es_rango = _fechas(t)
    if d and h:
        filtros.desde, filtros.hasta, filtros.etiqueta_fecha, filtros.rango = d, h, etiqueta, es_rango
        filtros.fecha_explicita = True
    elif fecha_inicio:
        filtros.desde = fecha_inicio
        filtros.hasta = fecha_fin or fecha_inicio
        filtros.etiqueta_fecha = etiqueta_fecha
        filtros.rango = bool(filtros.hasta and filtros.desde and filtros.hasta != filtros.desde)
        filtros.fecha_explicita = True

    # estado (las claves más largas primero)
    for clave, valor in sorted(ESTADOS.items(), key=lambda kv: -len(kv[0])):
        if re.search(rf"\b{re.escape(clave)}", t):
            filtros.estado = valor
            if valor == ESTADO_POR_CORREGIR:
                filtros.estados = [ESTADO_POR_CORREGIR, ESTADO_DEVUELTA_RECREACION]
            break

    # agrupación y orden
    m = re.search(r"\b(?:por|agrupad[oa]s? por|segun)\s+([a-z ]{3,22})", t)
    if m:
        for palabra in norm(m.group(1)).split():
            if palabra in AGRUPACIONES:
                filtros.agrupar_por = AGRUPACIONES[palabra]
                break
    if any(p in t for p in ("cada recreador", "por recreador", "todos los recreadores")):
        filtros.agrupar_por = "recreador"
    if any(p in t for p in ("los que mas", "el que mas", "mayor", "top", "ranking", "mas actividades")):
        filtros.orden = "mas"
    elif any(p in t for p in ("los que menos", "el que menos", "menor", "menos actividades")):
        filtros.orden = "menos"

    # "top 5 empresas con más actividades": sin la palabra "por" también se agrupa
    if not filtros.agrupar_por and filtros.orden:
        for palabra, campo in AGRUPACIONES.items():
            if re.search(rf"\b{palabra}s?\b", t) and campo != "dia":
                filtros.agrupar_por = campo
                break

    m = re.search(r"\b(?:top|primeros|las|los)\s+(\d{1,2})\b", t)
    if m and 1 <= int(m.group(1)) <= 50:
        filtros.limite = int(m.group(1))

    t_sin_iso = re.sub(r"\b\d{4}-\d{2}-\d{2}\b", " ", t)
    # ciudad, tipo de servicio, categoría
    filtros.ciudad = _mejor_coincidencia(t_sin_iso, vocab["ciudades"])
    filtros.tipo_servicio = _mejor_coincidencia(t_sin_iso, vocab["servicios"], minimo=6)
    if "administrativ" in t:
        filtros.categoria = "administrativo"
    elif "dudos" in t:
        filtros.categoria = "dudoso"
    elif "reales" in t or "categoria real" in t:
        filtros.categoria = "real"

    # empresa
    filtros.empresa = _mejor_coincidencia(t_sin_iso, vocab["empresas"], minimo=5)

    # recreador (incluido y excluido)
    excluido = re.search(r"\b(?:sin|excepto|menos|que no sea|salvo)\s+([a-z ]{4,30})", t)
    if excluido:
        quien = _buscar_persona(db, excluido.group(1))
        if quien:
            filtros.excluir_recreador_id = quien.id
            filtros.excluir_recreador_nombre = quien.full_name or quien.username
    quien = _buscar_persona(db, t)
    if quien and quien.id != filtros.excluir_recreador_id:
        filtros.recreador_id = quien.id
        filtros.recreador_nombre = quien.full_name or quien.username

    # concepto libre (solo si existe de verdad en los datos visibles)
    candidato = _concepto(db, user, t_sin_iso)
    if candidato:
        ya_usado = [filtros.empresa, filtros.tipo_servicio, filtros.ciudad, filtros.categoria]
        if not any(x and norm(x) == norm(candidato) for x in ya_usado):
            filtros.concepto = candidato

    return filtros


def _buscar_persona(db: Session, texto: str) -> Optional[User]:
    from app.services.asistente_service import _buscar_recreador
    return _buscar_recreador(db, texto)


def _concepto(db: Session, user: User, t: str) -> Optional[str]:
    from app.services.asistente_service import _detectar_concepto
    return _detectar_concepto(db, t, user)


# ── ejecución ────────────────────────────────────────────────────────────────
def _consulta(db: Session, user: User, f: Filtros):
    q = _consulta_visible(db, user)
    if f.solicitud_id:
        q = q.filter(Solicitud.id == f.solicitud_id)
    if f.desde and f.hasta:
        q = q.filter(Solicitud.fecha_evento >= f.desde.isoformat(),
                     Solicitud.fecha_evento <= f.hasta.isoformat())
    if f.estados:
        q = q.filter(Solicitud.estado.in_(f.estados))
    elif f.estado:
        q = q.filter(Solicitud.estado == f.estado)
    else:
        q = q.filter(Solicitud.estado.in_(["programado", "finalizado"]))
        q = q.filter(Solicitud.estado.notin_([ESTADO_CANCELADO, ESTADO_ELIMINADO]))
    if f.empresa:
        q = q.filter(Solicitud.empresa.ilike(f"%{f.empresa}%"))
    if f.ciudad:
        q = q.filter(Solicitud.ciudad.ilike(f"%{f.ciudad}%"))
    if f.tipo_servicio:
        q = q.filter(Solicitud.tipo_servicio.ilike(f"%{f.tipo_servicio}%"))
    if f.categoria:
        q = q.filter(Solicitud.categoria_origen == f.categoria)
    elif not f.concepto:
        q = excluir_administrativas(q)
    if f.concepto:
        patron = f"%{f.concepto}%"
        q = q.filter(or_(Solicitud.empresa.ilike(patron),
                         Solicitud.tipo_servicio.ilike(patron),
                         Solicitud.observaciones.ilike(patron),
                         Solicitud.ciudad.ilike(patron)))
    if f.recreador_id:
        q = q.filter(or_(Solicitud.recreador_id == f.recreador_id,
                         Solicitud.recreadores.any(User.id == f.recreador_id)))
    if f.excluir_recreador_id:
        q = q.filter(~or_(Solicitud.recreador_id == f.excluir_recreador_id,
                          Solicitud.recreadores.any(User.id == f.excluir_recreador_id)))
    return q


def ejecutar(db: Session, user: User, f: Filtros) -> Dict[str, Any]:
    """Devuelve el resultado de aplicar los filtros (listado o agrupación)."""
    q = _consulta(db, user, f)
    total = q.with_entities(func.count(Solicitud.id)).scalar() or 0

    # ── agrupado ──
    if f.agrupar_por:
        solicitudes = q.order_by(Solicitud.fecha_evento, Solicitud.hora_inicio).all()
        horas = round(sum(calc_hours_recreador(s) if f.agrupar_por == "recreador"
                          else calc_hours(s.hora_inicio, s.hora_fin) for s in solicitudes), 1)
        grupos: Dict[str, Dict[str, Any]] = {}
        for s in solicitudes:
            if f.agrupar_por == "empresa":
                claves = [s.empresa or "(sin empresa)"]
            elif f.agrupar_por == "ciudad":
                claves = [s.ciudad or "(sin ciudad)"]
            elif f.agrupar_por == "dia":
                claves = [s.fecha_evento or "(sin fecha)"]
            elif f.agrupar_por == "tipo_servicio":
                claves = [s.tipo_servicio or "(sin servicio)"]
            elif f.agrupar_por == "categoria_origen":
                claves = [s.categoria_origen or "(sin categoría)"]
            else:  # recreador
                nombres = [(r.full_name or r.username) for r in s.recreadores]
                if not nombres and s.recreador_id:
                    u = db.query(User).filter(User.id == s.recreador_id).first()
                    nombres = [u.full_name or u.username] if u else []
                claves = nombres or ["(sin asignar)"]
            horas_grupo = (
                calc_hours_recreador(s) if f.agrupar_por == "recreador"
                else calc_hours(s.hora_inicio, s.hora_fin)
            )
            for clave in claves:
                g = grupos.setdefault(clave, {"n": 0, "horas": 0.0, "personas": set()})
                g["n"] += 1
                g["horas"] += horas_grupo
                g["personas"] |= {(r.full_name or r.username) for r in s.recreadores}
        filas = sorted(grupos.items(),
                       key=lambda kv: kv[1]["horas"] if f.agrupar_por in ("dia", "recreador") else kv[1]["n"],
                       reverse=(f.orden != "menos"))
        return {"tipo": "grupos", "filas": filas[:f.limite], "total": total,
                "horas": horas, "grupos": len(grupos)}

    solicitudes = (
        q.order_by(Solicitud.fecha_evento, Solicitud.hora_inicio)
        .limit(max(f.limite, 1) * 4)
        .all()
    )
    horas = round(sum(calc_hours(s.hora_inicio, s.hora_fin) for s in solicitudes), 1)
    personas_ids = {r.id for s in solicitudes for r in s.recreadores}
    personas_ids |= {s.recreador_id for s in solicitudes if s.recreador_id}
    return {"tipo": "listado", "solicitudes": solicitudes, "total": total,
            "horas": horas, "personas": len(personas_ids)}


def describir(f: Filtros) -> str:
    """Frase con lo que se entendió ('domingo 20 · caike · Ibagué')."""
    partes = [x["valor"] for x in f.fichas()]
    return " · ".join(partes)
