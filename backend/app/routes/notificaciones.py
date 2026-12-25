from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.user import User
from app.schemas.notificacion import NotificacionesResponse
from app.services.auth_service import get_current_user
from app.services.notificacion_service import (
    listar_notificaciones,
    marcar_leida,
    marcar_todas_leidas,
    serializar,
)

router = APIRouter(prefix="/notificaciones", tags=["notificaciones"])


@router.get("", response_model=NotificacionesResponse)
@router.get("/", response_model=NotificacionesResponse)
def listar(
    solo_no_leidas: bool = Query(False),
    limit: int = Query(30, ge=1, le=100),
    since_id: Optional[int] = Query(None, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return listar_notificaciones(
        db,
        current_user,
        solo_no_leidas=solo_no_leidas,
        limit=limit,
        since_id=since_id,
    )


@router.post("/leer-todas")
def leer_todas(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    marcadas = marcar_todas_leidas(db, current_user)
    return {"ok": True, "marcadas": marcadas}


@router.patch("/{notificacion_id}/leer")
def leer(
    notificacion_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    fila = marcar_leida(db, current_user, notificacion_id)
    if not fila:
        raise HTTPException(status_code=404, detail="Notificación no encontrada")
    return serializar(fila)
