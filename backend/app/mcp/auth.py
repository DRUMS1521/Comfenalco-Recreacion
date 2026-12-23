"""Autenticación fail-closed del endpoint MCP Super Admin."""
from __future__ import annotations

import hmac
import os
from typing import Optional, Tuple

from fastapi import Request
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.user import User

WRITE_TOOLS = {
    "create_user",
    "set_user_active",
    "update_user_roles",
    "create_empresa",
    "create_sucursal",
    "create_db_backup",
}


def mcp_token_configurado() -> str:
    """Lee el token en cada request para respetar cambios de entorno y tests."""
    env = os.environ.get("MCP_SUPERADMIN_TOKEN")
    if env is not None:
        return env.strip()
    return (settings.MCP_SUPERADMIN_TOKEN or "").strip()


def mcp_email_configurado() -> str:
    env = os.environ.get("MCP_SUPERADMIN_EMAIL")
    if env is not None:
        return env.strip()
    return (settings.MCP_SUPERADMIN_EMAIL or "").strip()


def extraer_bearer(request: Request) -> Optional[str]:
    header = request.headers.get("authorization") or request.headers.get("Authorization")
    if not header:
        return None
    partes = header.split(" ", 1)
    if len(partes) != 2 or partes[0].lower() != "bearer":
        return None
    token = partes[1].strip()
    return token or None


def token_valido(recibido: Optional[str], esperado: str) -> bool:
    if not recibido or not esperado:
        return False
    return hmac.compare_digest(recibido.encode("utf-8"), esperado.encode("utf-8"))


def respuesta_mcp_cerrado() -> JSONResponse:
    return JSONResponse(
        status_code=503,
        content={
            "detail": (
                "El servidor MCP Super Admin está cerrado: "
                "MCP_SUPERADMIN_TOKEN no está configurado."
            )
        },
    )


def respuesta_no_autorizado() -> JSONResponse:
    return JSONResponse(
        status_code=401,
        content={"detail": "No autorizado"},
        headers={"WWW-Authenticate": "Bearer"},
    )


def autorizar_request(request: Request) -> Optional[JSONResponse]:
    """None si la request puede continuar; si no, la respuesta HTTP de rechazo."""
    esperado = mcp_token_configurado()
    if not esperado:
        return respuesta_mcp_cerrado()
    if not token_valido(extraer_bearer(request), esperado):
        return respuesta_no_autorizado()
    return None


def resolver_actor(db: Session) -> Tuple[Optional[User], Optional[str]]:
    """Devuelve (usuario Super Admin activo, email de auditoría)."""
    email = mcp_email_configurado()
    if email:
        user = (
            db.query(User)
            .filter(User.email == email, User.is_active.is_(True), User.is_super_admin.is_(True))
            .first()
        )
        if user:
            return user, user.email
        return None, email
    user = (
        db.query(User)
        .filter(User.is_super_admin.is_(True), User.is_active.is_(True))
        .order_by(User.id.asc())
        .first()
    )
    if user:
        return user, user.email
    return None, None


def exigir_super_admin_escritura(db: Session) -> User:
    actor, email = resolver_actor(db)
    if actor:
        return actor
    if email:
        raise ValueError(
            f"No hay un Super Admin activo con email {email}. "
            "Las operaciones de escritura MCP están bloqueadas."
        )
    raise ValueError(
        "No hay ningún Super Admin activo. "
        "Las operaciones de escritura MCP están bloqueadas."
    )


def client_ip(request: Request) -> Optional[str]:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip() or None
    if request.client:
        return request.client.host
    return None
