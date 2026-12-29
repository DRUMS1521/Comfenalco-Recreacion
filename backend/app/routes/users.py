from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List, Optional
from app.core.database import get_db
from app.models.user import User
from app.schemas.auth import UserResponse, UserManageCreate, UserManageUpdate
from app.services.auth_service import get_current_user
from app.core.security import get_password_hash
from app.services.auth_service import revocar_sesiones
from app.core.roles import (
    CARGO_COORDINADOR_DEPORTES,
    CARGO_COTIZACIONES_RECREACION,
    CARGO_ESCUELAS_DEPORTIVAS,
    CARGO_GESTOR,
    CARGO_JEFE_MERCADEO,
    CARGO_PROMOTOR,
    CARGO_TURISMO,
    es_gestor_comercial,
)

router = APIRouter(prefix="/users", tags=["users"])

ROLES_VACIOS = {
    "is_super_admin": False, "is_admin": False,
    "is_recreador": False, "is_promotor": False, "is_cotizador": False,
    "is_gestor": False, "is_jefe_mercadeo": False, "is_solicitante_area": False,
}

ROLES_SOLICITANTE_AREA = {**ROLES_VACIOS, "is_solicitante_area": True}

# Cargo → roles automáticos
CARGO_ROLES = {
    "Jefe de Recreación": {
        **ROLES_VACIOS,
        "is_super_admin": True, "is_admin": True,
    },
    "Secretaria de Recreación": {
        **ROLES_VACIOS,
        "is_admin": True,
    },
    "Secretaría de Recreación": {
        **ROLES_VACIOS,
        "is_admin": True,
    },
    "Secretario de Recreación": {
        **ROLES_VACIOS,
        "is_admin": True,
    },
    "Secretário de Recreación": {
        **ROLES_VACIOS,
        "is_admin": True,
    },
    "Recreador": {
        **ROLES_VACIOS,
        "is_recreador": True,
    },
    "Promotor Comercial": {
        **ROLES_VACIOS,
        "is_promotor": True,
    },
    "Gestor Comercial": {
        **ROLES_VACIOS,
        "is_promotor": True, "is_gestor": True,
    },
    "Jefe de Mercadeo": {
        **ROLES_VACIOS,
        "is_jefe_mercadeo": True,
    },
    # Rol dedicado: mantiene el catálogo de proveedores y gestiona las cotizaciones
    "Persona de Cotizaciones": {
        **ROLES_VACIOS,
        "is_cotizador": True,
    },
    CARGO_COORDINADOR_DEPORTES: dict(ROLES_SOLICITANTE_AREA),
    CARGO_TURISMO: dict(ROLES_SOLICITANTE_AREA),
    CARGO_COTIZACIONES_RECREACION: dict(ROLES_SOLICITANTE_AREA),
    CARGO_ESCUELAS_DEPORTIVAS: dict(ROLES_SOLICITANTE_AREA),
}


def _gestor_id_valido(db: Session, cargo: Optional[str], gestor_id: Optional[int]) -> Optional[int]:
    if cargo != CARGO_PROMOTOR:
        return None
    if not gestor_id:
        return None
    gestor = db.query(User).filter(User.id == gestor_id).first()
    if not gestor or not es_gestor_comercial(gestor):
        raise HTTPException(status_code=400, detail="El gestor_id debe corresponder a un Gestor Comercial")
    return gestor.id


def require_super_admin(current_user: User = Depends(get_current_user)) -> User:
    if not current_user.is_super_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Solo el Jefe de Recreación puede administrar usuarios",
        )
    return current_user


@router.get("/", response_model=List[UserResponse])
def list_users(
    db: Session = Depends(get_db),
    _: User = Depends(require_super_admin),
):
    return db.query(User).order_by(User.cargo, User.full_name).all()


@router.post("/", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserManageCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_super_admin),
):
    if db.query(User).filter(User.username == payload.username).first():
        raise HTTPException(status_code=400, detail="El usuario ya existe")
    if db.query(User).filter(User.email == payload.email).first():
        raise HTTPException(status_code=400, detail="El email ya está registrado")

    roles = CARGO_ROLES.get(payload.cargo, dict(ROLES_VACIOS))
    gestor_id = _gestor_id_valido(db, payload.cargo, payload.gestor_id)

    user = User(
        username=payload.username,
        email=payload.email,
        hashed_password=get_password_hash(payload.password),
        full_name=payload.full_name,
        empresa="Comfenalco Tolima",
        cargo=payload.cargo,
        gestor_id=gestor_id,
        is_active=True,
        **roles,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.patch("/{user_id}", response_model=UserResponse)
def update_user(
    user_id: int,
    payload: UserManageUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_super_admin),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    if user.id == current_user.id:
        raise HTTPException(status_code=400, detail="No puedes modificarte a ti mismo")

    if payload.full_name is not None:
        user.full_name = payload.full_name
    if payload.email is not None:
        existing = db.query(User).filter(User.email == payload.email, User.id != user_id).first()
        if existing:
            raise HTTPException(status_code=400, detail="Email ya registrado por otro usuario")
        user.email = payload.email
    if payload.password:
        user.hashed_password = get_password_hash(payload.password)
        revocar_sesiones(user)
    if payload.cargo is not None:
        user.cargo = payload.cargo
        roles = CARGO_ROLES.get(payload.cargo, dict(ROLES_VACIOS))
        for k, v in roles.items():
            setattr(user, k, v)
        if payload.cargo != CARGO_PROMOTOR:
            user.gestor_id = None

    if payload.gestor_id is not None or (payload.cargo == CARGO_PROMOTOR):
        cargo_final = payload.cargo if payload.cargo is not None else user.cargo
        if payload.gestor_id is not None or cargo_final == CARGO_PROMOTOR:
            user.gestor_id = _gestor_id_valido(db, cargo_final, payload.gestor_id if payload.gestor_id is not None else user.gestor_id)

    db.commit()
    db.refresh(user)
    return user


@router.patch("/{user_id}/toggle-active", response_model=UserResponse)
def toggle_active(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_super_admin),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    if user.id == current_user.id:
        raise HTTPException(status_code=400, detail="No puedes desactivarte a ti mismo")

    user.is_active = not user.is_active
    db.commit()
    db.refresh(user)
    return user
