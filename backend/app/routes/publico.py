from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.enlace_publico import SolicitudPublicaCreate
from app.services.enlace_publico_rate_limit import comprobar_consulta, comprobar_envio
from app.services.enlace_publico_service import (
    MENSAJE_ENLACE_INACTIVO,
    consultar_enlace_publico,
    radicar_solicitud_publica,
)
from app.services.login_rate_limit import ip_cliente

router = APIRouter(prefix="/publico", tags=["publico"])


def _rate_limit_o_429(bloqueado: bool, espera: int) -> None:
    if bloqueado:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Demasiados intentos. Espera un momento e inténtalo de nuevo.",
            headers={"Retry-After": str(espera)},
        )


@router.get("/enlaces/{token}")
def consultar_enlace(
    token: str,
    request: Request,
    db: Session = Depends(get_db),
):
    ip = ip_cliente(request)
    bloqueado, espera = comprobar_consulta(ip, token)
    _rate_limit_o_429(bloqueado, espera)
    return consultar_enlace_publico(db, token)


@router.post("/enlaces/{token}/solicitudes", status_code=status.HTTP_201_CREATED)
def radicar_solicitud(
    token: str,
    payload: SolicitudPublicaCreate,
    request: Request,
    db: Session = Depends(get_db),
):
    ip = ip_cliente(request)
    bloqueado, espera = comprobar_envio(ip, token)
    _rate_limit_o_429(bloqueado, espera)
    try:
        resultado = radicar_solicitud_publica(db, token, payload)
    except PermissionError:
        raise HTTPException(status_code=410, detail=MENSAJE_ENLACE_INACTIVO)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    if not resultado.get("radicado"):
        return resultado
    return resultado
