"""Mapa Operativo 2D de Inicio para Secretaría y Jefes.

Una sola pasada sobre SQLite arma la barra de estado y las siete estaciones.
La zona horaria es siempre America/Bogota. No usa WebGL ni agregados 3D.
"""
from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Sequence, Tuple
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session, noload

from app.core.estados import (
    ESTADO_CANCELADO,
    ESTADO_DEVUELTA_RECREACION,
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
    es_solicitud_turismo,
    es_viaje_municipio,
    normalizar,
    origen_calendario,
)
from app.models.cotizacion_evento import CotizacionEvento
from app.models.solicitud import Solicitud, SolicitudHistorial, solicitud_recreadores
from app.models.user import User
from app.services.solicitud_service import excluir_administrativas

VENTANAS = ("ahora", "hoy", "7dias")
LIMITE_SEDES = 4
LIMITE_MUNICIPIOS = 8
LIMITE_DESTINOS = 8
LIMITE_FLUJOS = 8
LIMITE_INSPECTOR = 16
# Parques, balnearios y destinos del catálogo de Turismo. Prado entra aquí
# aunque la solicitud no traiga la palabra Turismo.
TOKENS_DESTINO_TURISTICO = (
    "PRADO",
    "REPRESA DE PRADO",
    "CAIKE",
    "PARQUE CAIKE",
    "LAGOS CLUB",
    "CENTRO VACACIONAL",
    "PISCILAGO",
    "PARQUE DEL CAFE",
    "TOMOGO",
    "CAFAM",
    "GUATAPE",
    "NORCASIA",
    "RIO CLARO",
    "IKARUS",
    "FALAN",
    "MURILLO",
    "CASA AL REVES",
    "CANON DEL COMBEIMA",
    "TOLU",
    "COVENAS",
    "SANTA MARTA",
    "PASADIA",
    "BALNEARIO",
    "CARMEN DE APICALA",
)
ESTADOS_COTIZACION_ABIERTA = ("por_cotizar", "cotizando", "en_vobo", "por_corregir")
ESTADOS_EXCLUIDOS = (ESTADO_ELIMINADO, ESTADO_CANCELADO)
ESTADOS_EN_AGENDA = (ESTADO_PROGRAMADO, ESTADO_FINALIZADO)
ESTADOS_DEVUELTOS = (ESTADO_POR_CORREGIR, ESTADO_DEVUELTA_RECREACION)
ZONA_BOGOTA = ZoneInfo("America/Bogota")
ZONA_UTC = ZoneInfo("UTC")
ACCIONES_ENTRANTES = {
    "creada",
    "radicada",
    "radicada_enlace",
    "confirmada_gestor",
    "aprobada",
    "solucionada_gestor",
    "reenviada_promotor",
    "corregida",
}
ACCIONES_DEVUELTAS = {
    "devuelta",
    "devuelta_recreacion",
    "devuelta_gestor",
    "devuelta_al_promotor",
}
ACCIONES_DESPACHO = {"asignada", "recreadores_modificados"}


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


def _texto_solicitud(sol: Solicitud) -> str:
    partes = (
        sol.empresa,
        sol.ciudad,
        sol.direccion,
        sol.contacto,
        sol.observaciones,
        sol.tipo_servicio,
        sol.area_solicitante,
        getattr(sol, "user_cargo", None),
        getattr(sol, "user_empresa", None),
    )
    return " ".join(normalizar(p) for p in partes if p)


def _es_turismo_mapa(sol: Solicitud, creador: Optional[User] = None) -> bool:
    """Turismo por origen, cargo/área, tipo o destino turístico conocido."""
    if es_solicitud_turismo(sol, creador):
        return True
    if "TURISMO" in normalizar(sol.tipo_servicio):
        return True
    if "TURISMO" in normalizar(sol.area_solicitante):
        return True
    if "PASADIA" in normalizar(sol.tipo_servicio):
        return True
    texto = _texto_solicitud(sol)
    return any(token in texto for token in TOKENS_DESTINO_TURISTICO)


def _estacion_campo(sol: Solicitud, creador: Optional[User] = None) -> Optional[str]:
    """Destino operativo: turismo, municipios o empresas. None si es permiso."""
    if origen_calendario(sol, creador) == ORIGEN_PERMISO:
        return None
    if _es_turismo_mapa(sol, creador):
        return "turismo"
    if es_viaje_municipio(sol):
        return "municipios"
    return "empresas"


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


def _a_bogota(valor: Any) -> Optional[datetime]:
    if valor is None:
        return None
    if isinstance(valor, str):
        try:
            valor = datetime.fromisoformat(valor.replace("Z", "+00:00"))
        except ValueError:
            return None
    if not isinstance(valor, datetime):
        return None
    if valor.tzinfo is None:
        # SQLite guarda naive; se ancla a UTC y se pasa a America/Bogota.
        return valor.replace(tzinfo=ZONA_UTC).astimezone(ZONA_BOGOTA)
    return valor.astimezone(ZONA_BOGOTA)


def _iso(valor: Optional[datetime], fallback: datetime) -> str:
    local = valor or fallback
    if local.tzinfo is None:
        local = local.replace(tzinfo=ZONA_BOGOTA)
    return local.isoformat()


def _ts_en_ventana(ts: Optional[datetime], ventana: str, ahora_local: datetime, hoy) -> bool:
    if ts is None:
        return False
    local = _a_bogota(ts)
    if local is None:
        return False
    if ventana == "ahora":
        delta = ahora_local - local
        return timedelta(minutes=-5) <= delta <= timedelta(hours=4)
    if ventana == "hoy":
        return local.date() == hoy
    return (hoy - timedelta(days=6)) <= local.date() <= hoy


def _es_deportes(sol: Solicitud) -> bool:
    if bool(sol.es_entre_areas):
        return True
    return (sol.area_solicitante or "").strip() == "Deportes"


def _origen_ruta(sol: Solicitud, creador: Optional[User]) -> Optional[str]:
    destino = _estacion_campo(sol, creador)
    if destino == "turismo":
        return ORIGEN_TURISMO
    if destino == "municipios":
        return ORIGEN_MUNICIPIO
    return None


def _flujo(
    *,
    fid: str,
    desde: str,
    hacia: str,
    direccion: str,
    etiqueta: str,
    detalle: str,
    tono: str,
    timestamp: str,
) -> Dict[str, Any]:
    return {
        "id": fid,
        "desde": desde,
        "hacia": hacia,
        "direccion": direccion,
        "etiqueta": etiqueta,
        "detalle": detalle,
        "tono": tono,
        "timestamp": timestamp,
    }


def _serial_actividad(
    sol: Solicitud,
    recreadores_map: Dict[int, List[int]],
    hoy_s: str,
    ahora_min: int,
) -> Dict[str, Any]:
    asignados = recreadores_map.get(sol.id, [])
    return {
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
        "recreadores": len(asignados),
        "cantidad_recreadores": sol.cantidad_recreadores or 0,
        "tipo_servicio": sol.tipo_servicio,
        "area_solicitante": sol.area_solicitante,
        "motivo_alerta": sol.alerta_sin_recreador_motivo,
    }


def _cable(volumen: int, etiqueta: str, sin_recreador: int = 0) -> Dict[str, Any]:
    alerta = sin_recreador > 0
    return {
        "volumen": volumen,
        "etiqueta": f"! {sin_recreador} sin recreador" if alerta else etiqueta,
        "etiqueta_volumen": etiqueta,
        "sin_recreador": sin_recreador,
        "alerta": alerta,
    }


def _detalle_solicitud(sol: Solicitud) -> str:
    empresa = (sol.empresa or "Solicitud").strip() or "Solicitud"
    ciudad = (sol.ciudad or "").strip()
    if ciudad and ciudad.lower() not in empresa.lower():
        return f"{empresa} · {ciudad}"
    return empresa


def _solicitud_visible_en_flujos(
    sol: Solicitud,
    ventana: str,
    hoy_s: str,
    hasta_s: str,
    ahora_min: int,
    ahora_local: datetime,
    hoy,
) -> bool:
    if ventana == "ahora":
        return (
            _en_curso(sol, hoy_s, ahora_min)
            or _alerta_urgente(sol, hoy_s)
            or _ts_en_ventana(sol.created_at, "ahora", ahora_local, hoy)
            or _ts_en_ventana(sol.fecha_validacion_comercial, "ahora", ahora_local, hoy)
            or _ts_en_ventana(sol.alerta_sin_recreador_en, "ahora", ahora_local, hoy)
        )
    if _en_ventana(sol, ventana, hoy_s, hasta_s, ahora_min):
        return True
    return _ts_en_ventana(sol.created_at, ventana, ahora_local, hoy)


def _armar_flujos_recientes(
    db: Session,
    *,
    todas: Sequence[Solicitud],
    creadores: Dict[int, User],
    recreadores_map: Dict[int, List[int]],
    cotizaciones: Sequence[CotizacionEvento],
    ventana: str,
    ahora_local: datetime,
    hoy,
    hoy_s: str,
    hasta_s: str,
    ahora_min: int,
) -> List[Dict[str, Any]]:
    candidatos: List[Tuple[datetime, Dict[str, Any]]] = []
    vistos = set()

    def agregar(ts: Optional[datetime], item: Dict[str, Any], clave: Tuple) -> None:
        if clave in vistos:
            return
        local = _a_bogota(ts) or ahora_local
        vistos.add(clave)
        candidatos.append((local, item))

    sols_por_id = {s.id: s for s in todas}
    ids = list(sols_por_id)
    historial: List[SolicitudHistorial] = []
    if ids:
        historial = (
            db.query(SolicitudHistorial)
            .filter(SolicitudHistorial.solicitud_id.in_(ids))
            .order_by(SolicitudHistorial.created_at.desc())
            .limit(80)
            .all()
        )

    for fila in historial:
        sol = sols_por_id.get(fila.solicitud_id)
        if not sol or sol.estado in ESTADOS_EXCLUIDOS:
            continue
        creador = creadores.get(sol.user_id)
        origen = origen_calendario(sol, creador)
        if origen == ORIGEN_PERMISO:
            continue
        ts = fila.created_at
        visible = _solicitud_visible_en_flujos(
            sol, ventana, hoy_s, hasta_s, ahora_min, ahora_local, hoy
        ) or _ts_en_ventana(ts, ventana, ahora_local, hoy)
        if not visible:
            continue

        accion = (fila.accion or "").strip()
        ruta = _origen_ruta(sol, creador)
        detalle = _detalle_solicitud(sol)
        stamp = _iso(_a_bogota(ts), ahora_local)

        if accion in ACCIONES_DEVUELTAS or (fila.estado_nuevo in ESTADOS_DEVUELTOS):
            agregar(ts, _flujo(
                fid=f"hist-{fila.id}",
                desde="torre",
                hacia="mercadeo",
                direccion="saliente",
                etiqueta="Devuelta por corregir",
                detalle=detalle,
                tono="danger",
                timestamp=stamp,
            ), ("sol", sol.id, "devuelta"))
            continue

        if accion == "recreador_desasignado" or _alerta_urgente(sol, hoy_s):
            destino = _estacion_campo(sol, creador) or "empresas"
            agregar(ts, _flujo(
                fid=f"hist-{fila.id}",
                desde="grupo_recreadores",
                hacia=destino,
                direccion="saliente",
                etiqueta="Alerta urgente sin recreador",
                detalle=detalle,
                tono="danger",
                timestamp=stamp,
            ), ("sol", sol.id, "alerta"))
            continue

        if accion in ACCIONES_DESPACHO:
            agregar(ts, _flujo(
                fid=f"hist-{fila.id}-despacho",
                desde="torre",
                hacia="grupo_recreadores",
                direccion="saliente",
                etiqueta="Recreadores despachados",
                detalle=detalle,
                tono="indigo",
                timestamp=stamp,
            ), ("sol", sol.id, "despacho"))
            destino = _estacion_campo(sol, creador) or "empresas"
            if destino == "turismo":
                tono, etiqueta = "rose", "Turismo programado"
            elif destino == "municipios":
                tono, etiqueta = "teal", "Desplazamiento a municipio"
            else:
                tono, etiqueta = "emerald", "Actividad en empresa"
            agregar(ts, _flujo(
                fid=f"hist-{fila.id}",
                desde="grupo_recreadores",
                hacia=destino,
                direccion="saliente",
                etiqueta=etiqueta,
                detalle=detalle,
                tono=tono,
                timestamp=stamp,
            ), ("sol", sol.id, "campo"))
            continue

        if accion in ACCIONES_ENTRANTES:
            if ruta:
                tono = "rose" if ruta == ORIGEN_TURISMO else "teal"
                etiqueta = "Solicitud de Turismo" if ruta == ORIGEN_TURISMO else "Solicitud de municipio"
                agregar(ts, _flujo(
                    fid=f"hist-{fila.id}",
                    desde="mercadeo",
                    hacia="torre",
                    direccion="entrante",
                    etiqueta=etiqueta,
                    detalle=detalle,
                    tono=tono,
                    timestamp=stamp,
                ), ("sol", sol.id, "ruta-entrada"))
            elif _es_deportes(sol):
                agregar(ts, _flujo(
                    fid=f"hist-{fila.id}",
                    desde="mercadeo",
                    hacia="torre",
                    direccion="entrante",
                    etiqueta="Deportes",
                    detalle=detalle,
                    tono="emerald",
                    timestamp=stamp,
                ), ("sol", sol.id, "deportes"))
            else:
                validada = accion in {"confirmada_gestor", "aprobada"} or sol.estado != ESTADO_VALIDACION
                agregar(ts, _flujo(
                    fid=f"hist-{fila.id}",
                    desde="mercadeo",
                    hacia="torre",
                    direccion="entrante",
                    etiqueta="Solicitud empresarial validada" if validada else "Solicitud comercial radicada",
                    detalle=detalle,
                    tono="emerald" if validada else "amber",
                    timestamp=stamp,
                ), ("sol", sol.id, "comercial"))

    for sol in todas:
        if sol.estado in ESTADOS_EXCLUIDOS:
            continue
        creador = creadores.get(sol.user_id)
        if origen_calendario(sol, creador) == ORIGEN_PERMISO:
            continue
        if not _solicitud_visible_en_flujos(
            sol, ventana, hoy_s, hasta_s, ahora_min, ahora_local, hoy
        ):
            continue

        ruta = _origen_ruta(sol, creador)
        detalle = _detalle_solicitud(sol)
        ts_base = sol.fecha_validacion_comercial or sol.created_at or ahora_local
        stamp = _iso(_a_bogota(ts_base) or ahora_local, ahora_local)

        if sol.estado in ESTADOS_DEVUELTOS:
            agregar(ts_base, _flujo(
                fid=f"sol-{sol.id}-devuelta",
                desde="torre",
                hacia="mercadeo",
                direccion="saliente",
                etiqueta="Devuelta por corregir",
                detalle=detalle,
                tono="danger",
                timestamp=stamp,
            ), ("sol", sol.id, "devuelta"))

        destino_campo = _estacion_campo(sol, creador) or "empresas"

        if _alerta_urgente(sol, hoy_s):
            ts_alerta = sol.alerta_sin_recreador_en or ts_base
            agregar(ts_alerta, _flujo(
                fid=f"sol-{sol.id}-alerta",
                desde="grupo_recreadores",
                hacia=destino_campo,
                direccion="saliente",
                etiqueta="Alerta urgente sin recreador",
                detalle=detalle,
                tono="danger",
                timestamp=_iso(_a_bogota(ts_alerta) or ahora_local, ahora_local),
            ), ("sol", sol.id, "alerta"))

        if _en_curso(sol, hoy_s, ahora_min):
            if destino_campo == "turismo":
                etiqueta_curso, tono_curso = "Turismo en curso", "rose"
            elif destino_campo == "municipios":
                etiqueta_curso, tono_curso = "Desplazamiento en curso", "teal"
            else:
                etiqueta_curso, tono_curso = "Actividad en curso en Ibagué", "emerald"
            agregar(ahora_local, _flujo(
                fid=f"sol-{sol.id}-curso",
                desde="grupo_recreadores",
                hacia=destino_campo,
                direccion="saliente",
                etiqueta=etiqueta_curso,
                detalle=detalle,
                tono=tono_curso,
                timestamp=_iso(ahora_local, ahora_local),
            ), ("sol", sol.id, "curso"))

        asignados = recreadores_map.get(sol.id, [])
        despachada = sol.estado == ESTADO_PROGRAMADO and (
            bool(asignados) or destino_campo in ("municipios", "turismo")
        )
        if despachada:
            agregar(ts_base, _flujo(
                fid=f"sol-{sol.id}-despacho",
                desde="torre",
                hacia="grupo_recreadores",
                direccion="saliente",
                etiqueta="Recreadores despachados",
                detalle=detalle,
                tono="indigo",
                timestamp=stamp,
            ), ("sol", sol.id, "despacho"))
        if despachada and not _en_curso(sol, hoy_s, ahora_min):
            if destino_campo == "turismo":
                tono, etiqueta = "rose", "Turismo programado"
            elif destino_campo == "municipios":
                tono, etiqueta = "teal", "Desplazamiento a municipio"
            else:
                tono, etiqueta = "emerald", "Actividad en empresa"
            agregar(ts_base, _flujo(
                fid=f"sol-{sol.id}-campo",
                desde="grupo_recreadores",
                hacia=destino_campo,
                direccion="saliente",
                etiqueta=etiqueta,
                detalle=detalle,
                tono=tono,
                timestamp=stamp,
            ), ("sol", sol.id, "campo"))

        if ruta and sol.estado in (ESTADO_VALIDACION, ESTADO_PENDIENTE, ESTADO_PROGRAMADO, *ESTADOS_DEVUELTOS):
            tono = "rose" if ruta == ORIGEN_TURISMO else "teal"
            etiqueta = "Solicitud de Turismo" if ruta == ORIGEN_TURISMO else "Solicitud de municipio"
            agregar(sol.created_at or ts_base, _flujo(
                fid=f"sol-{sol.id}-ruta-in",
                desde="mercadeo",
                hacia="torre",
                direccion="entrante",
                etiqueta=etiqueta,
                detalle=detalle,
                tono=tono,
                timestamp=_iso(_a_bogota(sol.created_at) or ahora_local, ahora_local),
            ), ("sol", sol.id, "ruta-entrada"))
        elif _es_deportes(sol):
            agregar(sol.created_at or ts_base, _flujo(
                fid=f"sol-{sol.id}-deportes",
                desde="mercadeo",
                hacia="torre",
                direccion="entrante",
                etiqueta="Deportes",
                detalle=detalle,
                tono="emerald",
                timestamp=_iso(_a_bogota(sol.created_at) or ahora_local, ahora_local),
            ), ("sol", sol.id, "deportes"))
        elif sol.estado in (ESTADO_VALIDACION, ESTADO_PENDIENTE) or sol.estado in ESTADOS_VALIDADOS_COMERCIALMENTE:
            if sol.estado == ESTADO_PROGRAMADO and asignados:
                pass
            else:
                validada = sol.estado != ESTADO_VALIDACION
                agregar(ts_base, _flujo(
                    fid=f"sol-{sol.id}-comercial",
                    desde="mercadeo",
                    hacia="torre",
                    direccion="entrante",
                    etiqueta="Solicitud empresarial validada" if validada else "Solicitud comercial radicada",
                    detalle=detalle,
                    tono="emerald" if validada else "amber",
                    timestamp=stamp,
                ), ("sol", sol.id, "comercial"))

    for cot in cotizaciones:
        ts_cot = cot.fecha_aprobacion or cot.updated_at or cot.fecha_solicitud or cot.created_at
        fecha_tent = cot.fecha_tentativa or ""
        en_ventana_cot = _ts_en_ventana(ts_cot, ventana, ahora_local, hoy)
        if ventana == "hoy":
            en_ventana_cot = en_ventana_cot or fecha_tent == hoy_s
        elif ventana == "7dias":
            en_ventana_cot = en_ventana_cot or (hoy_s <= fecha_tent <= hasta_s)
        elif ventana == "ahora":
            en_ventana_cot = en_ventana_cot or cot.estado in ESTADOS_COTIZACION_ABIERTA
        if not en_ventana_cot and cot.estado not in ESTADOS_COTIZACION_ABIERTA and cot.estado != "aprobada":
            continue
        if cot.estado == "aprobada" and not en_ventana_cot:
            # Aprobadas recientes (7 días) siguen visibles como en la estación.
            local = _a_bogota(ts_cot)
            if local is None or local < (ahora_local - timedelta(days=7)):
                if ts_cot is not None and getattr(ts_cot, "tzinfo", True) is not None:
                    continue
        detalle = (cot.empresa or cot.radicado or "Cotización").strip()
        stamp = _iso(_a_bogota(ts_cot) or ahora_local, ahora_local)
        if cot.estado == "aprobada":
            agregar(ts_cot, _flujo(
                fid=f"cot-{cot.id}-aprobada",
                desde="cotizaciones",
                hacia="torre",
                direccion="entrante",
                etiqueta="Cotización aprobada lista para programar",
                detalle=detalle,
                tono="amber",
                timestamp=stamp,
            ), ("cot", cot.id, "aprobada"))
        elif cot.estado in ESTADOS_COTIZACION_ABIERTA:
            agregar(ts_cot, _flujo(
                fid=f"cot-{cot.id}-pendiente",
                desde="torre",
                hacia="cotizaciones",
                direccion="saliente",
                etiqueta="Cotización pendiente / en seguimiento",
                detalle=detalle,
                tono="amber",
                timestamp=stamp,
            ), ("cot", cot.id, "pendiente"))

    candidatos.sort(key=lambda par: par[0], reverse=True)
    return [item for _, item in candidatos[:LIMITE_FLUJOS]]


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
        if _estacion_campo(s, creadores.get(s.user_id)) == "empresas"
        and s.estado in (ESTADO_PENDIENTE, ESTADO_PROGRAMADO, ESTADO_FINALIZADO, ESTADO_POR_CORREGIR)
    ]
    # Alertas de hoy en Ibagué también entran aunque la ventana sea "ahora".
    if ventana == "ahora":
        extras = [
            s for s in en_cola
            if _estacion_campo(s, creadores.get(s.user_id)) == "empresas"
            and _alerta_urgente(s, hoy_s)
            and s not in sedes_candidatas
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
            "recreadores": len(recreadores_map.get(sol.id, [])),
            "cantidad_recreadores": sol.cantidad_recreadores or 0,
        })
    serial_sedes.sort(key=_prioridad_sede)
    sedes = serial_sedes[:LIMITE_SEDES]
    empresas_sin_recreador = sum(1 for item in serial_sedes if item.get("alerta_sin_recreador"))
    empresas_total = len(serial_sedes)

    municipios_map: Dict[str, Dict[str, Any]] = {}
    destinos_map: Dict[str, Dict[str, Any]] = {}
    sols_municipios: List[Solicitud] = []
    sols_turismo: List[Solicitud] = []
    fuente_muni = en_ventana if ventana == "ahora" else en_cola
    for sol in fuente_muni:
        creador = creadores.get(sol.user_id)
        campo = _estacion_campo(sol, creador)
        if campo not in ("municipios", "turismo"):
            continue
        ciudad = (sol.ciudad or sol.empresa or ("Destino" if campo == "turismo" else "Municipio")).strip()
        ciudad = ciudad or ("Destino" if campo == "turismo" else "Municipio")
        destino_map = destinos_map if campo == "turismo" else municipios_map
        if campo == "turismo":
            sols_turismo.append(sol)
        else:
            sols_municipios.append(sol)
        alerta = _alerta_urgente(sol, hoy_s)
        item = destino_map.get(ciudad)
        if not item:
            destino_map[ciudad] = {
                "ciudad": ciudad,
                "tipo": "turismo" if campo == "turismo" else "municipio",
                "count": 1,
                "solicitud_id": sol.id,
                "fecha": sol.fecha_evento,
                "sin_recreador": 1 if alerta else 0,
            }
        else:
            item["count"] += 1
            if alerta:
                item["sin_recreador"] = int(item.get("sin_recreador") or 0) + 1
    municipios = sorted(municipios_map.values(), key=lambda m: m["ciudad"])[:LIMITE_MUNICIPIOS]
    destinos_turisticos = sorted(destinos_map.values(), key=lambda m: m["ciudad"])[:LIMITE_DESTINOS]
    municipios_sin_recreador = sum(1 for s in sols_municipios if _alerta_urgente(s, hoy_s))
    turismo_sin_recreador = sum(1 for s in sols_turismo if _alerta_urgente(s, hoy_s))
    municipios_total = sum(int(m.get("count") or 0) for m in municipios_map.values())
    turismo_total = sum(int(m.get("count") or 0) for m in destinos_map.values())
    despachados = sum(
        1 for s in (en_ventana if ventana == "ahora" else en_cola)
        if s.estado == ESTADO_PROGRAMADO and (
            recreadores_map.get(s.id) or _estacion_campo(s, creadores.get(s.user_id)) in ("municipios", "turismo")
        )
    )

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
    sufijo_ventana = {"ahora": "ahora", "hoy": "hoy", "7dias": "7 días"}[ventana]

    inspector_mercadeo = [
        _serial_actividad(s, recreadores_map, hoy_s, ahora_min)
        for s in radicadas[:LIMITE_INSPECTOR]
    ]
    inspector_torre_alertas = [
        _serial_actividad(s, recreadores_map, hoy_s, ahora_min)
        for s in en_cola if _alerta_urgente(s, hoy_s)
    ][:LIMITE_INSPECTOR]
    inspector_torre = [
        _serial_actividad(s, recreadores_map, hoy_s, ahora_min)
        for s in sorted(
            [s for s in en_cola if s.estado == ESTADO_PENDIENTE or _alerta_urgente(s, hoy_s)],
            key=lambda s: (0 if _alerta_urgente(s, hoy_s) else 1, s.hora_inicio or "", s.id),
        )
    ][:LIMITE_INSPECTOR]
    inspector_empresas = [
        _serial_actividad(s, recreadores_map, hoy_s, ahora_min)
        for s in sorted(
            sedes_candidatas,
            key=lambda s: _prioridad_sede({
                "badge": _badge_sede(s, hoy_s, ahora_min),
                "fecha": s.fecha_evento,
                "hora_inicio": s.hora_inicio,
                "solicitud_id": s.id,
            }),
        )
    ][:LIMITE_INSPECTOR]
    inspector_municipios = [
        _serial_actividad(s, recreadores_map, hoy_s, ahora_min)
        for s in sorted(sols_municipios, key=lambda s: (s.ciudad or "", s.hora_inicio or "", s.id))
    ][:LIMITE_INSPECTOR]
    inspector_turismo = [
        _serial_actividad(s, recreadores_map, hoy_s, ahora_min)
        for s in sorted(sols_turismo, key=lambda s: (s.ciudad or "", s.hora_inicio or "", s.id))
    ][:LIMITE_INSPECTOR]

    inspector_cotizaciones = []
    for cot in sorted(
        cotizaciones,
        key=lambda c: (0 if c.estado in ESTADOS_COTIZACION_ABIERTA else 1, c.empresa or ""),
    ):
        if cot.estado not in ESTADOS_COTIZACION_ABIERTA and cot.estado != "aprobada":
            continue
        inspector_cotizaciones.append({
            "cotizacion_id": cot.id,
            "empresa": cot.empresa,
            "radicado": cot.radicado,
            "estado": cot.estado,
            "linea": cot.linea,
            "fecha": cot.fecha_tentativa,
            "pax": cot.pax,
        })
        if len(inspector_cotizaciones) >= LIMITE_INSPECTOR:
            break

    inspector_grupo = []
    for rec in sorted(recreadores_activos, key=lambda u: (u.full_name or u.username or "")):
        if rec.id in ids_en_servicio:
            estado_rec = "en_servicio"
        elif rec.id in ids_con_permiso:
            estado_rec = "permiso"
        else:
            estado_rec = "disponible"
        inspector_grupo.append({
            "id": rec.id,
            "nombre": rec.full_name or rec.username,
            "estado": estado_rec,
        })

    cables = {
        "mercadeo": _cable(len(radicadas), f"{len(radicadas)} →"),
        "cotizaciones": _cable(
            pendientes_cot or aprobadas_recientes,
            f"{pendientes_cot or aprobadas_recientes} ↔",
        ),
        "grupo": _cable(despachados, f"{despachados} despachados ↓"),
        "empresas": _cable(empresas_total, f"{empresas_total} {sufijo_ventana} ↓", empresas_sin_recreador),
        "municipios": _cable(municipios_total, f"{municipios_total} viajes ↓", municipios_sin_recreador),
        "turismo": _cable(turismo_total, f"{turismo_total} turismo ↓", turismo_sin_recreador),
    }

    inspector = {
        "mercadeo": {
            "titulo": "Mercadeo",
            "subtitulo": f"{len(radicadas)} radicadas",
            "alertas": [],
            "items": inspector_mercadeo,
            "abrir": {"tab": "lista"},
            "abrir_label": "Abrir en Solicitudes →",
        },
        "torre": {
            "titulo": "Torre de Control · Secretaría",
            "subtitulo": f"{por_programar} por programar · {sin_recreador} sin recreador",
            "alertas": inspector_torre_alertas,
            "items": inspector_torre,
            "abrir": {"tab": "lista", "estado": ESTADO_PENDIENTE},
            "abrir_label": "Abrir en Solicitudes →",
        },
        "cotizaciones": {
            "titulo": "Cotizaciones",
            "subtitulo": f"{pendientes_cot} pendientes",
            "alertas": [],
            "items": inspector_cotizaciones,
            "abrir": {"tab": "cotizaciones"},
            "abrir_label": "Abrir en Cotizaciones →",
        },
        "grupo_recreadores": {
            "titulo": "Grupo Recreadores",
            "subtitulo": f"{len(ids_en_servicio)} en servicio · {disponibles} disponibles",
            "alertas": inspector_torre_alertas,
            "items": inspector_grupo,
            "abrir": {"tab": "calendario"},
            "abrir_label": "Abrir en Calendario →",
        },
        "empresas": {
            "titulo": "Empresas · Ibagué",
            "subtitulo": f"{empresas_total} {sufijo_ventana}",
            "alertas": [i for i in inspector_empresas if i.get("alerta_sin_recreador")],
            "items": inspector_empresas,
            "abrir": {"tab": "lista"},
            "abrir_label": "Abrir en Solicitudes →",
        },
        "municipios": {
            "titulo": "Municipios",
            "subtitulo": f"{municipios_total} viajes",
            "alertas": [i for i in inspector_municipios if i.get("alerta_sin_recreador")],
            "items": inspector_municipios,
            "abrir": {"tab": "calendario"},
            "abrir_label": "Abrir en Calendario →",
        },
        "destinos_turisticos": {
            "titulo": "Destinos Turísticos",
            "subtitulo": f"{turismo_total} {sufijo_ventana}",
            "alertas": [i for i in inspector_turismo if i.get("alerta_sin_recreador")],
            "items": inspector_turismo,
            "abrir": {"tab": "calendario"},
            "abrir_label": "Abrir en Calendario →",
        },
    }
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
            "grupo_recreadores": {
                "en_servicio": len(ids_en_servicio),
                "disponibles": disponibles,
                "permiso": len(ids_con_permiso),
                "destino": {"tab": "calendario"},
            },
            "sedes": {
                "items": sedes,
                "vacio": len(sedes) == 0,
                "total": empresas_total,
                "sin_recreador": empresas_sin_recreador,
                "destino": {"tab": "calendario"},
            },
            "empresas": {
                "items": sedes,
                "vacio": len(sedes) == 0,
                "total": empresas_total,
                "sin_recreador": empresas_sin_recreador,
                "destino": {"tab": "calendario"},
            },
            "municipios": {
                "items": municipios,
                "vacio": len(municipios) == 0,
                "total": municipios_total,
                "sin_recreador": municipios_sin_recreador,
                "destino": {"tab": "calendario"},
            },
            "destinos_turisticos": {
                "items": destinos_turisticos,
                "vacio": len(destinos_turisticos) == 0,
                "total": turismo_total,
                "sin_recreador": turismo_sin_recreador,
                "destino": {"tab": "calendario"},
            },
            "cotizaciones": {
                "pendientes": pendientes_cot,
                "aprobadas_recientes": aprobadas_recientes,
                "destino": {"tab": "cotizaciones"},
            },
        },
        "cables": cables,
        "inspector": inspector,
        "flujos_recientes": _armar_flujos_recientes(
            db,
            todas=todas,
            creadores=creadores,
            recreadores_map=recreadores_map,
            cotizaciones=cotizaciones,
            ventana=ventana,
            ahora_local=ahora_local,
            hoy=hoy,
            hoy_s=hoy_s,
            hasta_s=hasta_s,
            ahora_min=ahora_min,
        ),
    }
