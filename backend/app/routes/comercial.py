from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.jornada import config_publica, evaluar_ventana
from app.core.roles import (
    es_gestor_comercial,
    es_jefe_mercadeo,
    es_promotor_comercial,
    es_rol_comercial,
    es_solicitante_area,
)
from app.models.user import User
from app.schemas.solicitud import MotivoRequest, ReprogramacionRequest, SolicitudCorreccion, SolicitudResponse
from app.services.auth_service import get_current_user
from app.services.comercial_service import (
    calendario_comercial,
    catalogos_comerciales,
    cola_gestor,
    confirmar_validacion,
    corregir_y_reenviar,
    dashboard_comercial,
    devolver_al_promotor,
    listar_comercial,
    solucionar_y_reenviar,
)
from app.services.reprogramacion_service import (
    aprobar_reprogramacion_gestor,
    rechazar_reprogramacion_gestor,
    solicitar_reprogramacion,
)
from app.services.cancelacion_service import solicitar_cancelacion

router = APIRouter(prefix="/comercial", tags=["comercial"])


def require_comercial(current_user: User = Depends(get_current_user)) -> User:
    if not (
        es_rol_comercial(current_user)
        or current_user.is_admin
        or current_user.is_super_admin
    ):
        raise HTTPException(status_code=403, detail="No autorizado para el módulo comercial")
    return current_user


def _filtros(
    fecha_desde: Optional[str],
    fecha_hasta: Optional[str],
    gestor_id: Optional[int],
    promotor_id: Optional[int],
    empresa: Optional[str],
    tipo: Optional[str],
    estado: Optional[str],
):
    return dict(
        fecha_desde=fecha_desde,
        fecha_hasta=fecha_hasta,
        gestor_id=gestor_id,
        promotor_id=promotor_id,
        empresa=empresa,
        tipo=tipo,
        estado=estado,
    )


@router.get("/catalogos")
def catalogos(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_comercial),
):
    return catalogos_comerciales(db, current_user)


@router.get("/dashboard")
def dashboard(
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    gestor_id: Optional[int] = None,
    promotor_id: Optional[int] = None,
    empresa: Optional[str] = None,
    tipo: Optional[str] = None,
    estado: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_comercial),
):
    if es_promotor_comercial(current_user):
        gestor_id = None
        promotor_id = current_user.id
    if es_gestor_comercial(current_user):
        gestor_id = current_user.id
    return dashboard_comercial(
        db, current_user, **_filtros(fecha_desde, fecha_hasta, gestor_id, promotor_id, empresa, tipo, estado)
    )


@router.get("/solicitudes")
def solicitudes_comerciales(
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    gestor_id: Optional[int] = None,
    promotor_id: Optional[int] = None,
    empresa: Optional[str] = None,
    tipo: Optional[str] = None,
    estado: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_comercial),
):
    if es_promotor_comercial(current_user):
        gestor_id = None
        promotor_id = current_user.id
    if es_gestor_comercial(current_user):
        gestor_id = current_user.id
    return listar_comercial(
        db, current_user, **_filtros(fecha_desde, fecha_hasta, gestor_id, promotor_id, empresa, tipo, estado)
    )


@router.get("/cola")
def cola(
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    promotor_id: Optional[int] = None,
    empresa: Optional[str] = None,
    tipo: Optional[str] = None,
    estado: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not es_gestor_comercial(current_user):
        raise HTTPException(status_code=403, detail="Solo el Gestor Comercial tiene cola de validación")
    try:
        return cola_gestor(
            db,
            current_user,
            fecha_desde=fecha_desde,
            fecha_hasta=fecha_hasta,
            gestor_id=current_user.id,
            promotor_id=promotor_id,
            empresa=empresa,
            tipo=tipo,
            estado=estado,
        )
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))


@router.get("/calendario")
def calendario(
    fecha_desde: str = Query(...),
    fecha_hasta: str = Query(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_comercial),
):
    return calendario_comercial(db, current_user, fecha_desde, fecha_hasta)


def _http(exc: Exception):
    if isinstance(exc, PermissionError):
        raise HTTPException(status_code=403, detail=str(exc))
    if isinstance(exc, LookupError):
        raise HTTPException(status_code=404, detail=str(exc))
    if isinstance(exc, ValueError):
        raise HTTPException(status_code=400, detail=str(exc))
    from app.services.solicitud_service import ConflictoHorarioError
    if isinstance(exc, ConflictoHorarioError):
        raise HTTPException(status_code=409, detail=str(exc))
    raise exc


@router.post("/solicitudes/{solicitud_id}/confirmar", response_model=SolicitudResponse)
def confirmar(
    solicitud_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return confirmar_validacion(db, solicitud_id, current_user)
    except (PermissionError, LookupError, ValueError) as e:
        _http(e)


@router.post("/solicitudes/{solicitud_id}/devolver", response_model=SolicitudResponse)
def devolver(
    solicitud_id: int,
    data: MotivoRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return devolver_al_promotor(db, solicitud_id, current_user, data.motivo, desde_recreacion=False)
    except (PermissionError, LookupError, ValueError) as e:
        _http(e)


@router.post("/solicitudes/{solicitud_id}/devolver-promotor", response_model=SolicitudResponse)
def devolver_promotor(
    solicitud_id: int,
    data: MotivoRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return devolver_al_promotor(db, solicitud_id, current_user, data.motivo, desde_recreacion=True)
    except (PermissionError, LookupError, ValueError) as e:
        _http(e)


@router.post("/solicitudes/{solicitud_id}/solucionar", response_model=SolicitudResponse)
def solucionar(
    solicitud_id: int,
    data: Optional[SolicitudCorreccion] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        nota = data.nota if data else None
        return solucionar_y_reenviar(db, solicitud_id, current_user, data, nota)
    except (PermissionError, LookupError, ValueError) as e:
        _http(e)


@router.post("/solicitudes/{solicitud_id}/corregir", response_model=SolicitudResponse)
def corregir(
    solicitud_id: int,
    data: SolicitudCorreccion,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return corregir_y_reenviar(db, solicitud_id, current_user, data)
    except (PermissionError, LookupError, ValueError) as e:
        _http(e)


@router.get("/reprogramacion/ventana")
def ventana_reprogramacion(
    fecha_evento: str = Query(...),
    accion: str = Query("reprogramar"),
    current_user: User = Depends(get_current_user),
):
    if not (
        es_rol_comercial(current_user)
        or current_user.is_admin
        or current_user.is_super_admin
        or es_solicitante_area(current_user)
    ):
        raise HTTPException(status_code=403, detail="No autorizado")
    return evaluar_ventana(fecha_evento, accion=accion)


@router.get("/reprogramacion/config")
def config_reprogramacion(current_user: User = Depends(get_current_user)):
    return config_publica()


@router.post("/solicitudes/{solicitud_id}/cancelar", response_model=SolicitudResponse)
def cancelar(
    solicitud_id: int,
    data: MotivoRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return solicitar_cancelacion(db, solicitud_id, current_user, data.motivo)
    except (PermissionError, LookupError, ValueError) as e:
        _http(e)


@router.post("/solicitudes/{solicitud_id}/reprogramar", response_model=SolicitudResponse)
def reprogramar(
    solicitud_id: int,
    data: ReprogramacionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return solicitar_reprogramacion(db, solicitud_id, current_user, data)
    except (PermissionError, LookupError, ValueError) as e:
        _http(e)


@router.post("/solicitudes/{solicitud_id}/reprogramacion/aprobar", response_model=SolicitudResponse)
def aprobar_reprogramacion(
    solicitud_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return aprobar_reprogramacion_gestor(db, solicitud_id, current_user)
    except (PermissionError, LookupError, ValueError) as e:
        _http(e)


@router.post("/solicitudes/{solicitud_id}/reprogramacion/rechazar", response_model=SolicitudResponse)
def rechazar_reprogramacion(
    solicitud_id: int,
    data: MotivoRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return rechazar_reprogramacion_gestor(db, solicitud_id, current_user, data.motivo)
    except Exception as e:
        _http(e)
