"""Endpoint Streamable HTTP `/mcp` para clientes MCP estándar."""
from __future__ import annotations

import json

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response

from app.core.database import SessionLocal
from app.mcp.auth import McpAuthContext, autenticar_request, client_ip
from app.mcp.protocol import cerrar_sesion, manejar_payload, nueva_sesion

router = APIRouter(tags=["mcp"])

MCP_HEADERS = {
    "Cache-Control": "no-cache",
}


def _session_id(request: Request) -> str | None:
    return request.headers.get("mcp-session-id") or request.headers.get("Mcp-Session-Id")


@router.api_route("/mcp", methods=["GET", "POST", "DELETE"])
async def mcp_endpoint(request: Request):
    payload = None
    resultado = None
    db = SessionLocal()
    try:
        auth = autenticar_request(request, db)
        if not isinstance(auth, McpAuthContext):
            return auth

        if request.method == "GET":
            # El spec permite 405 si el servidor no ofrece el stream SSE iniciado por GET.
            return Response(status_code=405, headers={"Allow": "POST, DELETE"})

        if request.method == "DELETE":
            cerrar_sesion(_session_id(request))
            return Response(status_code=200)

        try:
            payload = await request.json()
        except Exception:
            return JSONResponse(
                status_code=400,
                content={"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}},
            )

        resultado = manejar_payload(
            db, payload, client_ip=client_ip(request), ctx=auth
        )
    finally:
        db.close()

    headers = dict(MCP_HEADERS)
    method = None
    if isinstance(payload, dict):
        method = payload.get("method")
    if method == "initialize":
        headers["Mcp-Session-Id"] = nueva_sesion()
    elif _session_id(request):
        headers["Mcp-Session-Id"] = _session_id(request)

    if resultado is None:
        return Response(status_code=202, headers=headers)

    accept = (request.headers.get("accept") or "").lower()
    cuerpo = json.dumps(resultado, ensure_ascii=False, default=str)
    if "text/event-stream" in accept and "application/json" not in accept:
        sse = f"event: message\ndata: {cuerpo}\n\n"
        headers["Content-Type"] = "text/event-stream"
        return Response(content=sse, media_type="text/event-stream", headers=headers)

    return JSONResponse(content=resultado, headers=headers)
