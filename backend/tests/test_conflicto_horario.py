"""Bloqueo estricto de choques de horario de recreadores."""
from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from app.core.estados import ESTADO_CANCELADO, ESTADO_PROGRAMADO, ESTADO_REPROG_RECREACION
from tests.conftest import FECHA_EVENTO, FECHA_REPROG, SOLICITUD, login

BOGOTA = ZoneInfo("America/Bogota")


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


def _crear(client, headers, **overrides):
    payload = dict(SOLICITUD, cantidad_recreadores=1)
    payload.update(overrides)
    r = client.post("/solicitudes/", json=payload, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def _programar(client, headers, sid, recreador_ids, **extra):
    body = {"estado": "programado", "recreador_ids": recreador_ids}
    body.update(extra)
    return client.patch(f"/solicitudes/{sid}/estado", json=body, headers=headers)


def _ocupar(client, mundo, ha, **overrides):
    sol = _crear(client, ha, **overrides)
    r = _programar(client, ha, sol["id"], [mundo["rec1"].id])
    assert r.status_code == 200, r.text
    return r.json()


def test_programar_choque_parcial_devuelve_409(client, mundo):
    hp = login(client, "promo1")
    ha = login(client, "admin")
    ocupada = _ocupar(
        client, mundo, ha,
        empresa="Alpina S.A.", hora_inicio="09:00", hora_fin="10:00",
    )
    libre = _crear(client, ha, hora_inicio="09:30", hora_fin="10:30")
    r = _programar(client, ha, libre["id"], [mundo["rec1"].id])
    assert r.status_code == 409, r.text
    detalle = r.json()["detail"]
    assert "Gabriel" in detalle
    assert str(ocupada["id"]) in detalle
    assert "09:00" in detalle and "10:00" in detalle
    actual = client.get(f"/solicitudes/{libre['id']}", headers=ha).json()
    assert actual["estado"] != ESTADO_PROGRAMADO
    assert actual["recreadores_asignados"] == []


def test_programar_choque_total_devuelve_409(client, mundo):
    hp = login(client, "promo1")
    ha = login(client, "admin")
    _ocupar(client, mundo, ha, empresa="Alpina S.A.", hora_inicio="09:00", hora_fin="11:00")
    libre = _crear(client, ha, hora_inicio="09:00", hora_fin="11:00")
    r = _programar(client, ha, libre["id"], [mundo["rec1"].id])
    assert r.status_code == 409, r.text


def test_bloques_adyacentes_se_permiten(client, mundo):
    hp = login(client, "promo1")
    ha = login(client, "admin")
    _ocupar(client, mundo, ha, empresa="Alpina S.A.", hora_inicio="08:00", hora_fin="10:00")
    libre = _crear(client, ha, hora_inicio="10:00", hora_fin="12:00")
    r = _programar(client, ha, libre["id"], [mundo["rec1"].id])
    assert r.status_code == 200, r.text
    assert r.json()["estado"] == ESTADO_PROGRAMADO


def test_cancelado_no_bloquea(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    ha = login(client, "admin")
    hg = login(client, "gestor1")
    ocupada = _crear(client, hp, hora_inicio="09:00", hora_fin="10:00")
    client.post(f"/comercial/solicitudes/{ocupada['id']}/confirmar", headers=hg)
    assert _programar(client, ha, ocupada["id"], [mundo["rec1"].id]).status_code == 200
    cancelar = client.post(
        f"/comercial/solicitudes/{ocupada['id']}/cancelar",
        json={"motivo": "La empresa desistió"},
        headers=hp,
    )
    assert cancelar.status_code == 200, cancelar.text
    aprobar = client.post(f"/solicitudes/{ocupada['id']}/cancelacion/aprobar", headers=ha)
    assert aprobar.status_code == 200, aprobar.text
    assert aprobar.json()["estado"] == ESTADO_CANCELADO

    libre = _crear(client, ha, hora_inicio="09:00", hora_fin="10:00")
    r = _programar(client, ha, libre["id"], [mundo["rec1"].id])
    assert r.status_code == 200, r.text


def test_multi_recreador_bloquea_si_uno_choca(client, mundo):
    ha = login(client, "admin")
    _ocupar(client, mundo, ha, empresa="Alpina S.A.", hora_inicio="09:00", hora_fin="10:00")
    libre = _crear(client, ha, hora_inicio="09:30", hora_fin="10:30", cantidad_recreadores=2)
    r = _programar(client, ha, libre["id"], [mundo["rec1"].id, mundo["rec2"].id])
    assert r.status_code == 409, r.text
    assert "Gabriel" in r.json()["detail"]


def test_reasignar_y_editar_jornada_tambien_bloquean(client, mundo):
    ha = login(client, "admin")
    _ocupar(client, mundo, ha, empresa="Alpina S.A.", hora_inicio="09:00", hora_fin="10:00")
    propia = _crear(client, ha, hora_inicio="09:30", hora_fin="10:30")
    ok = _programar(client, ha, propia["id"], [mundo["rec2"].id])
    assert ok.status_code == 200, ok.text

    reasignar = _programar(client, ha, propia["id"], [mundo["rec1"].id])
    assert reasignar.status_code == 409, reasignar.text

    jornada = _programar(
        client, ha, propia["id"], [mundo["rec2"].id],
        hora_inicio_recreador="09:30",
        hora_fin_recreador="10:30",
    )
    assert jornada.status_code == 200, jornada.text

    _ocupar(
        client, mundo, ha,
        empresa="Alpina S.A.", hora_inicio="11:00", hora_fin="13:00",
    )
    propia2 = _crear(client, ha, hora_inicio="14:00", hora_fin="15:00")
    assert _programar(client, ha, propia2["id"], [mundo["rec1"].id]).status_code == 200
    ampliar = _programar(
        client, ha, propia2["id"], [mundo["rec1"].id],
        hora_inicio_recreador="12:30",
        hora_fin_recreador="15:00",
        motivo_cambio_horario="Montaje",
    )
    assert ampliar.status_code == 409, ampliar.text


def test_permiso_turismo_y_municipio_cuentan_como_activas(client, mundo, db):
    ha = login(client, "admin")
    permiso = _ocupar(
        client, mundo, ha,
        empresa="PERMISO",
        tipo_servicio="Permiso",
        hora_inicio="08:00",
        hora_fin="12:00",
        observaciones="PERMISO personal",
    )
    from app.models.solicitud import Solicitud
    fila = db.query(Solicitud).filter(Solicitud.id == permiso["id"]).first()
    fila.categoria_origen = "administrativo"
    db.commit()

    turismo = _crear(
        client, ha,
        empresa="Comfenalco Tolima - Turismo",
        direccion="turismo Comfenalco",
        contacto="Turismo Comfenalco Tolima",
        hora_inicio="13:00",
        hora_fin="15:00",
    )
    municipio = _crear(
        client, ha,
        ciudad="Melgar",
        hora_inicio="16:00",
        hora_fin="18:00",
    )
    assert _programar(client, ha, turismo["id"], [mundo["rec2"].id]).status_code == 200
    assert _programar(client, ha, municipio["id"], [mundo["rec2"].id]).status_code == 200

    choca_permiso = _crear(client, ha, hora_inicio="09:00", hora_fin="10:00")
    r_permiso = _programar(client, ha, choca_permiso["id"], [mundo["rec1"].id])
    assert r_permiso.status_code == 409, r_permiso.text

    choca_turismo = _crear(client, ha, hora_inicio="14:00", hora_fin="16:00")
    r_turismo = _programar(client, ha, choca_turismo["id"], [mundo["rec2"].id])
    assert r_turismo.status_code == 409, r_turismo.text

    choca_municipio = _crear(client, ha, hora_inicio="17:00", hora_fin="19:00")
    r_municipio = _programar(client, ha, choca_municipio["id"], [mundo["rec2"].id])
    assert r_municipio.status_code == 409, r_municipio.text


def test_aprobar_reprogramacion_con_choque_devuelve_409(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    ha = login(client, "admin")
    _ocupar(
        client, mundo, ha,
        empresa="Alpina S.A.",
        fecha_evento=FECHA_REPROG,
        hora_inicio="09:00",
        hora_fin="11:00",
    )
    propia = _crear(client, hp, hora_inicio="18:00", hora_fin="19:00")
    hg = login(client, "gestor1")
    client.post(f"/comercial/solicitudes/{propia['id']}/confirmar", headers=hg)
    assert _programar(client, ha, propia["id"], [mundo["rec1"].id]).status_code == 200

    reprog = client.post(
        f"/comercial/solicitudes/{propia['id']}/reprogramar",
        json={
            "fecha_evento": FECHA_REPROG,
            "hora_inicio": "09:30",
            "hora_fin": "10:30",
            "tipo_servicio": "Pausa Activa",
            "motivo": "La empresa pidió mover la actividad",
        },
        headers=ha,
    )
    assert reprog.status_code == 200, reprog.text
    assert reprog.json()["estado"] == ESTADO_REPROG_RECREACION

    aprobar = client.post(
        f"/solicitudes/{propia['id']}/reprogramacion/aprobar",
        json={"recreador_ids": [mundo["rec1"].id]},
        headers=ha,
    )
    assert aprobar.status_code == 409, aprobar.text
    actual = client.get(f"/solicitudes/{propia['id']}", headers=ha).json()
    assert actual["estado"] == ESTADO_REPROG_RECREACION

    reasignar = client.post(
        f"/solicitudes/{propia['id']}/reprogramacion/aprobar",
        json={"recreador_ids": [mundo["rec2"].id]},
        headers=ha,
    )
    assert reasignar.status_code == 200, reasignar.text
    assert reasignar.json()["estado"] == ESTADO_PROGRAMADO
    assert reasignar.json()["recreador_id"] == mundo["rec2"].id
