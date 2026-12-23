"""Persistencia y redacción de la bitácora MCP."""
from __future__ import annotations

import json
from typing import Any, Optional

from sqlalchemy.orm import Session

from app.models.mcp_audit import McpAuditLog

CAMPOS_SENSIBLES = {
    "password",
    "hashed_password",
    "passwd",
    "secret",
    "token",
    "access_token",
    "refresh_token",
    "authorization",
    "mcp_superadmin_token",
}


def redactar(valor: Any) -> Any:
    if isinstance(valor, dict):
        limpio = {}
        for clave, item in valor.items():
            if str(clave).lower() in CAMPOS_SENSIBLES:
                limpio[clave] = "[REDACTED]"
            else:
                limpio[clave] = redactar(item)
        return limpio
    if isinstance(valor, list):
        return [redactar(item) for item in valor]
    return valor


def serializar_argumentos(arguments: Any) -> str:
    try:
        return json.dumps(redactar(arguments or {}), ensure_ascii=False, default=str)
    except Exception:
        return "{}"


def resumir_resultado(resultado: Any, error: Optional[str] = None) -> str:
    if error:
        texto = error
    else:
        try:
            texto = json.dumps(redactar(resultado), ensure_ascii=False, default=str)
        except Exception:
            texto = str(resultado)
    if len(texto) > 500:
        return texto[:497] + "..."
    return texto


def registrar_auditoria(
    db: Session,
    *,
    tool_name: str,
    arguments: Any,
    status: str,
    result_summary: str,
    actor_email: Optional[str],
    client_ip: Optional[str],
    token_id: Optional[int] = None,
    role: Optional[str] = None,
    user_id: Optional[int] = None,
) -> McpAuditLog:
    fila = McpAuditLog(
        tool_name=tool_name,
        arguments_json=serializar_argumentos(arguments),
        status=status,
        result_summary=result_summary,
        actor_email=actor_email,
        client_ip=client_ip,
        token_id=token_id,
        role=role,
        user_id=user_id,
    )
    db.add(fila)
    db.commit()
    db.refresh(fila)
    return fila
