"""Agregado liviano del Dashboard 3D para Secretaría y Jefes.

Una sola respuesta alimenta la isla: contadores operativos, sedes
prioritarias, rutas a municipios/turismo y pendientes por módulo.
La zona horaria es siempre America/Bogota.
"""
from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Sequence, Tuple

from sqlalchemy.orm import Session, noload

from app.core.estados import (
    ESTADO_DEVUELTA_RECREACION,
    ESTADO_CANCELADO,
    ESTADO_ELIMINADO,
    ESTADO_FINALIZADO,
    ESTADO_PENDIENTE,
    ESTADO_POR_CORREGIR,
    ESTADO_PROGRAMADO,
    ESTADO_REPROG_COMERCIAL,
    ESTADO_REPROG_RECREACION,
    ESTADO_VALIDACION,
    ESTADOS_REPROGRAMACION_PENDIENTE,
)
from app.core.jornada import ahora_bogota
from app.core.origen_calendario import (
    ORIGEN_MUNICIPIO,
    ORIGEN_TURISMO,
    origen_calendario,
)
from app.models.cotizacion_evento import CotizacionEvento
from app.models.solicitud import Solicitud, solicitud_recreadores
from app.models.user import User
from app.services.solicitud_service import excluir_administrativas

VENTANAS = ("ahora", "hoy", "7dias")
LIMITE_SEDES = 4
LIMITE_ITEMS_MODULO = 5
ESTADOS_COTIZACION_ABIERTA = ("por_cotizar", "cotizando", "en_vobo", "por_corregir")
ESTADOS_ACTIVOS_VENTANA = (
    ESTADO_PENDIENTE,
    ESTADO_PROGRAMADO,
    ESTADO_POR_CORREGIR,
    ESTADO_VALIDACION,
    ESTADO_DEVUELTA_RECREACION,
    ESTADO_REPROG_COMERCIAL,
    ESTADO_REPROG_RECREACION,
    ESTADO_FINALIZADO,
)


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
    if sol.estado not in (ESTADO_PROGRAMADO, ESTADO_FINALIZADO):
        return False
    inicio = _minutos(sol.hora_inicio)
    fin = _minutos(sol.hora_fin)
    if inicio is None or fin is None:
        return False
    return inicio <= ahora_min <= fin


def _faltante_parcial(sol: Solicitud, asignados: int) -> bool:
    if sol.estado != ESTADO_PROGRAMADO:
        return False
    if bool(sol.alerta_sin_recreador):
        return False
    requeridos = int(sol.cantidad_recreadores or 0)
    return asignados > 0 and requeridos > 0 and asignados < requeridos


def _alerta_urgente(sol: Solicitud, hoy_s: str) -> bool:
    return bool(sol.alerta_sin_recreador) and (sol.fecha_evento or "") >= hoy_s


def _prioridad_sede(item: Dict[str, Any]) -> Tuple[int, str, str, int]:
    if item.get("alerta_sin_recreador"):
        rango = 0
    elif item.get("en_curso"):
        rango = 1
    elif item.get("faltante_parcial"):
        rango = 2
    else:
        rango = 3
    return (rango, item.get("fecha") or "", item.get("hora_inicio") or "", int(item.get("solicitud_id") or 0))


def _serial_sede(sol: Solicitud, asignados: int, hoy_s: str, ahora_min: int) -> Dict[str, Any]:
    requeridos = int(sol.cantidad_recreadores or 0)
    return {
        "solicitud_id": sol.id,
        "empresa": sol.empresa,
        "ciudad": sol.ciudad,
        "actividad": sol.tipo_servicio,
        "estado": sol.estado,
        "hora_inicio": sol.hora_inicio,
        "hora_fin": sol.hora_fin,
        "fecha": sol.fecha_evento,
        "recreadores_asignados": asignados,
        "recreadores_solicitados": requeridos,
        "alerta_sin_recreador": _alerta_urgente(sol, hoy_s),
        "faltante_parcial": _faltante_parcial(sol, asignados),
        "en_curso": _en_curso(sol, hoy_s, ahora_min),
    }


def _item_modulo(sol: Solicitud) -> Dict[str, Any]:
    return {
        "solicitud_id": sol.id,
        "empresa": sol.empresa,
        "actividad": sol.tipo_servicio,
        "ciudad": sol.ciudad,
        "estado": sol.estado,
        "fecha": sol.fecha_evento,
        "hora_inicio": sol.hora_inicio,
        "hora_fin": sol.hora_fin,
    }


def _rango_ventana(ventana: str, hoy, ahora_min: int) -> Tuple[str, str]:
    hoy_s = _ymd(hoy)
    if ventana == "7dias":
        return hoy_s, _ymd(hoy + timedelta(days=6))
    return hoy_s, hoy_s


def _por_salir(sol: Solicitud, asignados: int, hoy_s: str, ahora_min: int) -> bool:
    """Programada con recreador y todavía no llega la hora de inicio."""
    if sol.estado != ESTADO_PROGRAMADO or asignados <= 0:
        return False
    fecha = sol.fecha_evento or ""
    if fecha > hoy_s:
        return True
    if fecha < hoy_s:
        return False
    inicio = _minutos(sol.hora_inicio)
    return inicio is not None and ahora_min < inicio


def _en_distrito(sol: Solicitud, ventana: str, hoy_s: str, ahora_min: int) -> bool:
    """El distrito exterior solo abre sedes activas o ya iniciadas en la ventana."""
    if _alerta_urgente(sol, hoy_s) and ventana != "ahora":
        return True
    if ventana == "ahora":
        return _en_curso(sol, hoy_s, ahora_min)
    if sol.estado not in (ESTADO_PROGRAMADO, ESTADO_FINALIZADO) and not _alerta_urgente(sol, hoy_s):
        return False
    fecha = sol.fecha_evento or ""
    if fecha > hoy_s:
        return False
    if fecha < hoy_s:
        return False
    inicio = _minutos(sol.hora_inicio)
    if inicio is None:
        return _en_curso(sol, hoy_s, ahora_min)
    return ahora_min >= inicio


def _en_ventana(sol: Solicitud, ventana: str, hoy_s: str, hasta_s: str, ahora_min: int) -> bool:
    fecha = sol.fecha_evento or ""
    if ventana == "ahora":
        return _en_curso(sol, hoy_s, ahora_min)
    return hoy_s <= fecha <= hasta_s if ventana == "7dias" else fecha == hoy_s


def _modulo(clave: str, titulo: str, pendientes: int, items: List[Dict[str, Any]], destino: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": clave,
        "titulo": titulo,
        "pendientes": int(pendientes or 0),
        "items": items[:LIMITE_ITEMS_MODULO],
        "destino": destino,
    }


def get_dashboard_3d(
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
    desde_s, hasta_s = _rango_ventana(ventana, hoy, ahora_min)

    base = _query_base(db)
    todas = _noload_solicitud(base).all()
    ids = [s.id for s in todas]
    asignados_map = _asignados_por_ids(db, ids)
    recreadores_map = _ids_recreadores_asignados(db, ids)

    actividades_hoy = sum(
        1 for s in todas
        if (s.fecha_evento or "") == hoy_s
        and s.estado not in (ESTADO_ELIMINADO, ESTADO_CANCELADO)
    )
    asignaciones_activas = sum(
        1 for s in todas
        if s.estado == ESTADO_PROGRAMADO and asignados_map.get(s.id, 0) > 0
        and (s.fecha_evento or "") >= hoy_s
    )

    por_programar = sum(1 for s in todas if s.estado == ESTADO_PENDIENTE)
    por_corregir = sum(1 for s in todas if s.estado == ESTADO_POR_CORREGIR)
    validacion_comercial = sum(1 for s in todas if s.estado == ESTADO_VALIDACION)
    devueltas_recreacion = sum(1 for s in todas if s.estado == ESTADO_DEVUELTA_RECREACION)
    reprogramaciones_pendientes = sum(1 for s in todas if s.estado in ESTADOS_REPROGRAMACION_PENDIENTE)
    alertas_urgentes = sum(1 for s in todas if _alerta_urgente(s, hoy_s))

    en_ventana = [
        s for s in todas
        if s.estado in ESTADOS_ACTIVOS_VENTANA and _en_ventana(s, ventana, hoy_s, hasta_s, ahora_min)
    ]
    faltantes_parciales = sum(
        1 for s in en_ventana if _faltante_parcial(s, asignados_map.get(s.id, 0))
    )

    recreadores_activos = (
        db.query(User)
        .filter(User.is_recreador == True, User.is_active == True)  # noqa: E712
        .all()
    )
    recreadores_activos_total = len(recreadores_activos)
    ids_en_campo = set()
    for sol in todas:
        if _en_curso(sol, hoy_s, ahora_min) and sol.estado == ESTADO_PROGRAMADO:
            ids_en_campo.update(recreadores_map.get(sol.id, []))
    recreadores_en_campo = len(ids_en_campo)
    recreadores_disponibles = max(0, recreadores_activos_total - recreadores_en_campo)

    total_en_ventana = len(en_ventana)
    creadores = {
        u.id: u
        for u in db.query(User).filter(User.id.in_({s.user_id for s in en_ventana if s.user_id})).all()
    } if en_ventana else {}

    rutas: List[Dict[str, Any]] = []
    total_municipios = 0
    total_turismo = 0
    for sol in en_ventana:
        origen = origen_calendario(sol, creadores.get(sol.user_id))
        if origen == ORIGEN_TURISMO:
            total_turismo += 1
            rutas.append({
                "tipo": "turismo",
                "destino": sol.ciudad or sol.empresa,
                "solicitud_id": sol.id,
                "empresa": sol.empresa,
                "fecha": sol.fecha_evento,
            })
        elif origen == ORIGEN_MUNICIPIO:
            total_municipios += 1
            rutas.append({
                "tipo": "municipio",
                "destino": sol.ciudad,
                "solicitud_id": sol.id,
                "empresa": sol.empresa,
                "fecha": sol.fecha_evento,
            })

    finalizadas_ventana = sum(1 for s in en_ventana if s.estado == ESTADO_FINALIZADO)
    tasa_cierre_pct = round((finalizadas_ventana / total_en_ventana) * 100, 1) if total_en_ventana else 0.0

    cotizaciones_pendientes = int(
        db.query(CotizacionEvento)
        .filter(CotizacionEvento.estado.in_(list(ESTADOS_COTIZACION_ABIERTA)))
        .count()
        or 0
    )

    tareas_salida = [
        s for s in todas
        if _por_salir(s, asignados_map.get(s.id, 0), hoy_s, ahora_min)
        and (
            ventana == "ahora"
            or (s.fecha_evento or "") == hoy_s
            or (ventana == "7dias" and hoy_s <= (s.fecha_evento or "") <= hasta_s)
        )
    ]
    if ventana == "ahora":
        tareas_salida = [
            s for s in tareas_salida
            if (s.fecha_evento or "") == hoy_s
        ]
    tareas_salida.sort(key=lambda s: (s.fecha_evento or "", s.hora_inicio or "", s.id))
    programadas_por_salir = len(tareas_salida)

    candidatas_sede = [
        s for s in todas
        if _en_distrito(s, ventana, hoy_s, ahora_min)
        and (
            ventana != "7dias"
            or hoy_s <= (s.fecha_evento or "") <= hasta_s
            or _alerta_urgente(s, hoy_s)
        )
        and (
            ventana == "7dias"
            or (s.fecha_evento or "") == hoy_s
            or _alerta_urgente(s, hoy_s)
        )
    ]
    serial_sedes = [
        _serial_sede(s, asignados_map.get(s.id, 0), hoy_s, ahora_min)
        for s in candidatas_sede
    ]
    serial_sedes.sort(key=_prioridad_sede)
    sedes_destacadas = serial_sedes[:LIMITE_SEDES]
    sedes_restantes_count = max(0, len(serial_sedes) - len(sedes_destacadas))

    def _tomar(filtro, orden=None) -> List[Solicitud]:
        filas = [s for s in todas if filtro(s)]
        if orden:
            filas.sort(key=orden)
        else:
            filas.sort(key=lambda s: (s.fecha_evento or "", s.hora_inicio or "", s.id))
        return filas

    items_solicitudes = [_item_modulo(s) for s in _tomar(lambda s: s.estado == ESTADO_PENDIENTE)[:LIMITE_ITEMS_MODULO]]
    items_calendario = [
        _item_modulo(s) for s in _tomar(
            lambda s: s.estado == ESTADO_PROGRAMADO and (s.fecha_evento or "") >= hoy_s
        )[:LIMITE_ITEMS_MODULO]
    ]
    items_empresas = [
        _serial_sede(s, asignados_map.get(s.id, 0), hoy_s, ahora_min)
        for s in candidatas_sede[:LIMITE_ITEMS_MODULO]
    ]
    cot_filas = (
        db.query(CotizacionEvento)
        .filter(CotizacionEvento.estado.in_(list(ESTADOS_COTIZACION_ABIERTA)))
        .order_by(CotizacionEvento.fecha_solicitud.asc(), CotizacionEvento.id.asc())
        .limit(LIMITE_ITEMS_MODULO)
        .all()
    )
    items_cotizaciones = [
        {
            "cotizacion_id": c.id,
            "solicitud_id": None,
            "empresa": c.empresa,
            "actividad": "Turismo" if c.linea == "turismo" else "Eventos",
            "estado": c.estado,
            "fecha": c.fecha_tentativa,
        }
        for c in cot_filas
    ]
    items_horas = [
        _item_modulo(s) for s in _tomar(
            lambda s: _en_curso(s, hoy_s, ahora_min) and s.estado == ESTADO_PROGRAMADO
        )[:LIMITE_ITEMS_MODULO]
    ]
    items_stats = [
        _item_modulo(s) for s in _tomar(
            lambda s: s.estado == ESTADO_FINALIZADO and (s.fecha_evento or "") >= desde_s and (s.fecha_evento or "") <= hasta_s
        )[:LIMITE_ITEMS_MODULO]
    ]

    pendientes_por_modulo = {
        "solicitudes": _modulo(
            "solicitudes", "Solicitudes", por_programar + por_corregir + alertas_urgentes,
            items_solicitudes, {"tab": "lista", "estado": ESTADO_PENDIENTE},
        ),
        "calendario": _modulo(
            "calendario", "Calendario", len(items_calendario),
            items_calendario, {"tab": "calendario"},
        ),
        "empresas": _modulo(
            "empresas", "Empresas", len(sedes_destacadas) + sedes_restantes_count,
            items_empresas, {"tab": "empresas"},
        ),
        "cotizaciones": _modulo(
            "cotizaciones", "Cotizaciones", cotizaciones_pendientes,
            items_cotizaciones, {"tab": "cotizaciones"},
        ),
        "horas_extras": _modulo(
            "horas_extras", "Horas Extras y Recargos", recreadores_en_campo,
            items_horas, {"tab": "horas-extra"},
        ),
        "estadisticas": _modulo(
            "estadisticas", "Estadísticas", finalizadas_ventana,
            items_stats, {"tab": "estadisticas"},
        ),
    }

    return {
        "updated_at": ahora_local.isoformat(),
        "zona_horaria": "America/Bogota",
        "window": ventana,
        "hoy": hoy_s,
        "desde": desde_s,
        "hasta": hasta_s,
        "por_programar": por_programar,
        "por_corregir": por_corregir,
        "validacion_comercial": validacion_comercial,
        "devueltas_recreacion": devueltas_recreacion,
        "reprogramaciones_pendientes": reprogramaciones_pendientes,
        "alertas_urgentes": alertas_urgentes,
        "faltantes_parciales": faltantes_parciales,
        "recreadores_activos_total": recreadores_activos_total,
        "recreadores_en_campo": recreadores_en_campo,
        "recreadores_disponibles": recreadores_disponibles,
        "total_en_ventana": total_en_ventana,
        "total_municipios_ventana": total_municipios,
        "total_turismo_ventana": total_turismo,
        "tasa_cierre_pct": tasa_cierre_pct,
        "cotizaciones_pendientes": cotizaciones_pendientes,
        "sedes_destacadas": sedes_destacadas,
        "sedes_restantes_count": sedes_restantes_count,
        "programadas_por_salir": programadas_por_salir,
        "actividades_hoy": actividades_hoy,
        "asignaciones_activas": asignaciones_activas,
        "tareas_estacion": [_serial_sede(s, asignados_map.get(s.id, 0), hoy_s, ahora_min) for s in tareas_salida[:5]],
        "rutas_activas": rutas[:12],
        "pendientes_por_modulo": pendientes_por_modulo,
        "flujo_retorno": bool(por_corregir or reprogramaciones_pendientes or devueltas_recreacion),
    }
