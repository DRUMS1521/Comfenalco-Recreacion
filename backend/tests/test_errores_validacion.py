"""Regresión de validación de NIT y forma de los errores 422."""
from tests.conftest import SOLICITUD, login


def test_nit_invalido_se_rechaza(client, mundo):
    headers = login(client, "jefe")
    r = client.post("/empresas/", json={"nombre": "Empresa QA", "nit": "NIT-INVALIDO"}, headers=headers)
    assert r.status_code == 422, r.text
    detail = r.json()["detail"]
    assert isinstance(detail, list)
    assert any("NIT" in (item.get("msg") or "") for item in detail)


def test_nit_duplicado_aunque_cambie_el_formato(client, mundo):
    headers = login(client, "jefe")
    r = client.post("/empresas/", json={"nombre": "Otra razón social", "nit": "8600030201"}, headers=headers)
    assert r.status_code == 400, r.text
    assert r.json()["detail"] == "Ya existe una empresa con ese NIT"


def test_nit_valido_con_puntos_y_guion(client, mundo):
    headers = login(client, "jefe")
    r = client.post("/empresas/", json={"nombre": "Nueva Empresa SAS", "nit": "901.555.444-3"}, headers=headers)
    assert r.status_code == 201, r.text
    assert r.json()["nit"] == "901.555.444-3"


def test_solicitud_fecha_pasada_devuelve_422_con_mensaje(client, mundo):
    headers = login(client, "promo1")
    payload = dict(SOLICITUD, fecha_evento="2020-01-01")
    r = client.post("/solicitudes/", json=payload, headers=headers)
    assert r.status_code == 422, r.text
    detail = r.json()["detail"]
    assert isinstance(detail, list)
    textos = " ".join(item.get("msg") or "" for item in detail)
    assert "anterior a hoy" in textos or "fecha" in textos.lower()


def test_solicitud_vacia_devuelve_422_lista(client, mundo):
    headers = login(client, "promo1")
    r = client.post("/solicitudes/", json={}, headers=headers)
    assert r.status_code == 422
    assert isinstance(r.json()["detail"], list)
    assert len(r.json()["detail"]) >= 1
