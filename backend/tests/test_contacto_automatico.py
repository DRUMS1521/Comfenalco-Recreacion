"""Autocompletado de contacto empresarial sin filtrar PII al Promotor."""
from app.models.empresa import Empresa, EmpresaSucursal
from tests.conftest import SOLICITUD, login


EMPRESA_CON_CONTACTO = {
    "nombre": "Hotel Estelar Altamira",
    "nit": "830.045.678-9",
    "direccion": "Cra 5 # 12-40",
    "municipio": "Ibagué",
    "persona_contacto": "María López",
    "celular": "3001234567",
}

SUCURSAL = {
    "direccion": "Calle 60 # 8-15",
    "municipio": "Ibagué",
    "persona_contacto": "Carlos Ruiz",
    "celular": "3109876543",
}


def _crear_empresa(client, db, con_sucursal=False, con_contacto=True):
    admin = login(client, "admin")
    payload = dict(EMPRESA_CON_CONTACTO)
    if not con_contacto:
        payload["persona_contacto"] = None
        payload["celular"] = None
        payload["nombre"] = "Empresa Sin Contacto"
        payload["nit"] = "900.111.222-3"
    if con_sucursal:
        payload["sucursales"] = [SUCURSAL]
    creada = client.post("/empresas/", json=payload, headers=admin)
    assert creada.status_code == 201, creada.text
    empresa = db.query(Empresa).filter(Empresa.id == creada.json()["id"]).first()
    sucursal = None
    if con_sucursal:
        sucursal = (
            db.query(EmpresaSucursal)
            .filter(EmpresaSucursal.empresa_id == empresa.id)
            .first()
        )
    return empresa, sucursal


def _payload(empresa, sucursal=None, **extra):
    data = dict(
        SOLICITUD,
        empresa=empresa.nombre,
        empresa_id=empresa.id,
        contacto="",
        telefono_email="",
        **extra,
    )
    if sucursal is not None:
        data["sucursal_id"] = sucursal.id
    return data


def test_solicitud_empresarial_autocompleta_contacto_de_empresa(client, mundo, db):
    empresa, _ = _crear_empresa(client, db)
    r = client.post(
        "/solicitudes/",
        json=_payload(empresa),
        headers=login(client, "admin"),
    )
    assert r.status_code == 201, r.text
    data = r.json()
    assert data["contacto"] == "María López"
    assert data["telefono_email"] == "3001234567"


def test_solicitud_empresarial_autocompleta_contacto_de_sucursal(client, mundo, db):
    empresa, sucursal = _crear_empresa(client, db, con_sucursal=True)
    r = client.post(
        "/solicitudes/",
        json=_payload(empresa, sucursal),
        headers=login(client, "admin"),
    )
    assert r.status_code == 201, r.text
    data = r.json()
    assert data["contacto"] == "Carlos Ruiz"
    assert data["telefono_email"] == "3109876543"
    assert data["sucursal_id"] == sucursal.id


def test_promotor_crea_solicitud_con_contacto_de_empresa_sin_pii_en_catalogo(client, mundo, db):
    empresa, sucursal = _crear_empresa(client, db, con_sucursal=True)
    hp = login(client, "promo1")

    catalogo = client.get("/empresas/catalogo", headers=hp)
    assert catalogo.status_code == 200, catalogo.text
    item = next(e for e in catalogo.json() if e["id"] == empresa.id)
    assert item["tiene_contacto"] is True
    assert "persona_contacto" not in item
    assert "celular" not in item
    assert "María López" not in catalogo.text
    assert "3001234567" not in catalogo.text

    sedes = client.get(f"/empresas/catalogo/{empresa.id}/sedes", headers=hp)
    assert sedes.status_code == 200, sedes.text
    cuerpo = sedes.json()
    assert cuerpo["tiene_contacto"] is True
    assert "persona_contacto" not in cuerpo
    assert "celular" not in cuerpo
    assert cuerpo["sucursales"]
    assert cuerpo["sucursales"][0]["tiene_contacto"] is True
    assert "persona_contacto" not in cuerpo["sucursales"][0]
    assert "celular" not in cuerpo["sucursales"][0]
    assert "Carlos Ruiz" not in sedes.text
    assert "3109876543" not in sedes.text

    creada = client.post("/solicitudes/", json=_payload(empresa), headers=hp)
    assert creada.status_code == 201, creada.text
    assert creada.json()["contacto"] == "María López"
    assert creada.json()["telefono_email"] == "3001234567"

    con_sede = client.post(
        "/solicitudes/",
        json=_payload(empresa, sucursal, hora_inicio="10:00", hora_fin="11:00"),
        headers=hp,
    )
    assert con_sede.status_code == 201, con_sede.text
    assert con_sede.json()["contacto"] == "Carlos Ruiz"
    assert con_sede.json()["telefono_email"] == "3109876543"


def test_empresa_sin_contacto_y_campos_vacios_devuelve_error(client, mundo, db):
    empresa, _ = _crear_empresa(client, db, con_contacto=False)
    r = client.post(
        "/solicitudes/",
        json=_payload(empresa),
        headers=login(client, "admin"),
    )
    assert r.status_code in (400, 422), r.text
    detalle = r.json().get("detail")
    texto = detalle if isinstance(detalle, str) else " ".join(
        item.get("msg") or "" for item in (detalle or [])
    )
    assert "contacto" in texto.lower() or "teléfono" in texto.lower() or "telefono" in texto.lower()


def test_afiliado_y_particular_siguen_exigiendo_contacto(client, mundo):
    headers = login(client, "admin")
    afiliado = {
        **{k: v for k, v in SOLICITUD.items() if k != "empresa"},
        "tipo_cliente": "afiliado",
        "cedula_cliente": "1234567890",
        "nombre_cliente": "María Fernanda López",
        "contacto": "",
        "telefono_email": "",
    }
    r = client.post("/solicitudes/", json=afiliado, headers=headers)
    assert r.status_code in (400, 422), r.text

    particular = dict(afiliado, tipo_cliente="particular", hora_inicio="10:00", hora_fin="11:00")
    r2 = client.post("/solicitudes/", json=particular, headers=headers)
    assert r2.status_code in (400, 422), r2.text


def test_empresa_manual_sin_empresa_id_exige_contacto(client, mundo):
    payload = dict(SOLICITUD, contacto="", telefono_email="")
    r = client.post("/solicitudes/", json=payload, headers=login(client, "admin"))
    assert r.status_code in (400, 422), r.text
