from pydantic import BaseModel, validator
from typing import Optional

from app.core.config import PASSWORD_MIN_LENGTH, PASSWORD_MIN_LENGTH_MSG


def validar_password_nueva(valor: Optional[str], obligatorio: bool = True) -> Optional[str]:
    if valor is None:
        if obligatorio:
            raise ValueError(PASSWORD_MIN_LENGTH_MSG)
        return None
    texto = str(valor)
    if not texto:
        if obligatorio:
            raise ValueError(PASSWORD_MIN_LENGTH_MSG)
        return None
    if len(texto) < PASSWORD_MIN_LENGTH:
        raise ValueError(PASSWORD_MIN_LENGTH_MSG)
    return texto


class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: int
    username: str
    full_name: Optional[str] = None
    empresa: Optional[str] = None
    is_admin: bool = False
    is_recreador: bool = False
    is_promotor: bool = False
    is_super_admin: bool = False
    is_cotizador: bool = False
    is_gestor: bool = False
    is_jefe_mercadeo: bool = False
    is_solicitante_area: bool = False
    gestor_id: Optional[int] = None
    cargo: Optional[str] = None


class UserCreate(BaseModel):
    username: str
    email: str
    password: str
    full_name: Optional[str] = None
    empresa: Optional[str] = None

    @validator("password")
    def password_minima(cls, v):
        return validar_password_nueva(v, obligatorio=True)


class UserResponse(BaseModel):
    id: int
    username: str
    email: str
    full_name: Optional[str] = None
    empresa: Optional[str] = None
    is_admin: bool
    is_recreador: bool = False
    is_promotor: bool = False
    is_super_admin: bool = False
    is_cotizador: bool = False
    is_gestor: bool = False
    is_jefe_mercadeo: bool = False
    is_solicitante_area: bool = False
    gestor_id: Optional[int] = None
    is_active: bool = True
    cargo: Optional[str] = None

    class Config:
        from_attributes = True


# Schemas para gestión de usuarios (super admin)
class UserManageCreate(BaseModel):
    username: str
    email: str
    password: str
    full_name: Optional[str] = None
    cargo: str  # determina los roles automáticamente
    gestor_id: Optional[int] = None

    @validator("password")
    def password_minima(cls, v):
        return validar_password_nueva(v, obligatorio=True)


class UserManageUpdate(BaseModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    password: Optional[str] = None
    cargo: Optional[str] = None
    gestor_id: Optional[int] = None

    @validator("password")
    def password_minima(cls, v):
        return validar_password_nueva(v, obligatorio=False)


class CambiarPasswordRequest(BaseModel):
    password_actual: str
    password_nueva: str

    @validator("password_nueva")
    def password_minima(cls, v):
        return validar_password_nueva(v, obligatorio=True)
