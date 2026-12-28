"""Radicación por tipo de solicitante: empresarial, afiliado y particular."""
from app.models.empresa import Empresa
from app.models.solicitud import Solicitud
from tests.conftest import SOLICITUD, login


AFILIADO = {
    **{k: v for k, v in SOLICITUD.items() if k != "empresa"},
    "tipo_cliente": "afiliado",
    "cedula_cliente": "1234567890",
    "nombre_cliente": "María Fernanda López",
}

PARTICULAR = {
    **{k: v for k, v in SOLICITUD.items() if k != "empresa"},
    "tipo_cliente": "particular",
    "cedula_cliente": "9876543210",
    "nombre_cliente": "Carlos Ruiz",
    "hora_inicio": "10:00",
    "hora_fin": "11:00",
}


def test_secretaria_crea_empresarial(client, mundo):
    headers = login(client, "admin")
    r = client.post("/solicitudes/", json=SOLICITUD, headers=headers)
    assert r.status_code == 201, r.text
    data = r.json()
    assert data["tipo_cliente"] == "empresarial"
    assert data["empresa"] == "Banco Agrario"
    assert data["cedula_cliente"] is None
    assert data["nombre_cliente"] is None


def test_secretaria_crea_afiliado_sin_empresa(client, mundo, db):
    headers = login(client, "admin")
    empresas_antes = db.query(Empresa).count()
    r = client.post("/solicitudes/", json=AFILIADO, headers=headers)
    assert r.status_code == 201, r.text
    data = r.json()
    assert data["tipo_cliente"] == "afiliado"
    assert data["cedula_cliente"] == "1234567890"
    assert data["nombre_cliente"] == "María Fernanda López"
    assert data["empresa"] == "María Fernanda López"
    assert data["empresa_id"] is None
    assert db.query(Empresa).count() == empresas_antes
    fila = db.query(Solicitud).filter(Solicitud.id == data["id"]).first()
    assert fila.tipo_cliente == "afiliado"
    assert fila.empresa_id is None


def test_secretaria_crea_particular(client, mundo):
    headers = login(client, "admin")
    r = client.post("/solicitudes/", json=PARTICULAR, headers=headers)
    assert r.status_code == 201, r.text
    data = r.json()
    assert data["tipo_cliente"] == "particular"
    assert data["nombre_cliente"] == "Carlos Ruiz"
    assert data["cedula_cliente"] == "9876543210"
    assert data["empresa_id"] is None


def test_afiliado_exige_cedula_y_nombre(client, mundo):
    headers = login(client, "admin")
    sin_cedula = dict(AFILIADO)
    sin_cedula.pop("cedula_cliente")
    r = client.post("/solicitudes/", json=sin_cedula, headers=headers)
    assert r.status_code in (400, 422), r.text

    sin_nombre = dict(AFILIADO)
    sin_nombre.pop("nombre_cliente")
    r = client.post("/solicitudes/", json=sin_nombre, headers=headers)
    assert r.status_code in (400, 422), r.text


def test_particular_exige_cedula_y_nombre(client, mundo):
    headers = login(client, "admin")
    vacio = dict(PARTICULAR, cedula_cliente="  ", nombre_cliente="")
    r = client.post("/solicitudes/", json=vacio, headers=headers)
    assert r.status_code in (400, 422), r.text


def test_otros_roles_no_pueden_radicar_afiliado_ni_particular(client, mundo):
    payload = dict(AFILIADO)
    for username in ("promo1", "superadmin", "recre1", "jefe"):
        headers = login(client, username)
        r = client.post("/solicitudes/", json=payload, headers=headers)
        assert r.status_code == 403, f"{username}: {r.status_code} {r.text}"

    headers = login(client, "promo1")
    r = client.post("/solicitudes/", json=PARTICULAR, headers=headers)
    assert r.status_code == 403, r.text


def test_promotor_sigue_radicando_empresarial(client, mundo):
    headers = login(client, "promo1")
    r = client.post("/solicitudes/", json=SOLICITUD, headers=headers)
    assert r.status_code == 201, r.text
    assert r.json()["tipo_cliente"] == "empresarial"


def test_listado_incluye_tipo_cliente(client, mundo):
    headers = login(client, "admin")
    creada = client.post("/solicitudes/", json=AFILIADO, headers=headers).json()
    r = client.get("/solicitudes/paginadas", headers=headers)
    assert r.status_code == 200, r.text
    item = next(s for s in r.json()["items"] if s["id"] == creada["id"])
    assert item["tipo_cliente"] == "afiliado"
    assert item["nombre_cliente"] == "María Fernanda López"
    assert item["cedula_cliente"] == "1234567890"
