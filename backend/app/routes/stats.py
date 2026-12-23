from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import Optional
from app.core.database import get_db
from app.services.auth_service import get_current_user
from app.services.stats_service import (
    get_stats_recreador,
    get_stats_admin,
    get_stats_empresarial,
    get_stats_panel,
)
from app.models.user import User
from app.core.config import settings

router = APIRouter(prefix="/stats", tags=["stats"])

# Mismo criterio que en los listados: las tareas administrativas del cronograma
# quedan fuera de las estadísticas salvo que se pidan explícitamente.
ADMIN_POR_DEFECTO = not settings.EXCLUIR_ADMINISTRATIVAS_POR_DEFECTO


@router.get("/panel")
def stats_panel(
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    desde: Optional[str] = None,
    hasta: Optional[str] = None,
    tipo_servicio: Optional[str] = None,
    recreador_id: Optional[int] = None,
    empresa_id: Optional[int] = None,
    promotor_id: Optional[int] = None,
    area: Optional[str] = None,
    view: Optional[str] = None,
    incluir_administrativo: bool = ADMIN_POR_DEFECTO,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Estadísticas del panel ejecutivo, siempre recortadas al alcance del rol."""
    return get_stats_panel(
        db,
        current_user,
        fecha_desde=fecha_desde or desde,
        fecha_hasta=fecha_hasta or hasta,
        tipo_servicio=tipo_servicio,
        recreador_id=recreador_id,
        empresa_id=empresa_id,
        promotor_id=promotor_id,
        area=area or view,
        incluir_administrativo=incluir_administrativo,
    )


@router.get("/recreador")
def stats_recreador(
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    tipo_servicio: Optional[str] = None,
    incluir_administrativo: bool = ADMIN_POR_DEFECTO,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not current_user.is_recreador and not current_user.is_admin:
        raise HTTPException(status_code=403, detail="No autorizado")
    # Siempre el usuario autenticado: un recreador_id ajeno no puede ampliar el alcance.
    rid = current_user.id
    return get_stats_recreador(
        db, rid, fecha_desde, fecha_hasta, tipo_servicio, incluir_administrativo
    )


@router.get("/admin")
def stats_admin(
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    tipo_servicio: Optional[str] = None,
    recreador_id: Optional[int] = None,
    incluir_administrativo: bool = ADMIN_POR_DEFECTO,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="No autorizado")
    return get_stats_admin(
        db, fecha_desde, fecha_hasta, tipo_servicio, recreador_id, incluir_administrativo
    )


@router.get("/empresarial")
def stats_empresarial(
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    tipo_servicio: Optional[str] = None,
    empresa: Optional[str] = None,
    incluir_administrativo: bool = ADMIN_POR_DEFECTO,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="No autorizado")
    return get_stats_empresarial(
        db, fecha_desde, fecha_hasta, tipo_servicio, empresa, incluir_administrativo
    )
