from sqlalchemy.orm import Session
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from app.models.user import User
from app.core.security import verify_password, create_access_token, decode_token
from app.schemas.auth import TokenResponse
from app.core.database import get_db
from app.core.roles import es_solicitante_area

security = HTTPBearer()


def _token_version(user: User) -> int:
    valor = getattr(user, "token_version", None)
    try:
        return int(valor) if valor is not None else 1
    except (TypeError, ValueError):
        return 1


def emitir_token_usuario(user: User) -> TokenResponse:
    token = create_access_token({
        "sub": str(user.id),
        "username": user.username,
        "tv": _token_version(user),
    })
    return TokenResponse(
        access_token=token,
        user_id=user.id,
        username=user.username,
        full_name=user.full_name,
        empresa=user.empresa,
        is_admin=user.is_admin,
        is_recreador=user.is_recreador,
        is_promotor=user.is_promotor,
        is_super_admin=user.is_super_admin,
        is_cotizador=user.is_cotizador,
        is_gestor=bool(getattr(user, "is_gestor", False)) or user.cargo == "Gestor Comercial",
        is_jefe_mercadeo=bool(getattr(user, "is_jefe_mercadeo", False)) or user.cargo == "Jefe de Mercadeo",
        is_solicitante_area=es_solicitante_area(user),
        gestor_id=getattr(user, "gestor_id", None),
        cargo=user.cargo,
    )


def revocar_sesiones(user: User) -> None:
    user.token_version = _token_version(user) + 1


def authenticate_user(db: Session, username: str, password: str):
    user = db.query(User).filter(User.username == username.strip()).first()
    if not user or not verify_password(password, user.hashed_password):
        return None
    if not user.is_active:
        return None
    return emitir_token_usuario(user)


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db),
) -> User:
    payload = decode_token(credentials.credentials)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token inválido o expirado",
        )
    user = db.query(User).filter(User.id == int(payload["sub"])).first()
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuario no encontrado",
        )
    tv = payload.get("tv")
    if tv is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token inválido o expirado",
        )
    try:
        tv_token = int(tv)
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token inválido o expirado",
        )
    if tv_token != _token_version(user):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token inválido o expirado",
        )
    return user
