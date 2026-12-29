"""Flujo de solicitud y aprobación de cancelación de actividades.

Gestor Comercial y Promotor piden la cancelación sobre solicitudes de su
alcance. Recreación (Secretario / Super Admin) aprueba o rechaza. Un rechazo
restaura el estado previo exacto, con recreadores, fecha y horario intactos.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.core.estados import (
    ACCION_CANCELACION_APROBADA_RECREACION,
    ACCION_CANCELACION_RECHAZADA_RECREACION,
    ACCION_CANCELACION_SOLICITADA,
    ESTADO_CANCELACION_POR_APROBAR,
    ESTADO_CANCELADO,
    ESTADO_PROGRAMADO,
    ESTADOS_CANCELABLES,
    ESTADOS_REPROGRAMACION_PENDIENTE,
)
from app.core.jornada import exigir_ventana_cancelacion
from app.core.roles import es_gestor_comercial, es_promotor_comercial, es_solicitante_area
from app.models.solicitud import Solicitud
from app.models.user import User
from app.schemas.solicitud import SolicitudResponse
from app.services.comercial_service import _exigir_gestor_de, registrar_evento
from app.services.solicitud_service import (
    _enrich,
    _enrich_many,
    get_solicitud_orm,
    reservar_estado,
)


MENSAJE_ESTADO_NO_CANCELABLE = (
    "Solo se puede solicitar cancelación de actividades Pendiente, "
    "Programada o Por corregir."
)
MENSAJE_REPROGRAMACION_PENDIENTE = (
    "No se puede solicitar cancelación mientras haya una reprogramación pendiente."
)


def es_recreacion(user: Optional[User]) -> bool:
    if not user:
        return False
    return bool(user.is_admin or user.is_super_admin)


def _ahora() -> datetime:
    return datetime.now(timezone.utc)


def _autorizar_solicitud_cancelacion(db: Session, sol: Solicitud, user: User) -> None:
    if es_gestor_comercial(user):
        if sol.user_id == user.id:
            return
        _exigir_gestor_de(db, sol, user)
        return
    if es_promotor_comercial(user):
        if sol.user_id != user.id:
            raise PermissionError("Solo puedes solicitar la cancelación de tus propias solicitudes")
        return
    if es_solicitante_area(user):
        if sol.user_id != user.id:
            raise PermissionError("Solo puedes solicitar la cancelación de tus propias solicitudes")
        return
    raise PermissionError("No tienes permiso para solicitar la cancelación de esta solicitud")


def solicitud_es_cancelable(sol: Solicitud) -> bool:
    if not sol:
        return False
    if sol.estado in ESTADOS_REPROGRAMACION_PENDIENTE:
        return False
    if sol.estado in {ESTADO_CANCELACION_POR_APROBAR, ESTADO_CANCELADO}:
        return False
    return sol.estado in ESTADOS_CANCELABLES


def _ids_recreadores(sol: Solicitud) -> List[int]:
    ids: List[int] = []
    if sol.recreador_id:
        ids.append(sol.recreador_id)
    for rec in sol.recreadores or []:
        if rec.id not in ids:
            ids.append(rec.id)
    return ids


def solicitar_cancelacion(
    db: Session,
    solicitud_id: int,
    actor: User,
    motivo: str,
    ahora=None,
) -> SolicitudResponse:
    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        raise LookupError("Solicitud no encontrada")
    _autorizar_solicitud_cancelacion(db, sol, actor)
    motivo = (motivo or "").strip()
    if not motivo:
        raise ValueError("El motivo de la cancelación es obligatorio")
    if sol.estado in ESTADOS_REPROGRAMACION_PENDIENTE:
        raise ValueError(MENSAJE_REPROGRAMACION_PENDIENTE)
    if not solicitud_es_cancelable(sol):
        raise ValueError(MENSAJE_ESTADO_NO_CANCELABLE)

    estado_origen = sol.estado
    if estado_origen == ESTADO_PROGRAMADO:
        exigir_ventana_cancelacion(sol.fecha_evento, ahora)
    if not reservar_estado(db, sol.id, estado_origen, ESTADO_CANCELACION_POR_APROBAR):
        db.rollback()
        raise ValueError(MENSAJE_ESTADO_NO_CANCELABLE)
    db.refresh(sol)

    sol.estado_previo_cancelacion = estado_origen
    sol.motivo_cancelacion = motivo
    sol.cancelacion_solicitada_por_id = actor.id
    sol.fecha_solicitud_cancelacion = _ahora()
    sol.motivo_rechazo_cancelacion = None
    if es_promotor_comercial(actor):
        sol.gestor_id = actor.gestor_id or sol.gestor_id

    registrar_evento(
        db, sol, actor, ACCION_CANCELACION_SOLICITADA,
        estado_origen, ESTADO_CANCELACION_POR_APROBAR, motivo,
        cambios={
            "estado_previo_cancelacion": estado_origen,
            "motivo_cancelacion": motivo,
            "solicitante_id": actor.id,
        },
    )
    from app.services.notificacion_service import notificar_cancelacion_solicitada
    notificar_cancelacion_solicitada(db, sol, actor)
    db.commit()
    db.refresh(sol)
    return _enrich(sol, db=db, viewer=actor)


def aprobar_cancelacion(
    db: Session,
    solicitud_id: int,
    admin: User,
) -> SolicitudResponse:
    if not es_recreacion(admin):
        raise PermissionError("Solo Recreación puede aprobar una cancelación")
    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        raise LookupError("Solicitud no encontrada")
    if sol.estado != ESTADO_CANCELACION_POR_APROBAR:
        raise ValueError("Solo se aprueban cancelaciones pendientes de Recreación")
    if not reservar_estado(db, sol.id, ESTADO_CANCELACION_POR_APROBAR, ESTADO_CANCELADO):
        db.rollback()
        raise ValueError("La cancelación ya fue decidida")
    db.refresh(sol)

    ids_recreadores = _ids_recreadores(sol)
    registrar_evento(
        db, sol, admin, ACCION_CANCELACION_APROBADA_RECREACION,
        ESTADO_CANCELACION_POR_APROBAR, ESTADO_CANCELADO,
        sol.motivo_cancelacion,
        cambios={
            "estado_previo_cancelacion": sol.estado_previo_cancelacion,
            "recreadores_liberados": ids_recreadores,
        },
    )
    from app.services.notificacion_service import notificar_cancelacion_decidida
    notificar_cancelacion_decidida(db, sol, admin, True, ids_recreadores)
    db.commit()
    db.refresh(sol)
    return _enrich(sol, db=db, viewer=admin)


def rechazar_cancelacion(
    db: Session,
    solicitud_id: int,
    admin: User,
    motivo: str,
) -> SolicitudResponse:
    if not es_recreacion(admin):
        raise PermissionError("Solo Recreación puede rechazar una cancelación")
    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        raise LookupError("Solicitud no encontrada")
    if sol.estado != ESTADO_CANCELACION_POR_APROBAR:
        raise ValueError("Solo se rechazan cancelaciones pendientes de Recreación")
    motivo = (motivo or "").strip()
    if not motivo:
        raise ValueError("El motivo del rechazo es obligatorio")

    estado_previo = (sol.estado_previo_cancelacion or "").strip()
    if not estado_previo:
        raise ValueError("No hay un estado previo para restaurar esta solicitud")
    if not reservar_estado(db, sol.id, ESTADO_CANCELACION_POR_APROBAR, estado_previo):
        db.rollback()
        raise ValueError("La cancelación ya fue decidida")
    db.refresh(sol)

    sol.motivo_rechazo_cancelacion = motivo
    ids_recreadores = _ids_recreadores(sol)
    registrar_evento(
        db, sol, admin, ACCION_CANCELACION_RECHAZADA_RECREACION,
        ESTADO_CANCELACION_POR_APROBAR, estado_previo, motivo,
        cambios={
            "estado_restaurado": estado_previo,
            "motivo_cancelacion": sol.motivo_cancelacion,
        },
    )
    from app.services.notificacion_service import notificar_cancelacion_decidida
    notificar_cancelacion_decidida(
        db, sol, admin, False, ids_recreadores, motivo,
    )
    db.commit()
    db.refresh(sol)
    return _enrich(sol, db=db, viewer=admin)


def cancelar_directo(
    db: Session,
    solicitud_id: int,
    actor: User,
    motivo: str,
) -> SolicitudResponse:
    """Secretaria, Jefe o Super Admin cancela de inmediato, sin flujo de aprobación."""
    if not es_recreacion(actor):
        raise PermissionError("Solo Recreación puede cancelar una solicitud de forma directa")
    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        raise LookupError("Solicitud no encontrada")
    motivo = (motivo or "").strip()
    if not motivo:
        raise ValueError("El motivo de la cancelación es obligatorio")
    if sol.estado in ESTADOS_REPROGRAMACION_PENDIENTE:
        raise ValueError(MENSAJE_REPROGRAMACION_PENDIENTE)
    if sol.estado == ESTADO_CANCELACION_POR_APROBAR:
        raise ValueError("Esta solicitud ya tiene una cancelación por aprobar")
    if sol.estado == ESTADO_CANCELADO:
        raise ValueError("La solicitud ya está cancelada")
    if sol.estado not in ESTADOS_CANCELABLES:
        raise ValueError(MENSAJE_ESTADO_NO_CANCELABLE)

    estado_origen = sol.estado
    if not reservar_estado(db, sol.id, estado_origen, ESTADO_CANCELADO):
        db.rollback()
        raise ValueError(MENSAJE_ESTADO_NO_CANCELABLE)
    db.refresh(sol)

    ids_recreadores = _ids_recreadores(sol)
    sol.estado_previo_cancelacion = estado_origen
    sol.motivo_cancelacion = motivo
    sol.cancelacion_solicitada_por_id = actor.id
    sol.fecha_solicitud_cancelacion = _ahora()
    registrar_evento(
        db, sol, actor, "cancelada",
        estado_origen, ESTADO_CANCELADO, motivo,
        cambios={
            "estado_previo_cancelacion": estado_origen,
            "motivo_cancelacion": motivo,
            "recreadores_liberados": ids_recreadores,
            "directa": True,
        },
    )
    from app.services.notificacion_service import notificar_cancelacion_directa
    notificar_cancelacion_directa(db, sol, actor, ids_recreadores, motivo)
    db.commit()
    db.refresh(sol)
    return _enrich(sol, db=db, viewer=actor)


def listar_cancelaciones_recreacion(db: Session, viewer=None) -> List[Dict[str, Any]]:
    sols = (
        db.query(Solicitud)
        .filter(Solicitud.estado == ESTADO_CANCELACION_POR_APROBAR)
        .order_by(Solicitud.fecha_solicitud_cancelacion, Solicitud.fecha_evento, Solicitud.hora_inicio)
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
