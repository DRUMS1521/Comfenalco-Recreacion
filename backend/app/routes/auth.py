from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session
from typing import List
from app.core.database import get_db
from app.core.security import get_password_hash, verify_password
from app.schemas.auth import (
    CambiarPasswordRequest,
    LoginRequest,
    TokenResponse,
    UserResponse,
)
from app.services.auth_service import (
    authenticate_user,
    emitir_token_usuario,
    get_current_user,
    revocar_sesiones,
)
from app.services.login_rate_limit import (
    esta_bloqueado,
    ip_cliente,
    limpiar,
    registrar_fallo,
)
from app.models.user import User

router = APIRouter(prefix="/auth", tags=["auth"])

MENSAJE_RATE_LIMIT = (
    "Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo."
)


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    ip = ip_cliente(request)
    bloqueado, espera = esta_bloqueado(payload.username, ip)
    if bloqueado:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=MENSAJE_RATE_LIMIT,
            headers={"Retry-After": str(espera)},
        )

    result = authenticate_user(db, payload.username, payload.password)
    if not result:
        registrar_fallo(payload.username, ip)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuario o contraseña incorrectos",
        )
    limpiar(payload.username, ip)
    return result


@router.post("/logout")
def logout(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    revocar_sesiones(current_user)
    db.commit()
    return {"ok": True, "detail": "Sesión cerrada"}


@router.post("/cambiar-password", response_model=TokenResponse)
def cambiar_password(
    payload: CambiarPasswordRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not verify_password(payload.password_actual, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La contraseña actual no es correcta",
        )
    current_user.hashed_password = get_password_hash(payload.password_nueva)
    revocar_sesiones(current_user)
    db.commit()
    db.refresh(current_user)
    return emitir_token_usuario(current_user)


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.get("/recreadores", response_model=List[UserResponse])
def listar_recreadores(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="No autorizado")
    return db.query(User).filter(User.is_recreador == True, User.is_active == True).all()
