"""Centro de Cotizaciones: historial unificado turismo + eventos."""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.roles import puede_cotizar_usuario
from app.models.user import User
from app.services.auth_service import get_current_user
from app.services import cotizaciones_hub_service as svc

router = APIRouter(prefix="/cotizaciones-hub", tags=["cotizaciones-hub"])


def _acceso(current_user: User = Depends(get_current_user)) -> User:
    if not puede_cotizar_usuario(current_user):
        raise HTTPException(status_code=403, detail="No autorizado para cotizaciones")
    return current_user


@router.get("/")
def historial_unificado(
    tipo: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(_acceso),
):
    return svc.historial(db, current_user, tipo=tipo, q=q)
