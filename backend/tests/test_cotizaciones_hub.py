"""Historial unificado del Centro de Cotizaciones y aislamiento por rol."""
from tests.conftest import login
from tests.test_cotizaciones_turismo import _destino_tolu, _payload


def _crear_evento(client, headers, empresa="Celsia Tolima"):
    r = client.post(
        "/cotizaciones-eventos/",
        json={
            "empresa": empresa,
            "linea": "eventos",
            "tipo_evento": "Día de la Familia",
            "pax": 80,
            "ciudad": "Ibagué",
        },
        headers=headers,
    )
    assert r.status_code == 201, r.text
    return r.json()


def test_hub_unifica_turismo_y_eventos_con_metricas_reales(client, mundo):
    headers = login(client, "promo1")
    destino = _destino_tolu(client, headers)
    turismo = client.post("/cotizaciones-turismo/", json=_payload(destino), headers=headers).json()
    evento = _crear_evento(client, headers)

    r = client.get("/cotizaciones-hub/", headers=headers)
    assert r.status_code == 200, r.text
    data = r.json()
    claves = {item["clave"] for item in data["items"]}
    assert f"turismo-{turismo['id']}" in claves
    assert f"evento-{evento['id']}" in claves
    assert data["conteos"]["turismo"] >= 1
    assert data["conteos"]["eventos"] >= 1
    assert data["conteos"]["todas"] == data["conteos"]["turismo"] + data["conteos"]["eventos"]
    assert data["metricas"]["planes_turisticos"] == data["conteos"]["turismo"]
    assert data["metricas"]["cotizaciones_mes"] >= 2
    assert data["destinos_activos"] >= 1

    item_turismo = next(i for i in data["items"] if i["origen"] == "turismo")
    assert item_turismo["id"] == turismo["id"]
    assert item_turismo["origen_id"] == turismo["id"]
    assert item_turismo["consecutivo"].startswith("CTU-")
    assert item_turismo["destino_slug"]
    assert item_turismo["foto"].startswith("/turismo/")
    assert item_turismo["estado_label"] in ("PDF listo", "Enviada", "Borrador")
    assert item_turismo["total"] == turismo["total"]
    assert item_turismo["tipo_compra_nombre"]
    assert item_turismo["creado_por_nombre"]

    item_evento = next(i for i in data["items"] if i["origen"] == "evento" and i["origen_id"] == evento["id"])
    assert item_evento["id"] == evento["id"]
    assert item_evento["cliente"] == "Celsia Tolima"
    assert item_evento["total"] is None  # el promotor no ve el monto hasta la aprobación
    assert item_evento["ciudad"] == "Ibagué"
    assert item_evento["promotor_nombre"]


def test_hub_filtra_por_tipo_y_busqueda(client, mundo):
    headers = login(client, "promo1")
    destino = _destino_tolu(client, headers)
    turismo = client.post(
        "/cotizaciones-turismo/",
        json=_payload(destino, cliente="Alpina S.A."),
        headers=headers,
    ).json()
    _crear_evento(client, headers, empresa="Banco Agrario")

    solo_turismo = client.get("/cotizaciones-hub/", params={"tipo": "turismo"}, headers=headers).json()
    assert solo_turismo["items"]
    assert all(item["tipo"] == "turismo" for item in solo_turismo["items"])

    busqueda = client.get("/cotizaciones-hub/", params={"q": turismo["numero"]}, headers=headers).json()
    assert any(item["consecutivo"] == turismo["numero"] for item in busqueda["items"])
    assert all(turismo["numero"].lower() in (item["consecutivo"] or "").lower() or "alpina" in (item["cliente"] or "").lower() for item in busqueda["items"])

    por_id = client.get("/cotizaciones-hub/", params={"q": str(turismo["id"])}, headers=headers).json()
    assert any(item["id"] == turismo["id"] and item["tipo"] == "turismo" for item in por_id["items"])
    por_hash = client.get("/cotizaciones-hub/", params={"q": f"#{turismo['id']}"}, headers=headers).json()
    assert any(item["id"] == turismo["id"] and item["tipo"] == "turismo" for item in por_hash["items"])
    assert all(
        str(item["id"]) == str(turismo["id"]) or f"#{turismo['id']}" in " ".join(
            str(item.get(campo) or "") for campo in ("consecutivo", "titulo", "cliente")
        )
        for item in por_hash["items"]
    )


def test_hub_respeta_aislamiento_por_rol(client, mundo):
    promo = login(client, "promo1")
    otro = login(client, "promo2")
    recre = login(client, "recre1")
    destino = _destino_tolu(client, promo)
    turismo = client.post("/cotizaciones-turismo/", json=_payload(destino), headers=promo).json()
    evento = _crear_evento(client, promo)

    ajeno = client.get("/cotizaciones-hub/", headers=otro).json()
    claves_ajenas = {item["clave"] for item in ajeno["items"]}
    assert f"turismo-{turismo['id']}" not in claves_ajenas
    assert f"evento-{evento['id']}" not in claves_ajenas

    assert client.get("/cotizaciones-hub/", headers=recre).status_code == 403

    admin = login(client, "admin")
    visto_admin = client.get("/cotizaciones-hub/", headers=admin).json()
    claves_admin = {item["clave"] for item in visto_admin["items"]}
    assert f"turismo-{turismo['id']}" in claves_admin
    assert f"evento-{evento['id']}" in claves_admin


def test_listado_turismo_incluye_slug_del_destino(client, mundo):
    headers = login(client, "promo1")
    destino = _destino_tolu(client, headers)
    creada = client.post("/cotizaciones-turismo/", json=_payload(destino), headers=headers).json()
    assert creada["destino_slug"] == destino["slug"]
    listado = client.get("/cotizaciones-turismo/", headers=headers).json()
    assert any(item["id"] == creada["id"] and item.get("destino_slug") == destino["slug"] for item in listado)
