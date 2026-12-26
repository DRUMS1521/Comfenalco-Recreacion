"""Catálogo de tipos de actividad: altas nuevas, Otro al final y compatibilidad."""
from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from app.core.tipos_actividad import (
    TIPOS_ACTIVIDAD,
    TIPOS_ACTIVIDAD_NUEVOS,
    catalogo_tipos_actividad,
)
from app.models.solicitud import Solicitud
from tests.conftest import FECHA_EVENTO, SOLICITUD, login

BOGOTA = ZoneInfo("America/Bogota")

TIPOS_PREVIOS = (
    "Pausa Activa",
    "Cardio Rumba",
    "Recreación Corporativa",
    "Carrera de Observación",
    "Dance Ball Fit",
    "Rumba Kids",
    "Rumba Dorada",
)


def test_catalogo_oficial_agrega_cinco_tipos_antes_de_otro():
    assert TIPOS_ACTIVIDAD[-1] == "Otro"
    assert TIPOS_ACTIVIDAD[:7] == TIPOS_PREVIOS
    assert TIPOS_ACTIVIDAD[7:-1] == TIPOS_ACTIVIDAD_NUEVOS
    for tipo in TIPOS_ACTIVIDAD_NUEVOS:
        assert TIPOS_ACTIVIDAD.index(tipo) < TIPOS_ACTIVIDAD.index("Otro")


def test_catalogo_conserva_tipos_historicos_antes_de_otro():
    tipos = catalogo_tipos_actividad(["Rumba", "Pausa Activa", "Actividad libre"])
    assert tipos[-1] == "Otro"
    assert "Rumba" in tipos
    assert "Actividad libre" in tipos
    assert tipos.index("Rumba") < tipos.index("Otro")
    assert tipos.index("Fiesta Infantil") < tipos.index("Otro")


def test_catalogos_comerciales_exponen_nuevos_tipos_antes_de_otro(client, mundo):
    headers = login(client, "jefe")
    respuesta = client.get("/comercial/catalogos", headers=headers)
    assert respuesta.status_code == 200, respuesta.text
    tipos = respuesta.json()["tipos"]
    assert tipos[-1] == "Otro"
    for tipo in TIPOS_ACTIVIDAD_NUEVOS:
        assert tipo in tipos
        assert tipos.index(tipo) < tipos.index("Otro")
    for tipo in TIPOS_PREVIOS:
        assert tipo in tipos


def test_crear_y_filtrar_solicitudes_con_tipos_nuevos(client, mundo):
    promo = login(client, "promo1")
    jefe = login(client, "jefe")
    for indice, tipo in enumerate(TIPOS_ACTIVIDAD_NUEVOS):
        payload = dict(
            SOLICITUD,
            empresa=f"Empresa {tipo}",
            tipo_servicio=tipo,
            hora_inicio=f"{8 + indice:02d}:00",
            hora_fin=f"{9 + indice:02d}:00",
        )
        respuesta = client.post("/solicitudes/", json=payload, headers=promo)
        assert respuesta.status_code == 201, respuesta.text
        data = respuesta.json()
        assert data["tipo_servicio"] == tipo

        filtradas = client.get(
            "/comercial/solicitudes",
            params={"tipo": tipo},
            headers=jefe,
        )
        assert filtradas.status_code == 200, filtradas.text
        ids = {item["id"] for item in filtradas.json()}
        assert data["id"] in ids
        assert all(item["tipo_servicio"] == tipo for item in filtradas.json())

        busqueda = client.get(
            "/solicitudes/",
            params={"q": tipo},
            headers=promo,
        )
        assert busqueda.status_code == 200, busqueda.text
        assert any(item["id"] == data["id"] for item in busqueda.json())

    catalogo = client.get("/comercial/catalogos", headers=jefe).json()["tipos"]
    for tipo in TIPOS_ACTIVIDAD_NUEVOS:
        assert tipo in catalogo


def test_solicitud_historica_con_tipo_libre_sigue_siendo_valida(client, mundo, db):
    db.add(Solicitud(
        empresa="Banco Agrario",
        fecha_evento=FECHA_EVENTO,
        hora_inicio="10:00",
        hora_fin="11:00",
        ciudad="Ibagué",
        direccion="Cra 5 #10-20",
        cantidad_recreadores=1,
        cantidad_personas=20,
        tipo_publico="Adultos",
        tipo_servicio="Rumba",
        contacto="Ana Pérez",
        telefono_email="3001234567",
        estado="pendiente",
        user_id=mundo["p1"].id,
        gestor_id=mundo["g1"].id,
    ))
    db.commit()

    admin = login(client, "admin")
    lista = client.get("/solicitudes/", headers=admin)
    assert lista.status_code == 200, lista.text
    assert any(item["tipo_servicio"] == "Rumba" for item in lista.json())

    catalogo = client.get("/comercial/catalogos", headers=login(client, "jefe")).json()["tipos"]
    assert "Rumba" in catalogo
    assert catalogo[-1] == "Otro"


@pytest.fixture()
def ventana_abierta(monkeypatch):
    fijo = datetime(2026, 12, 18, 10, 0, tzinfo=BOGOTA)

    def _ahora(ahora=None):
        if ahora is None:
            return fijo
        if ahora.tzinfo is None:
            return ahora.replace(tzinfo=BOGOTA)
        return ahora.astimezone(BOGOTA)

    monkeypatch.setattr("app.core.jornada.ahora_bogota", _ahora)
    return fijo


def test_reprogramar_acepta_tipo_nuevo(client, mundo, ventana_abierta):
    promo = login(client, "promo1")
    gestor = login(client, "gestor1")
    admin = login(client, "admin")
    creada = client.post("/solicitudes/", json=SOLICITUD, headers=promo).json()
    sid = creada["id"]
    confirmar = client.post(f"/comercial/solicitudes/{sid}/confirmar", headers=gestor)
    assert confirmar.status_code == 200, confirmar.text
    programar = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=admin,
    )
    assert programar.status_code == 200, programar.text

    repro = client.post(
        f"/comercial/solicitudes/{sid}/reprogramar",
        json={
            "fecha_evento": FECHA_EVENTO,
            "hora_inicio": "09:00",
            "hora_fin": "11:00",
            "tipo_servicio": "Baby Shower",
            "motivo": "La empresa cambió el tipo de celebración",
        },
        headers=promo,
    )
    assert repro.status_code == 200, repro.text
    data = repro.json()
    snap = data["reprogramaciones"][0]
    assert snap["tipo_servicio_nueva"] == "Baby Shower"
