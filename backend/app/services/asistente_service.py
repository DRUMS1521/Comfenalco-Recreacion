"""Asistente interno: responde preguntas en lenguaje natural con datos reales.

No usa un modelo de lenguaje externo: resuelve la intención con reglas (fechas,
nombres de recreadores, empresas y palabras clave) y consulta la base de datos
respetando el MISMO alcance por rol que el resto de la aplicación
(`solicitud_service._scope_query`).

La respuesta es estructurada (texto + tarjetas + conteos + sugerencias) para que
el frontend la pueda pintar bonita, y así añadir intenciones no obliga a tocar la
interfaz.
"""
import re
import unicodedata
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.estados import (
    ESTADO_CANCELADO,
    ESTADO_DEVUELTA_RECREACION,
    ESTADO_ELIMINADO,
    ESTADO_POR_CORREGIR,
    ESTADOS_HORAS_RECREADOR,
)
from app.core.jornada import ahora_bogota
from app.core.roles import puede_cotizar_usuario, puede_operar_cotizaciones_internas
from app.models.cotizacion import Cotizacion
from app.models.solicitud import Solicitud, solicitud_recreadores
from app.models.user import User
from app.services.cotizacion_service import _scope as _scope_cotizaciones_modulo
from app.services.horas_utils import (
    LIMITE_HORAS_SEMANALES,
    calc_hours,
    calc_hours_recreador,
    horario_efectivo_de,
    rango_semana,
    turnos_se_solapan,
)
from app.services.solicitud_service import (
    _scope_query,
    excluir_administrativas,
    puede_ver_alerta_sin_recreador,
)

DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio",
         "agosto", "septiembre", "octubre", "noviembre", "diciembre"]

MENSAJE_CONSULTA_GLOBAL = (
    "Esa consulta operativa global es exclusiva del equipo administrativo de "
    "Recreación (Secretaría, Jefatura y Super Admin). Puedo ayudarte con la "
    "información de tu propio alcance."
)


def _hoy() -> date:
    return ahora_bogota().date()


def _q(db: Session, user: User):
    return _scope_query(db, current_user=user)


def _es_admin_recreacion(user: User) -> bool:
    return puede_ver_alerta_sin_recreador(user)


def _mostrando(mostrados: int, total: int) -> Optional[str]:
    if total > mostrados:
        return f"Mostrando las {mostrados} más próximas de {total}"
    return None


def _candidatos_recreador(db: Session, user: Optional[User] = None) -> List[User]:
    """Recreadores que el usuario puede mencionar en fichas y contexto.

    Admin de Recreación ve el directorio completo. Un recreador solo se ve a sí
    mismo. El resto solo ve recreadores asignados a solicitudes de su alcance.
    """
    base = db.query(User).filter(User.is_recreador == True)  # noqa: E712
    if user is None or _es_admin_recreacion(user):
        return base.all()
    if user.is_recreador:
        return [user]
    visibles = _q(db, user)
    ids = {r[0] for r in visibles.with_entities(Solicitud.recreador_id).all() if r[0]}
    sub = visibles.with_entities(Solicitud.id).subquery()
    ids |= {
        r[0] for r in db.query(solicitud_recreadores.c.recreador_id)
        .filter(solicitud_recreadores.c.solicitud_id.in_(db.query(sub.c.id)))
        .all()
    }
    if not ids:
        return []
    return base.filter(User.id.in_(ids)).all()


def _niega_consulta_global(user: User) -> Optional[Dict[str, Any]]:
    if _es_admin_recreacion(user):
        return None
    return {
        "respuesta": MENSAJE_CONSULTA_GLOBAL,
        "tipo": "texto",
        "sugerencias": ["¿Cuántas solicitudes tengo?", "¿Qué tengo hoy?"],
    }


# ── utilidades de texto y fechas ─────────────────────────────────────────────
def _sin_acentos(texto: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", texto or "")
                   if unicodedata.category(c) != "Mn")


def _norm(texto: str) -> str:
    """Minúsculas, sin acentos y sin puntuación en los extremos.

    Se quitan los signos de apertura/cierre porque las preguntas llegan como
    "¿y mañana?" y los patrones anclados al inicio (para reconocer seguimientos)
    necesitan empezar por la palabra.
    """
    t = _sin_acentos((texto or "").lower()).strip()
    return t.strip("¿?¡!.,;:\"'()[]{} ").strip()


def _sin_franja_manana(t: str) -> str:
    return re.sub(r"\b(?:en|por|de)\s+la\s+manana\b", " ", t)


def _fecha_larga(f: date) -> str:
    return f"{DIAS[f.weekday()]} {f.day} de {MESES[f.month - 1]} de {f.year}"


def _etiqueta_fecha(f: date) -> str:
    hoy = _hoy()
    if f == hoy:
        return "hoy"
    if f == hoy + timedelta(days=1):
        return "mañana"
    if f == hoy - timedelta(days=1):
        return "ayer"
    return f"el {_fecha_larga(f)}"


def _parse_iso(texto: str) -> Optional[date]:
    try:
        return date.fromisoformat(texto)
    except (TypeError, ValueError):
        return None


def _detectar_fecha(pregunta: str, por_defecto_hoy: bool = True) -> Tuple[Optional[date], Optional[date], str]:
    """Devuelve (desde, hasta, etiqueta). Por defecto, hoy, salvo que se pida no forzarla."""
    from app.services.asistente_consulta import _fechas, menciona_fecha
    t = _norm(pregunta)
    d, h, etiqueta, _rango = _fechas(t)
    if d and h:
        if d == h:
            return d, h, _etiqueta_fecha(d) if etiqueta and etiqueta.startswith(("hoy", "mañana", "ayer")) else (etiqueta or _etiqueta_fecha(d))
        return d, h, etiqueta or "el periodo consultado"
    if por_defecto_hoy:
        hoy = _hoy()
        return hoy, hoy, "hoy"
    return None, None, ""


def _menciona_fecha(pregunta: str) -> bool:
    from app.services.asistente_consulta import menciona_fecha
    return menciona_fecha(pregunta)


def _es_seguimiento(pregunta: str) -> bool:
    """Frases que continúan la conversación anterior: 'y mañana?', 'y sus horas?'."""
    t = _norm(pregunta)
    if re.match(r"^(y|e)\b", t):
        return True
    if len(t.split()) <= 6 and any(p in t for p in ("sus ", "su ", "de el", "de ella",
                                                    "mismo", "misma", "ese", "esa", "eso",
                                                    "tambien", "también", "ahora", "entonces",
                                                    "ese dia", "esa fecha")):
        return True
    return False


def _id_solicitud_pregunta(pregunta: str) -> Optional[int]:
    t = _norm(pregunta)
    m = re.search(r"(?:solicitud\s*)?#\s*(\d{1,8})\b", t)
    if m:
        return int(m.group(1))
    m = re.search(r"\bsolicitud\s+(\d{1,8})\b", t)
    if m:
        return int(m.group(1))
    return None


def _buscar_recreador(db: Session, pregunta: str, excluir_id: Optional[int] = None,
                      user: Optional[User] = None) -> Optional[User]:
    """Encuentra al recreador mencionado.

    Primero exige el nombre completo ('juan daniel', 'camilo peña') y, si no hay
    coincidencia, acepta un único token distintivo ('camilo', 'gabriel'), siempre
    que ese token identifique a UN solo recreador: si el nombre es ambiguo (p. ej.
    'daniel' entre Daniel Rincón, Daniel Ruiz y Juan Daniel) no adivina.
    """
    t = _norm(pregunta)
    candidatos = [u for u in _candidatos_recreador(db, user)
                  if not (excluir_id and u.id == excluir_id)]

    # (1) nombre completo
    mejor, mejor_largo = None, 0
    for u in candidatos:
        for nombre in {_norm(u.full_name or ""), _norm(u.username.replace(".", " "))}:
            partes = [x for x in nombre.split() if len(x) > 2]
            if partes and all(re.search(rf"\b{x}\b", t) for x in partes):
                if len(nombre) > mejor_largo:
                    mejor, mejor_largo = u, len(nombre)
    if mejor:
        return mejor

    # (2) parecido (tolera erratas: "gabrel" -> "gabriel")
    import difflib
    palabras = [w for w in t.split() if len(w) >= 4]
    alias = []
    for u in candidatos:
        for nombre in {_norm(u.full_name or ""), _norm(u.username.replace(".", " "))}:
            alias += [(x, u) for x in nombre.split() if len(x) >= 4]
    for palabra in palabras:
        cercanos = difflib.get_close_matches(palabra, [a for a, _ in alias], n=2, cutoff=0.85)
        if cercanos:
            usuarios = {u.id: u for a, u in alias if a == cercanos[0]}
            if len(usuarios) == 1:
                return list(usuarios.values())[0]

    # (3) token único
    coincidencias: Dict[int, User] = {}
    for u in candidatos:
        tokens = set()
        for nombre in {_norm(u.full_name or ""), _norm(u.username.replace(".", " "))}:
            tokens |= {x for x in nombre.split() if len(x) >= 4}
        if any(re.search(rf"\b{x}\b", t) for x in tokens):
            coincidencias[u.id] = u
    return list(coincidencias.values())[0] if len(coincidencias) == 1 else None


def _detectar_empresa(db: Session, pregunta: str, user: Optional[User] = None) -> Optional[str]:
    """Nombre de empresa mencionado, buscando el más largo que aparezca en la frase.

    Solo se consideran empresas de solicitudes visibles para `user`.
    """
    t = _norm(pregunta)
    if len(t) < 4:
        return None
    base = _q(db, user) if user is not None else db.query(Solicitud)
    nombres = [n[0] for n in base.with_entities(Solicitud.empresa).distinct().all() if n[0]]
    mejor = None
    for nombre in nombres:
        n = _norm(nombre)
        if len(n) >= 4 and re.search(rf"\b{re.escape(n)}\b", t) \
                and (mejor is None or len(n) > len(_norm(mejor))):
            mejor = nombre
    return mejor


PALABRAS_VACIAS = {
    "quien", "quienes", "quien va", "van", "va", "para", "por", "con", "los", "las", "una",
    "unos", "unas", "del", "que", "como", "esta", "estan", "este", "ese", "esa", "esos",
    "hay", "tiene", "tienen", "cual", "cuales", "cuando", "donde", "hoy", "manana", "ayer",
    "lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo", "semana",
    "mes", "dia", "dias", "actividad", "actividades", "agenda", "programad", "asignado",
    "asignados", "encargado", "encargados", "cubre", "trabaja", "trabajan", "evento",
    "eventos", "solicitud", "solicitudes", "recreador", "recreadores", "persona",
    "personas", "turno", "horario", "hora", "horas", "cual", "mas", "menos", "todo",
    "todos", "ver", "dime", "muestrame", "saber", "puedes", "decir",
}


def _coincide_con_algo(db: Session, texto: str, user: Optional[User] = None) -> bool:
    """¿El texto aparece en alguna actividad visible (empresa, servicio, observaciones, ciudad)?"""
    patron = f"%{texto}%"
    q = _q(db, user) if user is not None else db.query(Solicitud)
    return q.filter(or_(
        Solicitud.empresa.ilike(patron),
        Solicitud.tipo_servicio.ilike(patron),
        Solicitud.observaciones.ilike(patron),
        Solicitud.ciudad.ilike(patron),
    )).with_entities(Solicitud.id).first() is not None


def _detectar_concepto(db: Session, pregunta: str, user: Optional[User] = None) -> Optional[str]:
    """Concepto del que habla la pregunta: 'caike', 'cru', 'escuelas deportivas'…

    Se buscan las palabras significativas (quitando las vacías) y se prueba la frase
    más larga que exista de verdad en las solicitudes visibles para `user`.
    """
    from app.services.asistente_consulta import VACIAS  # vocabulario de la consulta
    t = _norm(pregunta)
    t = re.sub(r"\d{4}-\d{2}-\d{2}", " ", t)
    palabras = [w for w in re.split(r"[^a-z0-9]+", t)
                if len(w) >= 3 and not w.isdigit()
                and w not in PALABRAS_VACIAS and w not in VACIAS]
    if not palabras:
        return None
    nombres = set()
    for u in _candidatos_recreador(db, user):
        for nombre in {_norm(u.full_name or ""), _norm(u.username.replace(".", " "))}:
            nombres |= {x for x in nombre.split() if len(x) >= 3}
    palabras = [w for w in palabras if w not in nombres]
    if not palabras:
        return None
    for n in range(min(3, len(palabras)), 0, -1):
        for i in range(len(palabras) - n + 1):
            frase = " ".join(palabras[i:i + n])
            if _coincide_con_algo(db, frase, user):
                return frase
    return None


def _recreadores_ambiguos(db: Session, pregunta: str, user: Optional[User] = None) -> List[User]:
    """Recreadores cuyo nombre parcial aparece en la frase (para pedir precisión)."""
    t = _norm(pregunta)
    encontrados = []
    for u in _candidatos_recreador(db, user):
        tokens = set()
        for nombre in {_norm(u.full_name or ""), _norm(u.username.replace(".", " "))}:
            tokens |= {x for x in nombre.split() if len(x) >= 4}
        if any(re.search(rf"\b{x}\b", t) for x in tokens):
            encontrados.append(u)
    return encontrados


def _etiqueta_rango(desde: date, hasta: date, etiqueta: str) -> str:
    if desde == hasta:
        return (f"{etiqueta} ({_fecha_larga(desde)})"
                if etiqueta in ("hoy", "mañana", "ayer") else etiqueta)
    return (f"{etiqueta} (del {desde.day} al {hasta.day} de "
            f"{MESES[hasta.month - 1]} de {hasta.year})")


def _nombre(user: User) -> str:
    return user.full_name or user.username


def _alcance_admin(user: User) -> bool:
    return bool(user.is_admin or user.is_super_admin)


def _ids_asignados(s: Solicitud) -> List[int]:
    ids: List[int] = []
    if s.recreador_id:
        ids.append(s.recreador_id)
    for r in s.recreadores or []:
        if r.id not in ids:
            ids.append(r.id)
    return ids


def _nombres_asignados(db: Session, s: Solicitud) -> List[str]:
    ids = _ids_asignados(s)
    if not ids:
        return []
    usuarios = {u.id: u for u in db.query(User).filter(User.id.in_(ids)).all()}
    nombres = []
    for i in ids:
        u = usuarios.get(i)
        if u:
            nombres.append(_nombre(u))
    return nombres


# ── bloque de actividades ────────────────────────────────────────────────────
def _solicitudes_de(db: Session, recreador_id: int, desde: date, hasta: date,
                    user: Optional[User] = None) -> List[Solicitud]:
    q = _q(db, user) if user is not None else db.query(Solicitud)
    return (
        q.filter(
            Solicitud.estado.in_(["programado", "finalizado"]),
            Solicitud.fecha_evento >= desde.isoformat(),
            Solicitud.fecha_evento <= hasta.isoformat(),
            or_(
                Solicitud.recreador_id == recreador_id,
                Solicitud.recreadores.any(User.id == recreador_id),
            ),
        )
        .order_by(Solicitud.fecha_evento, Solicitud.hora_inicio)
        .all()
    )


def _tarjeta_actividad(s: Solicitud, con_fecha: bool = False,
                       motivo_alerta: Optional[str] = None) -> Dict[str, Any]:
    meta = []
    if con_fecha:
        meta.append(s.fecha_evento)
    inicio, fin = horario_efectivo_de(s)
    meta.append(f"{inicio}–{fin}")
    meta.append(s.ciudad or "")
    subtitulo = " · ".join([m for m in meta if m])
    if motivo_alerta:
        subtitulo = (subtitulo + " · " if subtitulo else "") + f"Alerta: {motivo_alerta}"
    return {
        "id": s.id,
        "tipo": "solicitud",
        "titulo": f"#{s.id} · {s.empresa}",
        "subtitulo": subtitulo,
        "meta": s.tipo_servicio or "",
        "estado": s.estado,
        "horas": round(calc_hours_recreador(s), 1),
    }


def _totales_actividades(db: Session, user: User, desde: date, hasta: date,
                         recreador_id: Optional[int] = None,
                         incluir_administrativo: bool = False) -> Dict[str, Any]:
    q = _q(db, user).filter(
        Solicitud.fecha_evento >= desde.isoformat(),
        Solicitud.fecha_evento <= hasta.isoformat(),
        Solicitud.estado == "programado",
    )
    if recreador_id:
        q = q.filter(or_(Solicitud.recreador_id == recreador_id,
                         Solicitud.recreadores.any(User.id == recreador_id)))
    if not incluir_administrativo:
        q = excluir_administrativas(q)
    solicitudes = q.order_by(Solicitud.fecha_evento, Solicitud.hora_inicio).all()
    personas = set()
    for s in solicitudes:
        personas.update(_ids_asignados(s))
    return {
        "solicitudes": solicitudes,
        "total": len(solicitudes),
        "recreadores": len(personas),
        "horas": round(sum(calc_hours_recreador(s) for s in solicitudes), 1),
    }


# ── intenciones ──────────────────────────────────────────────────────────────
def _ayuda(user: User) -> Dict[str, Any]:
    es_admin = _alcance_admin(user)
    ejemplos = ["¿Qué actividades hay hoy?", "¿Qué tengo hoy?"]
    if es_admin:
        ejemplos = [
            "¿Qué alertas urgentes hay?",
            "¿Qué actividades tiene Juan Daniel hoy?",
            "¿Qué actividades hay hoy?",
            "¿Cuántas horas lleva cada recreador esta semana?",
            "¿Cuánto llevamos cotizado?",
        ]
    elif user.is_cotizador or (puede_cotizar_usuario(user) and not user.is_promotor):
        ejemplos = ["¿Cuánto llevamos cotizado?", "Muéstrame la última cotización",
                    "¿Qué cotizaciones tiene Cortolima?"]
    elif user.is_promotor or user.is_gestor or user.is_jefe_mercadeo:
        ejemplos = ["¿Cuántas solicitudes tengo?", "¿Cuáles son mis solicitudes por corregir?",
                    "¿Cuánto llevamos cotizado?"]
    return {
        "respuesta": (
            f"¡Hola, {_nombre(user).split(' ')[0]}! Soy **Tommy**, el asistente de Comfenalco "
            "Tolima. Puedo consultar la agenda de los recreadores, las solicitudes y las "
            "cotizaciones por ti, con filtros combinados. Pregúntame lo que necesites; "
            "por ejemplo:"
        ),
        "tipo": "texto",
        "sugerencias": ejemplos,
    }


def _actividades_de_recreador(db: Session, user: User, pregunta: str,
                              recreador: User) -> Dict[str, Any]:
    if not _alcance_admin(user) and recreador.id != user.id:
        return {
            "respuesta": ("Solo puedo mostrarte tu propia agenda. Si necesitas la de otro "
                          f"compañero, pídeselo a la Secretaría de Recreación."),
            "tipo": "texto",
            "sugerencias": ["¿Qué tengo hoy?", "¿Qué tengo esta semana?"],
        }

    desde, hasta, etiqueta = _detectar_fecha(pregunta)
    solicitudes = _solicitudes_de(db, recreador.id, desde, hasta, user)
    if not solicitudes:
        return {
            "respuesta": f"{_nombre(recreador)} no tiene actividades {etiqueta} ({_fecha_larga(desde)}).",
            "tipo": "texto",
            "sugerencias": [f"¿Qué actividades tiene {_nombre(recreador)} mañana?",
                            "¿Qué actividades hay hoy?"],
        }

    horas = round(sum(calc_hours_recreador(s) for s in solicitudes), 1)
    plural = "actividad" if len(solicitudes) == 1 else "actividades"
    return {
        "respuesta": (f"{_nombre(recreador)} tiene **{len(solicitudes)} {plural}** "
                      f"{_etiqueta_rango(desde, hasta, etiqueta)} · {horas} horas en total."),
        "tipo": "actividades",
        "items": [_tarjeta_actividad(s, con_fecha=desde != hasta) for s in solicitudes[:10]],
        "extra": _mostrando(min(10, len(solicitudes)), len(solicitudes)),
        "sugerencias": [f"¿Cuántas horas lleva {_nombre(recreador)} esta semana?",
                        f"¿Qué tiene {_nombre(recreador)} mañana?"],
    }


def _actividades_globales(db: Session, user: User, pregunta: str) -> Dict[str, Any]:
    desde, hasta, etiqueta = _detectar_fecha(pregunta)
    datos = _totales_actividades(db, user, desde, hasta)
    por_recreador: Dict[str, int] = {}
    for s in datos["solicitudes"]:
        for nombre in _nombres_asignados(db, s):
            por_recreador[nombre] = por_recreador.get(nombre, 0) + 1

    items = [
        _tarjeta_actividad(s, con_fecha=desde != hasta)
        for s in datos["solicitudes"][:10]
    ]
    top = sorted(por_recreador.items(), key=lambda x: -x[1])[:5]
    respuesta = (f"{_etiqueta_rango(desde, hasta, etiqueta).capitalize()} hay "
                 f"**{datos['total']} actividades programadas** "
                 f"con {datos['recreadores']} recreadores ({datos['horas']} horas). "
                 "No incluyo las tareas administrativas del cronograma.")
    if top:
        respuesta += " Quienes más tienen: " + ", ".join(f"{n} ({c})" for n, c in top) + "."
    return {
        "respuesta": respuesta,
        "tipo": "actividades",
        "items": items,
        "extra": _mostrando(min(10, datos["total"]), datos["total"]),
        "sugerencias": ["¿Qué actividades hay mañana?", "¿Qué recreadores están libres hoy?",
                        "¿Cuántas solicitudes hay pendientes?"],
    }


def _mis_actividades(db: Session, user: User, pregunta: str) -> Dict[str, Any]:
    desde, hasta, etiqueta = _detectar_fecha(pregunta)
    solicitudes = _solicitudes_de(db, user.id, desde, hasta, user)
    if not solicitudes:
        return {"respuesta": f"No tienes actividades asignadas {etiqueta}.",
                "tipo": "texto",
                "sugerencias": ["¿Qué tengo mañana?", "¿Cuántas horas llevo esta semana?"]}
    horas = round(sum(calc_hours_recreador(s) for s in solicitudes), 1)
    plural = "actividad" if len(solicitudes) == 1 else "actividades"
    return {
        "respuesta": (f"Tienes **{len(solicitudes)} {plural}** "
                      f"{_etiqueta_rango(desde, hasta, etiqueta)} · {horas} horas."),
        "tipo": "actividades",
        "items": [_tarjeta_actividad(s, con_fecha=desde != hasta) for s in solicitudes[:10]],
        "extra": _mostrando(min(10, len(solicitudes)), len(solicitudes)),
        "sugerencias": ["¿Cuántas horas llevo esta semana?", "¿Qué tengo mañana?"],
    }


def _ocupados_en_rango(db: Session, desde: date, hasta: date) -> Dict[int, List[Solicitud]]:
    """Asignaciones activas por recreador, incluyendo recreador_id y la tabla M2M."""
    solicitudes = (
        db.query(Solicitud)
        .filter(
            Solicitud.fecha_evento >= desde.isoformat(),
            Solicitud.fecha_evento <= hasta.isoformat(),
            Solicitud.estado.in_(list(ESTADOS_HORAS_RECREADOR)),
        )
        .all()
    )
    por_recreador: Dict[int, List[Solicitud]] = {}
    for s in solicitudes:
        for rid in _ids_asignados(s):
            por_recreador.setdefault(rid, []).append(s)
    return por_recreador


def _tiene_cruce(asignadas: List[Solicitud]) -> bool:
    """True si alguna pareja de turnos del mismo día se solapa (bloques adyacentes no cuentan)."""
    por_dia: Dict[str, List[Solicitud]] = {}
    for s in asignadas:
        por_dia.setdefault(s.fecha_evento, []).append(s)
    for grupo in por_dia.values():
        for i, a in enumerate(grupo):
            ia, fa = horario_efectivo_de(a)
            for b in grupo[i + 1:]:
                ib, fb = horario_efectivo_de(b)
                if turnos_se_solapan(ia, fa, ib, fb):
                    return True
    return False


def _disponibles(db: Session, user: User, pregunta: str) -> Dict[str, Any]:
    bloqueo = _niega_consulta_global(user)
    if bloqueo:
        return bloqueo
    desde, hasta, etiqueta = _detectar_fecha(pregunta)
    recreadores = db.query(User).filter(User.is_recreador == True, User.is_active == True).all()  # noqa: E712
    ocupacion = _ocupados_en_rango(db, desde, hasta)
    libres = []
    for u in recreadores:
        asignadas = ocupacion.get(u.id) or []
        if not asignadas:
            libres.append(u)
    items = [{"titulo": _nombre(u), "subtitulo": u.cargo or "Recreador", "meta": "Sin actividades",
              "estado": "libre", "tipo": "persona"} for u in libres]
    return {
        "respuesta": (f"{etiqueta.capitalize()} hay **{len(libres)} de {len(recreadores)} "
                      f"recreadores sin actividades asignadas**."),
        "tipo": "personas",
        "items": items[:12],
        "extra": f"y {len(libres) - 12} más" if len(libres) > 12 else None,
        "sugerencias": ["¿Qué actividades hay hoy?", "¿Cuántas solicitudes hay programadas?"],
    }


def _horas_semana_recreador(db: Session, recreador_id: int) -> Tuple[List[Solicitud], float, str, str]:
    desde, hasta = rango_semana(_hoy().isoformat())
    solicitudes = (
        db.query(Solicitud)
        .filter(
            Solicitud.estado.in_(list(ESTADOS_HORAS_RECREADOR) + ["finalizado"]),
            Solicitud.fecha_evento >= desde,
            Solicitud.fecha_evento <= hasta,
            or_(
                Solicitud.recreador_id == recreador_id,
                Solicitud.recreadores.any(User.id == recreador_id),
            ),
        )
        .all()
    )
    horas = round(sum(calc_hours_recreador(s) for s in solicitudes), 1)
    return solicitudes, horas, desde, hasta


def _horas_de_recreador(db: Session, user: User, pregunta: str, recreador: User) -> Dict[str, Any]:
    if not _alcance_admin(user) and recreador.id != user.id:
        recreador = user
    solicitudes, horas, desde, hasta = _horas_semana_recreador(db, recreador.id)
    restante = round(LIMITE_HORAS_SEMANALES - horas, 1)
    if horas > LIMITE_HORAS_SEMANALES:
        estado = f"Supera el límite de {LIMITE_HORAS_SEMANALES} h por {abs(restante)} h."
    else:
        estado = f"Le quedan {restante} h para el límite de {LIMITE_HORAS_SEMANALES} h."
    return {
        "respuesta": (f"{_nombre(recreador)} lleva **{horas} horas** esta semana "
                      f"({desde} a {hasta}) en {len(solicitudes)} actividades. {estado}"),
        "tipo": "conteos",
        "conteos": [{"etiqueta": "Horas esta semana", "valor": horas},
                    {"etiqueta": "Actividades", "valor": len(solicitudes)},
                    {"etiqueta": "Límite semanal", "valor": LIMITE_HORAS_SEMANALES}],
        "items": [_tarjeta_actividad(s, con_fecha=True) for s in solicitudes[:8]],
        "sugerencias": [f"¿Qué actividades tiene {_nombre(recreador)} hoy?",
                        "¿Qué recreadores están libres hoy?"],
    }


def _horas_por_recreador(db: Session, user: User) -> Dict[str, Any]:
    bloqueo = _niega_consulta_global(user)
    if bloqueo:
        return bloqueo
    recreadores = db.query(User).filter(User.is_recreador == True, User.is_active == True).all()  # noqa: E712
    filas = []
    for rec in recreadores:
        solicitudes, horas, desde, hasta = _horas_semana_recreador(db, rec.id)
        filas.append((rec, horas, len(solicitudes)))
    filas.sort(key=lambda x: (-x[1], _nombre(x[0])))
    items = [{
        "titulo": _nombre(rec),
        "subtitulo": f"{horas} h · {n} actividades",
        "meta": "Esta semana",
        "horas": horas,
        "tipo": "persona",
    } for rec, horas, n in filas[:12]]
    cabeza = filas[0] if filas else None
    respuesta = "Horas de esta semana por recreador."
    if cabeza:
        respuesta = (f"Esta semana, **{_nombre(cabeza[0])}** lleva más horas: "
                     f"**{cabeza[1]} h** en {cabeza[2]} actividades.")
    return {
        "respuesta": respuesta,
        "tipo": "personas",
        "items": items,
        "conteos": [{"etiqueta": "Recreadores", "valor": len(filas)}],
        "sugerencias": ["¿Quién tiene menos carga hoy?", "¿Qué recreadores están libres hoy?"],
    }


def _solicitudes_resumen(db: Session, user: User, pregunta: str) -> Dict[str, Any]:
    t = _norm(pregunta)
    q = _q(db, user)
    filas = q.with_entities(Solicitud.estado, func.count(Solicitud.id)).group_by(Solicitud.estado).all()
    por_estado = {e or "sin estado": n for e, n in filas}
    total = sum(por_estado.values())
    por_corregir = por_estado.get(ESTADO_POR_CORREGIR, 0) + por_estado.get(ESTADO_DEVUELTA_RECREACION, 0)

    if "pendiente" in t:
        n = por_estado.get("pendiente", 0)
        texto = f"Hay **{n} solicitudes pendientes** de programar."
    elif "corregir" in t or "devuelta" in t:
        texto = f"Hay **{por_corregir} solicitudes por corregir**."
    elif "programad" in t:
        n = por_estado.get("programado", 0)
        texto = f"Hay **{n} solicitudes programadas**."
    elif "finalizad" in t:
        n = por_estado.get("finalizado", 0)
        texto = f"Hay **{n} solicitudes finalizadas**."
    elif "cancelad" in t:
        n = por_estado.get(ESTADO_CANCELADO, 0)
        texto = f"Hay **{n} solicitudes canceladas**."
    elif "eliminad" in t:
        n = por_estado.get(ESTADO_ELIMINADO, 0)
        texto = f"Hay **{n} solicitudes eliminadas**."
    elif "validacion" in t:
        n = por_estado.get("en validacion comercial", 0)
        texto = f"Hay **{n} solicitudes en validación comercial**."
    else:
        texto = f"En total hay **{total} solicitudes**."
        if por_estado:
            texto += " " + ", ".join(f"{k}: {v}" for k, v in sorted(por_estado.items()))

    conteos_src = dict(por_estado)
    if por_corregir:
        conteos_src["por corregir"] = por_corregir
        conteos_src.pop(ESTADO_DEVUELTA_RECREACION, None)
    return {
        "respuesta": texto,
        "tipo": "conteos",
        "conteos": [{"etiqueta": k.replace("_", " ").capitalize(), "valor": v}
                    for k, v in sorted(conteos_src.items())],
        "sugerencias": ["¿Qué actividades hay hoy?", "¿Cuáles son mis solicitudes por corregir?"],
    }


def _empresa(db: Session, user: User, pregunta: str, empresa: str) -> Dict[str, Any]:
    desde, hasta, _ = _detectar_fecha(pregunta, por_defecto_hoy=False)
    q = _q(db, user).filter(Solicitud.empresa.ilike(f"%{empresa}%"))
    total = q.with_entities(func.count(Solicitud.id)).scalar() or 0
    solicitudes = q.order_by(Solicitud.fecha_evento.desc()).all()
    if not solicitudes:
        return {"respuesta": f"No encuentro solicitudes de «{empresa}».",
                "tipo": "texto",
                "sugerencias": ["¿Cuántas solicitudes hay en total?"]}
    hoy = _hoy().isoformat()
    proximas = [s for s in solicitudes if s.fecha_evento >= (desde.isoformat() if desde else hoy)]
    horas = round(sum(calc_hours_recreador(s)
                      for s in solicitudes if s.estado == "finalizado"), 1)
    etiqueta_desde = _etiqueta_fecha(desde) if desde else "hoy"
    mostradas = min(8, len(solicitudes))
    return {
        "respuesta": (f"**{solicitudes[0].empresa}** tiene {total} solicitudes "
                      f"({len(proximas)} desde {etiqueta_desde}). "
                      f"Horas finalizadas acumuladas: {horas}."),
        "tipo": "actividades",
        "items": [_tarjeta_actividad(s, con_fecha=True) for s in solicitudes[:8]],
        "extra": _mostrando(mostradas, total),
        "sugerencias": ["¿Cuántas solicitudes hay pendientes?", "¿Qué actividades hay hoy?"],
    }


def _scope_cotizaciones(db: Session, user: User):
    """Mismo alcance que el módulo de Cotizaciones: nunca más de lo que ve ahí."""
    return _scope_cotizaciones_modulo(db, user)


def _cotizaciones(db: Session, user: User, pregunta: str,
                  empresa_mencionada: Optional[str] = None) -> Dict[str, Any]:
    if not puede_cotizar_usuario(user):
        return {"respuesta": "Las cotizaciones las gestionan administración, el equipo comercial "
                             "autorizado y el área de cotizaciones.",
                "tipo": "texto", "sugerencias": ["¿Qué actividades hay hoy?"]}

    t = _norm(pregunta)
    q = _scope_cotizaciones(db, user)

    if empresa_mencionada:
        q = q.filter(Cotizacion.cliente.ilike(f"%{empresa_mencionada}%"))

    desde, hasta, etiqueta = _detectar_fecha(pregunta, por_defecto_hoy=False)
    if desde and hasta and ("semana" in t or "mes" in t or "hoy" in t or "manana" in t or "ayer" in t
                            or _menciona_fecha(pregunta)):
        q = q.filter(Cotizacion.fecha_evento >= desde.isoformat(),
                     Cotizacion.fecha_evento <= hasta.isoformat())

    total = q.with_entities(func.count(Cotizacion.id)).scalar() or 0
    valor = round(
        q.filter(Cotizacion.estado != "anulada")
        .with_entities(func.coalesce(func.sum(Cotizacion.total), 0))
        .scalar() or 0,
        2,
    )
    cotizaciones = q.order_by(Cotizacion.id.desc()).all()
    if not cotizaciones:
        hay_alguna = _scope_cotizaciones(db, user).with_entities(func.count(Cotizacion.id)).scalar() or 0
        mensaje = ("Todavía no hay cotizaciones registradas. Puedes crear la primera en la "
                   "sección Cotizaciones." if not hay_alguna
                   else "No hay cotizaciones que coincidan con eso.")
        return {"respuesta": mensaje,
                "tipo": "texto",
                "sugerencias": ["¿Cuánto llevamos cotizado?", "Muéstrame la última cotización"]}

    por_estado: Dict[str, int] = {}
    for estado_cot, n in (
        q.with_entities(Cotizacion.estado, func.count(Cotizacion.id))
        .group_by(Cotizacion.estado)
        .all()
    ):
        por_estado[estado_cot] = n

    if empresa_mencionada:
        respuesta = (f"**{cotizaciones[0].cliente}** tiene {total} cotizaciones "
                     f"por {valor:,.0f} COP (sin contar anuladas).").replace(",", ".")
    elif "ultima" in t or "última" in t:
        c = cotizaciones[0]
        respuesta = (f"La última es **{c.numero}** de {c.cliente}, "
                     f"{(c.total or 0):,.0f} COP, estado {c.estado}.").replace(",", ".")
    else:
        respuesta = (f"Hay **{total} cotizaciones** por un valor de "
                     f"**{valor:,.0f} COP** (sin anular).").replace(",", ".")

    items = [{
        "id": c.id,
        "tipo": "cotizacion",
        "titulo": f"{c.numero} · {c.cliente}",
        "subtitulo": " · ".join([x for x in [c.fecha_evento, c.proveedor_nombre if hasattr(c, "proveedor_nombre") else None,
                                             f"{(c.total or 0):,.0f} COP".replace(",", ".")] if x]),
        "meta": f"{len(c.items)} líneas",
        "estado": c.estado,
    } for c in cotizaciones[:8]]

    return {
        "respuesta": respuesta,
        "tipo": "cotizaciones",
        "items": items,
        "extra": _mostrando(min(8, total), total),
        "conteos": [{"etiqueta": k.capitalize(), "valor": v} for k, v in sorted(por_estado.items())],
        "sugerencias": ["Muéstrame la última cotización", "¿Cuánto llevamos cotizado?"],
    }


def _quien_va(db: Session, user: User, pregunta: str,
              concepto: Optional[str] = None, ciudad: Optional[str] = None,
              estado: Optional[str] = None,
              desde: Optional[date] = None, hasta: Optional[date] = None,
              etiqueta: Optional[str] = None) -> Dict[str, Any]:
    """Quién tiene asignada cada actividad de una fecha (con filtros opcionales)."""
    if desde is None or hasta is None:
        desde, hasta, etiqueta = _detectar_fecha(pregunta)
    etiqueta = etiqueta or "hoy"
    q = _q(db, user).filter(
        Solicitud.fecha_evento >= desde.isoformat(),
        Solicitud.fecha_evento <= hasta.isoformat(),
        Solicitud.estado == (estado or "programado"),
    )
    if ciudad:
        q = q.filter(Solicitud.ciudad.ilike(f"%{ciudad}%"))

    if not concepto:
        q = excluir_administrativas(q)

    if concepto:
        patron = f"%{concepto}%"
        q = q.filter(or_(
            Solicitud.empresa.ilike(patron),
            Solicitud.tipo_servicio.ilike(patron),
            Solicitud.observaciones.ilike(patron),
            Solicitud.ciudad.ilike(patron),
        ))

    total = q.with_entities(func.count(Solicitud.id)).scalar() or 0
    solicitudes = q.order_by(Solicitud.fecha_evento, Solicitud.hora_inicio).all()
    de_quien = f" de «{concepto}»" if concepto else ""

    if not solicitudes:
        alternativa = ""
        if concepto:
            existe = (
                _q(db, user)
                .filter(or_(Solicitud.empresa.ilike(f"%{concepto}%"),
                            Solicitud.tipo_servicio.ilike(f"%{concepto}%"),
                            Solicitud.observaciones.ilike(f"%{concepto}%")))
                .order_by(Solicitud.fecha_evento)
                .first()
            )
            if existe:
                f = _parse_iso(str(existe.fecha_evento)[:10])
                if f:
                    alternativa = (" Lo encuentro en otras fechas, por ejemplo el "
                                   f"{_fecha_larga(f)}.")
        return {
            "respuesta": (f"No hay actividades{de_quien} {_etiqueta_rango(desde, hasta, etiqueta)}."
                          + alternativa),
            "tipo": "texto",
            "sugerencias": ["¿Qué actividades hay hoy?", "¿Quién va mañana?"],
        }

    items = []
    personas = set()
    for s in solicitudes:
        quienes = _nombres_asignados(db, s) or ["Sin asignar"]
        personas.update(quienes)
        items.append({
            "id": s.id,
            "tipo": "solicitud",
            "titulo": f"#{s.id} · {s.hora_inicio}–{s.hora_fin} · {s.empresa}",
            "subtitulo": "Van: " + ", ".join(quienes),
            "meta": f"{s.ciudad or ''}".strip() or (s.tipo_servicio or ""),
            "estado": "libre" if quienes == ["Sin asignar"] else None,
            "horas": None,
        })

    plural = "actividad" if total == 1 else "actividades"
    return {
        "respuesta": (f"{_etiqueta_rango(desde, hasta, etiqueta).capitalize()} hay "
                      f"**{total} {plural}{de_quien}** con "
                      f"{len(personas)} recreador{'es' if len(personas) != 1 else ''} asignado"
                      f"{'s' if len(personas) != 1 else ''}."),
        "tipo": "actividades",
        "items": items[:10],
        "extra": _mostrando(min(10, total), total),
        "sugerencias": ["¿Quién va mañana?", "¿Qué actividades hay el domingo?"],
    }


def _consulta_actividades(db: Session, user: User, pregunta: str, f=None) -> Dict[str, Any]:
    """Responde usando el motor de filtros (combinaciones y agrupaciones)."""
    from app.services import asistente_consulta as motor
    f = f or motor.extraer(db, user, pregunta)
    r = motor.ejecutar(db, user, f)
    fichas = f.fichas()
    etiqueta = f.etiqueta_fecha or "el periodo consultado"
    rango_largo = f.rango or (f.desde and f.hasta and f.desde != f.hasta)

    if r["tipo"] == "grupos":
        filas = r["filas"]
        if not filas:
            return {"respuesta": f"No hay actividades que cumplan esos filtros ({motor.describir(f)}).",
                    "tipo": "texto", "filtros": fichas,
                    "sugerencias": ["¿Qué actividades hay hoy?", "¿Cuántas hay por empresa este mes?"]}
        campo = (f.agrupar_por or "").replace("_", " ")
        cabeza = filas[0]
        respuesta = (f"**{r['total']} actividades** en {len(filas)} grupos de {campo} "
                     f"({r['horas']} h) · {etiqueta}. El mayor: **{cabeza[0]}** con "
                     f"{cabeza[1]['n']} actividades y {round(cabeza[1]['horas'], 1)} h.")
        items = [{
            "titulo": str(clave),
            "subtitulo": (f"{datos['n']} actividades · {round(datos['horas'], 1)} h"
                          + (f" · {len(datos['personas'])} personas" if datos["personas"] else "")),
            "meta": "El mayor" if i == 0 else "",
            "estado": None,
            "tipo": "grupo",
            "horas": round(datos["horas"], 1) if f.agrupar_por == "recreador" else None,
        } for i, (clave, datos) in enumerate(filas)]
        return {"respuesta": respuesta, "tipo": "grupos", "items": items, "filtros": fichas,
                "conteos": [{"etiqueta": "Actividades", "valor": r["total"]},
                            {"etiqueta": "Horas", "valor": r["horas"]},
                            {"etiqueta": campo.capitalize() or "Grupos", "valor": r["grupos"]}],
                "extra": f"y {r['grupos'] - len(filas)} grupos más" if r["grupos"] > len(filas) else None,
                "sugerencias": ["¿Cuántas hay por ciudad?", "¿Y agrupadas por recreador?"]}

    solicitudes = r["solicitudes"]
    if not solicitudes:
        return {"respuesta": (f"No hay actividades que cumplan esos filtros "
                              f"({motor.describir(f)}) para tu alcance."),
                "tipo": "texto", "filtros": fichas,
                "sugerencias": ["¿Qué actividades hay hoy?", "¿Quién va el domingo?"]}
    plural = "actividad" if r["total"] == 1 else "actividades"
    respuesta = (f"**{r['total']} {plural}** · {r['horas']} h · {r['personas']} personas · "
                 f"{etiqueta}.")
    return {"respuesta": respuesta, "tipo": "actividades", "filtros": fichas,
            "items": [_tarjeta_actividad(s, con_fecha=bool(rango_largo) or not f.fecha_explicita)
                      for s in solicitudes[:f.limite]],
            "extra": _mostrando(min(f.limite, r["total"]), r["total"]),
            "sugerencias": ["¿Y agrupadas por empresa?", "¿Quién va ese día?"]}


def _menos_carga(db: Session, user: User, pregunta: str) -> Dict[str, Any]:
    bloqueo = _niega_consulta_global(user)
    if bloqueo:
        return bloqueo
    desde, hasta, etiqueta = _detectar_fecha(pregunta)
    recreadores = db.query(User).filter(User.is_recreador == True, User.is_active == True).all()  # noqa: E712
    conteo: Dict[int, int] = {u.id: 0 for u in recreadores}
    horas: Dict[int, float] = {u.id: 0.0 for u in recreadores}
    ocupacion = _ocupados_en_rango(db, desde, hasta)
    for rid, sols in ocupacion.items():
        if rid not in conteo:
            continue
        vistos = set()
        for s in sols:
            if s.id in vistos:
                continue
            vistos.add(s.id)
            conteo[rid] += 1
            horas[rid] += calc_hours_recreador(s)
    ordenados = sorted(recreadores, key=lambda u: (conteo[u.id], horas[u.id], _nombre(u)))
    items = [{"titulo": _nombre(u), "subtitulo": f"{conteo[u.id]} actividades · {round(horas[u.id], 1)} h",
              "meta": "Menor carga" if i == 0 else "", "estado": "libre" if conteo[u.id] == 0 else None,
              "tipo": "persona"}
             for i, u in enumerate(ordenados[:8])]
    return {
        "respuesta": (f"Con menos carga {etiqueta} ({desde.isoformat()}): "
                      f"**{_nombre(ordenados[0])}** con {conteo[ordenados[0].id]} actividades "
                      f"y {round(horas[ordenados[0].id], 1)} h."),
        "tipo": "personas", "items": items,
        "sugerencias": ["¿Qué recreadores están libres hoy?", "¿Qué actividades hay hoy?"],
    }


def _faltantes_de(s: Solicitud) -> int:
    asignados = len(_ids_asignados(s))
    return max(0, int(s.cantidad_recreadores or 0) - asignados)


def _sin_asignar(db: Session, user: User, pregunta: str) -> Dict[str, Any]:
    bloqueo = _niega_consulta_global(user)
    if bloqueo:
        return bloqueo
    desde, hasta, etiqueta = _detectar_fecha(pregunta, por_defecto_hoy=False)
    q = excluir_administrativas(_q(db, user))
    if desde and hasta:
        q = q.filter(Solicitud.fecha_evento >= desde.isoformat(),
                     Solicitud.fecha_evento <= hasta.isoformat())
    else:
        # Sin fecha explícita: solo alertas vigentes, no el histórico pasado.
        q = q.filter(Solicitud.fecha_evento >= _hoy().isoformat())
        etiqueta = etiqueta or "desde hoy"

    alertas = (
        q.filter(Solicitud.estado == "pendiente",
                 Solicitud.alerta_sin_recreador == True)  # noqa: E712
        .order_by(Solicitud.alerta_sin_recreador_en.desc(), Solicitud.fecha_evento)
        .all()
    )
    programadas = (
        q.filter(Solicitud.estado == "programado")
        .order_by(Solicitud.fecha_evento, Solicitud.hora_inicio)
        .all()
    )
    sin_nadie = [s for s in programadas if not _ids_asignados(s)]
    parciales = [s for s in programadas if _ids_asignados(s) and _faltantes_de(s) > 0]

    vistos = set()
    ordenadas: List[Tuple[Solicitud, Optional[str]]] = []
    for s in alertas:
        if s.id not in vistos:
            vistos.add(s.id)
            ordenadas.append((s, s.alerta_sin_recreador_motivo))
    for s in sin_nadie + parciales:
        if s.id not in vistos:
            vistos.add(s.id)
            motivo = None
            if _faltantes_de(s) > 0:
                motivo = f"faltan {_faltantes_de(s)} recreador{'es' if _faltantes_de(s) != 1 else ''}"
            ordenadas.append((s, motivo))

    cuando = f" {etiqueta}" if etiqueta else ""
    if not ordenadas:
        return {"respuesta": (f"No hay alertas urgentes ni actividades sin recreador{cuando}. "
                              "Todas las programadas tienen el equipo completo."),
                "tipo": "texto",
                "sugerencias": ["¿Qué actividades hay hoy?", "¿Quién tiene menos carga hoy?"]}

    partes = []
    if alertas:
        partes.append(f"**{len(alertas)} alerta{'s' if len(alertas) != 1 else ''} urgente{'s' if len(alertas) != 1 else ''}**")
    if sin_nadie:
        partes.append(f"**{len(sin_nadie)} programada{'s' if len(sin_nadie) != 1 else ''} sin recreador**")
    if parciales:
        partes.append(f"**{len(parciales)} con faltantes parciales**")
    return {
        "respuesta": f"Hay {', '.join(partes)}{cuando}.",
        "tipo": "actividades",
        "items": [_tarjeta_actividad(s, con_fecha=True, motivo_alerta=motivo)
                  for s, motivo in ordenadas[:10]],
        "extra": _mostrando(min(10, len(ordenadas)), len(ordenadas)),
        "sugerencias": ["¿Qué recreadores están libres hoy?", "¿Qué actividades hay hoy?"],
    }


def _top_empresas(db: Session, user: User, pregunta: str) -> Dict[str, Any]:
    bloqueo = _niega_consulta_global(user)
    if bloqueo:
        return bloqueo
    desde, hasta, etiqueta = _detectar_fecha(pregunta)
    filas = (
        db.query(Solicitud.empresa, func.count(Solicitud.id))
        .filter(Solicitud.fecha_evento >= desde.isoformat(),
                Solicitud.fecha_evento <= hasta.isoformat(),
                Solicitud.estado.in_(["programado", "finalizado"]))
        .group_by(Solicitud.empresa)
        .order_by(func.count(Solicitud.id).desc())
        .limit(8)
        .all()
    )
    if not filas:
        return {"respuesta": f"No hay actividades registradas {etiqueta}.", "tipo": "texto",
                "sugerencias": ["¿Qué actividades hay hoy?"]}
    items = [{"titulo": nombre, "subtitulo": f"{n} actividades", "meta": "Más actividad" if i == 0 else "",
              "tipo": "grupo"}
             for i, (nombre, n) in enumerate(filas)]
    return {
        "respuesta": (f"{etiqueta.capitalize()} la empresa con más actividades es "
                      f"**{filas[0][0]}** con {filas[0][1]}."),
        "tipo": "personas", "items": items,
        "sugerencias": ["¿Qué actividades hay hoy?", "¿Cuántas solicitudes hay programadas?"],
    }


def _recreadores_activos(db: Session, user: User) -> Dict[str, Any]:
    bloqueo = _niega_consulta_global(user)
    if bloqueo:
        return bloqueo
    activos = db.query(func.count(User.id)).filter(User.is_recreador == True,  # noqa: E712
                                                   User.is_active == True).scalar() or 0  # noqa: E712
    inactivos = db.query(func.count(User.id)).filter(User.is_recreador == True,  # noqa: E712
                                                     User.is_active == False).scalar() or 0  # noqa: E712
    return {"respuesta": (f"Hay **{activos} recreadores activos**"
                          + (f" y {inactivos} inactivos." if inactivos else ".")),
            "tipo": "conteos",
            "conteos": [{"etiqueta": "Activos", "valor": activos},
                        {"etiqueta": "Inactivos", "valor": inactivos}],
            "sugerencias": ["¿Qué recreadores están libres hoy?", "¿Quién tiene menos carga hoy?"]}


def _solicitud_por_id(db: Session, user: User, solicitud_id: int) -> Dict[str, Any]:
    s = _q(db, user).filter(Solicitud.id == solicitud_id).first()
    if not s:
        return {
            "respuesta": (f"No encuentro la solicitud #{solicitud_id} dentro de tu alcance. "
                          "Puede que no exista o que no tengas permiso para verla."),
            "tipo": "texto",
            "sugerencias": ["¿Cuántas solicitudes tengo?", "¿Qué actividades hay hoy?"],
        }
    quienes = _nombres_asignados(db, s)
    extra = f" Van: {', '.join(quienes)}." if quienes else ""
    motivo = None
    if _es_admin_recreacion(user) and s.alerta_sin_recreador:
        motivo = s.alerta_sin_recreador_motivo
    return {
        "respuesta": (f"Solicitud **#{s.id}** · {s.empresa} · {s.fecha_evento} · "
                      f"{s.estado}.{extra}"),
        "tipo": "actividades",
        "items": [_tarjeta_actividad(s, con_fecha=True, motivo_alerta=motivo)],
        "sugerencias": [f"¿Quién va el {s.fecha_evento}?", "¿Qué actividades hay hoy?"],
    }


# ── enrutador de intenciones (con memoria de la conversación) ───────────────
def _acciones_para(tipo: str) -> List[Dict[str, str]]:
    if tipo == "cotizaciones":
        return [{"tab": "cotizaciones", "etiqueta": "Ir a Cotizaciones"}]
    if tipo in ("actividades", "personas"):
        return [{"tab": "calendario", "etiqueta": "Ver calendario"}]
    return []


def _fecha_ctx(contexto: Dict[str, Any]) -> Tuple[Optional[date], Optional[date], Optional[str]]:
    inicio = _parse_iso(str(contexto.get("fecha_inicio") or contexto.get("fecha") or "")[:10])
    fin = _parse_iso(str(contexto.get("fecha_fin") or contexto.get("fecha") or "")[:10]) or inicio
    etiqueta = contexto.get("fecha_etiqueta")
    return inicio, fin, etiqueta


def _cerrar(respuesta: Dict[str, Any], contexto: Dict[str, Any],
            tema: Optional[str] = None, recreador: Optional[User] = None,
            empresa: Optional[str] = None, fecha: Optional[date] = None,
            etiqueta_fecha: Optional[str] = None,
            fecha_inicio: Optional[date] = None,
            fecha_fin: Optional[date] = None,
            estado: Optional[str] = None,
            ciudad: Optional[str] = None,
            concepto: Optional[str] = None,
            solicitud_id: Optional[int] = None) -> Dict[str, Any]:
    """Completa la respuesta con el contexto que se recordará en el próximo turno."""
    ctx = dict(contexto or {})
    if tema:
        ctx["tema"] = tema
    if recreador:
        ctx["recreador_id"] = recreador.id
        ctx["recreador_nombre"] = _nombre(recreador)
    if empresa:
        ctx["empresa"] = empresa
    inicio = fecha_inicio or fecha
    fin = fecha_fin or fecha or fecha_inicio
    if inicio:
        ctx["fecha"] = inicio.isoformat()
        ctx["fecha_inicio"] = inicio.isoformat()
        ctx["fecha_fin"] = (fin or inicio).isoformat()
        ctx["fecha_etiqueta"] = etiqueta_fecha or _etiqueta_fecha(inicio)
    if estado:
        ctx["estado"] = estado
    if ciudad:
        ctx["ciudad"] = ciudad
    if concepto:
        ctx["concepto"] = concepto
    if solicitud_id:
        ctx["solicitud_id"] = solicitud_id
    respuesta["contexto_conversacion"] = ctx
    respuesta["acciones"] = _acciones_para(respuesta.get("tipo", "texto"))
    return respuesta


def _pide_alertas(t: str) -> bool:
    return any(p in t for p in (
        "sin asignar", "sin recreador", "sin nadie", "falta asignar",
        "alerta urgente", "alertas urgentes", "alertas", "faltan recreador",
        "faltan recreadores", "donde faltan", "recreadores faltantes",
        "actividades estan sin recreador", "que actividades estan sin",
    ))


def responder(db: Session, user: User, pregunta: str,
               contexto: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Resuelve la pregunta teniendo en cuenta lo hablado antes.

    `contexto` es el que devolvió la respuesta anterior (recreador, fecha y tema).
    Así funcionan los seguimientos del tipo "¿y mañana?" o "¿y cuántas horas?".
    """
    from app.services.asistente_consulta import limpiar_cache_vocabulario
    limpiar_cache_vocabulario()

    contexto = dict(contexto or {})
    t = _norm(pregunta)
    if not t:
        return _cerrar(_ayuda(user), {})

    # ── charla corta ──
    if re.search(r"\b(gracias|mil gracias|muchas gracias|te agradezco)\b", t):
        return _cerrar({
            "respuesta": f"¡Con gusto, {_nombre(user).split(' ')[0]}! Tommy queda pendiente de lo que necesites.",
            "tipo": "texto",
            "sugerencias": ["¿Qué actividades hay hoy?", "¿Quién tiene menos carga hoy?"],
        }, contexto)
    if any(p in t for p in ("quien eres", "que eres", "como te llamas", "eres un robot",
                            "eres humano", "eres una ia")):
        return _cerrar({
            "respuesta": ("Soy **Tommy**, el asistente interno de Comfenalco Tolima. Consulto la "
                          "base del sistema (agenda de recreadores, solicitudes, horas y "
                          "cotizaciones) y te respondo al instante, con filtros por fecha, "
                          "ciudad, empresa, tema o estado. No soy un modelo de lenguaje: trabajo "
                          "con reglas y datos reales, así que si algo no lo entiendo te lo digo."),
            "tipo": "texto",
            "sugerencias": ["¿Qué puedes hacer?", "¿Qué actividades hay hoy?"],
        }, contexto)
    if any(p in t for p in ("adios", "hasta luego", "chao", "nos vemos")):
        return _cerrar({"respuesta": f"¡Hasta luego, {_nombre(user).split(' ')[0]}! "
                                     "Tommy queda pendiente de lo que necesites.",
                        "tipo": "texto", "sugerencias": ["¿Qué actividades hay hoy?"]}, contexto)

    pide_ayuda = any(p in t for p in ("que puedes hacer", "ayuda", "como funciona",
                                      "que sabes", "instrucciones", "opciones"))
    saludo = bool(re.search(r"\b(hola|buenas|buenos dias|buenas tardes|buenas noches|hey)\b", t))
    if pide_ayuda or (saludo and len(t.split()) <= 4):
        return _cerrar(_ayuda(user), {})

    sid = _id_solicitud_pregunta(pregunta)
    if sid:
        r = _solicitud_por_id(db, user, sid)
        return _cerrar(r, contexto, tema="solicitud", solicitud_id=sid)

    # ── contexto del turno anterior ──
    seg = _es_seguimiento(pregunta)
    menciona_fecha = _menciona_fecha(pregunta)
    tema_previo = contexto.get("tema")
    rec_previo = None
    if contexto.get("recreador_id"):
        rec_previo = db.query(User).filter(User.id == contexto["recreador_id"]).first()
    fecha_prev_ini, fecha_prev_fin, fecha_prev_etiq = _fecha_ctx(contexto)

    menciona_horas = "hora" in t
    menciona_cotiz = "cotiza" in t
    menciona_agenda = any(p in t for p in ("actividad", "actividades", "agenda", "que tiene",
                                           "que tengo", "que hace", "programad", "turno",
                                           "tareas", "horario", "eventos"))
    menciona_libre = "libre" in t or "disponible" in t
    menciona_quien_va = any(p in t for p in (
        "quien va", "quienes van", "quien esta", "quienes estan", "quien cubre",
        "quien trabaja", "quienes trabajan", "quien asiste", "asignado a", "encargado de",
        "van para", "quienes cubren"))
    menciona_alertas = _pide_alertas(t)
    menciona_horas_grupo = menciona_horas and any(p in t for p in (
        "cada recreador", "por recreador", "todos los recreadores", "los recreadores"))
    menciona_otro = (
        any(p in t for p in ("menos carga", "quien tiene menos", "mas libre", "menos actividades",
                             "mas descansado", "cuantos recreadores", "recreadores activos",
                             "que empresas", "empresas con mas", "top empresas",
                             "mas actividades tiene"))
        or "solicitud" in t
        or menciona_alertas
    )
    tema_explicito = ("cotizaciones" if menciona_cotiz else
                      "horas" if menciona_horas else
                      "alertas" if menciona_alertas else
                      "agenda" if (menciona_agenda or menciona_libre) else
                      "otro" if menciona_otro else None)

    pregunta_original = pregunta
    if seg and not menciona_fecha and tema_explicito is None and fecha_prev_ini:
        pregunta = f"{pregunta} {fecha_prev_ini.isoformat()}"
        if fecha_prev_fin and fecha_prev_fin != fecha_prev_ini:
            pregunta = f"{pregunta} {fecha_prev_fin.isoformat()}"

    desde, hasta, etiqueta = _detectar_fecha(pregunta)
    if not menciona_fecha and seg and fecha_prev_ini:
        desde, hasta = fecha_prev_ini, fecha_prev_fin or fecha_prev_ini
        etiqueta = fecha_prev_etiq or _etiqueta_fecha(desde)

    rec = _buscar_recreador(
        db, pregunta, excluir_id=user.id if user.is_recreador else None, user=user,
    )
    if rec_previo and not _es_admin_recreacion(user):
        visibles = {u.id for u in _candidatos_recreador(db, user)}
        if rec_previo.id not in visibles:
            rec_previo = None
    if not rec and seg and rec_previo:
        rec = rec_previo

    if tema_explicito and tema_explicito != "otro":
        tema = tema_explicito
    elif seg and menciona_fecha:
        tema = "agenda"
    elif seg:
        tema = tema_previo
    else:
        tema = None

    from app.services import asistente_consulta as motor
    heredar = (not menciona_fecha) and seg and fecha_prev_ini
    f = motor.extraer(
        db, user, pregunta,
        fecha_inicio=fecha_prev_ini if heredar else None,
        fecha_fin=fecha_prev_fin if heredar else None,
        etiqueta_fecha=fecha_prev_etiq if heredar else None,
    )
    concepto = f.concepto or f.empresa or f.tipo_servicio
    filtros_combinables = any([f.ciudad, f.tipo_servicio, f.categoria, f.estado, f.concepto,
                               f.empresa, f.rango, f.excluir_recreador_id, f.agrupar_por,
                               f.solicitud_id])

    # Intenciones explícitas primero (cotizaciones, horas, alertas).
    if tema == "cotizaciones" or menciona_cotiz:
        mencion = re.search(r"(?:de|para|cliente)\s+([a-z0-9 .&-]{3,40})", t)
        empresa = mencion.group(1).strip() if mencion else contexto.get("empresa")
        if empresa and empresa in ("esta semana", "este mes", "hoy", "manana"):
            empresa = None
        r = _cotizaciones(db, user, pregunta, empresa)
        return _cerrar(r, contexto, tema="cotizaciones", empresa=empresa,
                       fecha_inicio=desde if menciona_fecha else None,
                       fecha_fin=hasta if menciona_fecha else None,
                       etiqueta_fecha=etiqueta)

    if menciona_horas_grupo:
        r = _horas_por_recreador(db, user)
        return _cerrar(r, contexto, tema="horas", fecha_inicio=desde, fecha_fin=hasta,
                       etiqueta_fecha=etiqueta)

    if tema == "horas":
        objetivo = rec or (user if user.is_recreador else None)
        if objetivo:
            r = _horas_de_recreador(db, user, pregunta, objetivo)
            return _cerrar(r, contexto, tema="horas", recreador=objetivo,
                           fecha_inicio=desde, fecha_fin=hasta, etiqueta_fecha=etiqueta)
        if _alcance_admin(user):
            r = _horas_por_recreador(db, user)
            return _cerrar(r, contexto, tema="horas", fecha_inicio=desde, fecha_fin=hasta,
                           etiqueta_fecha=etiqueta)

    if menciona_alertas or tema == "alertas":
        r = _sin_asignar(db, user, pregunta_original)
        d_al, h_al, e_al = _detectar_fecha(pregunta_original, por_defecto_hoy=False)
        return _cerrar(r, contexto, tema="sin_asignar", fecha_inicio=d_al, fecha_fin=h_al,
                       etiqueta_fecha=e_al)

    if any(p in t for p in ("menos carga", "quien tiene menos", "mas libre", "menos actividades",
                            "mas descansado")):
        r = _menos_carga(db, user, pregunta)
        return _cerrar(r, contexto, tema="carga", fecha_inicio=desde, fecha_fin=hasta,
                       etiqueta_fecha=etiqueta)
    if any(p in t for p in ("cuantos recreadores", "recreadores activos")):
        return _cerrar(_recreadores_activos(db, user), contexto, tema="recreadores")
    if any(p in t for p in ("que empresas", "empresas con mas", "top empresas",
                            "mas actividades tiene")):
        r = _top_empresas(db, user, pregunta)
        return _cerrar(r, contexto, tema="empresas", fecha_inicio=desde, fecha_fin=hasta,
                       etiqueta_fecha=etiqueta)
    if menciona_libre:
        r = _disponibles(db, user, pregunta)
        return _cerrar(r, contexto, tema="disponibilidad", fecha_inicio=desde, fecha_fin=hasta,
                       etiqueta_fecha=etiqueta)

    if menciona_quien_va:
        d_q, h_q, e_q = desde, hasta, etiqueta
        if not menciona_fecha and not (seg and fecha_prev_ini):
            d_q, h_q, e_q = _detectar_fecha(pregunta)
        r = _quien_va(db, user, pregunta, concepto, f.ciudad, f.estado,
                      desde=d_q, hasta=h_q, etiqueta=e_q)
        return _cerrar(r, contexto, tema="quien_va", fecha_inicio=d_q, fecha_fin=h_q,
                       etiqueta_fecha=e_q, ciudad=f.ciudad, concepto=concepto, estado=f.estado)

    if f.agrupar_por or (filtros_combinables and not user.is_cotizador):
        if not f.fecha_explicita and menciona_agenda:
            hoy = _hoy()
            f.desde, f.hasta, f.etiqueta_fecha = hoy, hoy, "hoy"
            f.fecha_explicita = True
        r = _consulta_actividades(db, user, pregunta, f)
        return _cerrar(r, contexto, tema="consulta",
                       fecha_inicio=f.desde, fecha_fin=f.hasta, etiqueta_fecha=f.etiqueta_fecha,
                       empresa=f.empresa, recreador=(db.query(User).filter(User.id == f.recreador_id).first()
                                                     if f.recreador_id else None),
                       estado=f.estado, ciudad=f.ciudad, concepto=f.concepto)

    if not user.is_recreador and not user.is_cotizador:
        concepto_libre = _detectar_concepto(db, pregunta, user)
        if concepto_libre:
            r = _quien_va(db, user, pregunta, concepto_libre, desde=desde, hasta=hasta, etiqueta=etiqueta)
            return _cerrar(r, contexto, tema="concepto", fecha_inicio=desde, fecha_fin=hasta,
                           etiqueta_fecha=etiqueta, concepto=concepto_libre)

    empresa = _detectar_empresa(db, pregunta, user)
    if not empresa and seg and contexto.get("empresa"):
        empresa = contexto["empresa"]
        # no reutilizar una empresa que el usuario actual no puede ver
        if empresa and not _detectar_empresa(db, empresa, user) and not _q(db, user).filter(
                Solicitud.empresa.ilike(f"%{empresa}%")).first():
            empresa = None
    if empresa and not user.is_cotizador and not user.is_recreador:
        r = _empresa(db, user, pregunta, empresa)
        return _cerrar(r, contexto, tema="empresa", empresa=empresa,
                       fecha_inicio=desde if menciona_fecha else None,
                       fecha_fin=hasta if menciona_fecha else None,
                       etiqueta_fecha=etiqueta)

    if "solicitud" in t and any(p in t for p in ("cuantas", "cuántas", "total", "hay",
                                                 "pendientes", "corregir", "programad",
                                                 "finalizad", "resumen", "cancelad",
                                                 "eliminad", "validacion", "cuales", "mis")):
        r = _solicitudes_resumen(db, user, pregunta)
        return _cerrar(r, contexto, tema="solicitudes")

    if tema == "agenda":
        propio = any(p in t for p in ("mi agenda", "mis actividades", "que tengo", "mi turno",
                                      "mis tareas", "tengo hoy", "tengo manana", "mi horario"))
        if propio and user.is_recreador:
            r = _mis_actividades(db, user, pregunta)
            return _cerrar(r, contexto, tema="agenda", recreador=user,
                           fecha_inicio=desde, fecha_fin=hasta, etiqueta_fecha=etiqueta)
        if propio and _alcance_admin(user):
            r = _actividades_globales(db, user, pregunta)
            return _cerrar(r, contexto, tema="agenda", fecha_inicio=desde, fecha_fin=hasta,
                           etiqueta_fecha=etiqueta)
        if rec:
            r = _actividades_de_recreador(db, user, pregunta, rec)
            return _cerrar(r, contexto, tema="actividades", recreador=rec,
                           fecha_inicio=desde, fecha_fin=hasta, etiqueta_fecha=etiqueta)
        if not seg:
            candidatos = _recreadores_ambiguos(db, pregunta, user)
            if len(candidatos) > 1 and _alcance_admin(user):
                return _cerrar({
                    "respuesta": ("Con ese nombre puedo referirme a varios recreadores: "
                                  + ", ".join(_nombre(c) for c in candidatos[:6])
                                  + ". ¿Cuál de ellos?"),
                    "tipo": "texto",
                    "sugerencias": [f"¿Qué actividades tiene {_nombre(c)} hoy?" for c in candidatos[:3]],
                }, contexto)
        if _alcance_admin(user):
            r = _actividades_globales(db, user, pregunta)
            return _cerrar(r, contexto, tema="agenda", fecha_inicio=desde, fecha_fin=hasta,
                           etiqueta_fecha=etiqueta)
        if user.is_recreador:
            r = _mis_actividades(db, user, pregunta)
            return _cerrar(r, contexto, tema="agenda", recreador=user,
                           fecha_inicio=desde, fecha_fin=hasta, etiqueta_fecha=etiqueta)
        # Otros roles: agenda recortada a su alcance, sin datos globales de recreadores.
        r = _actividades_globales(db, user, pregunta)
        return _cerrar(r, contexto, tema="agenda", fecha_inicio=desde, fecha_fin=hasta,
                       etiqueta_fecha=etiqueta)

    if any(p in t for p in ("cuantas solicitudes", "solicitudes hay", "pendientes", "por corregir",
                            "programadas", "finalizadas", "resumen", "totales", "cancelad",
                            "eliminad", "validacion comercial")):
        r = _solicitudes_resumen(db, user, pregunta)
        return _cerrar(r, contexto, tema="solicitudes")

    if (user.is_promotor or user.is_cotizador or user.is_gestor or user.is_jefe_mercadeo
            or getattr(user, "is_solicitante_area", False)) and not _alcance_admin(user):
        if user.is_cotizador or puede_operar_cotizaciones_internas(user):
            return _cerrar({
                "respuesta": ("Tu rol es de cotizaciones, así que puedo ayudarte con el catálogo "
                              "de proveedores y las cotizaciones."),
                "tipo": "texto",
                "sugerencias": ["¿Cuánto llevamos cotizado?", "Muéstrame la última cotización"],
            }, contexto)
        return _cerrar({
            "respuesta": ("Puedo consultar tus solicitudes y tus cotizaciones. Las agendas de "
                          "recreadores las ve administración."),
            "tipo": "texto",
            "sugerencias": ["¿Cuántas solicitudes tengo?", "¿Cuánto llevamos cotizado?"],
        }, contexto)

    if not user.is_cotizador:
        intento = _consulta_actividades(db, user, pregunta, f)
        if intento.get("items"):
            intento["respuesta"] = ("No estoy seguro de haber entendido del todo, pero esto es lo "
                                    "que coincide con tu pregunta: " + intento["respuesta"])
            return _cerrar(intento, contexto, tema="busqueda",
                           fecha_inicio=f.desde, fecha_fin=f.hasta, etiqueta_fecha=f.etiqueta_fecha)
    base = _ayuda(user)
    base["respuesta"] = ("No estoy seguro de haber entendido. Puedo consultar la agenda de los "
                         "recreadores, las solicitudes y las cotizaciones (con filtros por fecha, "
                         "ciudad, empresa, tema o estado). Prueba con:")
    return _cerrar(base, contexto)
