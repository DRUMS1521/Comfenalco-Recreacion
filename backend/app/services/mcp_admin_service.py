"""Gestión de tokens y configuración MCP. Solo Super Admin muta tokens."""
from __future__ import annotations

import secrets
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import HTTPException, Request
from sqlalchemy.orm import Session

from app.mcp.auth import hash_token, mcp_token_configurado
from app.mcp.roles import (
    ALCANCE_ROL,
    DESCRIPCIONES_ROL,
    ETIQUETAS_ROL,
    ROLES_MCP,
    asegurar_configs_roles,
    catalogo_herramientas,
    config_de_rol,
    herramientas_de_rol,
    rol_mcp_de_usuario,
    rol_mcp_habilitado,
)
from app.models.mcp_audit import McpAuditLog
from app.models.mcp_token import McpRoleConfig, McpToken
from app.models.user import User

PREFIJO_TOKEN = "cmf_mcp_"
MCP_PUBLIC_URL = "https://comfenalco.colombia-shop.online/mcp"


def _ahora() -> datetime:
    return datetime.now(timezone.utc)


def generar_token_plano() -> str:
    return PREFIJO_TOKEN + secrets.token_hex(24)


def token_publico(fila: McpToken, db: Session) -> Dict[str, Any]:
    user = db.query(User).filter(User.id == fila.user_id).first() if fila.user_id else None
    creador = (
        db.query(User).filter(User.id == fila.created_by_id).first()
        if fila.created_by_id
        else None
    )
    estado = "revocado" if (not fila.is_active or fila.revoked_at) else "activo"
    if estado == "activo" and fila.expires_at:
        exp = fila.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp <= _ahora():
            estado = "expirado"
    return {
        "id": fila.id,
        "name": fila.name,
        "role": fila.role,
        "role_label": ETIQUETAS_ROL.get(fila.role, fila.role),
        "user_id": fila.user_id,
        "user_name": (user.full_name or user.username) if user else None,
        "user_username": user.username if user else None,
        "token_prefix": fila.token_prefix,
        "is_active": bool(fila.is_active),
        "estado": estado,
        "created_by_id": fila.created_by_id,
        "created_by_name": (creador.full_name or creador.username) if creador else None,
        "created_at": fila.created_at.isoformat() if fila.created_at else None,
        "last_used_at": fila.last_used_at.isoformat() if fila.last_used_at else None,
        "usage_count": int(fila.usage_count or 0),
        "revoked_at": fila.revoked_at.isoformat() if fila.revoked_at else None,
        "expires_at": fila.expires_at.isoformat() if fila.expires_at else None,
    }


def _parse_expires(valor: Optional[str]) -> Optional[datetime]:
    if not valor:
        return None
    texto = str(valor).strip()
    if not texto:
        return None
    try:
        if texto.endswith("Z"):
            texto = texto[:-1] + "+00:00"
        dt = datetime.fromisoformat(texto)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="expires_at no es una fecha válida") from exc
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def crear_token(
    db: Session,
    *,
    name: str,
    role: str,
    user_id: Optional[int],
    created_by: User,
    expires_at: Optional[str] = None,
) -> Dict[str, Any]:
    asegurar_configs_roles(db)
    nombre = (name or "").strip()
    if not nombre:
        raise HTTPException(status_code=400, detail="El nombre del MCP es obligatorio")
    if role not in ROLES_MCP:
        raise HTTPException(status_code=400, detail="Rol MCP no válido")
    user = None
    if user_id is not None:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="Usuario no encontrado")
        rol_usuario = rol_mcp_de_usuario(user)
        if rol_usuario != role:
            raise HTTPException(
                status_code=400,
                detail="El rol del token debe coincidir con el rol real del usuario",
            )
    plano = generar_token_plano()
    fila = McpToken(
        name=nombre,
        role=role,
        user_id=user.id if user else None,
        token_prefix=plano[:10],
        token_hash=hash_token(plano),
        is_active=True,
        created_by_id=created_by.id,
        usage_count=0,
        expires_at=_parse_expires(expires_at),
    )
    db.add(fila)
    db.commit()
    db.refresh(fila)
    data = token_publico(fila, db)
    data["token"] = plano
    data["aviso"] = "Copia este token ahora. No se volverá a mostrar."
    return data


def rotar_token(db: Session, token_id: int, actor: User) -> Dict[str, Any]:
    fila = db.query(McpToken).filter(McpToken.id == token_id).first()
    if not fila:
        raise HTTPException(status_code=404, detail="Token MCP no encontrado")
    fila.is_active = False
    fila.revoked_at = _ahora()
    db.add(fila)
    db.commit()
    return crear_token(
        db,
        name=fila.name,
        role=fila.role,
        user_id=fila.user_id,
        created_by=actor,
        expires_at=fila.expires_at.isoformat() if fila.expires_at else None,
    )


def revocar_token(db: Session, token_id: int) -> Dict[str, Any]:
    fila = db.query(McpToken).filter(McpToken.id == token_id).first()
    if not fila:
        raise HTTPException(status_code=404, detail="Token MCP no encontrado")
    fila.is_active = False
    fila.revoked_at = _ahora()
    db.add(fila)
    db.commit()
    db.refresh(fila)
    return token_publico(fila, db)


def actualizar_rol(
    db: Session, role: str, enabled: bool, actor: User
) -> Dict[str, Any]:
    if role not in ROLES_MCP:
        raise HTTPException(status_code=404, detail="Rol MCP no encontrado")
    asegurar_configs_roles(db)
    cfg = config_de_rol(db, role)
    if cfg is None:
        cfg = McpRoleConfig(role=role, description=DESCRIPCIONES_ROL[role])
        db.add(cfg)
    cfg.enabled = bool(enabled)
    cfg.updated_by = actor.id
    cfg.updated_at = _ahora()
    db.commit()
    db.refresh(cfg)
    return {
        "role": cfg.role,
        "label": ETIQUETAS_ROL[cfg.role],
        "enabled": bool(cfg.enabled),
        "description": cfg.description,
        "alcance": ALCANCE_ROL[cfg.role],
        "herramientas": len(herramientas_de_rol(cfg.role)),
        "updated_at": cfg.updated_at.isoformat() if cfg.updated_at else None,
    }


def listar_auditoria(
    db: Session,
    *,
    role: Optional[str] = None,
    tool_name: Optional[str] = None,
    status: Optional[str] = None,
    limit: int = 50,
) -> Dict[str, Any]:
    query = db.query(McpAuditLog)
    if role:
        query = query.filter(McpAuditLog.role == role)
    if tool_name:
        query = query.filter(McpAuditLog.tool_name == tool_name)
    if status:
        query = query.filter(McpAuditLog.status == status)
    total = query.count()
    filas = query.order_by(McpAuditLog.id.desc()).limit(max(1, min(limit, 200))).all()
    items = []
    for fila in filas:
        user = db.query(User).filter(User.id == fila.user_id).first() if fila.user_id else None
        items.append({
            "id": fila.id,
            "tool_name": fila.tool_name,
            "status": fila.status,
            "result_summary": fila.result_summary,
            "actor_email": fila.actor_email,
            "role": fila.role,
            "user_id": fila.user_id,
            "user_name": (user.full_name or user.username) if user else None,
            "token_id": fila.token_id,
            "client_ip": fila.client_ip,
            "created_at": fila.created_at.isoformat() if fila.created_at else None,
        })
    return {"total": total, "items": items}


def overview(db: Session) -> Dict[str, Any]:
    asegurar_configs_roles(db)
    roles = []
    from app.mcp.roles import resumen_roles

    for item in resumen_roles(db):
        activos = (
            db.query(McpToken)
            .filter(McpToken.role == item["role"], McpToken.is_active.is_(True))
            .count()
        )
        item["tokens_activos"] = activos
        roles.append(item)
    tokens = [
        token_publico(fila, db)
        for fila in db.query(McpToken).order_by(McpToken.id.desc()).all()
    ]
    llamadas = db.query(McpAuditLog).count()
    usuarios = []
    for user in db.query(User).order_by(User.full_name.asc(), User.id.asc()).all():
        rol = rol_mcp_de_usuario(user)
        if not rol:
            continue
        usuarios.append({
            "id": user.id,
            "username": user.username,
            "full_name": user.full_name,
            "email": user.email,
            "cargo": user.cargo,
            "role": rol,
            "role_label": ETIQUETAS_ROL.get(rol, rol),
            "is_active": bool(user.is_active),
        })
    env_ok = bool(mcp_token_configurado())
    tokens_activos = sum(1 for t in tokens if t["estado"] == "activo")
    return {
        "kpis": {
            "mcps_activos": tokens_activos,
            "roles_habilitados": sum(1 for r in roles if r["enabled"]),
            "llamadas_totales": llamadas,
            "servidor": "activo" if (env_ok or tokens_activos) else "cerrado",
            "token_maestro_configurado": env_ok,
        },
        "roles": roles,
        "tokens": tokens,
        "auditoria": listar_auditoria(db, limit=30)["items"],
        "usuarios": usuarios,
    }


def detectar_url_mcp(request: Request) -> str:
    forwarded_host = request.headers.get("x-forwarded-host")
    host = forwarded_host or request.headers.get("host")
    proto = request.headers.get("x-forwarded-proto") or request.url.scheme or "https"
    if host:
        return f"{proto}://{host.split(',')[0].strip()}/mcp"
    return MCP_PUBLIC_URL


def snippets_conexion(url: str, token_placeholder: str = "<TOKEN>") -> Dict[str, Any]:
    cursor = {
        "mcpServers": {
            "comfenalco": {
                "url": url,
                "headers": {"Authorization": f"Bearer {token_placeholder}"},
            }
        }
    }
    claude = {
        "mcpServers": {
            "comfenalco": {
                "url": url,
                "headers": {"Authorization": f"Bearer {token_placeholder}"},
            }
        }
    }
    grok = {
        "mcpServers": {
            "comfenalco": {
                "transport": "streamable-http",
                "url": url,
                "headers": {"Authorization": f"Bearer {token_placeholder}"},
            }
        }
    }
    return {"cursor": cursor, "claude": claude, "grok": grok}


def my_guide(db: Session, user: User, request: Request) -> Dict[str, Any]:
    asegurar_configs_roles(db)
    role = rol_mcp_de_usuario(user)
    if not role:
        raise HTTPException(status_code=400, detail="Tu usuario no tiene un rol MCP asignable")
    habilitado = rol_mcp_habilitado(db, role)
    tokens = (
        db.query(McpToken)
        .filter(
            McpToken.user_id == user.id,
            McpToken.is_active.is_(True),
        )
        .order_by(McpToken.id.desc())
        .all()
    )
    activos = [token_publico(t, db) for t in tokens if token_publico(t, db)["estado"] == "activo"]
    token_info = activos[0] if activos else None
    if token_info and habilitado:
        estado = "activo"
        estado_label = f"Activo · Prefijo {token_info['token_prefix']}"
    else:
        estado = "pendiente"
        estado_label = "Pendiente: pídele al Super Admin que active tu acceso MCP"
    url = detectar_url_mcp(request)
    return {
        "role": role,
        "role_label": ETIQUETAS_ROL[role],
        "alcance": ALCANCE_ROL[role],
        "mcp_habilitado": habilitado,
        "estado": estado,
        "estado_label": estado_label,
        "token": (
            {
                "prefix": token_info["token_prefix"],
                "estado": token_info["estado"],
                "last_used_at": token_info["last_used_at"],
                "name": token_info["name"],
            }
            if token_info
            else None
        ),
        "herramientas": catalogo_herramientas(role),
        "nota_aislamiento": (
            "Tu IA solo ve las herramientas y los datos de tu rol. "
            "No puede consultar información de otros roles ni de otras personas."
        ),
        "endpoint": url,
        "endpoint_publico": MCP_PUBLIC_URL,
        "snippets": snippets_conexion(url),
        "puede_crear_tokens": False,
    }
