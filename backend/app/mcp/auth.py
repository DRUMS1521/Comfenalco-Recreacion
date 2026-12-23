"""Autenticación fail-closed del endpoint MCP, con token maestro y tokens por rol."""
from __future__ import annotations

import hashlib
import hmac
import os
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional, Tuple, Union

from fastapi import Request
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.mcp.roles import asegurar_configs_roles, rol_mcp_habilitado
from app.models.mcp_token import McpToken
from app.models.user import User

WRITE_TOOLS = {
    "create_user",
    "set_user_active",
    "update_user_roles",
    "create_empresa",
    "create_sucursal",
    "create_db_backup",
}

WRITE_TOOLS_SUPER_ADMIN = {
    "create_user",
    "set_user_active",
    "update_user_roles",
    "create_db_backup",
}


@dataclass
class McpAuthContext:
    role: str
    user: Optional[User]
    user_id: Optional[int]
    token_id: Optional[int]
    actor_email: Optional[str]
    is_env_master: bool = False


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


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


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


def hay_tokens_activos(db: Session) -> bool:
    return (
        db.query(McpToken.id)
        .filter(McpToken.is_active.is_(True))
        .first()
        is not None
    )


def _ahora() -> datetime:
    return datetime.now(timezone.utc)


def _expirado(expires_at: Optional[datetime]) -> bool:
    if not expires_at:
        return False
    valor = expires_at
    if valor.tzinfo is None:
        valor = valor.replace(tzinfo=timezone.utc)
    return valor <= _ahora()


def _marcar_uso(db: Session, fila: McpToken) -> None:
    fila.usage_count = int(fila.usage_count or 0) + 1
    fila.last_used_at = _ahora()
    db.add(fila)
    db.commit()


def autenticar_token_db(db: Session, recibido: str) -> Optional[McpAuthContext]:
    asegurar_configs_roles(db)
    digest = hash_token(recibido)
    fila = (
        db.query(McpToken)
        .filter(McpToken.token_hash == digest, McpToken.is_active.is_(True))
        .first()
    )
    if not fila:
        return None
    if _expirado(fila.expires_at):
        return None
    if not rol_mcp_habilitado(db, fila.role):
        return None
    user = None
    if fila.user_id:
        user = db.query(User).filter(User.id == fila.user_id).first()
        if not user or not user.is_active:
            return None
    _marcar_uso(db, fila)
    email = user.email if user else None
    return McpAuthContext(
        role=fila.role,
        user=user,
        user_id=user.id if user else fila.user_id,
        token_id=fila.id,
        actor_email=email,
        is_env_master=False,
    )


def contexto_maestro(db: Session) -> McpAuthContext:
    actor, email = resolver_actor(db)
    return McpAuthContext(
        role="super_admin",
        user=actor,
        user_id=actor.id if actor else None,
        token_id=None,
        actor_email=email or (actor.email if actor else None),
        is_env_master=True,
    )


def autenticar_request(
    request: Request, db: Session
) -> Union[McpAuthContext, JSONResponse]:
    """Devuelve el contexto MCP o la respuesta HTTP de rechazo."""
    esperado = mcp_token_configurado()
    recibido = extraer_bearer(request)
    if esperado and token_valido(recibido, esperado):
        return contexto_maestro(db)

    if recibido:
        ctx = autenticar_token_db(db, recibido)
        if ctx:
            return ctx

    if not esperado and not hay_tokens_activos(db):
        return respuesta_mcp_cerrado()
    return respuesta_no_autorizado()


def autorizar_request(request: Request) -> Optional[JSONResponse]:
    """Compatibilidad v1: solo valida el token maestro de entorno.

    El endpoint `/mcp` usa `autenticar_request`, que también acepta tokens por rol.
    """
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


def exigir_actor_escritura(db: Session, ctx: Optional[McpAuthContext]) -> Optional[User]:
    if ctx is None or ctx.role == "super_admin":
        return exigir_super_admin_escritura(db)
    if ctx.user and ctx.user.is_active:
        return ctx.user
    raise ValueError("El usuario vinculado a este MCP no está activo.")


def client_ip(request: Request) -> Optional[str]:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip() or None
    if request.client:
        return request.client.host
    return None
