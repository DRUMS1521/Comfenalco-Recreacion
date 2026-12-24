from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.user import User
from app.services.auth_service import get_current_user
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
