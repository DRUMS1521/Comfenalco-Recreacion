from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.roles import puede_ver_dashboard_3d
from app.models.user import User
from app.services.auth_service import get_current_user
from app.services.dashboard_3d_service import get_dashboard_3d
from app.services.dashboard_home_service import get_dashboard_home

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/home")
def dashboard_home(
    period: Optional[str] = Query("today", pattern="^(today|week|month)$"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Resumen de Inicio recortado al rol del usuario autenticado."""
    return get_dashboard_home(db, current_user, period=period or "today")


@router.get("/3d")
def dashboard_3d(
    window: Optional[str] = Query("hoy", pattern="^(ahora|hoy|7dias)$"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Mundo 3D de Inicio. Solo Secretaría (`admin`) y Jefes (`super_admin`)."""
    if not puede_ver_dashboard_3d(current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="El Dashboard 3D está reservado a Secretaría y Jefes de Recreación.",
        )
    return get_dashboard_3d(db, current_user, window=window or "hoy")
