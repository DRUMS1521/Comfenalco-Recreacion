"""Persistencia opcional de ubicación y contacto al radicar una solicitud."""
from app.models.empresa import Empresa
from tests.conftest import SOLICITUD, _user, login
from tests.test_contacto_automatico import _crear_empresa, _payload
from tests.test_solicitudes_masivas import _payload_masiva


def _snapshot_empresa(empresa):
    return {
        "municipio": empresa.municipio,
        "direccion": empresa.direccion,
        "latitud": empresa.latitud,
        "longitud": empresa.longitud,
        "persona_contacto": empresa.persona_contacto,
        "celular": empresa.celular,
    }


def _snapshot_sucursal(sucursal):
    return {
        "municipio": sucursal.municipio,
        "direccion": sucursal.direccion,
        "latitud": sucursal.latitud,
        "longitud": sucursal.longitud,
        "persona_contacto": sucursal.persona_contacto,
        "celular": sucursal.celular,
    }


CAMBIOS = {
    "ciudad": "Espinal",
    "direccion": "Parque principal",
    "contacto": "Invitado Evento",
    "telefono_email": "3001112233",
    "latitud": 4.149,
    "longitud": -74.884,
}


def test_actualizar_datos_empresa_false_no_modifica_empresa_ni_sucursal(client, mundo, db):
    empresa, sucursal = _crear_empresa(client, db, con_sucursal=True)
    empresa.latitud = 4.4389
    empresa.longitud = -75.2322
    sucursal.latitud = 4.45
    sucursal.longitud = -75.24
    db.commit()
    antes_empresa = _snapshot_empresa(empresa)
    antes_sucursal = _snapshot_sucursal(sucursal)

    r = client.post(
        "/solicitudes/",
        json=_payload(empresa, sucursal, actualizar_datos_empresa=False, **CAMBIOS),
        headers=login(client, "admin"),
    )
    assert r.status_code == 201, r.text
    assert r.json()["direccion"] == "Parque principal"
    db.refresh(empresa)
    db.refresh(sucursal)
    assert _snapshot_empresa(empresa) == antes_empresa
    assert _snapshot_sucursal(sucursal) == antes_sucursal


def test_default_sin_flag_no_modifica_empresa(client, mundo, db):
    empresa, _ = _crear_empresa(client, db)
    antes = _snapshot_empresa(empresa)
    r = client.post(
        "/solicitudes/",
        json=_payload(empresa, **CAMBIOS),
        headers=login(client, "promo1"),
    )
    assert r.status_code == 201, r.text
    db.refresh(empresa)
    assert _snapshot_empresa(empresa) == antes


def test_promotor_actualiza_empresa_principal_sin_permiso_de_gestion(client, mundo, db):
    empresa, _ = _crear_empresa(client, db)
    r = client.post(
        "/solicitudes/",
        json=_payload(empresa, actualizar_datos_empresa=True, **CAMBIOS),
        headers=login(client, "promo1"),
    )
    assert r.status_code == 201, r.text
    db.refresh(empresa)
    assert empresa.municipio == "Espinal"
    assert empresa.direccion == "Parque principal"
    assert empresa.latitud == 4.149
    assert empresa.longitud == -74.884
    assert empresa.persona_contacto == "Invitado Evento"
    assert empresa.celular == "3001112233"


def test_solicitante_area_actualiza_empresa_principal(client, mundo, db):
    empresa, _ = _crear_empresa(client, db)
    _user(
        db,
        username="deportes1",
        email="deportes1@t.com",
        full_name="Coordinador de Deportes",
        cargo="Coordinador de Deportes",
        is_solicitante_area=True,
    )
    r = client.post(
        "/solicitudes/",
        json=_payload(empresa, actualizar_datos_empresa=True, **CAMBIOS),
        headers=login(client, "deportes1"),
    )
    assert r.status_code == 201, r.text
    db.refresh(empresa)
    assert empresa.municipio == "Espinal"
    assert empresa.direccion == "Parque principal"
    assert empresa.persona_contacto == "Invitado Evento"
    assert empresa.celular == "3001112233"
    assert empresa.latitud == 4.149
    assert empresa.longitud == -74.884


def test_actualizar_sucursal_no_toca_empresa_principal(client, mundo, db):
    empresa, sucursal = _crear_empresa(client, db, con_sucursal=True)
    antes_empresa = _snapshot_empresa(empresa)
    r = client.post(
        "/solicitudes/",
        json=_payload(
            empresa,
            sucursal,
            actualizar_datos_empresa=True,
            **CAMBIOS,
        ),
        headers=login(client, "gestor1"),
    )
    assert r.status_code == 201, r.text
    db.refresh(empresa)
    db.refresh(sucursal)
    assert _snapshot_empresa(empresa) == antes_empresa
    assert sucursal.municipio == "Espinal"
    assert sucursal.direccion == "Parque principal"
    assert sucursal.latitud == 4.149
    assert sucursal.longitud == -74.884
    assert sucursal.persona_contacto == "Invitado Evento"
    assert sucursal.celular == "3001112233"


def test_sucursal_de_otra_empresa_no_se_actualiza(client, mundo, db):
    empresa, sucursal = _crear_empresa(client, db, con_sucursal=True)
    otra = Empresa(
        nombre="Otra Empresa",
        nit="900.999.888-7",
        municipio="Ibagué",
        direccion="Calle 1",
        persona_contacto="Otra",
        celular="3000000000",
    )
    db.add(otra)
    db.commit()
    db.refresh(otra)
    r = client.post(
        "/solicitudes/",
        json=_payload(
            otra,
            sucursal,
            actualizar_datos_empresa=True,
            **CAMBIOS,
        ),
        headers=login(client, "admin"),
    )
    assert r.status_code == 400, r.text
    db.refresh(sucursal)
    db.refresh(empresa)
    assert sucursal.direccion == "Calle 60 # 8-15"
    assert empresa.direccion == "Cra 5 # 12-40"


def test_textos_vacios_no_borran_datos_existentes(client, mundo, db):
    empresa, _ = _crear_empresa(client, db)
    r = client.post(
        "/solicitudes/",
        json=_payload(
            empresa,
            actualizar_datos_empresa=True,
            ciudad="",
            direccion="",
            contacto="",
            telefono_email="",
            latitud=None,
            longitud=None,
        ),
        headers=login(client, "admin"),
    )
    assert r.status_code == 201, r.text
    db.refresh(empresa)
    assert empresa.municipio == "Ibagué"
    assert empresa.direccion == "Cra 5 # 12-40"
    assert empresa.persona_contacto == "María López"
    assert empresa.celular == "3001234567"


def test_afiliado_nunca_actualiza_empresa(client, mundo, db):
    empresa, _ = _crear_empresa(client, db)
    antes = _snapshot_empresa(empresa)
    payload = {
        **{k: v for k, v in SOLICITUD.items() if k != "empresa"},
        "tipo_cliente": "afiliado",
        "cedula_cliente": "1234567890",
        "nombre_cliente": "María Fernanda López",
        "empresa_id": empresa.id,
        "actualizar_datos_empresa": True,
        **CAMBIOS,
    }
    r = client.post("/solicitudes/", json=payload, headers=login(client, "admin"))
    assert r.status_code == 201, r.text
    db.refresh(empresa)
    assert _snapshot_empresa(empresa) == antes


def test_masiva_actualiza_empresa_cuando_se_pide(client, mundo, db):
    empresa, _ = _crear_empresa(client, db)
    r = client.post(
        "/solicitudes/masiva",
        json=_payload_masiva(
            empresa=empresa.nombre,
            empresa_id=empresa.id,
            actualizar_datos_empresa=True,
            **CAMBIOS,
        ),
        headers=login(client, "promo1"),
    )
    assert r.status_code == 201, r.text
    db.refresh(empresa)
    assert empresa.municipio == "Espinal"
    assert empresa.direccion == "Parque principal"
    assert empresa.latitud == 4.149
    assert empresa.longitud == -74.884
    assert empresa.persona_contacto == "Invitado Evento"
    assert empresa.celular == "3001112233"


def test_masiva_sin_flag_no_modifica_sucursal(client, mundo, db):
    empresa, sucursal = _crear_empresa(client, db, con_sucursal=True)
    antes = _snapshot_sucursal(sucursal)
    r = client.post(
        "/solicitudes/masiva",
        json=_payload_masiva(
            empresa=empresa.nombre,
            empresa_id=empresa.id,
            sucursal_id=sucursal.id,
            **CAMBIOS,
        ),
        headers=login(client, "admin"),
    )
    assert r.status_code == 201, r.text
    db.refresh(sucursal)
    assert _snapshot_sucursal(sucursal) == antes
