"""Dashboard de Inicio personalizado por rol.

Todas las métricas se calculan con agregaciones SQL recortadas al alcance
del usuario autenticado. Las listas se limitan (agenda, bandeja, rankings)
para no cargar miles de solicitudes en memoria.
"""
from __future__ import annotations

from calendar import monthrange
from datetime import date, datetime, timedelta
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

from sqlalchemy import and_, case, func, or_
from sqlalchemy.orm import Session, noload

from app.core.estados import (
    ESTADO_DEVUELTA_RECREACION,
    ESTADO_ELIMINADO,
    ESTADO_FINALIZADO,
    ESTADO_PENDIENTE,
    ESTADO_POR_CORREGIR,
    ESTADO_PROGRAMADO,
    ESTADO_VALIDACION,
    ESTADOS_AGENDA_RECREADOR,
    ESTADOS_OCULTOS_RECREACION,
)
from app.core.jornada import ahora_bogota
from app.core.roles import (
    es_gestor_comercial,
    es_jefe_mercadeo,
    es_promotor_comercial,
    es_solicitante_area,
)
from app.models.cotizacion_evento import CotizacionEvento
from app.models.solicitud import Solicitud, solicitud_recreadores
from app.models.user import User
from app.services.comercial_service import aplicar_alcance_comercial, ids_promotores_de_gestor
from app.services.cotizacion_evento_service import _scope as scope_cotizaciones_base
from app.services.solicitud_service import excluir_administrativas

LIMITE_AGENDA = 6
LIMITE_TIMELINE = 12
LIMITE_BANDEJA = 6
LIMITE_COTIZACIONES = 6
LIMITE_RANKING = 5
PERIODOS = ("today", "week", "month")
ESTADOS_POR_CORREGIR = (ESTADO_POR_CORREGIR, ESTADO_DEVUELTA_RECREACION)
ESTADOS_COTIZACION_ABIERTA = ("por_cotizar", "cotizando", "en_vobo", "por_corregir")
ESTADOS_COTIZACION_NEGOCIO = ("cotizando", "en_vobo", "por_corregir")

ETIQUETA_ESTADO = {
    ESTADO_PENDIENTE: "Pendiente",
    ESTADO_PROGRAMADO: "Programada",
    ESTADO_POR_CORREGIR: "Por Corregir",
    ESTADO_DEVUELTA_RECREACION: "Por Corregir",
    ESTADO_FINALIZADO: "Finalizada",
    ESTADO_VALIDACION: "En validación comercial",
    "por_cotizar": "Por cotizar",
    "cotizando": "Cotizando",
    "en_vobo": "En visto bueno",
    "por_corregir": "Por corregir",
    "aprobada": "Aprobada",
}

DIAS_ES = (
    "lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo",
)
MESES_ES = (
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
)


def detectar_perfil(user: User) -> str:
    """Precedencia limpia: admin gana sobre el resto; gestor antes que promotor."""
    if user.is_super_admin or user.is_admin:
        return "admin_recreacion"
    if es_jefe_mercadeo(user):
        return "jefe_mercadeo"
    if es_gestor_comercial(user):
        return "gestor"
    if es_promotor_comercial(user):
        return "promotor"
    if user.is_recreador:
        return "recreador"
    if user.is_cotizador:
        return "cotizador"
    if es_solicitante_area(user):
        return "solicitante_area"
    return "usuario"


def _ymd(d: date) -> str:
    return d.isoformat()


def _rangos(ahora: Optional[datetime] = None) -> Dict[str, Any]:
    ahora = ahora_bogota(ahora)
    hoy = ahora.date()
    manana = hoy + timedelta(days=1)
    lunes = hoy - timedelta(days=hoy.weekday())
    domingo = lunes + timedelta(days=6)
    mes_desde = date(hoy.year, hoy.month, 1)
    mes_hasta = date(hoy.year, hoy.month, monthrange(hoy.year, hoy.month)[1])
    return {
        "ahora": ahora,
        "hoy": hoy,
        "manana": manana,
        "hoy_s": _ymd(hoy),
        "manana_s": _ymd(manana),
        "semana_desde": _ymd(lunes),
        "semana_hasta": _ymd(domingo),
        "mes_desde": _ymd(mes_desde),
        "mes_hasta": _ymd(mes_hasta),
        "mes_clave": f"{hoy.year:04d}-{hoy.month:02d}",
    }


def fecha_legible(valor: Optional[str]) -> str:
    if not valor:
        return ""
    try:
        d = date.fromisoformat(str(valor)[:10])
    except ValueError:
        return str(valor)
    return f"{DIAS_ES[d.weekday()]} {d.day} de {MESES_ES[d.month - 1]} de {d.year}"


def fecha_hoy_legible(hoy: date) -> str:
    return f"{DIAS_ES[hoy.weekday()].capitalize()} {hoy.day} de {MESES_ES[hoy.month - 1]} de {hoy.year}"


def fecha_editorial(hoy: date) -> str:
    return (
        f"{DIAS_ES[hoy.weekday()].upper()} {hoy.day} DE "
        f"{MESES_ES[hoy.month - 1].upper()} · {hoy.year}"
    )


def _periodo_rango(rangos: Dict[str, Any], period: str) -> Tuple[str, str]:
    if period == "week":
        return rangos["semana_desde"], rangos["semana_hasta"]
    if period == "month":
        return rangos["mes_desde"], rangos["mes_hasta"]
    return rangos["hoy_s"], rangos["hoy_s"]


def _minutos(hora: Optional[str]) -> Optional[int]:
    if not hora or ":" not in str(hora):
        return None
    try:
        hh, mm = str(hora).split(":")[:2]
        return int(hh) * 60 + int(mm)
    except ValueError:
        return None


def _agregable(query):
    return query.order_by(None).enable_eagerloads(False)


def _conteo(query) -> int:
    return int(_agregable(query).with_entities(func.count(Solicitud.id)).scalar() or 0)


def _conteo_cot(query) -> int:
    return int(query.order_by(None).enable_eagerloads(False).with_entities(func.count(CotizacionEvento.id)).scalar() or 0)


def scope_cotizaciones(db: Session, user: User):
    """Jefe de Mercadeo ve el consolidado comercial; el resto respeta el módulo."""
    if es_jefe_mercadeo(user) or user.is_admin or user.is_super_admin:
        return db.query(CotizacionEvento)
    return scope_cotizaciones_base(db, user)


def _query_solicitudes(db: Session, user: User, perfil: str):
    query = db.query(Solicitud).filter(Solicitud.estado != ESTADO_ELIMINADO)
    query = excluir_administrativas(query, False)
    if perfil == "admin_recreacion":
        return query.filter(~Solicitud.estado.in_(list(ESTADOS_OCULTOS_RECREACION)))
    if perfil in ("jefe_mercadeo", "gestor", "promotor"):
        return aplicar_alcance_comercial(query, db, user)
    if perfil == "recreador":
        return query.filter(
            or_(
                Solicitud.recreador_id == user.id,
                Solicitud.recreadores.any(User.id == user.id),
            ),
            Solicitud.estado.in_(list(ESTADOS_AGENDA_RECREADOR)),
        )
    return query.filter(Solicitud.user_id == user.id)


def _asignados_por_ids(db: Session, ids: Sequence[int]) -> Dict[int, int]:
    if not ids:
        return {}
    conteos: Dict[int, set] = {i: set() for i in ids}
    filas_m2m = (
        db.query(solicitud_recreadores.c.solicitud_id, solicitud_recreadores.c.recreador_id)
        .filter(solicitud_recreadores.c.solicitud_id.in_(list(ids)))
        .all()
    )
    for sid, rid in filas_m2m:
        if rid is not None:
            conteos.setdefault(sid, set()).add(rid)
    primarios = (
        db.query(Solicitud.id, Solicitud.recreador_id)
        .filter(Solicitud.id.in_(list(ids)), Solicitud.recreador_id.isnot(None))
        .all()
    )
    for sid, rid in primarios:
        conteos.setdefault(sid, set()).add(rid)
    return {sid: len(rids) for sid, rids in conteos.items()}


def _nombres_recreadores(db: Session, solicitud_ids: Sequence[int]) -> Dict[int, List[Dict[str, Any]]]:
    if not solicitud_ids:
        return {}
    pares = (
        db.query(
            solicitud_recreadores.c.solicitud_id,
            User.id,
            User.full_name,
            User.username,
        )
        .join(User, User.id == solicitud_recreadores.c.recreador_id)
        .filter(solicitud_recreadores.c.solicitud_id.in_(list(solicitud_ids)))
        .all()
    )
    out: Dict[int, List[Dict[str, Any]]] = {i: [] for i in solicitud_ids}
    vistos: Dict[int, set] = {i: set() for i in solicitud_ids}
    for sid, uid, nombre, username in pares:
        if uid in vistos.setdefault(sid, set()):
            continue
        vistos[sid].add(uid)
        out.setdefault(sid, []).append({
            "id": uid,
            "nombre": nombre or username,
            "username": username,
        })
    primarios = (
        db.query(Solicitud.id, User.id, User.full_name, User.username)
        .join(User, User.id == Solicitud.recreador_id)
        .filter(Solicitud.id.in_(list(solicitud_ids)), Solicitud.recreador_id.isnot(None))
        .all()
    )
    for sid, uid, nombre, username in primarios:
        if uid in vistos.setdefault(sid, set()):
            continue
        vistos[sid].add(uid)
        out.setdefault(sid, []).append({
            "id": uid,
            "nombre": nombre or username,
            "username": username,
        })
    return out


def _serial_solicitud(
    sol: Solicitud,
    asignados: int,
    recreadores: Optional[List[Dict[str, Any]]] = None,
    hoy_s: str = "",
    manana_s: str = "",
) -> Dict[str, Any]:
    requeridos = int(sol.cantidad_recreadores or 0)
    chip = None
    if sol.fecha_evento == hoy_s:
        chip = "HOY"
    elif sol.fecha_evento == manana_s:
        chip = "MAÑANA"
    return {
        "id": sol.id,
        "empresa": sol.empresa,
        "tipo_servicio": sol.tipo_servicio,
        "fecha_evento": sol.fecha_evento,
        "fecha_legible": fecha_legible(sol.fecha_evento),
        "hora_inicio": sol.hora_inicio,
        "hora_fin": sol.hora_fin,
        "hora_inicio_recreador": sol.hora_inicio_recreador,
        "hora_fin_recreador": sol.hora_fin_recreador,
        "ciudad": sol.ciudad,
        "direccion": sol.direccion,
        "lugar": sol.direccion,
        "latitud": sol.latitud,
        "longitud": sol.longitud,
        "estado": sol.estado,
        "estado_label": ETIQUETA_ESTADO.get(sol.estado, sol.estado),
        "cantidad_recreadores": requeridos,
        "asignados": asignados,
        "cobertura_completa": requeridos <= 0 or asignados >= requeridos,
        "chip": chip,
        "recreadores": recreadores or [],
        "user_id": sol.user_id,
    }


def _cargar_agenda(
    db: Session,
    query,
    rangos: Dict[str, Any],
    *,
    desde: Optional[str] = None,
    hasta: Optional[str] = None,
    estados: Optional[Iterable[str]] = None,
    limite: int = LIMITE_AGENDA,
    incluir_companeros: bool = False,
    user_id: Optional[int] = None,
) -> List[Dict[str, Any]]:
    q = query.options(
        noload(Solicitud.recreadores),
        noload(Solicitud.horas_extra_clasificadas),
        noload(Solicitud.eventos),
        noload(Solicitud.reprogramaciones),
    )
    if desde:
        q = q.filter(Solicitud.fecha_evento >= desde)
    if hasta:
        q = q.filter(Solicitud.fecha_evento <= hasta)
    if estados:
        q = q.filter(Solicitud.estado.in_(list(estados)))
    filas = (
        q.order_by(Solicitud.fecha_evento.asc(), Solicitud.hora_inicio.asc(), Solicitud.id.asc())
        .limit(limite)
        .all()
    )
    ids = [s.id for s in filas]
    asignados = _asignados_por_ids(db, ids)
    companeros = _nombres_recreadores(db, ids) if incluir_companeros else {}
    items = []
    for sol in filas:
        recs = companeros.get(sol.id, [])
        if user_id is not None:
            recs = [r for r in recs if r["id"] != user_id]
        items.append(
            _serial_solicitud(
                sol,
                asignados.get(sol.id, 0),
                recs if incluir_companeros else [],
                rangos["hoy_s"],
                rangos["manana_s"],
            )
        )
    return items


def _kpi(id_: str, label: str, value: int, tone: str, destino: Dict[str, Any], **extra) -> Dict[str, Any]:
    data = {
        "id": id_,
        "label": label,
        "value": int(value or 0),
        "tone": tone,
        "destino": destino,
        "badge": bool(extra.get("badge")),
        "subtitulo": extra.get("subtitulo"),
        "label_corto": extra.get("label_corto") or label,
    }
    return data


def _alerta(id_: str, titulo: str, detalle: str, tono: str, destino: Dict[str, Any], items=None) -> Dict[str, Any]:
    return {
        "id": id_,
        "titulo": titulo,
        "detalle": detalle,
        "tono": tono,
        "destino": destino,
        "items": items or [],
    }


def _accion(id_: str, label: str, destino: Dict[str, Any]) -> Dict[str, Any]:
    return {"id": id_, "label": label, "destino": destino}


def _usuario_payload(user: User, perfil: str) -> Dict[str, Any]:
    nombre = (user.full_name or user.username or "").strip()
    corto = nombre.split(" ")[0] if nombre else user.username
    labels = {
        "admin_recreacion": "Super Admin / Jefe / Secretaria de Recreación",
        "jefe_mercadeo": "Jefe de Mercadeo",
        "promotor": "Promotor Comercial",
        "recreador": "Recreador",
        "cotizador": "Persona de Cotizaciones",
        "gestor": "Gestor Comercial",
        "usuario": user.cargo or "Usuario",
    }
    subtitulos = {
        "admin_recreacion": "Aprueba, programa y asigna recreadores a cada actividad.",
        "jefe_mercadeo": "Visión comercial del día: agenda, promotores y cotizaciones en curso.",
        "promotor": "Tus solicitudes, correcciones pendientes y próximos eventos de tus empresas.",
        "recreador": "Tu próxima actividad, compañeros asignados y agenda de la semana.",
        "cotizador": "Bandeja de cotizaciones Eventos y Turismo, con prioridad por antigüedad.",
        "gestor": "Pulso de tu equipo: validaciones, correcciones y próximas actividades.",
        "usuario": "Resumen de tus solicitudes.",
    }
    return {
        "id": user.id,
        "nombre": nombre,
        "nombre_corto": corto,
        "cargo": user.cargo or labels.get(perfil),
        "perfil": perfil,
        "perfil_label": labels.get(perfil, perfil),
        "subtitulo": subtitulos.get(perfil, ""),
    }


def _top_campo(query, columna, limite: int) -> List[Dict[str, Any]]:
    filas = (
        _agregable(query)
        .with_entities(columna, func.count(Solicitud.id))
        .group_by(columna)
        .order_by(func.count(Solicitud.id).desc())
        .limit(limite)
        .all()
    )
    return [{"nombre": nombre or "Sin dato", "cantidad": int(n)} for nombre, n in filas if nombre]


def _top_promotores(db: Session, query, limite: int) -> List[Dict[str, Any]]:
    filas = (
        _agregable(query)
        .with_entities(Solicitud.user_id, func.count(Solicitud.id))
        .group_by(Solicitud.user_id)
        .order_by(func.count(Solicitud.id).desc())
        .limit(limite)
        .all()
    )
    ids = [uid for uid, _ in filas if uid]
    users = {
        u.id: u
        for u in db.query(User).filter(User.id.in_(ids)).all()
    } if ids else {}
    out = []
    for uid, n in filas:
        u = users.get(uid)
        if not u:
            continue
        out.append({
            "id": uid,
            "nombre": u.full_name or u.username,
            "cantidad": int(n),
        })
    return out


def _serial_cotizacion(cot: CotizacionEvento, ahora: datetime) -> Dict[str, Any]:
    creado = cot.fecha_solicitud or cot.created_at
    dias = 0
    horas = 0
    if creado is not None:
        if creado.tzinfo is None:
            creado_cmp = creado.replace(tzinfo=ahora.tzinfo)
        else:
            creado_cmp = creado.astimezone(ahora.tzinfo)
        delta = ahora - creado_cmp
        horas = max(0, int(delta.total_seconds() // 3600))
        dias = max(0, delta.days)
    linea = "Turismo" if cot.linea == "turismo" else "Eventos"
    return {
        "id": cot.id,
        "radicado": cot.radicado,
        "empresa": cot.empresa,
        "linea": cot.linea,
        "linea_label": linea,
        "fecha_tentativa": cot.fecha_tentativa,
        "pax": cot.pax,
        "estado": cot.estado,
        "estado_label": ETIQUETA_ESTADO.get(cot.estado, cot.estado),
        "dias_desde_radicacion": dias,
        "horas_desde_radicacion": horas,
        "urgente": horas >= 48 and cot.estado in ESTADOS_COTIZACION_ABIERTA,
    }


def _cotizaciones_abiertas(db: Session, user: User, ahora: datetime, limite: int) -> List[Dict[str, Any]]:
    filas = (
        scope_cotizaciones(db, user)
        .options(noload(CotizacionEvento.items), noload(CotizacionEvento.historial))
        .filter(CotizacionEvento.estado.in_(list(ESTADOS_COTIZACION_ABIERTA)))
        .order_by(
            case((CotizacionEvento.estado == "por_cotizar", 0), else_=1),
            CotizacionEvento.fecha_solicitud.asc(),
            CotizacionEvento.id.asc(),
        )
        .limit(limite)
        .all()
    )
    return [_serial_cotizacion(c, ahora) for c in filas]


def _cobertura_incompleta_hoy_manana(db: Session, query, rangos: Dict[str, Any]) -> Tuple[int, List[Dict[str, Any]]]:
    filas = (
        query.options(
            noload(Solicitud.recreadores),
            noload(Solicitud.horas_extra_clasificadas),
            noload(Solicitud.eventos),
            noload(Solicitud.reprogramaciones),
        )
        .filter(
            Solicitud.estado == ESTADO_PROGRAMADO,
            Solicitud.fecha_evento.in_([rangos["hoy_s"], rangos["manana_s"]]),
        )
        .order_by(Solicitud.fecha_evento.asc(), Solicitud.hora_inicio.asc())
        .limit(40)
        .all()
    )
    asignados = _asignados_por_ids(db, [s.id for s in filas])
    incompletas = []
    for sol in filas:
        n = asignados.get(sol.id, 0)
        req = int(sol.cantidad_recreadores or 0)
        if n <= 0 or (req > 0 and n < req):
            incompletas.append(_serial_solicitud(sol, n, [], rangos["hoy_s"], rangos["manana_s"]))
    return len(incompletas), incompletas[:LIMITE_AGENDA]


def _pulso_mes(query, rangos: Dict[str, Any]) -> Dict[str, Any]:
    del_mes = query.filter(
        Solicitud.fecha_evento >= rangos["mes_desde"],
        Solicitud.fecha_evento <= rangos["mes_hasta"],
    )
    total = _conteo(del_mes)
    finalizadas = _conteo(del_mes.filter(Solicitud.estado == ESTADO_FINALIZADO))
    programadas = _conteo(del_mes.filter(Solicitud.estado == ESTADO_PROGRAMADO))
    tasa_fin = round((finalizadas / total) * 100, 1) if total else 0.0
    tasa_prog = round((programadas / total) * 100, 1) if total else 0.0
    return {
        "total_eventos": total,
        "finalizadas": finalizadas,
        "programadas": programadas,
        "tasa_finalizacion": tasa_fin,
        "tasa_programacion": tasa_prog,
        "top_servicios": _top_campo(del_mes, Solicitud.tipo_servicio, 3),
        "top_ciudades": _top_campo(del_mes, Solicitud.ciudad, 3),
    }


def _payload_base(user: User, perfil: str, rangos: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "rol": perfil,
        "hoy": rangos["hoy_s"],
        "manana": rangos["manana_s"],
        "semana_desde": rangos["semana_desde"],
        "semana_hasta": rangos["semana_hasta"],
        "mes_desde": rangos["mes_desde"],
        "mes_hasta": rangos["mes_hasta"],
        "fecha_legible": fecha_hoy_legible(rangos["hoy"]),
        "fecha_editorial": fecha_editorial(rangos["hoy"]),
        "zona_horaria": "America/Bogota",
        "period": rangos.get("period", "today"),
        "usuario": _usuario_payload(user, perfil),
        "kpis": [],
        "alertas": [],
        "agenda": [],
        "agenda_hoy": [],
        "next_event": None,
        "pulso": None,
        "rankings": None,
        "cotizaciones": None,
        "acciones": [],
    }


def _home_admin(db: Session, user: User, query, rangos: Dict[str, Any]) -> Dict[str, Any]:
    data = _payload_base(user, "admin_recreacion", rangos)
    pendientes = _conteo(query.filter(Solicitud.estado == ESTADO_PENDIENTE))
    programadas = _conteo(query.filter(Solicitud.estado == ESTADO_PROGRAMADO))
    por_corregir = _conteo(query.filter(Solicitud.estado == ESTADO_POR_CORREGIR))
    finalizadas_mes = _conteo(query.filter(
        Solicitud.estado == ESTADO_FINALIZADO,
        Solicitud.fecha_evento >= rangos["mes_desde"],
        Solicitud.fecha_evento <= rangos["mes_hasta"],
    ))
    finalizadas_total = _conteo(query.filter(Solicitud.estado == ESTADO_FINALIZADO))
    data["kpis"] = [
        _kpi("pendientes", "Pendientes por aprobar", pendientes, "amber",
             {"tab": "lista", "estado": ESTADO_PENDIENTE}),
        _kpi("programadas", "Programadas", programadas, "blue",
             {"tab": "lista", "estado": ESTADO_PROGRAMADO}),
        _kpi("por_corregir", "Por Corregir", por_corregir, "rose",
             {"tab": "lista", "estado": ESTADO_POR_CORREGIR},
             badge=por_corregir > 0),
        _kpi("finalizadas_mes", "Finalizadas del mes", finalizadas_mes, "green",
             {"tab": "lista", "estado": ESTADO_FINALIZADO},
             subtitulo=f"{finalizadas_total} en total", label_corto="Finalizadas"),
    ]

    n_incompletas, incompletas = _cobertura_incompleta_hoy_manana(db, query, rangos)
    if n_incompletas:
        data["alertas"].append(_alerta(
            "cobertura",
            "Actividades de hoy o mañana sin cupo completo",
            f"{n_incompletas} actividad{'es' if n_incompletas != 1 else ''} sin recreadores suficientes.",
            "amber",
            {"tab": "calendario"},
            incompletas,
        ))
    if por_corregir:
        correcciones = _cargar_agenda(
            db, query, rangos, estados=[ESTADO_POR_CORREGIR], limite=4,
        )
        data["alertas"].append(_alerta(
            "por_corregir",
            "Solicitudes Por Corregir",
            f"{por_corregir} solicitud{'es' if por_corregir != 1 else ''} esperan corrección.",
            "rose",
            {"tab": "lista", "estado": ESTADO_POR_CORREGIR},
            correcciones,
        ))
    espera = (
        query.options(
            noload(Solicitud.recreadores),
            noload(Solicitud.horas_extra_clasificadas),
            noload(Solicitud.eventos),
            noload(Solicitud.reprogramaciones),
        )
        .filter(Solicitud.estado == ESTADO_PENDIENTE)
        .order_by(Solicitud.created_at.asc(), Solicitud.id.asc())
        .limit(4)
        .all()
    )
    if espera:
        asignados = _asignados_por_ids(db, [s.id for s in espera])
        items = [
            _serial_solicitud(s, asignados.get(s.id, 0), [], rangos["hoy_s"], rangos["manana_s"])
            for s in espera
        ]
        data["alertas"].append(_alerta(
            "espera",
            "Pendientes con más tiempo de espera",
            "Atiende primero las solicitudes que llevan más tiempo en cola.",
            "amber",
            {"tab": "lista", "estado": ESTADO_PENDIENTE},
            items,
        ))

    data["agenda"] = _cargar_agenda(
        db, query, rangos,
        desde=rangos["hoy_s"], hasta=rangos["manana_s"],
        estados=[ESTADO_PROGRAMADO, ESTADO_PENDIENTE],
    )
    data["pulso"] = _pulso_mes(query, rangos)
    data["acciones"] = [
        _accion("nueva", "+ Nueva Solicitud", {"action": "nueva_solicitud"}),
        _accion("solicitudes", "Ver Solicitudes", {"tab": "lista"}),
        _accion("calendario", "Calendario", {"tab": "calendario"}),
        _accion("stats", "Estadísticas", {"tab": "estadisticas"}),
    ]
    return data


def _home_jefe(db: Session, user: User, query, rangos: Dict[str, Any]) -> Dict[str, Any]:
    data = _payload_base(user, "jefe_mercadeo", rangos)
    eventos_hoy = _conteo(query.filter(
        Solicitud.fecha_evento == rangos["hoy_s"],
        Solicitud.estado.in_([ESTADO_PROGRAMADO, ESTADO_PENDIENTE, ESTADO_VALIDACION]),
    ))
    programadas = _conteo(query.filter(Solicitud.estado == ESTADO_PROGRAMADO))
    cot_q = scope_cotizaciones(db, user)
    cot_abiertas = _conteo_cot(cot_q.filter(CotizacionEvento.estado.in_(list(ESTADOS_COTIZACION_ABIERTA))))
    finalizadas_mes = _conteo(query.filter(
        Solicitud.estado == ESTADO_FINALIZADO,
        Solicitud.fecha_evento >= rangos["mes_desde"],
        Solicitud.fecha_evento <= rangos["mes_hasta"],
    ))
    data["kpis"] = [
        _kpi("eventos_hoy", "Eventos de hoy", eventos_hoy, "amber",
             {"tab": "calendario", "vista": "dia"}),
        _kpi("programadas", "Programadas activas", programadas, "blue",
             {"tab": "calendario"}),
        _kpi("cotizaciones", "Cotizaciones abiertas", cot_abiertas, "rose",
             {"tab": "cotizaciones"}, badge=cot_abiertas > 0),
        _kpi("finalizadas_mes", "Finalizadas del mes", finalizadas_mes, "green",
             {"tab": "estadisticas"}, label_corto="Finalizadas"),
    ]
    data["agenda_hoy"] = _cargar_agenda(
        db, query, rangos, desde=rangos["hoy_s"], hasta=rangos["hoy_s"],
        estados=[ESTADO_PROGRAMADO, ESTADO_PENDIENTE, ESTADO_VALIDACION],
    )
    data["agenda"] = data["agenda_hoy"]
    del_mes = query.filter(
        Solicitud.fecha_evento >= rangos["mes_desde"],
        Solicitud.fecha_evento <= rangos["mes_hasta"],
    )
    data["rankings"] = {
        "promotores": _top_promotores(db, del_mes, LIMITE_RANKING),
        "empresas": _top_campo(del_mes, Solicitud.empresa, LIMITE_RANKING),
    }
    abiertas = _cotizaciones_abiertas(db, user, rangos["ahora"], 5)
    data["cotizaciones"] = {
        "abiertas": cot_abiertas,
        "items": abiertas,
    }
    data["acciones"] = [
        _accion("calendario", "Calendario (Día)", {"tab": "calendario", "vista": "dia"}),
        _accion("empresas", "Empresas", {"tab": "empresas"}),
        _accion("cotizaciones", "Cotizaciones", {"tab": "cotizaciones"}),
        _accion("stats", "Estadísticas", {"tab": "resumen"}),
    ]
    return data


def _home_promotor(db: Session, user: User, query, rangos: Dict[str, Any]) -> Dict[str, Any]:
    data = _payload_base(user, "promotor", rangos)
    pendientes = _conteo(query.filter(Solicitud.estado.in_([ESTADO_PENDIENTE, ESTADO_VALIDACION])))
    programadas = _conteo(query.filter(Solicitud.estado == ESTADO_PROGRAMADO))
    por_corregir = _conteo(query.filter(Solicitud.estado.in_(list(ESTADOS_POR_CORREGIR))))
    finalizadas = _conteo(query.filter(Solicitud.estado == ESTADO_FINALIZADO))
    data["kpis"] = [
        _kpi("pendientes", "Mis Pendientes", pendientes, "amber",
             {"tab": "inicio", "estado": ESTADO_PENDIENTE}),
        _kpi("programadas", "Mis Programadas", programadas, "blue",
             {"tab": "inicio", "estado": ESTADO_PROGRAMADO}),
        _kpi("por_corregir", "Por Corregir", por_corregir, "rose",
             {"tab": "inicio", "estado": ESTADO_POR_CORREGIR},
             badge=por_corregir > 0),
        _kpi("finalizadas", "Mis Finalizadas", finalizadas, "green",
             {"tab": "inicio", "estado": ESTADO_FINALIZADO}),
    ]
    if por_corregir:
        items = _cargar_agenda(db, query, rangos, estados=list(ESTADOS_POR_CORREGIR), limite=4)
        data["alertas"].append(_alerta(
            "por_corregir",
            "Tienes solicitudes Por Corregir",
            "Corrígelas primero para que el Gestor pueda reenviarlas.",
            "rose",
            {"tab": "inicio", "estado": ESTADO_POR_CORREGIR},
            items,
        ))
    data["agenda"] = _cargar_agenda(
        db, query, rangos,
        desde=rangos["hoy_s"],
        estados=[ESTADO_PROGRAMADO, ESTADO_PENDIENTE, ESTADO_VALIDACION],
    )
    cot_items = (
        scope_cotizaciones(db, user)
        .options(noload(CotizacionEvento.items), noload(CotizacionEvento.historial))
        .order_by(CotizacionEvento.updated_at.desc(), CotizacionEvento.id.desc())
        .limit(5)
        .all()
    )
    data["cotizaciones"] = {
        "items": [_serial_cotizacion(c, rangos["ahora"]) for c in cot_items],
    }
    data["acciones"] = [
        _accion("nueva", "+ Nueva Solicitud", {"action": "nueva_solicitud"}),
        _accion("cotizar", "+ Pedir Cotización", {"tab": "cotizaciones", "action": "nueva_cotizacion"}),
        _accion("solicitudes", "Mis Solicitudes", {"tab": "inicio"}),
        _accion("empresas", "Empresas", {"tab": "empresas"}),
    ]
    return data


def _home_recreador(db: Session, user: User, query, rangos: Dict[str, Any]) -> Dict[str, Any]:
    data = _payload_base(user, "recreador", rangos)
    proximas = _conteo(query.filter(
        Solicitud.estado == ESTADO_PROGRAMADO,
        Solicitud.fecha_evento >= rangos["hoy_s"],
    ))
    semana = _conteo(query.filter(
        Solicitud.estado == ESTADO_PROGRAMADO,
        Solicitud.fecha_evento >= rangos["semana_desde"],
        Solicitud.fecha_evento <= rangos["semana_hasta"],
    ))
    hoy_n = _conteo(query.filter(
        Solicitud.estado == ESTADO_PROGRAMADO,
        Solicitud.fecha_evento == rangos["hoy_s"],
    ))
    finalizadas_mes = _conteo(query.filter(
        Solicitud.estado == ESTADO_FINALIZADO,
        Solicitud.fecha_evento >= rangos["mes_desde"],
        Solicitud.fecha_evento <= rangos["mes_hasta"],
    ))
    finalizadas_total = _conteo(query.filter(Solicitud.estado == ESTADO_FINALIZADO))
    data["kpis"] = [
        _kpi("proximas", "Próximas asignadas", proximas, "amber",
             {"tab": "calendario"}),
        _kpi("semana", "Actividades esta semana", semana, "blue",
             {"tab": "calendario"}),
        _kpi("hoy", "Pendientes de confirmar / hoy", hoy_n, "rose" if hoy_n else "blue",
             {"tab": "lista"}, badge=hoy_n > 0, label_corto="Hoy"),
        _kpi("finalizadas_mes", "Finalizadas este mes", finalizadas_mes, "green",
             {"tab": "lista"},
             subtitulo=f"{finalizadas_total} en total", label_corto="Finalizadas"),
    ]
    proximos = _cargar_agenda(
        db, query, rangos,
        desde=rangos["hoy_s"],
        estados=[ESTADO_PROGRAMADO],
        incluir_companeros=True,
        user_id=user.id,
    )
    data["next_event"] = proximos[0] if proximos else None
    data["agenda"] = proximos[:LIMITE_AGENDA]
    data["acciones"] = [
        _accion("calendario", "Mi Calendario", {"tab": "calendario"}),
        _accion("solicitudes", "Mis Solicitudes", {"tab": "lista"}),
    ]
    return data


def _home_cotizador(db: Session, user: User, rangos: Dict[str, Any]) -> Dict[str, Any]:
    data = _payload_base(user, "cotizador", rangos)
    base = scope_cotizaciones(db, user)
    nuevas = _conteo_cot(base.filter(CotizacionEvento.estado == "por_cotizar"))
    negociacion = _conteo_cot(base.filter(CotizacionEvento.estado.in_(list(ESTADOS_COTIZACION_NEGOCIO))))
    limite_48h = rangos["ahora"] - timedelta(hours=48)
    urgentes = _conteo_cot(base.filter(
        CotizacionEvento.estado.in_(list(ESTADOS_COTIZACION_ABIERTA)),
        CotizacionEvento.fecha_solicitud.isnot(None),
        CotizacionEvento.fecha_solicitud <= limite_48h,
    ))
    inicio_mes = datetime(
        rangos["hoy"].year, rangos["hoy"].month, 1, tzinfo=rangos["ahora"].tzinfo,
    )
    aprobadas_mes = _conteo_cot(base.filter(
        CotizacionEvento.estado == "aprobada",
        or_(
            and_(CotizacionEvento.fecha_aprobacion.isnot(None), CotizacionEvento.fecha_aprobacion >= inicio_mes),
            and_(CotizacionEvento.fecha_aprobacion.is_(None), CotizacionEvento.updated_at >= inicio_mes),
        ),
    ))
    data["kpis"] = [
        _kpi("nuevas", "Nuevas sin responder", nuevas, "amber",
             {"tab": "cotizaciones"}, badge=nuevas > 0, label_corto="Nuevas"),
        _kpi("negociacion", "En negociación / seguimiento", negociacion, "blue",
             {"tab": "cotizaciones"}, label_corto="Seguimiento"),
        _kpi("urgentes", "Pendientes > 48h o urgentes", urgentes, "rose",
             {"tab": "cotizaciones"}, badge=urgentes > 0, label_corto="Urgentes"),
        _kpi("aprobadas", "Aprobadas este mes", aprobadas_mes, "green",
             {"tab": "cotizaciones"}, label_corto="Aprobadas"),
    ]
    bandeja = _cotizaciones_abiertas(db, user, rangos["ahora"], LIMITE_COTIZACIONES)
    data["cotizaciones"] = {"items": bandeja, "abiertas": nuevas + negociacion}
    data["agenda"] = []
    total_mes = _conteo_cot(base.filter(CotizacionEvento.fecha_solicitud >= inicio_mes))
    cerradas = aprobadas_mes
    por_linea = dict(
        base.filter(CotizacionEvento.fecha_solicitud >= inicio_mes)
        .with_entities(CotizacionEvento.linea, func.count(CotizacionEvento.id))
        .group_by(CotizacionEvento.linea)
        .all()
    )
    data["pulso"] = {
        "tasa_cierre": round((cerradas / total_mes) * 100, 1) if total_mes else 0.0,
        "total_mes": total_mes,
        "aprobadas_mes": aprobadas_mes,
        "eventos": int(por_linea.get("eventos", 0)),
        "turismo": int(por_linea.get("turismo", 0)),
    }
    if urgentes:
        data["alertas"].append(_alerta(
            "urgentes",
            "Cotizaciones con más de 48 horas",
            f"{urgentes} cotización{'es' if urgentes != 1 else ''} llevan más de 48 h sin cierre.",
            "rose",
            {"tab": "cotizaciones"},
        ))
    data["acciones"] = [
        _accion("bandeja", "Bandeja de Cotizaciones", {"tab": "cotizaciones"}),
        _accion("nueva", "+ Nueva Cotización", {"tab": "cotizaciones", "action": "nueva_cotizacion"}),
    ]
    return data


def _home_gestor(db: Session, user: User, query, rangos: Dict[str, Any]) -> Dict[str, Any]:
    data = _payload_base(user, "gestor", rangos)
    pendientes = _conteo(query.filter(Solicitud.estado.in_([ESTADO_VALIDACION, ESTADO_PENDIENTE])))
    programadas = _conteo(query.filter(Solicitud.estado == ESTADO_PROGRAMADO))
    por_corregir = _conteo(query.filter(Solicitud.estado.in_(list(ESTADOS_POR_CORREGIR))))
    finalizadas_mes = _conteo(query.filter(
        Solicitud.estado == ESTADO_FINALIZADO,
        Solicitud.fecha_evento >= rangos["mes_desde"],
        Solicitud.fecha_evento <= rangos["mes_hasta"],
    ))
    data["kpis"] = [
        _kpi("pendientes", "Pendientes del grupo", pendientes, "amber",
             {"tab": "validacion"}),
        _kpi("programadas", "Programadas del grupo", programadas, "blue",
             {"tab": "calendario"}),
        _kpi("por_corregir", "Por Corregir", por_corregir, "rose",
             {"tab": "validacion"}, badge=por_corregir > 0),
        _kpi("finalizadas_mes", "Finalizadas del mes", finalizadas_mes, "green",
             {"tab": "estadisticas"}, label_corto="Finalizadas"),
    ]
    if por_corregir:
        items = _cargar_agenda(db, query, rangos, estados=list(ESTADOS_POR_CORREGIR), limite=4)
        data["alertas"].append(_alerta(
            "por_corregir",
            "Solicitudes Por Corregir del equipo",
            f"{por_corregir} solicitud{'es' if por_corregir != 1 else ''} del grupo requieren corrección.",
            "rose",
            {"tab": "validacion"},
            items,
        ))
    data["agenda"] = _cargar_agenda(
        db, query, rangos,
        desde=rangos["hoy_s"],
        estados=[ESTADO_PROGRAMADO, ESTADO_PENDIENTE, ESTADO_VALIDACION],
    )
    equipo_ids = ids_promotores_de_gestor(db, user.id)
    del_mes = query.filter(
        Solicitud.fecha_evento >= rangos["mes_desde"],
        Solicitud.fecha_evento <= rangos["mes_hasta"],
    )
    if equipo_ids:
        del_mes = del_mes.filter(Solicitud.user_id.in_(equipo_ids))
    data["rankings"] = {"promotores": _top_promotores(db, del_mes, LIMITE_RANKING)}
    data["pulso"] = _pulso_mes(query, rangos)
    data["acciones"] = [
        _accion("solicitudes", "Solicitudes del Grupo", {"tab": "validacion"}),
        _accion("calendario", "Calendario", {"tab": "calendario"}),
        _accion("stats", "Estadísticas", {"tab": "estadisticas"}),
    ]
    return data


def _home_usuario(db: Session, user: User, query, rangos: Dict[str, Any]) -> Dict[str, Any]:
    data = _payload_base(user, "usuario", rangos)
    pendientes = _conteo(query.filter(Solicitud.estado == ESTADO_PENDIENTE))
    programadas = _conteo(query.filter(Solicitud.estado == ESTADO_PROGRAMADO))
    por_corregir = _conteo(query.filter(Solicitud.estado.in_(list(ESTADOS_POR_CORREGIR))))
    finalizadas = _conteo(query.filter(Solicitud.estado == ESTADO_FINALIZADO))
    data["kpis"] = [
        _kpi("pendientes", "Pendientes", pendientes, "amber", {"tab": "lista"}),
        _kpi("programadas", "Programadas", programadas, "blue", {"tab": "lista"}),
        _kpi("por_corregir", "Por Corregir", por_corregir, "rose", {"tab": "lista"}, badge=por_corregir > 0),
        _kpi("finalizadas", "Finalizadas", finalizadas, "green", {"tab": "lista"}),
    ]
    data["agenda"] = _cargar_agenda(db, query, rangos, desde=rangos["hoy_s"])
    data["acciones"] = [
        _accion("nueva", "+ Nueva Solicitud", {"action": "nueva_solicitud"}),
        _accion("solicitudes", "Mis Solicitudes", {"tab": "lista"}),
    ]
    return data


def _nombres_promotores(db: Session, user_ids: Sequence[int]) -> Dict[int, str]:
    ids = [i for i in set(user_ids) if i]
    if not ids:
        return {}
    return {
        u.id: (u.full_name or u.username)
        for u in db.query(User).filter(User.id.in_(ids)).all()
    }


def _fase_evento(item: Dict[str, Any], rangos: Dict[str, Any], ahora_min: int) -> str:
    fecha = item.get("fecha_evento") or ""
    if fecha < rangos["hoy_s"] or item.get("estado") == ESTADO_FINALIZADO:
        return "pasado"
    if fecha > rangos["hoy_s"]:
        return "siguiente"
    inicio = _minutos(item.get("hora_inicio"))
    fin = _minutos(item.get("hora_fin"))
    if inicio is not None and fin is not None and inicio <= ahora_min <= fin:
        return "ahora"
    if inicio is not None and ahora_min < inicio:
        return "siguiente"
    return "pasado"


def _cobertura_label(item: Dict[str, Any]) -> str:
    if item.get("estado") == ESTADO_FINALIZADO:
        return "Finalizado"
    asignados = int(item.get("asignados") or 0)
    requeridos = int(item.get("cantidad_recreadores") or 0)
    if asignados <= 0:
        return "Sin recreadores"
    if requeridos > 0:
        return f"{asignados}/{requeridos} rec."
    return f"{asignados} rec."


def _cargar_timeline(
    db: Session,
    query,
    rangos: Dict[str, Any],
    period: str,
    *,
    incluir_companeros: bool = False,
    user_id: Optional[int] = None,
    estados: Optional[Iterable[str]] = None,
) -> Dict[str, Any]:
    desde, hasta = _periodo_rango(rangos, period)
    items = _cargar_agenda(
        db, query, rangos,
        desde=desde, hasta=hasta,
        estados=estados,
        limite=LIMITE_TIMELINE,
        incluir_companeros=True,
        user_id=user_id if incluir_companeros else None,
    )
    ahora_min = rangos["ahora"].hour * 60 + rangos["ahora"].minute
    promotores = _nombres_promotores(db, [i.get("user_id") for i in items])
    destacado_id = None
    hay_ahora = False
    for item in items:
        item["fase"] = _fase_evento(item, rangos, ahora_min)
        item["cobertura_label"] = _cobertura_label(item)
        item["promotor_nombre"] = promotores.get(item.get("user_id"))
        if item["fase"] == "ahora" and destacado_id is None:
            destacado_id = item["id"]
            hay_ahora = True
    if destacado_id is None:
        for item in items:
            if item["fase"] == "siguiente":
                destacado_id = item["id"]
                item["fase"] = "proximo"
                break
    elif hay_ahora:
        visto = False
        for item in items:
            if item["id"] == destacado_id:
                visto = True
                continue
            if visto and item["fase"] == "siguiente":
                item["fase"] = "siguiente"
    return {
        "titulo": None,
        "desde": desde,
        "hasta": hasta,
        "destacado_id": destacado_id,
        "en_curso": hay_ahora,
        "items": items,
    }


def _detalle_bandeja(
    tipo_servicio: Optional[str],
    fecha_legible_valor: Optional[str],
    hora_inicio: Optional[str],
    fallback: Optional[str] = None,
) -> str:
    partes = [p for p in (tipo_servicio, fecha_legible_valor, hora_inicio) if p]
    if partes:
        return " · ".join(str(p) for p in partes)
    return fallback or ""


def _bandeja_desde_alertas(data: Dict[str, Any], perfil: str) -> Dict[str, Any]:
    items: List[Dict[str, Any]] = []
    for alerta in data.get("alertas") or []:
        prioridad = "Urgente" if alerta.get("tono") == "rose" else "Pendiente"
        accion = "Ver"
        if alerta.get("id") == "cobertura":
            accion = "Asignar"
            prioridad = "Urgente"
        elif alerta.get("id") == "por_corregir":
            accion = "Corregir"
            prioridad = "Urgente"
        elif alerta.get("id") == "espera":
            accion = "Aprobar"
        elif alerta.get("id") == "urgentes":
            accion = "Responder"
            prioridad = "Vence hoy"
        detalle_items = alerta.get("items") or []
        if detalle_items:
            for det in detalle_items[:3]:
                tipo = det.get("tipo_servicio")
                fecha_txt = det.get("fecha_legible") or det.get("fecha_evento")
                hora = det.get("hora_inicio")
                items.append({
                    "id": f"{alerta['id']}-{det.get('id')}",
                    "titulo": det.get("empresa") or alerta.get("titulo"),
                    "detalle": _detalle_bandeja(tipo, fecha_txt, hora, alerta.get("detalle")),
                    "tipo_servicio": tipo,
                    "fecha_evento": det.get("fecha_evento"),
                    "fecha_legible": det.get("fecha_legible"),
                    "hora_inicio": hora,
                    "hora_fin": det.get("hora_fin"),
                    "prioridad": prioridad,
                    "accion": accion,
                    "destino": alerta.get("destino") or {},
                    "solicitud_id": det.get("id"),
                })
        else:
            items.append({
                "id": alerta["id"],
                "titulo": alerta.get("titulo"),
                "detalle": alerta.get("detalle"),
                "prioridad": prioridad,
                "accion": accion,
                "destino": alerta.get("destino") or {},
            })
        if len(items) >= LIMITE_BANDEJA:
            break
    if perfil == "cotizador":
        for cot in (data.get("cotizaciones") or {}).get("items") or []:
            if len(items) >= LIMITE_BANDEJA:
                break
            fecha_tentativa = cot.get("fecha_tentativa")
            fecha_txt = fecha_legible(fecha_tentativa) if fecha_tentativa else None
            linea = cot.get("linea_label")
            items.append({
                "id": f"cot-{cot['id']}",
                "titulo": cot.get("empresa"),
                "detalle": _detalle_bandeja(
                    linea,
                    fecha_txt,
                    None,
                    f"{linea} · {cot.get('pax')} PAX · {cot.get('dias_desde_radicacion')} d",
                ),
                "tipo_servicio": linea,
                "fecha_evento": fecha_tentativa,
                "fecha_legible": fecha_txt,
                "hora_inicio": None,
                "hora_fin": None,
                "prioridad": "Vence hoy" if cot.get("urgente") else "Pendiente",
                "accion": "Responder",
                "destino": {"tab": "cotizaciones"},
                "cotizacion_id": cot.get("id"),
            })
    return {"total": len(items), "items": items[:LIMITE_BANDEJA]}


def _cumplimiento_de(data: Dict[str, Any], perfil: str) -> Dict[str, Any]:
    pulso = data.get("pulso") or {}
    if perfil == "cotizador":
        tasa = float(pulso.get("tasa_cierre") or 0)
        metricas = [
            {"label": "Cotizaciones del mes", "value": pulso.get("total_mes") or 0},
            {"label": "Aprobadas", "value": pulso.get("aprobadas_mes") or 0},
            {"label": "Eventos / Turismo", "value": f"{pulso.get('eventos') or 0} / {pulso.get('turismo') or 0}"},
        ]
    else:
        tasa = float(pulso.get("tasa_finalizacion") or 0)
        metricas = [
            {"label": "Eventos finalizados", "value": pulso.get("finalizadas") or 0},
            {"label": "Programados del mes", "value": pulso.get("programadas") or 0},
            {"label": "Eventos del mes", "value": pulso.get("total_eventos") or 0},
        ]
    stats_tab = "resumen" if perfil == "jefe_mercadeo" else "estadisticas"
    tiene_stats = perfil != "cotizador"
    return {
        "porcentaje": round(tasa, 1),
        "metricas": metricas,
        "destino_stats": {"tab": stats_tab} if tiene_stats else None,
    }


def _subtitulo_operativo(data: Dict[str, Any], perfil: str, timeline: Dict[str, Any]) -> str:
    items = timeline.get("items") or []
    hoy_n = len(items)
    en_curso = sum(1 for i in items if i.get("fase") == "ahora")
    finalizados = sum(1 for i in items if i.get("estado") == ESTADO_FINALIZADO)
    kpis = {k["id"]: k["value"] for k in data.get("kpis") or []}
    if perfil == "admin_recreacion":
        return (
            f"Tu equipo tiene {hoy_n} evento{'s' if hoy_n != 1 else ''} hoy · "
            f"{finalizados} finalizados · {en_curso} en curso"
        )
    if perfil == "jefe_mercadeo":
        return (
            f"{kpis.get('eventos_hoy', hoy_n)} eventos hoy · "
            f"{kpis.get('cotizaciones', 0)} cotizaciones abiertas · "
            f"{kpis.get('programadas', 0)} programadas"
        )
    if perfil == "promotor":
        return (
            f"{kpis.get('pendientes', 0)} pendientes · "
            f"{kpis.get('por_corregir', 0)} por corregir · "
            f"{hoy_n} eventos en el periodo"
        )
    if perfil == "recreador":
        return f"Tienes {hoy_n} actividad{'es' if hoy_n != 1 else ''} en tu jornada · {en_curso} en curso"
    if perfil == "cotizador":
        return (
            f"{kpis.get('nuevas', 0)} sin responder · "
            f"{kpis.get('urgentes', 0)} urgentes · "
            f"{kpis.get('aprobadas', 0)} aprobadas este mes"
        )
    if perfil == "gestor":
        return (
            f"Tu equipo tiene {hoy_n} eventos en el periodo · "
            f"{kpis.get('pendientes', 0)} pendientes · "
            f"{kpis.get('por_corregir', 0)} por corregir"
        )
    return data.get("usuario", {}).get("subtitulo") or ""


def _titulo_timeline(perfil: str) -> str:
    return {
        "admin_recreacion": "Agenda del equipo · Ahora y siguiente",
        "jefe_mercadeo": "Agenda comercial · Ahora y siguiente",
        "promotor": "Tus eventos · Ahora y siguiente",
        "solicitante_area": "Tus eventos · Ahora y siguiente",
        "recreador": "Tu jornada · Ahora y siguiente",
        "cotizador": "Cotizaciones del periodo · Ahora y siguiente",
        "gestor": "Agenda del grupo · Ahora y siguiente",
    }.get(perfil, "Agenda · Ahora y siguiente")


def _accion_primaria(data: Dict[str, Any], perfil: str) -> Dict[str, Any]:
    if perfil == "cotizador":
        return {"label": "+ Nueva Cotización", "destino": {"tab": "cotizaciones", "action": "nueva_cotizacion"}}
    if perfil == "recreador":
        return {"label": "Ver Mi Calendario", "destino": {"tab": "calendario"}}
    if perfil == "jefe_mercadeo":
        return {"label": "Calendario (Día)", "destino": {"tab": "calendario", "vista": "dia"}}
    if perfil == "gestor":
        return {"label": "Solicitudes del Grupo", "destino": {"tab": "validacion"}}
    return {"label": "+ Nueva Solicitud", "destino": {"action": "nueva_solicitud"}}


def _timeline_cotizador(db: Session, user: User, rangos: Dict[str, Any], period: str) -> Dict[str, Any]:
    desde, hasta = _periodo_rango(rangos, period)
    filas = (
        scope_cotizaciones(db, user)
        .options(noload(CotizacionEvento.items), noload(CotizacionEvento.historial))
        .filter(
            CotizacionEvento.fecha_tentativa.isnot(None),
            CotizacionEvento.fecha_tentativa >= desde,
            CotizacionEvento.fecha_tentativa <= hasta,
        )
        .order_by(CotizacionEvento.fecha_tentativa.asc(), CotizacionEvento.id.asc())
        .limit(LIMITE_TIMELINE)
        .all()
    )
    items = []
    for cot in filas:
        serial = _serial_cotizacion(cot, rangos["ahora"])
        items.append({
            "id": cot.id,
            "empresa": cot.empresa,
            "tipo_servicio": serial["linea_label"],
            "fecha_evento": cot.fecha_tentativa,
            "fecha_legible": fecha_legible(cot.fecha_tentativa),
            "hora_inicio": None,
            "hora_fin": None,
            "ciudad": cot.ciudad,
            "estado": cot.estado,
            "estado_label": serial["estado_label"],
            "fase": "siguiente" if (cot.fecha_tentativa or "") >= rangos["hoy_s"] else "pasado",
            "cobertura_label": serial["estado_label"],
            "promotor_nombre": None,
            "asignados": 0,
            "cantidad_recreadores": 0,
            "recreadores": [],
        })
    destacado = next((i["id"] for i in items if i["fase"] != "pasado"), items[0]["id"] if items else None)
    if destacado:
        for item in items:
            if item["id"] == destacado and item["fase"] != "pasado":
                item["fase"] = "proximo"
                break
    return {
        "titulo": _titulo_timeline("cotizador"),
        "desde": desde,
        "hasta": hasta,
        "destacado_id": destacado,
        "en_curso": False,
        "items": items,
    }


def _enriquecer_propuesta_b(
    db: Session,
    user: User,
    perfil: str,
    query,
    rangos: Dict[str, Any],
    data: Dict[str, Any],
    period: str,
) -> Dict[str, Any]:
    data["period"] = period
    data["fecha_editorial"] = fecha_editorial(rangos["hoy"])
    if perfil == "cotizador":
        timeline = _timeline_cotizador(db, user, rangos, period)
    else:
        estados = None
        if perfil == "recreador":
            estados = list(ESTADOS_AGENDA_RECREADOR)
        elif perfil == "admin_recreacion":
            estados = [ESTADO_PROGRAMADO, ESTADO_PENDIENTE, ESTADO_FINALIZADO, ESTADO_POR_CORREGIR]
        timeline = _cargar_timeline(
            db, query, rangos, period,
            incluir_companeros=(perfil == "recreador"),
            user_id=user.id,
            estados=estados,
        )
        timeline["titulo"] = _titulo_timeline(perfil)
    data["timeline"] = timeline
    data["bandeja"] = _bandeja_desde_alertas(data, perfil)
    if not data.get("pulso") and query is not None:
        data["pulso"] = _pulso_mes(query, rangos)
    data["cumplimiento"] = _cumplimiento_de(data, perfil)
    data["subtitulo_operativo"] = _subtitulo_operativo(data, perfil, timeline)
    data["accion_primaria"] = _accion_primaria(data, perfil)
    if data.get("usuario"):
        data["usuario"]["subtitulo"] = data["subtitulo_operativo"]
    # Micro-subtítulos de KPI para la fila editorial.
    micros = {
        "pendientes": "Requieren aprobación",
        "programadas": "Agenda activa",
        "por_corregir": "Requieren ajuste",
        "finalizadas_mes": "Este mes",
        "finalizadas": "Histórico propio",
        "eventos_hoy": "Agenda de hoy",
        "cotizaciones": "En curso",
        "proximas": "Asignadas",
        "semana": "Esta semana",
        "hoy": "Para hoy",
        "nuevas": "Sin responder",
        "negociacion": "Seguimiento",
        "urgentes": "> 48 h",
        "aprobadas": "Este mes",
    }
    for kpi in data.get("kpis") or []:
        if not kpi.get("subtitulo"):
            kpi["subtitulo"] = micros.get(kpi.get("id"), "")
    return data


def get_dashboard_home(
    db: Session,
    user: User,
    ahora: Optional[datetime] = None,
    period: str = "today",
) -> Dict[str, Any]:
    if period not in PERIODOS:
        period = "today"
    perfil = detectar_perfil(user)
    rangos = _rangos(ahora)
    rangos["period"] = period
    query = None
    if perfil == "cotizador":
        data = _home_cotizador(db, user, rangos)
    else:
        query = _query_solicitudes(db, user, perfil)
        if perfil == "admin_recreacion":
            data = _home_admin(db, user, query, rangos)
        elif perfil == "jefe_mercadeo":
            data = _home_jefe(db, user, query, rangos)
        elif perfil == "promotor":
            data = _home_promotor(db, user, query, rangos)
        elif perfil == "recreador":
            data = _home_recreador(db, user, query, rangos)
        elif perfil == "gestor":
            data = _home_gestor(db, user, query, rangos)
        else:
            data = _home_usuario(db, user, query, rangos)
    return _enriquecer_propuesta_b(db, user, perfil, query, rangos, data, period)
