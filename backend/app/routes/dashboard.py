from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.roles import puede_ver_mapa_2d
from app.models.user import User
from app.services.auth_service import get_current_user
from app.services.dashboard_home_service import get_dashboard_home
from app.services.dashboard_mapa_2d_service import get_dashboard_mapa_2d

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/home")
def dashboard_home(
    period: Optional[str] = Query("today", pattern="^(today|week|month)$"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Resumen de Inicio recortado al rol del usuario autenticado."""
    return get_dashboard_home(db, current_user, period=period or "today")


@router.get("/mapa-2d")
def dashboard_mapa_2d(
    window: Optional[str] = Query("hoy", pattern="^(ahora|hoy|7dias)$"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Mapa Operativo 2D de Inicio. Solo Secretaría (`admin`) y Jefes (`super_admin`)."""
    if not puede_ver_mapa_2d(current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="El Mapa Operativo 2D está reservado a Secretaría y Jefes de Recreación.",
        )
    return get_dashboard_mapa_2d(db, current_user, window=window or "hoy")
