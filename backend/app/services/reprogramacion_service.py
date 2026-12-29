"""Flujo versionado de reprogramación de solicitudes.

No duplica filas: enmienda la solicitud existente, guarda un snapshot
antes/después y recorre Gestor → Recreación. Un rechazo restaura fecha,
horario, actividad y recreadores originales y deja la solicitud en
programado, igual que el rechazo de una cancelación.
"""
from __future__ import annotations

import json
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.core.estados import (
    ACCION_REPROGRAMACION_APROBADA_GESTOR,
    ACCION_REPROGRAMACION_APROBADA_RECREACION,
    ACCION_REPROGRAMACION_RECHAZADA_GESTOR,
    ACCION_REPROGRAMACION_RECHAZADA_RECREACION,
    ACCION_REPROGRAMACION_SOLICITADA,
    ESTADO_POR_CORREGIR,
    ESTADO_PROGRAMADO,
    ESTADO_REPROG_COMERCIAL,
    ESTADO_REPROG_RECREACION,
    ESTADOS_REPROGRAMABLES,
    PREFIJO_RECHAZO_REPROGRAMACION,
    motivo_rechazo_reprogramacion,
)
from app.core.jornada import exigir_fecha_nueva, exigir_ventana
from app.core.roles import (
    es_gestor_comercial,
    es_jefe_mercadeo,
    es_promotor_comercial,
    es_solicitante_area,
)
from app.models.solicitud import Solicitud, SolicitudReprogramacion
from app.models.user import User
from app.schemas.solicitud import (
    ReprogramacionAprobarRecreacion,
    ReprogramacionOut,
    ReprogramacionRequest,
    SolicitudResponse,
)
from app.services.comercial_service import _exigir_gestor_de, registrar_evento


MENSAJE_SIN_CAMBIO = (
    "Debes cambiar al menos la fecha, el horario o la actividad "
    "respecto a la programación actual."
)


def es_recreacion(user: Optional[User]) -> bool:
    if not user:
        return False
    return bool(user.is_admin or user.is_super_admin)


def _texto(valor: Any) -> str:
    return "" if valor is None else str(valor).strip()


def normalizar_fecha(valor: Any) -> str:
    texto = _texto(valor)
    if not texto or texto == "0":
        return ""
    try:
        return date.fromisoformat(texto[:10]).isoformat()
    except ValueError:
        return texto


def normalizar_hora(valor: Any) -> str:
    texto = _texto(valor)
    if not texto or texto == "0":
        return ""
    for fmt in ("%H:%M", "%H:%M:%S"):
        try:
            return datetime.strptime(texto, fmt).strftime("%H:%M")
        except ValueError:
            continue
    partes = texto.split(":")
    if len(partes) >= 2:
        try:
            hora = int(partes[0])
            minuto = int(partes[1])
        except ValueError:
            return texto
        if 0 <= hora <= 23 and 0 <= minuto <= 59:
            return f"{hora:02d}:{minuto:02d}"
    return texto


def normalizar_actividad(valor: Any) -> str:
    return " ".join(_texto(valor).split())


def _campo_vacio_o_cero(valor: Any) -> bool:
    texto = _texto(valor)
    return (not texto) or texto == "0"


def _hora_valida(valor: Any) -> str:
    if _campo_vacio_o_cero(valor):
        return ""
    normalizada = normalizar_hora(valor)
    if len(normalizada) == 5 and normalizada[2] == ":":
        return normalizada
    return ""


def exigir_campos_reprogramacion(data: ReprogramacionRequest) -> None:
    fecha = normalizar_fecha(data.fecha_evento)
    if _campo_vacio_o_cero(data.fecha_evento) or not fecha:
        raise ValueError("La nueva fecha es obligatoria y debe ser una fecha válida")
    try:
        date.fromisoformat(fecha)
    except ValueError as exc:
        raise ValueError("La fecha del evento no es válida") from exc
    if _campo_vacio_o_cero(data.tipo_servicio) or not normalizar_actividad(data.tipo_servicio):
        raise ValueError("La nueva actividad es obligatoria")
    hora_inicio = _hora_valida(data.hora_inicio)
    hora_fin = _hora_valida(data.hora_fin)
    if not hora_inicio:
        raise ValueError("La hora de inicio es obligatoria y debe ser una hora válida")
    if not hora_fin:
        raise ValueError("La hora de fin es obligatoria y debe ser una hora válida")
    if hora_fin <= hora_inicio:
        raise ValueError("La hora de fin debe ser mayor a la de inicio")
    if _campo_vacio_o_cero(data.motivo):
        raise ValueError("El motivo de la reprogramación es obligatorio")


def programacion_identica(sol: Solicitud, data: ReprogramacionRequest) -> bool:
    return (
        normalizar_fecha(data.fecha_evento) == normalizar_fecha(sol.fecha_evento)
        and normalizar_hora(data.hora_inicio) == normalizar_hora(sol.hora_inicio)
        and normalizar_hora(data.hora_fin) == normalizar_hora(sol.hora_fin)
        and normalizar_actividad(data.tipo_servicio) == normalizar_actividad(sol.tipo_servicio)
    )


def _salta_jornada(user: User) -> bool:
    return es_recreacion(user)


def _salta_validacion_comercial(user: User) -> bool:
    return (
        es_recreacion(user)
        or es_jefe_mercadeo(user)
        or es_gestor_comercial(user)
        or es_solicitante_area(user)
    )


def _autorizar_reprogramacion(db: Session, sol: Solicitud, user: User) -> None:
    if es_recreacion(user) or es_jefe_mercadeo(user):
        return
    if es_gestor_comercial(user):
        if sol.user_id == user.id:
            return
        _exigir_gestor_de(db, sol, user)
        return
    if es_promotor_comercial(user):
        if sol.user_id != user.id:
            raise PermissionError("Solo puedes reprogramar tus propias solicitudes")
        return
    if es_solicitante_area(user):
        if sol.user_id != user.id:
            raise PermissionError("Solo puedes reprogramar tus propias solicitudes")
        return
    raise PermissionError("No tienes permiso para reprogramar esta solicitud")
from app.services.solicitud_service import (
    ConflictoHorarioError,
    _enrich,
    _enrich_many,
    exigir_sin_conflicto_horario,
    get_solicitud_orm,
    reservar_estado,
    update_solicitud_estado,
)
from app.services.horas_utils import horario_efectivo_de


def _ahora() -> datetime:
    return datetime.now(timezone.utc)


def _snapshot_recreadores(sol: Solicitud) -> List[Dict[str, Any]]:
    vistos = {}
    if sol.recreador_id:
        vistos[sol.recreador_id] = {
            "id": sol.recreador_id,
            "nombre": None,
        }
    for r in sol.recreadores or []:
        vistos[r.id] = {
            "id": r.id,
            "username": r.username,
            "nombre": r.full_name or r.username,
        }
    return list(vistos.values())


def _snapshot_horas(sol: Solicitud) -> Dict[str, Any]:
    return {
        "hora_inicio": sol.hora_inicio,
        "hora_fin": sol.hora_fin,
        "hora_inicio_recreador": sol.hora_inicio_recreador,
        "hora_fin_recreador": sol.hora_fin_recreador,
        "tipo_hora_extra": sol.tipo_hora_extra,
        "horas_extra": [
            {
                "recreador_id": h.recreador_id,
                "tipo": h.tipo,
                "horas": h.horas,
            }
            for h in (sol.horas_extra_clasificadas or [])
        ],
    }


def _desvincular_recreadores(sol: Solicitud) -> None:
    sol.recreador_id = None
    sol.tipo_hora_extra = None
    sol.recreadores = []
    sol.horas_extra_clasificadas = []
    sol.hora_inicio_recreador = None
    sol.hora_fin_recreador = None


def _ids_desde_snapshot(ultima: Optional[SolicitudReprogramacion]) -> List[int]:
    if not ultima:
        return []
    try:
        previos = json.loads(ultima.recreadores_anteriores or "[]")
    except (TypeError, ValueError):
        return []
    ids: List[int] = []
    for item in previos:
        rid = item.get("id") if isinstance(item, dict) else None
        if rid and rid not in ids:
            ids.append(int(rid))
    return ids


def _restaurar_programacion_original(
    db: Session,
    sol: Solicitud,
    ultima: Optional[SolicitudReprogramacion],
    actor: User,
) -> List[int]:
    """Devuelve fecha, horario, actividad, jornada y recreadores del snapshot."""
    from app.models.hora_extra import HorasExtraClasificada

    if not ultima:
        raise ValueError("No hay un snapshot de la programación original para restaurar")
    if ultima.fecha_evento_anterior:
        sol.fecha_evento = ultima.fecha_evento_anterior
    if ultima.hora_inicio_anterior:
        sol.hora_inicio = ultima.hora_inicio_anterior
    if ultima.hora_fin_anterior:
        sol.hora_fin = ultima.hora_fin_anterior
    if ultima.tipo_servicio_anterior:
        sol.tipo_servicio = ultima.tipo_servicio_anterior

    horas_snap: Dict[str, Any] = {}
    try:
        horas_snap = json.loads(ultima.horas_anteriores or "{}") or {}
    except (TypeError, ValueError):
        horas_snap = {}
    sol.hora_inicio_recreador = horas_snap.get("hora_inicio_recreador")
    sol.hora_fin_recreador = horas_snap.get("hora_fin_recreador")
    sol.tipo_hora_extra = horas_snap.get("tipo_hora_extra")

    ids = _ids_desde_snapshot(ultima)
    recreadores = []
    if ids:
        por_id = {u.id: u for u in db.query(User).filter(User.id.in_(ids)).all()}
        recreadores = [por_id[i] for i in ids if i in por_id]
    sol.recreadores = recreadores
    sol.recreador_id = recreadores[0].id if recreadores else None
    if recreadores:
        from app.services.desasignacion_service import limpiar_alerta_sin_recreador
        limpiar_alerta_sin_recreador(sol)

    sol.horas_extra_clasificadas = []
    db.flush()
    for item in horas_snap.get("horas_extra") or []:
        rid = item.get("recreador_id")
        if not rid or (ids and rid not in ids):
            continue
        sol.horas_extra_clasificadas.append(HorasExtraClasificada(
            recreador_id=rid,
            tipo=item.get("tipo") or "diurnas",
            horas=round(float(item.get("horas") or 0), 2),
            creado_por_id=actor.id,
        ))

    ids_restaurados = [r.id for r in recreadores]
    if ids_restaurados:
        inicio, fin = horario_efectivo_de(sol)
        exigir_sin_conflicto_horario(
            db, sol, ids_restaurados, inicio, fin, sol.fecha_evento,
        )
    return ids_restaurados


def serializar_reprogramacion(
    item: SolicitudReprogramacion,
    db: Optional[Session] = None,
) -> ReprogramacionOut:
    data = ReprogramacionOut.model_validate(item)
    if item.solicitado_por_id and db is not None:
        user = db.query(User).filter(User.id == item.solicitado_por_id).first()
        if user:
            data.solicitado_por_nombre = user.full_name or user.username
    return data


def _ultima(sol: Solicitud) -> Optional[SolicitudReprogramacion]:
    items = list(sol.reprogramaciones or [])
    return items[-1] if items else None


def rechazo_reprogramacion_pendiente(sol: Solicitud) -> bool:
    """True si la solicitud espera una nueva fecha tras rechazar la reprogramación."""
    if sol.estado != ESTADO_POR_CORREGIR:
        return False
    if (sol.motivo_congelacion or "").strip():
        return True
    if (sol.motivo_devolucion or "").startswith(PREFIJO_RECHAZO_REPROGRAMACION):
        return True
    ultima = _ultima(sol)
    return bool(ultima and (ultima.motivo_rechazo or "").strip())


def solicitud_es_reprogramable(sol: Solicitud) -> bool:
    """Reprogramar: solo programadas, o por corregir tras rechazo de reprogramación.

    El botón no aparece en pendiente. Tras un rechazo, Recreación, Admin,
    Super Admin, Gestor, Jefe y Promotor pueden proponer otra fecha.
    """
    from app.core.estados import ESTADO_CANCELACION_POR_APROBAR, ESTADO_CANCELADO
    if sol.estado in {ESTADO_CANCELACION_POR_APROBAR, ESTADO_CANCELADO}:
        return False
    if sol.estado in ESTADOS_REPROGRAMABLES:
        return True
    return rechazo_reprogramacion_pendiente(sol)


def solicitar_reprogramacion(
    db: Session,
    solicitud_id: int,
    actor: User,
    data: ReprogramacionRequest,
    ahora=None,
) -> SolicitudResponse:
    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        raise LookupError("Solicitud no encontrada")
    _autorizar_reprogramacion(db, sol, actor)
    if not solicitud_es_reprogramable(sol):
        raise ValueError(
            "Solo se reprograman solicitudes ya programadas, o por corregir tras un rechazo de reprogramación"
        )
    exigir_campos_reprogramacion(data)
    if programacion_identica(sol, data):
        raise ValueError(MENSAJE_SIN_CAMBIO)

    if not _salta_jornada(actor):
        exigir_ventana(sol.fecha_evento, ahora)
        exigir_fecha_nueva(data.fecha_evento, ahora)

    estado_origen = sol.estado
    estado_destino = (
        ESTADO_REPROG_RECREACION
        if _salta_validacion_comercial(actor)
        else ESTADO_REPROG_COMERCIAL
    )
    if not reservar_estado(db, sol.id, estado_origen, estado_destino):
        db.rollback()
        raise ValueError(
            "Solo se reprograman solicitudes ya programadas, o por corregir tras un rechazo de reprogramación"
        )
    db.refresh(sol)

    recreadores_previos = _snapshot_recreadores(sol)
    ids_recreadores_previos = [r["id"] for r in recreadores_previos if r.get("id")]
    # Completa nombres del recreador primario si solo venía el id.
    if recreadores_previos and db is not None:
        ids = [r["id"] for r in recreadores_previos]
        users = {u.id: u for u in db.query(User).filter(User.id.in_(ids)).all()}
        for item in recreadores_previos:
            user = users.get(item["id"])
            if user:
                item["username"] = user.username
                item["nombre"] = user.full_name or user.username

    version = (len(sol.reprogramaciones or []) + 1)
    anterior = estado_origen
    snap = SolicitudReprogramacion(
        solicitud_id=sol.id,
        version=version,
        fecha_evento_anterior=sol.fecha_evento,
        hora_inicio_anterior=sol.hora_inicio,
        hora_fin_anterior=sol.hora_fin,
        tipo_servicio_anterior=sol.tipo_servicio,
        fecha_evento_nueva=data.fecha_evento,
        hora_inicio_nueva=data.hora_inicio,
        hora_fin_nueva=data.hora_fin,
        tipo_servicio_nueva=data.tipo_servicio,
        recreadores_anteriores=json.dumps(recreadores_previos, ensure_ascii=False),
        horas_anteriores=json.dumps(_snapshot_horas(sol), ensure_ascii=False),
        estado_anterior=anterior,
        solicitado_por_id=actor.id,
        motivo=data.motivo,
        estado_circuito=estado_destino,
    )
    db.add(snap)

    sol.fecha_evento = data.fecha_evento
    sol.hora_inicio = data.hora_inicio
    sol.hora_fin = data.hora_fin
    sol.tipo_servicio = data.tipo_servicio
    sol.motivo_reprogramacion = data.motivo
    sol.motivo_congelacion = None
    sol.motivo_devolucion = None
    if es_promotor_comercial(actor):
        sol.gestor_id = actor.gestor_id or sol.gestor_id
    _desvincular_recreadores(sol)

    registrar_evento(
        db, sol, actor, ACCION_REPROGRAMACION_SOLICITADA,
        anterior, estado_destino, data.motivo,
        cambios={
            "fecha_evento_anterior": snap.fecha_evento_anterior,
            "hora_inicio_anterior": snap.hora_inicio_anterior,
            "hora_fin_anterior": snap.hora_fin_anterior,
            "tipo_servicio_anterior": snap.tipo_servicio_anterior,
            "fecha_evento_nueva": snap.fecha_evento_nueva,
            "hora_inicio_nueva": snap.hora_inicio_nueva,
            "hora_fin_nueva": snap.hora_fin_nueva,
            "tipo_servicio_nueva": snap.tipo_servicio_nueva,
            "recreadores_anteriores": recreadores_previos,
        },
    )
    from app.services.notificacion_service import notificar_reprogramacion_solicitada
    notificar_reprogramacion_solicitada(
        db, sol, actor, ids_recreadores_previos,
        hacia_recreacion=estado_destino == ESTADO_REPROG_RECREACION,
    )
    db.commit()
    db.refresh(sol)
    return _enrich(sol, db=db, viewer=actor)


def aprobar_reprogramacion_gestor(
    db: Session,
    solicitud_id: int,
    gestor: User,
) -> SolicitudResponse:
    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        raise LookupError("Solicitud no encontrada")
    _exigir_gestor_de(db, sol, gestor)
    if sol.estado != ESTADO_REPROG_COMERCIAL:
        raise ValueError("Solo se aprueban reprogramaciones en validación comercial")
    if not reservar_estado(db, sol.id, ESTADO_REPROG_COMERCIAL, ESTADO_REPROG_RECREACION):
        db.rollback()
        raise ValueError("Solo se aprueban reprogramaciones en validación comercial")
    db.refresh(sol)
    anterior = ESTADO_REPROG_COMERCIAL
    ultima = _ultima(sol)
    if ultima:
        ultima.estado_circuito = ESTADO_REPROG_RECREACION
        ultima.decidido_at = _ahora()
    registrar_evento(
        db, sol, gestor, ACCION_REPROGRAMACION_APROBADA_GESTOR,
        anterior, ESTADO_REPROG_RECREACION,
    )
    from app.services.notificacion_service import notificar_reprogramacion_aprobada_gestor
    notificar_reprogramacion_aprobada_gestor(db, sol, gestor)
    db.commit()
    db.refresh(sol)
    return _enrich(sol, db=db, viewer=gestor)


def rechazar_reprogramacion_gestor(
    db: Session,
    solicitud_id: int,
    gestor: User,
    motivo: str,
) -> SolicitudResponse:
    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        raise LookupError("Solicitud no encontrada")
    _exigir_gestor_de(db, sol, gestor)
    if sol.estado != ESTADO_REPROG_COMERCIAL:
        raise ValueError("Solo se rechazan reprogramaciones en validación comercial")
    return _devolver_por_rechazo(
        db, sol, gestor, motivo,
        ACCION_REPROGRAMACION_RECHAZADA_GESTOR,
    )


def aprobar_reprogramacion_recreacion(
    db: Session,
    solicitud_id: int,
    admin: User,
    data: ReprogramacionAprobarRecreacion,
) -> SolicitudResponse:
    if not admin.is_admin:
        raise PermissionError("Solo Recreación puede reasignar una reprogramación")
    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        raise LookupError("Solicitud no encontrada")
    if sol.estado != ESTADO_REPROG_RECREACION:
        raise ValueError("Solo se reasignan reprogramaciones aprobadas por el Gestor")
    if not reservar_estado(db, sol.id, ESTADO_REPROG_RECREACION, ESTADO_PROGRAMADO):
        db.rollback()
        raise ValueError("Solo se reasignan reprogramaciones aprobadas por el Gestor")
    db.refresh(sol)
    anterior = ESTADO_REPROG_RECREACION
    ultima = _ultima(sol)
    if ultima:
        ultima.estado_circuito = ESTADO_PROGRAMADO
        ultima.decidido_at = _ahora()
    registrar_evento(
        db, sol, admin, ACCION_REPROGRAMACION_APROBADA_RECREACION,
        anterior, ESTADO_PROGRAMADO,
    )
    db.flush()
    actualizada = update_solicitud_estado(
        db,
        solicitud_id,
        ESTADO_PROGRAMADO,
        data.recreador_ids,
        data.tipo_hora_extra,
        data.horas_extra,
        creado_por_id=admin.id,
        hora_inicio_recreador=data.hora_inicio_recreador,
        hora_fin_recreador=data.hora_fin_recreador,
        motivo_cambio_horario=data.motivo_cambio_horario,
        actor=admin,
    )
    if not actualizada:
        raise LookupError("Solicitud no encontrada")
    from app.services.notificacion_service import notificar_reprogramacion_decidida
    from app.services.solicitud_service import get_solicitud_orm as _get
    sol_final = _get(db, solicitud_id)
    ids_nuevos = []
    if sol_final:
        ids_nuevos = [r.id for r in (sol_final.recreadores or [])]
        if sol_final.recreador_id and sol_final.recreador_id not in ids_nuevos:
            ids_nuevos.append(sol_final.recreador_id)
        notificar_reprogramacion_decidida(
            db, sol_final, admin, True, ids_nuevos,
        )
        db.commit()
    return actualizada


def rechazar_reprogramacion_recreacion(
    db: Session,
    solicitud_id: int,
    admin: User,
    motivo: str,
) -> SolicitudResponse:
    if not admin.is_admin:
        raise PermissionError("Solo Recreación puede rechazar esta reprogramación")
    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        raise LookupError("Solicitud no encontrada")
    if sol.estado != ESTADO_REPROG_RECREACION:
        raise ValueError("Solo se rechazan reprogramaciones pendientes de Recreación")
    return _devolver_por_rechazo(
        db, sol, admin, motivo,
        ACCION_REPROGRAMACION_RECHAZADA_RECREACION,
    )


def _devolver_por_rechazo(
    db: Session,
    sol: Solicitud,
    actor: User,
    motivo: str,
    accion: str,
) -> SolicitudResponse:
    motivo = (motivo or "").strip()
    if not motivo:
        raise ValueError("El motivo del rechazo es obligatorio")
    anterior = sol.estado
    if not reservar_estado(db, sol.id, anterior, ESTADO_PROGRAMADO):
        db.rollback()
        raise ValueError("La reprogramación ya fue decidida")
    db.refresh(sol)
    motivo_visible = motivo_rechazo_reprogramacion(motivo)
    ultima = _ultima(sol)
    try:
        ids_restaurados = _restaurar_programacion_original(db, sol, ultima, actor)
    except (ConflictoHorarioError, ValueError):
        db.rollback()
        raise
    sol.motivo_reprogramacion = None
    sol.motivo_congelacion = None
    sol.motivo_devolucion = None
    if ultima:
        ultima.estado_circuito = ESTADO_PROGRAMADO
        ultima.motivo_rechazo = motivo
        ultima.rechazado_por_id = actor.id
        ultima.decidido_at = _ahora()
    registrar_evento(
        db, sol, actor, accion, anterior, ESTADO_PROGRAMADO, motivo_visible,
        cambios={
            "fecha_evento": sol.fecha_evento,
            "hora_inicio": sol.hora_inicio,
            "hora_fin": sol.hora_fin,
            "tipo_servicio": sol.tipo_servicio,
            "recreadores_restaurados": ids_restaurados,
            "motivo_rechazo": motivo,
        },
        resumen=(
            "Reprogramación rechazada: se restauró la fecha, el horario "
            "y los recreadores originales"
        ),
    )
    from app.services.notificacion_service import notificar_reprogramacion_decidida
    ids_aviso = list(ids_restaurados)
    if ultima and ultima.solicitado_por_id:
        ids_aviso.append(ultima.solicitado_por_id)
    notificar_reprogramacion_decidida(
        db, sol, actor, False, ids_aviso, motivo_visible,
    )
    db.commit()
    db.refresh(sol)
    return _enrich(sol, db=db, viewer=actor)


def listar_reprogramaciones_recreacion(db: Session, viewer=None) -> List[Dict[str, Any]]:
    sols = (
        db.query(Solicitud)
        .filter(Solicitud.estado == ESTADO_REPROG_RECREACION)
        .order_by(Solicitud.fecha_evento, Solicitud.hora_inicio)
        .all()
    )
    users = {
        u.id: u
        for u in db.query(User).filter(User.id.in_({s.user_id for s in sols} or {-1})).all()
    } if sols else {}
    out = []
    for s, item in zip(sols, _enrich_many(sols, db, viewer=viewer)):
        data = item.model_dump()
        creador = users.get(s.user_id)
        data["promotor_nombre"] = (creador.full_name or creador.username) if creador else None
        out.append(data)
    return out
