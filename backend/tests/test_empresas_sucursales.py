"""CRUD de empresa ampliada, sucursales, municipios del Tolima y radicación con sede."""
from app.core.municipios_tolima import MUNICIPIOS_TOLIMA, municipio_oficial
from app.models.empresa import Empresa
from app.models.solicitud import Solicitud
from tests.conftest import SOLICITUD, login


EMPRESA_COMPLETA = {
    "nombre": "Hotel Estelar Altamira",
    "nit": "830.045.678-9",
    "direccion": "Cra 5 # 12-40",
    "municipio": "Ibagué",
    "persona_contacto": "María López",
    "celular": "3001234567",
    "observacion": "Sede administrativa",
}

SUCURSAL_IBAGUE = {
    "direccion": "Calle 60 # 8-15",
    "municipio": "Ibagué",
    "persona_contacto": "Carlos Ruiz",
    "celular": "3109876543",
}

SUCURSAL_ESPINAL = {
    "direccion": "Cra 4 # 9-22",
    "municipio": "Espinal",
    "persona_contacto": "Laura Díaz",
    "celular": "3201112233",
}


def test_catalogo_tiene_47_municipios_con_ibague():
    assert len(MUNICIPIOS_TOLIMA) == 47
    assert MUNICIPIOS_TOLIMA[0] == "Ibagué"
    assert "Ibagué" in MUNICIPIOS_TOLIMA
    assert municipio_oficial("ibague") == "Ibagué"
    assert municipio_oficial("ESPINAL") == "Espinal"
    assert municipio_oficial("Bogotá") is None


def test_api_municipios_tolima(client, mundo):
    r = client.get("/empresas/municipios", headers=login(client, "promo1"))
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["total"] == 47
    assert data["municipios"][0] == "Ibagué"
    assert "Villarrica" in data["municipios"]


def test_empresas_antiguas_siguen_listandose(client, mundo):
    r = client.get("/empresas/", headers=login(client, "admin"))
    assert r.status_code == 200, r.text
    banco = next(e for e in r.json() if e["nombre"] == "Banco Agrario")
    assert banco["nit"] == "860.003.020-1"
    assert banco["direccion"] is None
    assert banco["municipio"] is None
    assert banco["sucursales"] == []
    assert banco["sucursales_count"] == 0


def test_crear_empresa_ampliada_con_sucursales(client, mundo):
    headers = login(client, "jefe")
    payload = dict(EMPRESA_COMPLETA, sucursales=[SUCURSAL_IBAGUE, SUCURSAL_ESPINAL])
    r = client.post("/empresas/", json=payload, headers=headers)
    assert r.status_code == 201, r.text
    data = r.json()
    assert data["nombre"] == EMPRESA_COMPLETA["nombre"]
    assert data["municipio"] == "Ibagué"
    assert data["celular"] == "3001234567"
    assert data["sucursales_count"] == 2
    assert data["sucursales_activas_count"] == 2
    municipios = {s["municipio"] for s in data["sucursales"]}
    assert municipios == {"Ibagué", "Espinal"}


def test_municipio_fuera_del_tolima_se_rechaza(client, mundo):
    headers = login(client, "admin")
    r = client.post(
        "/empresas/",
        json=dict(EMPRESA_COMPLETA, municipio="Bogotá"),
        headers=headers,
    )
    assert r.status_code == 422, r.text
    textos = " ".join(item.get("msg") or "" for item in r.json()["detail"])
    assert "Tolima" in textos

    creada = client.post("/empresas/", json=EMPRESA_COMPLETA, headers=headers).json()
    s = client.post(
        f"/empresas/{creada['id']}/sucursales",
        json=dict(SUCURSAL_IBAGUE, municipio="Medellín"),
        headers=headers,
    )
    assert s.status_code == 422, s.text


def test_celular_invalido_en_espanol(client, mundo):
    headers = login(client, "admin")
    r = client.post(
        "/empresas/",
        json=dict(EMPRESA_COMPLETA, celular="12345"),
        headers=headers,
    )
    assert r.status_code == 422, r.text
    textos = " ".join(item.get("msg") or "" for item in r.json()["detail"])
    assert "celular" in textos.lower() or "dígitos" in textos.lower() or "digitos" in textos.lower()


def test_editar_empresa_y_gestionar_sucursales(client, mundo):
    headers = login(client, "admin")
    creada = client.post("/empresas/", json=EMPRESA_COMPLETA, headers=headers).json()
    eid = creada["id"]

    upd = client.put(
        f"/empresas/{eid}",
        json={
            "nombre": "Hotel Estelar Altamira",
            "nit": "830.045.678-9",
            "direccion": "Cra 5 # 12-50",
            "municipio": "Ibagué",
            "persona_contacto": "María López",
            "celular": "3001234567",
            "observacion": "Sede principal actualizada",
        },
        headers=headers,
    )
    assert upd.status_code == 200, upd.text
    assert upd.json()["direccion"] == "Cra 5 # 12-50"

    suc = client.post(f"/empresas/{eid}/sucursales", json=SUCURSAL_ESPINAL, headers=headers)
    assert suc.status_code == 201, suc.text
    sid = suc.json()["id"]

    edit = client.put(
        f"/empresas/{eid}/sucursales/{sid}",
        json=dict(SUCURSAL_ESPINAL, direccion="Cra 4 # 9-30"),
        headers=headers,
    )
    assert edit.status_code == 200, edit.text
    assert edit.json()["direccion"] == "Cra 4 # 9-30"

    off = client.patch(
        f"/empresas/{eid}/sucursales/{sid}/estado",
        json={"activa": False},
        headers=headers,
    )
    assert off.status_code == 200, off.text
    assert off.json()["activa"] is False

    detalle = client.get(f"/empresas/{eid}", headers=headers).json()
    assert detalle["sucursales_count"] == 1
    assert detalle["sucursales_activas_count"] == 0

    on = client.patch(
        f"/empresas/{eid}/sucursales/{sid}/estado",
        json={"activa": True},
        headers=headers,
    )
    assert on.status_code == 200
    assert on.json()["activa"] is True


def test_promotor_no_crea_sucursal(client, mundo):
    admin = login(client, "admin")
    eid = client.post("/empresas/", json=EMPRESA_COMPLETA, headers=admin).json()["id"]
    r = client.post(
        f"/empresas/{eid}/sucursales",
        json=SUCURSAL_IBAGUE,
        headers=login(client, "promo1"),
    )
    assert r.status_code == 403


def test_gestor_crea_y_edita_empresa_y_sucursal(client, mundo):
    headers = login(client, "gestor1")
    creada = client.post("/empresas/", json=EMPRESA_COMPLETA, headers=headers)
    assert creada.status_code == 201, creada.text
    eid = creada.json()["id"]

    editada = client.put(
        f"/empresas/{eid}",
        json=dict(EMPRESA_COMPLETA, observacion="Actualizada por el gestor"),
        headers=headers,
    )
    assert editada.status_code == 200, editada.text
    assert editada.json()["observacion"] == "Actualizada por el gestor"

    suc = client.post(f"/empresas/{eid}/sucursales", json=SUCURSAL_IBAGUE, headers=headers)
    assert suc.status_code == 201, suc.text


def test_radicar_solicitud_con_sucursal(client, mundo, db):
    admin = login(client, "admin")
    empresa = client.post(
        "/empresas/",
        json=dict(EMPRESA_COMPLETA, sucursales=[SUCURSAL_ESPINAL]),
        headers=admin,
    ).json()
    sucursal_id = empresa["sucursales"][0]["id"]

    payload = dict(
        SOLICITUD,
        empresa=empresa["nombre"],
        ciudad="Espinal",
        direccion=SUCURSAL_ESPINAL["direccion"],
        contacto=SUCURSAL_ESPINAL["persona_contacto"],
        telefono_email=SUCURSAL_ESPINAL["celular"],
        empresa_id=empresa["id"],
        sucursal_id=sucursal_id,
    )
    r = client.post("/solicitudes/", json=payload, headers=login(client, "promo1"))
    assert r.status_code == 201, r.text
    data = r.json()
    assert data["empresa_id"] == empresa["id"]
    assert data["sucursal_id"] == sucursal_id
    assert data["ciudad"] == "Espinal"

    sol = db.query(Solicitud).filter(Solicitud.id == data["id"]).first()
    assert sol.empresa_id == empresa["id"]
    assert sol.sucursal_id == sucursal_id


def test_radicar_solicitud_historica_sin_sede(client, mundo):
    r = client.post("/solicitudes/", json=SOLICITUD, headers=login(client, "promo1"))
    assert r.status_code == 201, r.text
    assert r.json()["empresa_id"] is None
    assert r.json()["sucursal_id"] is None


def test_sucursal_de_otra_empresa_se_rechaza(client, mundo):
    admin = login(client, "admin")
    a = client.post("/empresas/", json=EMPRESA_COMPLETA, headers=admin).json()
    b = client.post(
        "/empresas/",
        json=dict(EMPRESA_COMPLETA, nombre="Otra SAS", nit="901.000.111-2", sucursales=[SUCURSAL_IBAGUE]),
        headers=admin,
    ).json()
    payload = dict(
        SOLICITUD,
        empresa=a["nombre"],
        empresa_id=a["id"],
        sucursal_id=b["sucursales"][0]["id"],
    )
    r = client.post("/solicitudes/", json=payload, headers=login(client, "promo1"))
    assert r.status_code == 400, r.text
    assert "sucursal" in r.json()["detail"].lower()


def test_empresa_antigua_se_puede_completar(client, mundo, db):
    antigua = db.query(Empresa).filter(Empresa.nombre == "Alpina S.A.").first()
    headers = login(client, "admin")
    r = client.put(
        f"/empresas/{antigua.id}",
        json={
            "nombre": "Alpina S.A.",
            "nit": "860.025.900-2",
            "direccion": "Km 3 vía Espinal",
            "municipio": "Espinal",
            "persona_contacto": "Ana Pérez",
            "celular": "3150001122",
            "observacion": None,
        },
        headers=headers,
    )
    assert r.status_code == 200, r.text
    assert r.json()["municipio"] == "Espinal"
    assert r.json()["direccion"] == "Km 3 vía Espinal"


def test_latitud_longitud_en_empresa_sucursal_y_solicitud(client, mundo, db):
    admin = login(client, "admin")
    payload = dict(
        EMPRESA_COMPLETA,
        latitud=4.4389,
        longitud=-75.2322,
        sucursales=[dict(SUCURSAL_ESPINAL, latitud=4.1492, longitud=-74.8844)],
    )
    creada = client.post("/empresas/", json=payload, headers=admin)
    assert creada.status_code == 201, creada.text
    data = creada.json()
    assert data["latitud"] == 4.4389
    assert data["longitud"] == -75.2322
    assert data["sucursales"][0]["latitud"] == 4.1492
    assert data["sucursales"][0]["longitud"] == -74.8844

    sucursal_id = data["sucursales"][0]["id"]
    solicitud = client.post(
        "/solicitudes/",
        json=dict(
            SOLICITUD,
            empresa=data["nombre"],
            ciudad="Espinal",
            direccion=SUCURSAL_ESPINAL["direccion"],
            empresa_id=data["id"],
            sucursal_id=sucursal_id,
            latitud=4.1492,
            longitud=-74.8844,
        ),
        headers=login(client, "promo1"),
    )
    assert solicitud.status_code == 201, solicitud.text
    assert solicitud.json()["latitud"] == 4.1492
    assert solicitud.json()["longitud"] == -74.8844
    sol = db.query(Solicitud).filter(Solicitud.id == solicitud.json()["id"]).first()
    assert sol.latitud == 4.1492
    assert sol.longitud == -74.8844


def test_coordenadas_fuera_de_rango_se_rechazan(client, mundo):
    headers = login(client, "admin")
    r = client.post(
        "/empresas/",
        json=dict(EMPRESA_COMPLETA, latitud=120, longitud=-75.2),
        headers=headers,
    )
    assert r.status_code == 422, r.text
    textos = " ".join(item.get("msg") or "" for item in r.json()["detail"])
    assert "latitud" in textos.lower()

    r2 = client.post(
        "/solicitudes/",
        json=dict(SOLICITUD, latitud=4.4, longitud=200),
        headers=login(client, "promo1"),
    )
    assert r2.status_code == 422, r2.text
    textos2 = " ".join(item.get("msg") or "" for item in r2.json()["detail"])
    assert "longitud" in textos2.lower()


def test_busqueda_empresa_por_nit_sin_puntos_ni_guiones(client, mundo):
    admin = login(client, "admin")
    client.post(
        "/empresas/",
        json=dict(EMPRESA_COMPLETA, sucursales=[SUCURSAL_IBAGUE, SUCURSAL_ESPINAL]),
        headers=admin,
    )
    headers = login(client, "promo1")
    for consulta in ("830045678", "830.045.678-9", "8300456789"):
        r = client.get("/empresas/catalogo", params={"q": consulta}, headers=headers)
        assert r.status_code == 200, r.text
        hallada = next((e for e in r.json() if e["nombre"] == "Hotel Estelar Altamira"), None)
        assert hallada is not None, consulta
        assert set(hallada.keys()) <= {
            "id", "nombre", "nit", "tiene_contacto",
            "municipio", "direccion", "latitud", "longitud", "tiene_ubicacion",
        }
        assert hallada.get("nit")
        assert "persona_contacto" not in hallada
        assert "celular" not in hallada
        assert hallada.get("municipio")
        assert hallada.get("direccion")
    admin_lista = client.get("/empresas/", params={"q": "830045678"}, headers=admin)
    hotel = next(e for e in admin_lista.json() if e["nombre"] == "Hotel Estelar Altamira")
    assert hotel["nit"] == "830.045.678-9"
    assert hotel["sucursales_activas_count"] == 2


def test_busqueda_empresa_por_nombre_sin_tildes(client, mundo):
    admin = login(client, "admin")
    client.post(
        "/empresas/",
        json={
            "nombre": "Clínica Tolima",
            "nit": "890.700.123-4",
            "direccion": "Cra 4 # 10-20",
            "municipio": "Ibagué",
            "persona_contacto": "Ana Pérez",
            "celular": "3001112233",
        },
        headers=admin,
    )
    headers = login(client, "promo1")
    r = client.get("/empresas/catalogo", params={"q": "clinica"}, headers=headers)
    assert r.status_code == 200, r.text
    hallada = next((e for e in r.json() if e["nombre"] == "Clínica Tolima"), None)
    assert hallada is not None
    assert hallada["nit"] == "890.700.123-4"
    assert hallada["municipio"] == "Ibagué"
