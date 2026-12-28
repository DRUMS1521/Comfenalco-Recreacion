from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.roles import puede_gestionar_enlaces_publicos
from app.models.user import User
from app.schemas.enlace_publico import EnlacePublicoCreate
from app.services.auth_service import get_current_user
from app.services.enlace_publico_service import crear_enlace, listar_enlaces, revocar_enlace

router = APIRouter(prefix="/enlaces-publicos", tags=["enlaces-publicos"])


def _exigir_recreacion(current_user: User) -> None:
    if not puede_gestionar_enlaces_publicos(current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Solo Secretaria, Jefe de Recreación o Super Admin pueden gestionar enlaces temporales",
        )


@router.get("/")
def listar(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _exigir_recreacion(current_user)
    return listar_enlaces(db)


@router.post("/", status_code=status.HTTP_201_CREATED)
def crear(
    payload: EnlacePublicoCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _exigir_recreacion(current_user)
    try:
        return crear_enlace(db, payload, current_user)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{enlace_id}/revocar")
def revocar(
    enlace_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _exigir_recreacion(current_user)
    try:
        return revocar_enlace(db, enlace_id)
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
