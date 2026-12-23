"""JSON-RPC 2.0 / MCP 2025-03-26 sobre Streamable HTTP."""
from __future__ import annotations

import json
import uuid
from typing import Any, Dict, List, Optional, Union

from sqlalchemy.orm import Session

from app.mcp.audit import registrar_auditoria, resumir_resultado
from app.mcp.auth import (
    WRITE_TOOLS,
    WRITE_TOOLS_SUPER_ADMIN,
    McpAuthContext,
    exigir_actor_escritura,
    resolver_actor,
)
from app.mcp.roles import herramienta_permitida, herramientas_de_rol
from app.mcp.tools import TOOL_DEFINITIONS, ToolError, ejecutar_herramienta

PROTOCOL_VERSION = "2025-03-26"
SUPPORTED_VERSIONS = {"2025-03-26", "2024-11-05", "2025-06-18"}
SERVER_INFO = {"name": "comfenalco-superadmin", "version": "2.0.0"}

# Sesiones en memoria: suficientes para clientes Streamable HTTP de un solo proceso.
_SESIONES: set[str] = set()


def _rpc_error(id_: Any, code: int, message: str) -> Dict[str, Any]:
    return {"jsonrpc": "2.0", "id": id_, "error": {"code": code, "message": message}}


def _rpc_result(id_: Any, result: Any) -> Dict[str, Any]:
    return {"jsonrpc": "2.0", "id": id_, "result": result}


def _texto_tool(payload: Any) -> Dict[str, Any]:
    return {
        "content": [
            {
                "type": "text",
                "text": json.dumps(payload, ensure_ascii=False, default=str),
            }
        ],
        "isError": False,
    }


def _texto_error(mensaje: str) -> Dict[str, Any]:
    return {
        "content": [{"type": "text", "text": mensaje}],
        "isError": True,
    }


def _negociar_version(pedida: Optional[str]) -> str:
    if pedida in SUPPORTED_VERSIONS:
        return pedida
    return PROTOCOL_VERSION


def nueva_sesion() -> str:
    session_id = uuid.uuid4().hex
    _SESIONES.add(session_id)
    return session_id


def cerrar_sesion(session_id: Optional[str]) -> None:
    if session_id:
        _SESIONES.discard(session_id)


def _tools_para_rol(role: str) -> List[Dict[str, Any]]:
    permitidas = set(herramientas_de_rol(role))
    return [tool for tool in TOOL_DEFINITIONS if tool["name"] in permitidas]


def manejar_mensaje(
    db: Session,
    mensaje: Any,
    *,
    client_ip: Optional[str],
    ctx: Optional[McpAuthContext] = None,
) -> Optional[Dict[str, Any]]:
    if not isinstance(mensaje, dict):
        return _rpc_error(None, -32600, "Invalid Request")
    if mensaje.get("jsonrpc") != "2.0":
        return _rpc_error(mensaje.get("id"), -32600, "Invalid Request")

    method = mensaje.get("method")
    msg_id = mensaje.get("id", None)
    params = mensaje.get("params") or {}
    es_notificacion = "id" not in mensaje

    if not method or not isinstance(method, str):
        if es_notificacion:
            return None
        return _rpc_error(msg_id, -32600, "Invalid Request")

    if method == "notifications/initialized" or method.startswith("notifications/"):
        return None

    if es_notificacion:
        return None

    role = ctx.role if ctx else "super_admin"

    if method == "initialize":
        version = None
        if isinstance(params, dict):
            version = params.get("protocolVersion")
        return _rpc_result(msg_id, {
            "protocolVersion": _negociar_version(version),
            "capabilities": {"tools": {"listChanged": False}},
            "serverInfo": SERVER_INFO,
            "instructions": (
                f"Servidor MCP de Comfenalco Recreación para el rol {role}. "
                "Las herramientas y los datos quedan filtrados por ese rol. "
                "Todas las llamadas se registran en mcp_audit_logs."
            ),
        })

    if method == "ping":
        return _rpc_result(msg_id, {})

    if method == "tools/list":
        return _rpc_result(msg_id, {"tools": _tools_para_rol(role)})

    if method == "tools/call":
        if not isinstance(params, dict):
            return _rpc_error(msg_id, -32602, "Invalid params")
        nombre = params.get("name")
        argumentos = params.get("arguments") or {}
        if not nombre or not isinstance(nombre, str):
            return _rpc_error(msg_id, -32602, "Falta el nombre de la herramienta")
        if not herramienta_permitida(role, nombre):
            _auditar_denegado(db, nombre, argumentos, client_ip, ctx)
            return _rpc_error(
                msg_id,
                -32003,
                f"Permiso denegado: el rol {role} no puede usar la herramienta {nombre}",
            )
        return _rpc_result(
            msg_id,
            _llamar_herramienta(db, nombre, argumentos, client_ip, ctx),
        )

    return _rpc_error(msg_id, -32601, f"Method not found: {method}")


def _auditar_denegado(
    db: Session,
    nombre: str,
    argumentos: Any,
    client_ip: Optional[str],
    ctx: Optional[McpAuthContext],
) -> None:
    try:
        registrar_auditoria(
            db,
            tool_name=nombre,
            arguments=argumentos,
            status="denied",
            result_summary=resumir_resultado(
                None,
                error=f"Permiso denegado para el rol {(ctx.role if ctx else 'desconocido')}",
            ),
            actor_email=ctx.actor_email if ctx else None,
            client_ip=client_ip,
            token_id=ctx.token_id if ctx else None,
            role=ctx.role if ctx else None,
            user_id=ctx.user_id if ctx else None,
        )
    except Exception:
        db.rollback()


def _llamar_herramienta(
    db: Session,
    nombre: str,
    argumentos: Any,
    client_ip: Optional[str],
    ctx: Optional[McpAuthContext],
) -> Dict[str, Any]:
    actor_email = ctx.actor_email if ctx else None
    if not actor_email:
        actor, actor_email = resolver_actor(db)
        if not actor_email and actor:
            actor_email = actor.email
    try:
        if nombre in WRITE_TOOLS:
            if nombre in WRITE_TOOLS_SUPER_ADMIN and (ctx is None or ctx.role != "super_admin"):
                raise PermissionError(
                    f"Permiso denegado: el rol {(ctx.role if ctx else 'desconocido')} "
                    f"no puede usar la herramienta {nombre}"
                )
            exigir_actor_escritura(db, ctx)
        resultado = ejecutar_herramienta(
            db,
            nombre,
            argumentos if isinstance(argumentos, dict) else {},
            mcp_ctx=ctx,
        )
        registrar_auditoria(
            db,
            tool_name=nombre,
            arguments=argumentos,
            status="ok",
            result_summary=resumir_resultado(resultado),
            actor_email=actor_email,
            client_ip=client_ip,
            token_id=ctx.token_id if ctx else None,
            role=ctx.role if ctx else "super_admin",
            user_id=ctx.user_id if ctx else None,
        )
        return _texto_tool(resultado)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        mensaje = str(exc) if isinstance(exc, (ToolError, ValueError, PermissionError)) else f"Error interno: {exc}"
        try:
            registrar_auditoria(
                db,
                tool_name=nombre,
                arguments=argumentos,
                status="error",
                result_summary=resumir_resultado(None, error=mensaje),
                actor_email=actor_email,
                client_ip=client_ip,
                token_id=ctx.token_id if ctx else None,
                role=ctx.role if ctx else "super_admin",
                user_id=ctx.user_id if ctx else None,
            )
        except Exception:
            db.rollback()
        return _texto_error(mensaje)


def manejar_payload(
    db: Session,
    payload: Union[Dict[str, Any], List[Any]],
    *,
    client_ip: Optional[str],
    ctx: Optional[McpAuthContext] = None,
) -> Optional[Union[Dict[str, Any], List[Dict[str, Any]]]]:
    if isinstance(payload, list):
        if not payload:
            return _rpc_error(None, -32600, "Invalid Request")
        respuestas = []
        for item in payload:
            resp = manejar_mensaje(db, item, client_ip=client_ip, ctx=ctx)
            if resp is not None:
                respuestas.append(resp)
        return respuestas or None
    return manejar_mensaje(db, payload, client_ip=client_ip, ctx=ctx)
