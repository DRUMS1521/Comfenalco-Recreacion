"""Mapa Operativo 2D de Inicio para Secretaría y Jefes.

Una sola pasada sobre SQLite arma la barra de estado y las seis estaciones.
La zona horaria es siempre America/Bogota. No usa WebGL ni agregados 3D.
"""
from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Sequence, Tuple

from sqlalchemy.orm import Session, noload

from app.core.estados import (
    ESTADO_CANCELADO,
    ESTADO_ELIMINADO,
    ESTADO_FINALIZADO,
    ESTADO_PENDIENTE,
    ESTADO_POR_CORREGIR,
    ESTADO_PROGRAMADO,
    ESTADO_VALIDACION,
    ESTADOS_REPROGRAMACION_PENDIENTE,
    ESTADOS_VALIDADOS_COMERCIALMENTE,
)
from app.core.jornada import ahora_bogota
from app.core.origen_calendario import (
    ORIGEN_MUNICIPIO,
    ORIGEN_PERMISO,
    ORIGEN_TURISMO,
    es_viaje_municipio,
    origen_calendario,
)
from app.models.cotizacion_evento import CotizacionEvento
from app.models.solicitud import Solicitud, solicitud_recreadores
from app.models.user import User
from app.services.solicitud_service import excluir_administrativas

VENTANAS = ("ahora", "hoy", "7dias")
LIMITE_SEDES = 4
LIMITE_MUNICIPIOS = 8
ESTADOS_COTIZACION_ABIERTA = ("por_cotizar", "cotizando", "en_vobo", "por_corregir")
ESTADOS_EXCLUIDOS = (ESTADO_ELIMINADO, ESTADO_CANCELADO)
ESTADOS_EN_AGENDA = (ESTADO_PROGRAMADO, ESTADO_FINALIZADO)


def _ymd(valor) -> str:
    return valor.isoformat()


def _minutos(hora: Optional[str]) -> Optional[int]:
    if not hora or ":" not in str(hora):
        return None
    try:
        hh, mm = str(hora).split(":")[:2]
        return int(hh) * 60 + int(mm)
    except ValueError:
        return None


def _noload_solicitud(query):
    return query.options(
        noload(Solicitud.recreadores),
        noload(Solicitud.horas_extra_clasificadas),
        noload(Solicitud.eventos),
        noload(Solicitud.reprogramaciones),
    )


def _query_base(db: Session):
    query = db.query(Solicitud).filter(Solicitud.estado != ESTADO_ELIMINADO)
    return excluir_administrativas(query, False)


def _ids_recreadores_asignados(db: Session, ids: Sequence[int]) -> Dict[int, List[int]]:
    if not ids:
        return {}
    out: Dict[int, set] = {i: set() for i in ids}
    filas_m2m = (
        db.query(solicitud_recreadores.c.solicitud_id, solicitud_recreadores.c.recreador_id)
        .filter(solicitud_recreadores.c.solicitud_id.in_(list(ids)))
        .all()
    )
    for sid, rid in filas_m2m:
        if rid is not None:
            out.setdefault(sid, set()).add(rid)
    primarios = (
        db.query(Solicitud.id, Solicitud.recreador_id)
        .filter(Solicitud.id.in_(list(ids)), Solicitud.recreador_id.isnot(None))
        .all()
    )
    for sid, rid in primarios:
        out.setdefault(sid, set()).add(rid)
    return {sid: sorted(rids) for sid, rids in out.items()}


def _en_curso(sol: Solicitud, hoy_s: str, ahora_min: int) -> bool:
    if sol.fecha_evento != hoy_s:
        return False
    if sol.estado not in ESTADOS_EN_AGENDA:
        return False
    inicio = _minutos(sol.hora_inicio)
    fin = _minutos(sol.hora_fin)
    if inicio is None or fin is None:
        return False
    return inicio <= ahora_min <= fin


def _alerta_urgente(sol: Solicitud, hoy_s: str) -> bool:
    return bool(sol.alerta_sin_recreador) and (sol.fecha_evento or "") >= hoy_s


def _rango_ventana(ventana: str, hoy) -> Tuple[str, str]:
    hoy_s = _ymd(hoy)
    if ventana == "7dias":
        return hoy_s, _ymd(hoy + timedelta(days=6))
    return hoy_s, hoy_s


def _en_ventana(sol: Solicitud, ventana: str, hoy_s: str, hasta_s: str, ahora_min: int) -> bool:
    if ventana == "ahora":
        return _en_curso(sol, hoy_s, ahora_min)
    fecha = sol.fecha_evento or ""
    if ventana == "7dias":
        return hoy_s <= fecha <= hasta_s
    return fecha == hoy_s


def _es_ibague(sol: Solicitud) -> bool:
    return not es_viaje_municipio(sol)


def _badge_sede(sol: Solicitud, hoy_s: str, ahora_min: int) -> str:
    if _alerta_urgente(sol, hoy_s) or (
        sol.estado == ESTADO_PENDIENTE and not sol.recreador_id
    ):
        if _alerta_urgente(sol, hoy_s):
            return "sin_recreador"
        return "por_programar"
    if _en_curso(sol, hoy_s, ahora_min):
        return "en_curso"
    if sol.estado == ESTADO_PENDIENTE:
        return "por_programar"
    if sol.estado == ESTADO_PROGRAMADO:
        return "programado"
    return sol.estado or "programado"


def _prioridad_sede(item: Dict[str, Any]) -> Tuple[int, str, str, int]:
    badge = item.get("badge")
    if badge == "sin_recreador":
        rango = 0
    elif badge == "en_curso":
        rango = 1
    elif badge == "por_programar":
        rango = 2
    else:
        rango = 3
    return (rango, item.get("fecha") or "", item.get("hora_inicio") or "", int(item.get("solicitud_id") or 0))


def _hora_local_etiqueta(ahora_local: datetime) -> str:
    hora = ahora_local.hour
    minuto = ahora_local.minute
    sufijo = "a. m." if hora < 12 else "p. m."
    hora12 = hora % 12 or 12
    return f"{hora12}:{minuto:02d} {sufijo}"


def get_dashboard_mapa_2d(
    db: Session,
    user: User,
    window: str = "hoy",
    ahora: Optional[datetime] = None,
) -> Dict[str, Any]:
    del user  # El alcance es institucional: el permiso ya se validó en la ruta.
    ventana = window if window in VENTANAS else "hoy"
    ahora_local = ahora_bogota(ahora)
    hoy = ahora_local.date()
    hoy_s = _ymd(hoy)
    ahora_min = ahora_local.hour * 60 + ahora_local.minute
    desde_s, hasta_s = _rango_ventana(ventana, hoy)

    todas = _noload_solicitud(_query_base(db)).all()
    ids = [s.id for s in todas]
    recreadores_map = _ids_recreadores_asignados(db, ids)

    creadores = {
        u.id: u
        for u in db.query(User).filter(User.id.in_({s.user_id for s in todas if s.user_id})).all()
    } if todas else {}

    en_ventana = [
        s for s in todas
        if s.estado not in ESTADOS_EXCLUIDOS and _en_ventana(s, ventana, hoy_s, hasta_s, ahora_min)
    ]
    # Colas de Secretaría y Mercadeo miran el día (o los 7 días), no solo lo que está en curso.
    ventana_cola = "hoy" if ventana == "ahora" else ventana
    desde_cola, hasta_cola = _rango_ventana(ventana_cola, hoy)
    en_cola = [
        s for s in todas
        if s.estado not in ESTADOS_EXCLUIDOS and _en_ventana(s, ventana_cola, hoy_s, hasta_cola, ahora_min)
    ]

    por_programar = sum(1 for s in en_cola if s.estado == ESTADO_PENDIENTE)
    sin_recreador = sum(1 for s in en_cola if _alerta_urgente(s, hoy_s))
    en_agenda = sum(1 for s in en_ventana if s.estado in ESTADOS_EN_AGENDA)
    reprogramaciones = sum(1 for s in en_cola if s.estado in ESTADOS_REPROGRAMACION_PENDIENTE)
    actividades = len([s for s in en_ventana if s.estado not in ESTADOS_EXCLUIDOS])

    radicadas = [
        s for s in en_cola
        if s.estado == ESTADO_VALIDACION or s.estado in ESTADOS_VALIDADOS_COMERCIALMENTE
        or s.estado == ESTADO_POR_CORREGIR
    ]
    validadas = sum(1 for s in radicadas if s.estado != ESTADO_VALIDACION)
    en_validacion = sum(1 for s in radicadas if s.estado == ESTADO_VALIDACION)
    entre_areas = [s for s in en_cola if bool(s.es_entre_areas)]
    deportes = sum(
        1 for s in entre_areas
        if (s.area_solicitante or "").strip() == "Deportes"
    )

    recreadores_activos = (
        db.query(User)
        .filter(User.is_recreador == True, User.is_active == True)  # noqa: E712
        .all()
    )
    ids_activos = {u.id for u in recreadores_activos}
    ids_en_servicio = set()
    ids_con_permiso = set()
    for sol in todas:
        origen = origen_calendario(sol, creadores.get(sol.user_id))
        asignados = recreadores_map.get(sol.id, [])
        if origen == ORIGEN_PERMISO and _en_ventana(
            sol, ventana_cola, hoy_s, hasta_cola, ahora_min
        ):
            ids_con_permiso.update(asignados)
            continue
        if ventana == "ahora":
            if _en_curso(sol, hoy_s, ahora_min) and sol.estado == ESTADO_PROGRAMADO:
                ids_en_servicio.update(asignados)
        elif sol.estado == ESTADO_PROGRAMADO and _en_ventana(sol, ventana, hoy_s, hasta_s, ahora_min):
            ids_en_servicio.update(asignados)
    ids_en_servicio &= ids_activos
    ids_con_permiso &= ids_activos
    disponibles = max(0, len(ids_activos) - len(ids_en_servicio) - len(ids_con_permiso - ids_en_servicio))

    sedes_candidatas = [
        s for s in (en_ventana if ventana == "ahora" else en_cola)
        if _es_ibague(s)
        and origen_calendario(s, creadores.get(s.user_id)) != ORIGEN_PERMISO
        and s.estado in (ESTADO_PENDIENTE, ESTADO_PROGRAMADO, ESTADO_FINALIZADO, ESTADO_POR_CORREGIR)
    ]
    # Alertas de hoy en Ibagué también entran aunque la ventana sea "ahora".
    if ventana == "ahora":
        extras = [
            s for s in en_cola
            if _es_ibague(s) and _alerta_urgente(s, hoy_s) and s not in sedes_candidatas
        ]
        sedes_candidatas.extend(extras)

    serial_sedes = []
    for sol in sedes_candidatas:
        serial_sedes.append({
            "solicitud_id": sol.id,
            "empresa": sol.empresa,
            "ciudad": sol.ciudad,
            "hora_inicio": sol.hora_inicio,
            "hora_fin": sol.hora_fin,
            "fecha": sol.fecha_evento,
            "estado": sol.estado,
            "badge": _badge_sede(sol, hoy_s, ahora_min),
            "en_curso": _en_curso(sol, hoy_s, ahora_min),
            "alerta_sin_recreador": _alerta_urgente(sol, hoy_s),
        })
    serial_sedes.sort(key=_prioridad_sede)
    sedes = serial_sedes[:LIMITE_SEDES]

    municipios_map: Dict[Tuple[str, str], Dict[str, Any]] = {}
    fuente_muni = en_ventana if ventana == "ahora" else en_cola
    for sol in fuente_muni:
        origen = origen_calendario(sol, creadores.get(sol.user_id))
        if origen == ORIGEN_PERMISO:
            continue
        if origen not in (ORIGEN_MUNICIPIO, ORIGEN_TURISMO) and not es_viaje_municipio(sol):
            continue
        tipo = "turismo" if origen == ORIGEN_TURISMO else "municipio"
        ciudad = (sol.ciudad or sol.empresa or "Municipio").strip() or "Municipio"
        clave = (tipo, ciudad)
        item = municipios_map.get(clave)
        if not item:
            municipios_map[clave] = {
                "ciudad": ciudad,
                "tipo": tipo,
                "count": 1,
                "solicitud_id": sol.id,
                "fecha": sol.fecha_evento,
            }
        else:
            item["count"] += 1
    municipios = sorted(
        municipios_map.values(),
        key=lambda m: (0 if m["tipo"] == "turismo" else 1, m["ciudad"]),
    )[:LIMITE_MUNICIPIOS]

    cotizaciones = db.query(CotizacionEvento).all()
    pendientes_cot = sum(1 for c in cotizaciones if c.estado in ESTADOS_COTIZACION_ABIERTA)
    hace_7 = ahora_local - timedelta(days=7)
    aprobadas_recientes = 0
    for cot in cotizaciones:
        if cot.estado != "aprobada":
            continue
        fecha_ref = cot.fecha_aprobacion or cot.updated_at or cot.fecha_solicitud
        if fecha_ref is None:
            aprobadas_recientes += 1
            continue
        if fecha_ref.tzinfo is None:
            aprobadas_recientes += 1
            continue
        if fecha_ref >= hace_7:
            aprobadas_recientes += 1

    etiqueta_actividades = {
        "ahora": "actividades ahora",
        "hoy": "actividades hoy",
        "7dias": "actividades en 7 días",
    }[ventana]

    return {
        "updated_at": ahora_local.isoformat(),
        "hora_local": _hora_local_etiqueta(ahora_local),
        "zona_horaria": "America/Bogota",
        "window": ventana,
        "hoy": hoy_s,
        "desde": desde_s,
        "hasta": hasta_s,
        "status": {
            "por_programar": por_programar,
            "reprogramaciones": reprogramaciones,
            "sin_recreador": sin_recreador,
            "actividades": actividades,
            "actividades_label": etiqueta_actividades,
        },
        "estaciones": {
            "mercadeo": {
                "radicadas": len(radicadas),
                "validadas": validadas,
                "en_validacion": en_validacion,
                "entre_areas": len(entre_areas),
                "deportes": deportes,
                "destino": {"tab": "lista"},
            },
            "torre": {
                "por_programar": por_programar,
                "sin_recreador": sin_recreador,
                "en_agenda": en_agenda,
                "requiere_atencion": bool(sin_recreador or por_programar),
                "destino": {"tab": "lista", "estado": ESTADO_PENDIENTE},
            },
            "salida": {
                "en_servicio": len(ids_en_servicio),
                "disponibles": disponibles,
                "permiso": len(ids_con_permiso),
                "destino": {"tab": "calendario"},
            },
            "sedes": {
                "items": sedes,
                "vacio": len(sedes) == 0,
                "destino": {"tab": "calendario"},
            },
            "municipios": {
                "items": municipios,
                "vacio": len(municipios) == 0,
                "destino": {"tab": "calendario"},
            },
            "cotizaciones": {
                "pendientes": pendientes_cot,
                "aprobadas_recientes": aprobadas_recientes,
                "destino": {"tab": "cotizaciones"},
            },
        },
    }
