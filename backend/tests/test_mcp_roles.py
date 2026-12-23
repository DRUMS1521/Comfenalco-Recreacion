"""MCPs por rol: tokens, aislamiento de herramientas/datos y guía de conexión."""
import json

from app.mcp.roles import asegurar_configs_roles
from app.models.mcp_audit import McpAuditLog
from app.models.mcp_token import McpRoleConfig, McpToken
from app.models.solicitud import Solicitud
from app.models.user import User
from tests.conftest import FECHA_EVENTO, _user, login

MCP_TOKEN = "mcp-test-token-superadmin"


def _mcp_headers(token):
    return {
        "Accept": "application/json, text/event-stream",
        "Content-Type": "application/json",
        "Authorization": f"Bearer {token}",
    }


def _rpc(client, method, params=None, token=MCP_TOKEN, id=1):
    payload = {"jsonrpc": "2.0", "id": id, "method": method}
    if params is not None:
        payload["params"] = params
    return client.post("/mcp", json=payload, headers=_mcp_headers(token))


def _call(client, name, arguments=None, token=MCP_TOKEN):
    r = _rpc(client, "tools/call", {"name": name, "arguments": arguments or {}}, token=token)
    assert r.status_code == 200, r.text
    return r.json()


def _payload_tool(body):
    result = body["result"]
    if result.get("isError"):
        return result["content"][0]["text"]
    return json.loads(result["content"][0]["text"])


def _habilitar(db, *roles):
    asegurar_configs_roles(db)
    for role in roles:
        cfg = db.query(McpRoleConfig).filter(McpRoleConfig.role == role).first()
        cfg.enabled = True
    db.commit()


def _crear_solicitud(db, user_id, empresa="Banco Agrario", recreador=None, **kwargs):
    data = dict(
        empresa=empresa,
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
        user_id=user_id,
        empresa_id=1,
    )
    data.update(kwargs)
    sol = Solicitud(**data)
    db.add(sol)
    db.flush()
    if recreador is not None:
        sol.recreador_id = recreador.id
        sol.recreadores.append(recreador)
    db.commit()
    db.refresh(sol)
    return sol


def test_solo_super_admin_crea_tokens(client, mundo):
    r = client.post(
        "/mcp-admin/tokens",
        json={"name": "Intento admin", "role": "admin", "user_id": mundo["admin"].id},
        headers=login(client, "admin"),
    )
    assert r.status_code == 403

    r = client.post(
        "/mcp-admin/tokens",
        json={"name": "Intento promotor", "role": "promotor", "user_id": mundo["p1"].id},
        headers=login(client, "promo1"),
    )
    assert r.status_code == 403

    r = client.get("/mcp-admin/overview", headers=login(client, "admin"))
    assert r.status_code == 403


def test_crear_rotar_revocar_token(client, mundo, db, monkeypatch):
    monkeypatch.setenv("MCP_SUPERADMIN_TOKEN", MCP_TOKEN)
    headers = login(client, "superadmin")
    creado = client.post(
        "/mcp-admin/tokens",
        json={
            "name": "MCP Jennifer - Admin Recreación",
            "role": "admin",
            "user_id": mundo["admin"].id,
        },
        headers=headers,
    )
    assert creado.status_code == 200, creado.text
    data = creado.json()
    assert data["token"].startswith("cmf_mcp_")
    assert data["token_prefix"] == data["token"][:10]
    assert "token_hash" not in data
    token_plano = data["token"]
    token_id = data["id"]

    fila = db.query(McpToken).filter(McpToken.id == token_id).first()
    assert fila is not None
    assert fila.token_hash != token_plano
    assert token_plano not in (fila.token_hash or "")

    overview = client.get("/mcp-admin/overview", headers=headers).json()
    dumped = json.dumps(overview)
    assert token_plano not in dumped
    assert any(t["id"] == token_id and t["token_prefix"] == data["token_prefix"] for t in overview["tokens"])

    rotado = client.post(f"/mcp-admin/tokens/{token_id}/rotate", headers=headers)
    assert rotado.status_code == 200, rotado.text
    nuevo = rotado.json()
    assert nuevo["token"].startswith("cmf_mcp_")
    assert nuevo["token"] != token_plano
    db.refresh(fila)
    viejo = db.query(McpToken).filter(McpToken.id == token_id).first()
    assert viejo.is_active is False

    revocado = client.delete(f"/mcp-admin/tokens/{nuevo['id']}", headers=headers)
    assert revocado.status_code == 200
    assert revocado.json()["estado"] == "revocado"


def test_token_por_rol_autentica_y_filtra_tools(client, mundo, db, monkeypatch):
    monkeypatch.setenv("MCP_SUPERADMIN_TOKEN", MCP_TOKEN)
    _habilitar(db, "promotor")
    headers = login(client, "superadmin")
    creado = client.post(
        "/mcp-admin/tokens",
        json={"name": "MCP Laura", "role": "promotor", "user_id": mundo["p1"].id},
        headers=headers,
    ).json()
    token = creado["token"]

    listed = _rpc(client, "tools/list", token=token)
    assert listed.status_code == 200, listed.text
    nombres = {t["name"] for t in listed.json()["result"]["tools"]}
    assert "list_solicitudes" in nombres
    assert "get_estadisticas" in nombres
    assert "list_users" not in nombres
    assert "create_user" not in nombres
    assert "create_db_backup" not in nombres
    assert "system_health" not in nombres

    denegado = _call(client, "list_users", token=token)
    assert "error" in denegado
    assert denegado["error"]["code"] == -32003
    log = (
        db.query(McpAuditLog)
        .filter(McpAuditLog.tool_name == "list_users", McpAuditLog.status == "denied")
        .order_by(McpAuditLog.id.desc())
        .first()
    )
    assert log is not None
    assert log.role == "promotor"
    assert log.user_id == mundo["p1"].id

    fila = db.query(McpToken).filter(McpToken.id == creado["id"]).first()
    db.refresh(fila)
    assert fila.usage_count >= 1
    assert fila.last_used_at is not None


def test_aislamiento_datos_promotor_y_recreador(client, mundo, db, monkeypatch):
    monkeypatch.setenv("MCP_SUPERADMIN_TOKEN", MCP_TOKEN)
    _habilitar(db, "promotor", "recreador")
    propia = _crear_solicitud(db, mundo["p1"].id, empresa="Banco Agrario")
    ajena = _crear_solicitud(db, mundo["p2"].id, empresa="Alpina S.A.", empresa_id=2)
    asignada = _crear_solicitud(
        db, mundo["p1"].id, empresa="Banco Agrario", recreador=mundo["rec1"], estado="programado"
    )
    otra_rec = _crear_solicitud(
        db, mundo["p2"].id, empresa="Alpina S.A.", empresa_id=2, recreador=mundo["rec2"], estado="programado"
    )

    headers = login(client, "superadmin")
    tok_p = client.post(
        "/mcp-admin/tokens",
        json={"name": "MCP Laura", "role": "promotor", "user_id": mundo["p1"].id},
        headers=headers,
    ).json()["token"]
    tok_r = client.post(
        "/mcp-admin/tokens",
        json={"name": "MCP Gabriel", "role": "recreador", "user_id": mundo["rec1"].id},
        headers=headers,
    ).json()["token"]

    sols_p = _payload_tool(_call(client, "list_solicitudes", {"limit": 50}, token=tok_p))
    ids_p = {item["id"] for item in sols_p["items"]}
    assert propia.id in ids_p
    assert asignada.id in ids_p
    assert ajena.id not in ids_p
    assert otra_rec.id not in ids_p

    stats_p = _payload_tool(_call(client, "get_estadisticas", token=tok_p))
    assert stats_p["total"] == sols_p["total"]

    sols_r = _payload_tool(_call(client, "list_solicitudes", {"limit": 50}, token=tok_r))
    ids_r = {item["id"] for item in sols_r["items"]}
    assert asignada.id in ids_r
    assert propia.id not in ids_r
    assert otra_rec.id not in ids_r

    cruzado = _call(client, "create_user", {
        "username": "hacker",
        "email": "hacker@t.com",
        "password": "abc12345",
    }, token=tok_r)
    assert cruzado["error"]["code"] == -32003


def test_desactivar_rol_bloquea_tokens(client, mundo, db, monkeypatch):
    monkeypatch.setenv("MCP_SUPERADMIN_TOKEN", MCP_TOKEN)
    _habilitar(db, "recreador")
    headers = login(client, "superadmin")
    token = client.post(
        "/mcp-admin/tokens",
        json={"name": "MCP Gabriel", "role": "recreador", "user_id": mundo["rec1"].id},
        headers=headers,
    ).json()["token"]
    assert _rpc(client, "ping", token=token).status_code == 200

    patch = client.patch(
        "/mcp-admin/roles/recreador",
        json={"enabled": False},
        headers=headers,
    )
    assert patch.status_code == 200
    assert patch.json()["enabled"] is False
    assert _rpc(client, "ping", token=token).status_code == 401


def test_token_maestro_sigue_siendo_super_admin(client, mundo, monkeypatch):
    monkeypatch.setenv("MCP_SUPERADMIN_TOKEN", MCP_TOKEN)
    listed = _rpc(client, "tools/list", token=MCP_TOKEN)
    nombres = {t["name"] for t in listed.json()["result"]["tools"]}
    assert "create_db_backup" in nombres
    assert "list_users" in nombres
    health = _payload_tool(_call(client, "system_health", token=MCP_TOKEN))
    assert health["status"] == "ok"


def test_my_guide_promotor_sin_secreto(client, mundo, db):
    _habilitar(db, "promotor")
    headers_sa = login(client, "superadmin")
    creado = client.post(
        "/mcp-admin/tokens",
        json={"name": "MCP Laura", "role": "promotor", "user_id": mundo["p1"].id},
        headers=headers_sa,
    ).json()

    guia = client.get("/mcp-admin/my-guide", headers=login(client, "promo1"))
    assert guia.status_code == 200, guia.text
    data = guia.json()
    assert data["role"] == "promotor"
    assert data["mcp_habilitado"] is True
    assert data["estado"] == "activo"
    assert data["token"]["prefix"] == creado["token_prefix"]
    dumped = json.dumps(data)
    assert creado["token"] not in dumped
    nombres = {h["name"] for h in data["herramientas"]}
    assert "list_solicitudes" in nombres
    assert "list_users" not in nombres
    assert data["puede_crear_tokens"] is False
    assert "cursor" in data["snippets"]
    assert "claude" in data["snippets"]
    assert "grok" in data["snippets"]
    assert data["endpoint"].endswith("/mcp")


def test_my_guide_pendiente_si_no_hay_token(client, mundo):
    guia = client.get("/mcp-admin/my-guide", headers=login(client, "recre1"))
    assert guia.status_code == 200
    data = guia.json()
    assert data["role"] == "recreador"
    assert data["estado"] == "pendiente"
    assert data["token"] is None
    assert {h["name"] for h in data["herramientas"]} == {"list_solicitudes", "get_estadisticas"}


def test_usuario_inactivo_no_usa_token(client, mundo, db, monkeypatch):
    monkeypatch.setenv("MCP_SUPERADMIN_TOKEN", MCP_TOKEN)
    _habilitar(db, "promotor")
    token = client.post(
        "/mcp-admin/tokens",
        json={"name": "MCP Laura", "role": "promotor", "user_id": mundo["p1"].id},
        headers=login(client, "superadmin"),
    ).json()["token"]
    mundo["p1"].is_active = False
    db.commit()
    assert _rpc(client, "ping", token=token).status_code == 401


def test_cotizador_solo_ve_cotizaciones(client, mundo, db, monkeypatch):
    monkeypatch.setenv("MCP_SUPERADMIN_TOKEN", MCP_TOKEN)
    cot = _user(
        db, username="cotiza", email="cotiza@t.com", full_name="Cotizador",
        cargo="Persona de Cotizaciones", is_cotizador=True,
    )
    _habilitar(db, "cotizador")
    token = client.post(
        "/mcp-admin/tokens",
        json={"name": "MCP Cotizador", "role": "cotizador", "user_id": cot.id},
        headers=login(client, "superadmin"),
    ).json()["token"]
    listed = _rpc(client, "tools/list", token=token)
    nombres = {t["name"] for t in listed.json()["result"]["tools"]}
    assert nombres == {"list_cotizaciones", "list_proveedores"}
    denegado = _call(client, "list_solicitudes", token=token)
    assert denegado["error"]["code"] == -32003
