import json
import os

import pytest

from app.models.mcp_audit import McpAuditLog
from app.models.mcp_token import McpToken
from app.models.solicitud import Solicitud, SolicitudReprogramacion
from app.models.user import User
from tests.conftest import FECHA_EVENTO

MCP_TOKEN = "mcp-test-token-superadmin"


def _headers(token=MCP_TOKEN, session=None):
    headers = {
        "Accept": "application/json, text/event-stream",
        "Content-Type": "application/json",
    }
    if token is not None:
        headers["Authorization"] = f"Bearer {token}"
    if session:
        headers["Mcp-Session-Id"] = session
    return headers


def _rpc(client, method, params=None, id=1, token=MCP_TOKEN, session=None):
    payload = {"jsonrpc": "2.0", "id": id, "method": method}
    if params is not None:
        payload["params"] = params
    return client.post("/mcp", json=payload, headers=_headers(token, session))


def _call(client, name, arguments=None, id=10, session=None):
    r = _rpc(
        client,
        "tools/call",
        {"name": name, "arguments": arguments or {}},
        id=id,
        session=session,
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert "result" in body, body
    return body["result"]


def _payload_tool(result):
    assert result["content"][0]["type"] == "text"
    if result.get("isError"):
        return result["content"][0]["text"]
    return json.loads(result["content"][0]["text"])


@pytest.fixture()
def mcp_token(monkeypatch):
    monkeypatch.setenv("MCP_SUPERADMIN_TOKEN", MCP_TOKEN)
    monkeypatch.delenv("MCP_SUPERADMIN_EMAIL", raising=False)
    return MCP_TOKEN


@pytest.fixture()
def mcp_listo(client, mundo, mcp_token):
    return client


def test_mcp_fail_closed_sin_token(client, db, monkeypatch):
    db.query(McpToken).delete()
    db.commit()
    monkeypatch.delenv("MCP_SUPERADMIN_TOKEN", raising=False)
    monkeypatch.setenv("MCP_SUPERADMIN_TOKEN", "")
    r = client.post(
        "/mcp",
        json={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}},
        headers=_headers(token=None),
    )
    assert r.status_code == 503
    assert "MCP_SUPERADMIN_TOKEN" in r.json()["detail"]


def test_mcp_401_sin_header(mcp_listo):
    r = mcp_listo.post(
        "/mcp",
        json={"jsonrpc": "2.0", "id": 1, "method": "ping"},
        headers=_headers(token=None),
    )
    assert r.status_code == 401


def test_mcp_401_token_incorrecto(mcp_listo):
    r = _rpc(mcp_listo, "ping", token="token-falso")
    assert r.status_code == 401


def test_mcp_handshake_initialize_list_call(mcp_listo):
    init = _rpc(
        mcp_listo,
        "initialize",
        {
            "protocolVersion": "2025-03-26",
            "capabilities": {},
            "clientInfo": {"name": "pytest", "version": "1.0"},
        },
    )
    assert init.status_code == 200, init.text
    session = init.headers.get("mcp-session-id")
    assert session
    result = init.json()["result"]
    assert result["protocolVersion"] == "2025-03-26"
    assert result["serverInfo"]["name"] == "comfenalco-superadmin"
    assert "tools" in result["capabilities"]

    notified = mcp_listo.post(
        "/mcp",
        json={"jsonrpc": "2.0", "method": "notifications/initialized"},
        headers=_headers(session=session),
    )
    assert notified.status_code == 202

    listed = _rpc(mcp_listo, "tools/list", session=session)
    assert listed.status_code == 200
    nombres = {t["name"] for t in listed.json()["result"]["tools"]}
    esperadas = {
        "system_health", "list_users", "list_solicitudes", "list_reprogramaciones",
        "list_empresas", "get_empresa_detail", "get_estadisticas", "list_mcp_audit_logs",
        "create_user", "set_user_active", "update_user_roles", "create_empresa",
        "create_sucursal", "create_db_backup",
    }
    assert esperadas <= nombres

    health = _payload_tool(_call(mcp_listo, "system_health", session=session))
    assert health["status"] == "ok"
    assert health["usuarios"]["total"] >= 1
    assert set(health["solicitudes_por_estado"]) == {
        "pendiente", "programado", "por_corregir", "finalizado",
    }


def test_system_health_y_lecturas(mcp_listo, db, mundo):
    db.add(Solicitud(
        empresa="Banco Agrario",
        fecha_evento=FECHA_EVENTO,
        hora_inicio="08:00",
        hora_fin="10:00",
        ciudad="Ibagué",
        direccion="Cra 5",
        cantidad_recreadores=1,
        cantidad_personas=20,
        tipo_publico="Adultos",
        tipo_servicio="Dance Ball Fit",
        contacto="Ana",
        telefono_email="3001234567",
        estado="pendiente",
        user_id=mundo["p1"].id,
        empresa_id=1,
    ))
    db.add(Solicitud(
        empresa="Alpina S.A.",
        fecha_evento=FECHA_EVENTO,
        hora_inicio="14:00",
        hora_fin="16:00",
        ciudad="Ibagué",
        direccion="Cra 6",
        cantidad_recreadores=1,
        cantidad_personas=15,
        tipo_publico="Adultos",
        tipo_servicio="Rumba",
        contacto="Luis",
        telefono_email="3001234568",
        estado="finalizado",
        user_id=mundo["p1"].id,
        recreador_id=mundo["rec1"].id,
    ))
    db.commit()

    health = _payload_tool(_call(mcp_listo, "system_health"))
    assert health["database"]["ok"] is True
    assert health["database"]["sqlite_size_bytes"] > 0
    assert health["empresas"] >= 2
    assert health["solicitudes_por_estado"]["pendiente"] >= 1
    assert health["solicitudes_por_estado"]["finalizado"] >= 1

    users = _payload_tool(_call(mcp_listo, "list_users", {"rol": "recreador"}))
    assert users["total"] >= 2
    dumped = json.dumps(users)
    assert "hashed_password" not in dumped
    assert all("hashed_password" not in item for item in users["items"])

    sols = _payload_tool(_call(mcp_listo, "list_solicitudes", {
        "estado": "pendiente",
        "promotor_id": mundo["p1"].id,
        "limit": 10,
    }))
    assert sols["total"] >= 1
    assert all(item["estado"] == "pendiente" for item in sols["items"])

    empresas = _payload_tool(_call(mcp_listo, "list_empresas", {"q": "Banco"}))
    assert empresas["total"] >= 1
    assert "sucursales_count" in empresas["items"][0]

    stats = _payload_tool(_call(mcp_listo, "get_estadisticas", {
        "fecha_desde": FECHA_EVENTO,
        "fecha_hasta": FECHA_EVENTO,
    }))
    assert stats["total"] >= 2
    assert "tasa_cumplimiento" in stats
    assert "horas_finalizadas" in stats
    assert stats["por_estado"]["finalizado"] >= 1


def test_list_reprogramaciones_y_detalle_empresa(mcp_listo, db, mundo):
    from app.models.empresa import Empresa
    emp = db.query(Empresa).filter(Empresa.nombre == "Banco Agrario").first()
    sol = Solicitud(
        empresa="Banco Agrario",
        fecha_evento=FECHA_EVENTO,
        hora_inicio="08:00",
        hora_fin="09:00",
        ciudad="Ibagué",
        direccion="Cra 5",
        cantidad_recreadores=1,
        cantidad_personas=10,
        tipo_publico="Adultos",
        tipo_servicio="Dance Ball Fit",
        contacto="Ana",
        telefono_email="3001234567",
        estado="reprogramacion por aprobar",
        user_id=mundo["p1"].id,
        empresa_id=emp.id,
        motivo_reprogramacion="Cambio de sede",
    )
    db.add(sol)
    db.commit()
    db.refresh(sol)
    db.add(SolicitudReprogramacion(
        solicitud_id=sol.id,
        version=1,
        fecha_evento_anterior=FECHA_EVENTO,
        fecha_evento_nueva=FECHA_EVENTO,
        estado_circuito="reprogramacion por aprobar",
        motivo="Cambio de sede",
        solicitado_por_id=mundo["p1"].id,
    ))
    db.commit()

    reprog = _payload_tool(_call(mcp_listo, "list_reprogramaciones", {"pendientes_only": True}))
    assert reprog["total"] >= 1
    assert reprog["items"][0]["pendiente"] is True
    assert reprog["items"][0]["reprogramaciones"]

    detalle = _payload_tool(_call(mcp_listo, "get_empresa_detail", {"empresa_id": emp.id}))
    assert detalle["nombre"] == "Banco Agrario"
    assert "sucursales" in detalle
    assert "resumen_actividades" in detalle


def test_create_user_redacta_password_en_auditoria(mcp_listo, db):
    password = "SecretaMCP-999"
    result = _call(mcp_listo, "create_user", {
        "username": "nuevo.mcp",
        "email": "nuevo.mcp@t.com",
        "password": password,
        "full_name": "Nuevo MCP",
        "cargo": "Recreador",
        "is_recreador": True,
    })
    data = _payload_tool(result)
    assert data["username"] == "nuevo.mcp"
    assert "password" not in data
    assert "hashed_password" not in data

    creado = db.query(User).filter(User.username == "nuevo.mcp").first()
    assert creado is not None
    assert creado.hashed_password != password
    assert creado.is_recreador is True

    log = (
        db.query(McpAuditLog)
        .filter(McpAuditLog.tool_name == "create_user")
        .order_by(McpAuditLog.id.desc())
        .first()
    )
    assert log is not None
    assert log.status == "ok"
    assert password not in (log.arguments_json or "")
    assert "[REDACTED]" in (log.arguments_json or "")
    assert password not in (log.result_summary or "")


def test_create_user_bloquea_super_admin_sin_flag(mcp_listo):
    result = _call(mcp_listo, "create_user", {
        "username": "otro.super",
        "email": "otro.super@t.com",
        "password": "abc12345",
        "is_super_admin": True,
    })
    assert result["isError"] is True
    assert "allow_super_admin" in result["content"][0]["text"]


def test_set_user_active_protege_ultimo_super_admin(mcp_listo, mundo, db):
    bloqueo = _call(mcp_listo, "set_user_active", {
        "user_id": mundo["superadmin"].id,
        "is_active": False,
    })
    assert bloqueo["isError"] is True
    assert "último Super Admin" in bloqueo["content"][0]["text"]

    ok = _payload_tool(_call(mcp_listo, "set_user_active", {
        "user_id": mundo["rec1"].id,
        "is_active": False,
    }))
    assert ok["is_active"] is False
    db.refresh(mundo["rec1"])
    rec = db.query(User).filter(User.id == mundo["rec1"].id).first()
    assert rec.is_active is False


def test_update_user_roles_y_create_empresa_sucursal(mcp_listo, db, mundo):
    roles = _payload_tool(_call(mcp_listo, "update_user_roles", {
        "user_id": mundo["rec2"].id,
        "cargo": "Promotor Comercial",
        "is_recreador": False,
        "is_promotor": True,
        "gestor_id": mundo["g1"].id,
    }))
    assert roles["is_promotor"] is True
    assert roles["is_recreador"] is False
    assert roles["gestor_id"] == mundo["g1"].id

    empresa = _payload_tool(_call(mcp_listo, "create_empresa", {
        "nombre": "Empresa MCP",
        "nit": "900123456-1",
        "direccion": "Calle 10 #5-20",
        "municipio": "Ibagué",
        "persona_contacto": "Carla Ruiz",
        "celular": "3001234567",
        "observacion": "Alta por MCP",
    }))
    assert empresa["nombre"] == "Empresa MCP"
    assert empresa["nit"] == "900123456-1"

    sucursal = _payload_tool(_call(mcp_listo, "create_sucursal", {
        "empresa_id": empresa["id"],
        "direccion": "Cra 8 #12-30",
        "municipio": "Espinal",
        "persona_contacto": "Pedro Díaz",
        "celular": "3109876543",
    }))
    assert sucursal["empresa_id"] == empresa["id"]
    assert sucursal["municipio"] == "Espinal"


def test_create_db_backup(mcp_listo):
    data = _payload_tool(_call(mcp_listo, "create_db_backup"))
    assert data["path"].endswith(".db")
    assert "comfenalco_backup_" in data["path"]
    assert data["size_bytes"] > 0
    assert os.path.exists(data["path"])
    os.remove(data["path"])


def test_auditoria_y_list_mcp_audit_logs(mcp_listo, db):
    _payload_tool(_call(mcp_listo, "system_health"))
    logs = _payload_tool(_call(mcp_listo, "list_mcp_audit_logs", {"limit": 20}))
    assert logs["total"] >= 1
    nombres = [item["tool_name"] for item in logs["items"]]
    assert "system_health" in nombres
    assert all(item["status"] in ("ok", "error") for item in logs["items"])

    filas = db.query(McpAuditLog).all()
    assert len(filas) >= 2  # system_health + list_mcp_audit_logs
    assert any(f.actor_email == "super@t.com" for f in filas)


def test_escritura_sin_super_admin_activo(mcp_listo, db, mundo):
    mundo["superadmin"].is_active = False
    db.commit()
    result = _call(mcp_listo, "create_empresa", {
        "nombre": "Sin actor",
        "nit": "900000111-2",
    })
    assert result["isError"] is True
    assert "Super Admin activo" in result["content"][0]["text"]


def test_health_existente_sigue_ok(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"
