"""API del módulo Cotizaciones Eventos & Turismo."""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.roles import puede_cotizar_usuario
from app.models.user import User
from app.schemas.cotizacion_evento import (
    CorreccionRequest,
    GuardarPygRequest,
    RecreadoresCalcRequest,
    SolicitudCotizacionCreate,
)
from app.services.auth_service import get_current_user
from app.services import cotizacion_evento_service as svc
from app.services.cotizacion_evento_pdf import generar_pdf_limpio

router = APIRouter(prefix="/cotizaciones-eventos", tags=["cotizaciones-eventos"])


def _acceso(current_user: User = Depends(get_current_user)) -> User:
    if not puede_cotizar_usuario(current_user):
        raise HTTPException(status_code=403, detail="No autorizado para cotizaciones")
    return current_user


def _interno(current_user: User = Depends(_acceso)) -> User:
    if not svc.es_interno(current_user):
        raise HTTPException(status_code=403, detail="Solo cotizador o jefatura")
    return current_user


def _jefatura(current_user: User = Depends(_acceso)) -> User:
    if not svc.es_jefatura(current_user):
        raise HTTPException(status_code=403, detail="Solo Jefatura de Recreación")
    return current_user


def _cot_o_404(db: Session, cotizacion_id: int, user: User):
    cot = svc.obtener(db, cotizacion_id)
    if not cot:
        raise HTTPException(status_code=404, detail="Cotización no encontrada")
    if not svc._puede_ver(cot, user, db):
        raise HTTPException(status_code=403, detail="No autorizado")
    return cot


@router.get("/catalogo")
def catalogo(
    linea: Optional[str] = None,
    q: Optional[str] = None,
    db: Session = Depends(get_db),
    user: User = Depends(_interno),
):
    return svc.listar_catalogo(db, linea, q)


@router.get("/parametros")
def parametros(db: Session = Depends(get_db), user: User = Depends(_interno)):
    return svc.listar_parametros(db)


@router.post("/calcular-recreadores")
def calcular_recreadores(
    data: RecreadoresCalcRequest,
    db: Session = Depends(get_db),
    user: User = Depends(_interno),
):
    return svc.calcular_staff(db, data)


@router.get("/resumen")
def resumen(db: Session = Depends(get_db), user: User = Depends(_acceso)):
    data = svc.listar(db, user)
    return {
        "total": data["total"],
        "por_estado": data["por_estado"],
        "por_linea": data["por_linea"],
        "aprobadas_valor": data["aprobadas_valor"] if svc.es_interno(user) else None,
        "en_vobo": data["en_vobo"],
    }


@router.get("/")
def listar(
    estado: Optional[str] = None,
    linea: Optional[str] = None,
    q: Optional[str] = None,
    db: Session = Depends(get_db),
    user: User = Depends(_acceso),
):
    return svc.listar(db, user, estado, linea, q)


@router.post("/", status_code=status.HTTP_201_CREATED)
def crear(
    data: SolicitudCotizacionCreate,
    db: Session = Depends(get_db),
    user: User = Depends(_acceso),
):
    try:
        return svc.crear_solicitud(db, data, user)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/{cotizacion_id}")
def detalle(
    cotizacion_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(_acceso),
):
    cot = _cot_o_404(db, cotizacion_id, user)
    return svc.serializar(cot, user, detalle=True)


@router.put("/{cotizacion_id}/pyg")
def guardar_pyg(
    cotizacion_id: int,
    data: GuardarPygRequest,
    db: Session = Depends(get_db),
    user: User = Depends(_interno),
):
    cot = _cot_o_404(db, cotizacion_id, user)
    try:
        return svc.guardar_pyg(db, cot, data, user)
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{cotizacion_id}/enviar-vobo")
def enviar_vobo(
    cotizacion_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(_interno),
):
    cot = _cot_o_404(db, cotizacion_id, user)
    try:
        return svc.enviar_vobo(db, cot, user)
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{cotizacion_id}/aprobar")
def aprobar(
    cotizacion_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(_jefatura),
):
    cot = _cot_o_404(db, cotizacion_id, user)
    try:
        return svc.aprobar(db, cot, user)
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{cotizacion_id}/corregir")
def corregir(
    cotizacion_id: int,
    data: CorreccionRequest,
    db: Session = Depends(get_db),
    user: User = Depends(_jefatura),
):
    cot = _cot_o_404(db, cotizacion_id, user)
    try:
        return svc.enviar_corregir(db, cot, user, data.motivo)
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/{cotizacion_id}/pdf")
def pdf_limpio(
    cotizacion_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(_acceso),
):
    cot = _cot_o_404(db, cotizacion_id, user)
    if cot.estado != "aprobada" and not svc.es_interno(user):
        raise HTTPException(
            status_code=403,
            detail="La cotización final solo está disponible cuando Jefatura la aprueba",
        )
    if cot.estado != "aprobada" and svc.es_interno(user) and not cot.items:
        raise HTTPException(status_code=400, detail="Aún no hay rubros para generar el PDF")
    vista = svc._vista_limpia(cot)
    pdf = generar_pdf_limpio(vista)
    nombre = (cot.radicado or "cotizacion").replace("/", "-")
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{nombre}.pdf"'},
    )
