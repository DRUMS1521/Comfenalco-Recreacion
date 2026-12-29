"""Radicación por tipo de solicitante: empresarial, afiliado y particular."""
from app.core.roles import es_secretaria_recreacion, puede_elegir_tipo_cliente
from app.models.empresa import Empresa
from app.models.solicitud import Solicitud
from app.models.user import User
from tests.conftest import SOLICITUD, _user, fecha_futura, login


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


def _payload_con_hora(base, hora_inicio, hora_fin):
    return dict(base, hora_inicio=hora_inicio, hora_fin=hora_fin)


def test_equipo_admin_recreacion_crea_los_tres_tipos(client, mundo, db):
    secretario = _user(
        db,
        username="secretario",
        email="secretario@t.com",
        full_name="Carlos Secretario",
        cargo="Secretario de Recreación",
        is_admin=True,
    )
    jefe_recreacion = _user(
        db,
        username="jefe.recreacion",
        email="jefe.recreacion@t.com",
        full_name="Jefe Recreación",
        cargo="Jefe de Recreación",
        is_admin=True,
    )
    drums = _user(
        db,
        username="drums",
        email="drums@t.com",
        full_name="Drums",
        cargo="Super Admin",
        is_admin=True,
        is_super_admin=True,
    )
    assert secretario.id and jefe_recreacion.id and drums.id

    casos = (
        ("admin", "08:00", "09:00"),
        ("secretario", "09:00", "10:00"),
        ("jefe.recreacion", "10:00", "11:00"),
        ("superadmin", "11:00", "12:00"),
        ("drums", "12:00", "13:00"),
    )
    for username, inicio, fin in casos:
        headers = login(client, username)
        empresarial = client.post(
            "/solicitudes/",
            json=_payload_con_hora(SOLICITUD, inicio, fin),
            headers=headers,
        )
        assert empresarial.status_code == 201, f"{username} empresarial: {empresarial.text}"
        assert empresarial.json()["tipo_cliente"] == "empresarial"

        afiliado = client.post(
            "/solicitudes/",
            json=_payload_con_hora(AFILIADO, inicio, fin),
            headers=headers,
        )
        assert afiliado.status_code == 201, f"{username} afiliado: {afiliado.text}"
        assert afiliado.json()["tipo_cliente"] == "afiliado"

        particular = client.post(
            "/solicitudes/",
            json=_payload_con_hora(PARTICULAR, inicio, fin),
            headers=headers,
        )
        assert particular.status_code == 201, f"{username} particular: {particular.text}"
        assert particular.json()["tipo_cliente"] == "particular"


def test_secretaria_con_tilde_y_secretario_son_reconocidos():
    assert es_secretaria_recreacion(User(cargo="Secretaría de Recreación"))
    assert es_secretaria_recreacion(User(cargo="Secretario de Recreación"))
    assert es_secretaria_recreacion(User(cargo="Secretário de Recreación"))
    assert not es_secretaria_recreacion(User(cargo="Jefe de Recreación"))
    assert puede_elegir_tipo_cliente(User(cargo="Jefe de Recreación", is_admin=True))
    assert puede_elegir_tipo_cliente(User(is_super_admin=True))
    assert not puede_elegir_tipo_cliente(User(cargo="Promotor Comercial", is_promotor=True))


def test_otros_roles_no_pueden_radicar_afiliado_ni_particular(client, mundo, db):
    _user(
        db,
        username="turismo1",
        email="turismo@t.com",
        full_name="Turismo Área",
        cargo="Turismo",
        is_solicitante_area=True,
    )
    payload = dict(AFILIADO)
    for username in ("promo1", "gestor1", "recre1", "jefe", "turismo1"):
        headers = login(client, username)
        r = client.post("/solicitudes/", json=payload, headers=headers)
        assert r.status_code == 403, f"{username}: {r.status_code} {r.text}"

    headers = login(client, "promo1")
    r = client.post("/solicitudes/", json=PARTICULAR, headers=headers)
    assert r.status_code == 403, r.text


def test_lote_rechaza_afiliado_y_particular(client, mundo):
    fechas = [{"fecha": fecha_futura(21)}, {"fecha": fecha_futura(22)}]
    mensaje = "Las solicitudes de varias fechas solo están permitidas para clientes empresariales."
    for tipo, base in (("afiliado", AFILIADO), ("particular", PARTICULAR)):
        payload = {
            **{k: v for k, v in base.items() if k != "fecha_evento"},
            "fechas": fechas,
            "patron_recurrencia": "Manual · 2 fechas",
        }
        r = client.post("/solicitudes/masiva", json=payload, headers=login(client, "superadmin"))
        assert r.status_code == 400, f"{tipo}: {r.status_code} {r.text}"
        assert r.json()["detail"] == mensaje

    empresarial = {
        **SOLICITUD,
        "fechas": fechas,
        "patron_recurrencia": "Manual · 2 fechas",
    }
    empresarial.pop("fecha_evento", None)
    ok = client.post("/solicitudes/masiva", json=empresarial, headers=login(client, "admin"))
    assert ok.status_code == 201, ok.text
    assert ok.json()["tipo_cliente"] == "empresarial"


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
