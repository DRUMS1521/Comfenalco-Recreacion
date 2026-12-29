from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from typing import Optional

from app.core.database import get_db
from app.models.user import User
from app.services.auth_service import get_current_user
from app.services.historial_service import (
    PAGE_SIZE_DEFAULT,
    PAGE_SIZE_MAX,
    detalle_solicitud_con_historial,
    exigir_acceso_historial,
    exigir_acceso_historial_solicitud,
    listar_solicitudes_historial,
)

router = APIRouter(tags=["historial"])


def _prohibido():
    raise HTTPException(status_code=403, detail="No autorizado")


@router.get("/historial/solicitudes")
def listar_historial(
    page: int = Query(1, ge=1),
    page_size: int = Query(PAGE_SIZE_DEFAULT, ge=1, le=PAGE_SIZE_MAX),
    estado: Optional[str] = None,
    q: Optional[str] = None,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        exigir_acceso_historial(current_user)
    except PermissionError:
        _prohibido()
    try:
        return listar_solicitudes_historial(
            db,
            page=page,
            page_size=page_size,
            estado=estado,
            q=q,
            fecha_desde=fecha_desde,
            fecha_hasta=fecha_hasta,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/solicitudes/{solicitud_id}/historial")
def historial_de_solicitud(
    solicitud_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        exigir_acceso_historial_solicitud(db, current_user, solicitud_id)
    except PermissionError:
        _prohibido()
    except LookupError:
        raise HTTPException(status_code=404, detail="Solicitud no encontrada")
    data = detalle_solicitud_con_historial(db, solicitud_id, viewer=current_user)
    if not data:
        raise HTTPException(status_code=404, detail="Solicitud no encontrada")
    return data
