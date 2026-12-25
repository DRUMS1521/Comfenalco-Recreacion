"""API de cotizaciones de planes turísticos publicados."""
from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.roles import puede_cotizar_usuario
from app.models.user import User
from app.schemas.cotizacion_turismo import (
    CotizacionTurismoCreate,
    CotizacionTurismoResponse,
    DestinoTuristicoResponse,
    EnviarCotizacionTurismoRequest,
    EnvioCotizacionTurismoResponse,
    TipoCompraResponse,
)
from app.services.auth_service import get_current_user
from app.services import cotizacion_turismo_service as svc
from app.services.cotizacion_turismo_pdf import generar_pdf_turismo
from app.services.turismo_catalogo_service import listar_destinos_publicados

router = APIRouter(prefix="/cotizaciones-turismo", tags=["cotizaciones-turismo"])


def _acceso(current_user: User = Depends(get_current_user)) -> User:
    if not puede_cotizar_usuario(current_user):
        raise HTTPException(status_code=403, detail="No autorizado para cotizaciones")
    return current_user


def _cot_o_404(db: Session, cotizacion_id: int, user: User):
    cot = svc.obtener(db, cotizacion_id)
    if not cot:
        raise HTTPException(status_code=404, detail="Cotización no encontrada")
    if not svc.puede_ver(cot, user):
        raise HTTPException(status_code=403, detail="No autorizado")
    return cot


@router.get("/destinos", response_model=list[DestinoTuristicoResponse])
def destinos(
    db: Session = Depends(get_db),
    _: User = Depends(_acceso),
):
    return listar_destinos_publicados(db)


@router.get("/tipos-compra", response_model=list[TipoCompraResponse])
def tipos_compra(_: User = Depends(_acceso)):
    return svc.tipos_compra()


@router.get("/", response_model=list[CotizacionTurismoResponse])
def listar(
    db: Session = Depends(get_db),
    current_user: User = Depends(_acceso),
):
    return svc.listar(db, current_user)


@router.post("/", response_model=CotizacionTurismoResponse, status_code=status.HTTP_201_CREATED)
def crear(
    data: CotizacionTurismoCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(_acceso),
):
    try:
        return svc.crear_cotizacion(db, data, current_user.id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/{cotizacion_id}", response_model=CotizacionTurismoResponse)
def obtener(
    cotizacion_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(_acceso),
):
    return svc.enrich(_cot_o_404(db, cotizacion_id, current_user))


@router.get("/{cotizacion_id}/pdf")
def descargar_pdf(
    cotizacion_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(_acceso),
):
    cot = _cot_o_404(db, cotizacion_id, current_user)
    datos = svc.enrich(cot)
    pdf = generar_pdf_turismo(datos)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{datos["numero"]}.pdf"'},
    )


@router.post("/{cotizacion_id}/enviar", response_model=EnvioCotizacionTurismoResponse)
def enviar(
    cotizacion_id: int,
    data: EnviarCotizacionTurismoRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(_acceso),
):
    cot = _cot_o_404(db, cotizacion_id, current_user)
    try:
        pdf = generar_pdf_turismo(svc.enrich(cot))
        resultado = svc.registrar_envio(
            db, cot, data.nombre_destinatario, str(data.correo_destino), pdf,
        )
    except Exception:
        # El registro del destinatario no debe tumbar la cotización con un 500.
        try:
            resultado = svc.registrar_envio(
                db, cot, data.nombre_destinatario, str(data.correo_destino), b"",
            )
            resultado["modo"] = "sin_smtp"
        except Exception as e:  # noqa: BLE001
            raise HTTPException(status_code=400, detail=f"No se pudo registrar el envío: {e}")
    return {
        "ok": resultado["ok"],
        "modo": resultado["modo"],
        "destinatario": resultado["destinatario"],
        "nombre_destinatario": resultado["nombre_destinatario"],
        "numero": resultado["numero"],
        "mailto": resultado.get("mailto"),
        "detalle": resultado.get("detalle"),
    }
