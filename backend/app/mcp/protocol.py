"""JSON-RPC 2.0 / MCP 2025-03-26 sobre Streamable HTTP."""
from __future__ import annotations

import json
import uuid
from typing import Any, Dict, List, Optional, Union

from sqlalchemy.orm import Session

from app.mcp.audit import registrar_auditoria, resumir_resultado
from app.mcp.auth import WRITE_TOOLS, exigir_super_admin_escritura, resolver_actor
from app.mcp.tools import TOOL_DEFINITIONS, ToolError, ejecutar_herramienta

PROTOCOL_VERSION = "2025-03-26"
SUPPORTED_VERSIONS = {"2025-03-26", "2024-11-05", "2025-06-18"}
SERVER_INFO = {"name": "comfenalco-superadmin", "version": "1.0.0"}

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


def manejar_mensaje(
    db: Session,
    mensaje: Any,
    *,
    client_ip: Optional[str],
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

    if method == "initialize":
        version = None
        if isinstance(params, dict):
            version = params.get("protocolVersion")
        return _rpc_result(msg_id, {
            "protocolVersion": _negociar_version(version),
            "capabilities": {"tools": {"listChanged": False}},
            "serverInfo": SERVER_INFO,
            "instructions": (
                "Servidor MCP Super Admin de Comfenalco Recreación. "
                "Todas las herramientas quedan registradas en mcp_audit_logs."
            ),
        })

    if method == "ping":
        return _rpc_result(msg_id, {})

    if method == "tools/list":
        return _rpc_result(msg_id, {"tools": TOOL_DEFINITIONS})

    if method == "tools/call":
        if not isinstance(params, dict):
            return _rpc_error(msg_id, -32602, "Invalid params")
        nombre = params.get("name")
        argumentos = params.get("arguments") or {}
        if not nombre or not isinstance(nombre, str):
            return _rpc_error(msg_id, -32602, "Falta el nombre de la herramienta")
        return _rpc_result(msg_id, _llamar_herramienta(db, nombre, argumentos, client_ip))

    return _rpc_error(msg_id, -32601, f"Method not found: {method}")


def _llamar_herramienta(
    db: Session,
    nombre: str,
    argumentos: Any,
    client_ip: Optional[str],
) -> Dict[str, Any]:
    actor, actor_email = resolver_actor(db)
    try:
        if nombre in WRITE_TOOLS:
            exigir_super_admin_escritura(db)
        resultado = ejecutar_herramienta(db, nombre, argumentos if isinstance(argumentos, dict) else {})
        registrar_auditoria(
            db,
            tool_name=nombre,
            arguments=argumentos,
            status="ok",
            result_summary=resumir_resultado(resultado),
            actor_email=actor_email or (actor.email if actor else None),
            client_ip=client_ip,
        )
        return _texto_tool(resultado)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        mensaje = str(exc) if isinstance(exc, (ToolError, ValueError)) else f"Error interno: {exc}"
        try:
            registrar_auditoria(
                db,
                tool_name=nombre,
                arguments=argumentos,
                status="error",
                result_summary=resumir_resultado(None, error=mensaje),
                actor_email=actor_email or (actor.email if actor else None),
                client_ip=client_ip,
            )
        except Exception:
            db.rollback()
        return _texto_error(mensaje)


def manejar_payload(
    db: Session,
    payload: Union[Dict[str, Any], List[Any]],
    *,
    client_ip: Optional[str],
) -> Optional[Union[Dict[str, Any], List[Dict[str, Any]]]]:
    if isinstance(payload, list):
        if not payload:
            return _rpc_error(None, -32600, "Invalid Request")
        respuestas = []
        for item in payload:
            resp = manejar_mensaje(db, item, client_ip=client_ip)
            if resp is not None:
                respuestas.append(resp)
        return respuestas or None
    return manejar_mensaje(db, payload, client_ip=client_ip)
