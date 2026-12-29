"""Desasignar un recreador de un evento ya programado."""
from __future__ import annotations

from typing import Optional

from sqlalchemy.orm import Session

from app.core.estados import ACCION_RECREADOR_DESASIGNADO, ESTADO_PENDIENTE, ESTADO_PROGRAMADO
from app.core.jornada import ahora_bogota
from app.core.roles import puede_desasignar_recreador
from app.models.solicitud import Solicitud
from app.models.user import User
from app.schemas.solicitud import MOTIVOS_DESASIGNACION, SolicitudResponse
from app.services.solicitud_service import get_solicitud_orm, solicitud_to_response


def motivo_completo(motivo: str, detalle: Optional[str] = None) -> str:
    base = (motivo or "").strip()
    extra = (detalle or "").strip()
    if extra:
        return f"{base}: {extra}"
    return base


def limpiar_alerta_sin_recreador(sol: Solicitud) -> None:
    """Sale de la alerta urgente al reasignar al menos un recreador."""
    sol.alerta_sin_recreador = False
    sol.alerta_sin_recreador_motivo = None
    sol.alerta_sin_recreador_en = None


def _ids_asignados(sol: Solicitud) -> list[int]:
    ids = [r.id for r in (sol.recreadores or [])]
    if sol.recreador_id and sol.recreador_id not in ids:
        ids.append(sol.recreador_id)
    return ids


def desasignar_recreador(
    db: Session,
    solicitud_id: int,
    actor: User,
    recreador_id: int,
    motivo: str,
    detalle_motivo: Optional[str] = None,
) -> SolicitudResponse:
    if not puede_desasignar_recreador(actor):
        raise PermissionError("No autorizado para desasignar recreadores")

    motivo_txt = (motivo or "").strip()
    if not motivo_txt:
        raise ValueError("El motivo es obligatorio")
    if motivo_txt not in MOTIVOS_DESASIGNACION:
        raise ValueError(
            "Motivo inválido. Opciones: Incapacidad, Permiso, "
            "Reasignación a otro evento, Otro"
        )
    detalle = (detalle_motivo or "").strip() or None
    if motivo_txt == "Otro" and not detalle:
        raise ValueError("El detalle es obligatorio cuando el motivo es Otro")

    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        raise LookupError("Solicitud no encontrada")
    if sol.estado != ESTADO_PROGRAMADO:
        raise ValueError("Solo se pueden desasignar recreadores de una solicitud programada")

    asignados = list(sol.recreadores or [])
    ids_antes = _ids_asignados(sol)
    if not ids_antes:
        raise ValueError("La solicitud no tiene recreadores asignados")
    if recreador_id not in ids_antes:
        raise ValueError("Ese recreador no está asignado a esta solicitud")

    recreador = db.query(User).filter(User.id == recreador_id).first()
    nombre_recreador = (
        (recreador.full_name or recreador.username) if recreador else f"#{recreador_id}"
    )
    motivo_guardado = motivo_completo(motivo_txt, detalle)
    estado_anterior = sol.estado
    nombres_antes = [r.full_name or r.username for r in asignados]

    restantes = [r for r in asignados if r.id != recreador_id]
    sol.recreadores = restantes
    if sol.recreador_id == recreador_id or not sol.recreador_id:
        sol.recreador_id = restantes[0].id if restantes else None
    sol.horas_extra_clasificadas = [
        h for h in (sol.horas_extra_clasificadas or []) if h.recreador_id != recreador_id
    ]

    quedo_sin_recreador = len(restantes) == 0
    if quedo_sin_recreador:
        sol.estado = ESTADO_PENDIENTE
        sol.recreador_id = None
        sol.tipo_hora_extra = None
        sol.alerta_sin_recreador = True
        sol.alerta_sin_recreador_motivo = motivo_guardado
        sol.alerta_sin_recreador_en = ahora_bogota()
    else:
        sol.estado = ESTADO_PROGRAMADO
        limpiar_alerta_sin_recreador(sol)

    nombres_despues = [r.full_name or r.username for r in restantes]
    from app.services.historial_service import registrar_historial

    resumen = (
        f"Desasignó a {nombre_recreador}. Motivo: {motivo_guardado}."
    )
    if quedo_sin_recreador:
        resumen += " El evento quedó sin recreador y volvió a Por programar con alerta urgente."
    else:
        resumen += (
            f" Quedan {len(restantes)} recreador"
            f"{'es' if len(restantes) != 1 else ''} asignado"
            f"{'s' if len(restantes) != 1 else ''}."
        )
    registrar_historial(
        db,
        sol,
        actor,
        ACCION_RECREADOR_DESASIGNADO,
        estado_anterior=estado_anterior,
        estado_nuevo=sol.estado,
        motivo=motivo_guardado,
        cambios={
            "recreador_desasignado": nombre_recreador,
            "recreador_id": recreador_id,
            "recreadores_antes": nombres_antes,
            "recreadores_despues": nombres_despues,
            "alerta_sin_recreador": quedo_sin_recreador,
        },
        resumen=resumen,
    )

    from app.services.notificacion_service import notificar_desasignacion

    notificar_desasignacion(
        db,
        sol,
        actor,
        recreador,
        motivo_guardado,
        alerta_urgente=quedo_sin_recreador,
    )
    db.commit()
    db.refresh(sol)
    return solicitud_to_response(sol, db, viewer=actor)


def destinatarios_jefes_desasignacion(db: Session, actor: User) -> list[User]:
    """Jefe de Recreación y Super Admin; Secretaria si otro admin hizo el cambio."""
    from app.services.notificacion_service import (
        es_secretaria_recreacion,
        jefes_recreacion,
        secretarias,
        super_admins,
    )

    vistos = set()
    destinos: list[User] = []
    for user in jefes_recreacion(db) + super_admins(db):
        if not user or user.id in vistos:
            continue
        vistos.add(user.id)
        destinos.append(user)
    if not es_secretaria_recreacion(actor):
        for user in secretarias(db):
            if not user or user.id in vistos:
                continue
            vistos.add(user.id)
            destinos.append(user)
    return destinos
