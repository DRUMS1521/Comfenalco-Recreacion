"""Reglas de color del calendario: permiso, turismo y viaje a municipio."""
from types import SimpleNamespace

from app.core.origen_calendario import (
    ORIGEN_MUNICIPIO,
    ORIGEN_PERMISO,
    ORIGEN_TURISMO,
    origen_calendario,
)
from app.models.solicitud import Solicitud
from tests.conftest import FECHA_EVENTO, SOLICITUD, login


def _sol(**kwargs):
    base = dict(
        empresa="Banco Agrario",
        ciudad="Ibagué",
        contacto="Ana Pérez",
        direccion="Cra 5 #10-20",
        observaciones="",
        tipo_servicio="Pausa Activa",
        categoria_origen_motivo=None,
    )
    base.update(kwargs)
    return SimpleNamespace(**base)


def test_actividad_normal_en_ibague_no_cambia_de_origen():
    assert origen_calendario(_sol()) is None


def test_permiso_se_detecta_por_texto_y_gana_sobre_turismo_y_municipio():
    permiso = _sol(
        tipo_servicio="Permiso",
        empresa="Comfenalco Tolima - Turismo",
        ciudad="Melgar",
        observaciones="[SEMANA · LUNES] PERMISO PERSONAL",
        categoria_origen_motivo="R1_NOVEDAD_RRHH",
    )
    assert origen_calendario(permiso) == ORIGEN_PERMISO


def test_turismo_se_detecta_por_empresa_del_roster_y_gana_sobre_municipio():
    turismo = _sol(
        empresa="Comfenalco Tolima - Turismo",
        contacto="Turismo Comfenalco Tolima",
        direccion="Melgar — turismo Comfenalco",
        ciudad="Melgar",
        tipo_servicio="Pasadía",
    )
    assert origen_calendario(turismo) == ORIGEN_TURISMO


def test_viaje_a_municipio_fuera_de_ibague():
    assert origen_calendario(_sol(ciudad="Espinal")) == ORIGEN_MUNICIPIO
    assert origen_calendario(_sol(ciudad="Ibague")) is None


def test_permiso_de_uso_no_se_confunde_con_novedad():
    sol = _sol(observaciones="Confirmar permiso de uso del espacio acuático.")
    assert origen_calendario(sol) is None


def test_api_expone_origen_calendario(client, mundo, db):
    db.add(Solicitud(
        empresa="Comfenalco Tolima - Turismo",
        fecha_evento=FECHA_EVENTO,
        hora_inicio="08:00",
        hora_fin="10:00",
        ciudad="Ibagué",
        direccion="Ibagué — turismo Comfenalco",
        cantidad_recreadores=1,
        cantidad_personas=20,
        tipo_publico="Mixto",
        tipo_servicio="Pasadía",
        contacto="Turismo Comfenalco Tolima",
        telefono_email="3001234567",
        estado="programado",
        user_id=mundo["p1"].id,
        recreador_id=mundo["rec1"].id,
    ))
    db.add(Solicitud(
        empresa="Permiso",
        fecha_evento=FECHA_EVENTO,
        hora_inicio="11:00",
        hora_fin="12:00",
        ciudad="Ibagué",
        direccion="Sede",
        cantidad_recreadores=1,
        cantidad_personas=1,
        tipo_publico="Adultos",
        tipo_servicio="Permiso",
        contacto="Recreación",
        telefono_email="3001234567",
        observaciones="PERMISO PERSONAL",
        estado="programado",
        categoria_origen="administrativo",
        categoria_origen_motivo="R1_NOVEDAD_RRHH",
        user_id=mundo["admin"].id,
        recreador_id=mundo["rec1"].id,
    ))
    db.add(Solicitud(
        empresa="Banco Agrario",
        fecha_evento=FECHA_EVENTO,
        hora_inicio="14:00",
        hora_fin="16:00",
        ciudad="Melgar",
        direccion="Centro",
        cantidad_recreadores=1,
        cantidad_personas=20,
        tipo_publico="Adultos",
        tipo_servicio="Pausa Activa",
        contacto="Ana",
        telefono_email="3001234567",
        estado="programado",
        user_id=mundo["p1"].id,
        recreador_id=mundo["rec1"].id,
    ))
    db.commit()

    admin = login(client, "admin")
    lista = client.get(
        "/solicitudes/",
        params={"fecha_desde": FECHA_EVENTO, "fecha_hasta": FECHA_EVENTO},
        headers=admin,
    )
    assert lista.status_code == 200, lista.text
    por_tipo = {item["tipo_servicio"]: item for item in lista.json()}
    assert por_tipo["Pasadía"]["origen_calendario"] == "turismo"
    assert por_tipo["Permiso"]["origen_calendario"] == "permiso"
    assert por_tipo["Pausa Activa"]["origen_calendario"] == "municipio"
    assert por_tipo["Pausa Activa"]["ciudad"] == "Melgar"

    creada = client.post("/solicitudes/", json=SOLICITUD, headers=login(client, "promo1"))
    assert creada.status_code == 201, creada.text
    assert creada.json()["origen_calendario"] is None
    assert creada.json()["ciudad"] == "Ibagué"
