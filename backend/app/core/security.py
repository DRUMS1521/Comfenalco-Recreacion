from datetime import datetime, timedelta
from typing import Optional

import bcrypt
import jwt
from jwt.exceptions import PyJWTError

from app.core.config import settings

# bcrypt admite como máximo 72 bytes. passlib truncaba en silencio; se conserva
# el mismo criterio para no invalidar hashes ya emitidos ni romper logins largos.
_BCRYPT_MAX_BYTES = 72


def _password_bytes(password: str) -> bytes:
    raw = (password or "").encode("utf-8")
    return raw[:_BCRYPT_MAX_BYTES]


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifica hashes bcrypt existentes ($2a$ / $2b$ / $2y$) sin pasar por passlib."""
    if not hashed_password:
        return False
    try:
        hashed = hashed_password.encode("utf-8")
        return bcrypt.checkpw(_password_bytes(plain_password), hashed)
    except (ValueError, TypeError):
        return False


def get_password_hash(password: str) -> str:
    return bcrypt.hashpw(_password_bytes(password), bcrypt.gensalt()).decode("utf-8")


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    expire = datetime.utcnow() + (
        expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def decode_token(token: str) -> Optional[dict]:
    try:
        return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    except PyJWTError:
        return None
