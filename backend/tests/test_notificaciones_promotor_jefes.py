"""Promotor al programar/cancelar, copia a jefes y URLs con solicitud=."""
from datetime import date, datetime, time
from zoneinfo import ZoneInfo

import pytest

from app.core.jornada import dia_habil_anterior
from app.models.notificacion import Notificacion
from app.services.notificacion_service import (
    jefes_supervision,
    notificar_asignacion,
    url_destino_para,
)
from tests.conftest import FECHA_EVENTO, SOLICITUD, _user, login

BOGOTA = ZoneInfo("America/Bogota")


@pytest.fixture(autouse=True)
def ventana_cancelacion_abierta(monkeypatch):
    """Cancelar programado exige jornada; estos casos corren con la ventana abierta."""
    fecha = date.fromisoformat(FECHA_EVENTO)
    fijo = datetime.combine(dia_habil_anterior(fecha, 5), time(10, 0), tzinfo=BOGOTA)

    def _ahora(ahora=None):
        if ahora is None:
            return fijo
        if ahora.tzinfo is None:
            return ahora.replace(tzinfo=BOGOTA)
        return ahora.astimezone(BOGOTA)

    monkeypatch.setattr("app.core.jornada.ahora_bogota", _ahora)
    return fijo


def _items(client, headers, **params):
    params.setdefault("limit", 100)
    r = client.get("/notificaciones", params=params, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["items"]


def _de_solicitud(items, sid, tipo=None):
    return [
        i for i in items
        if i["solicitud_id"] == sid and (tipo is None or i["tipo"] == tipo)
    ]


_SEQ = {"n": 0}


def _programar(client, mundo, hp):
    _SEQ["n"] += 1
    hora = 8 + (_SEQ["n"] % 8)
    payload = dict(
        SOLICITUD,
        observaciones=f"Notif caso {_SEQ['n']}",
        hora_inicio=f"{hora:02d}:00",
        hora_fin=f"{hora + 1:02d}:00",
    )
    creada = client.post("/solicitudes/", json=payload, headers=hp)
    assert creada.status_code == 201, creada.text
    sid = creada.json()["id"]
    hg = login(client, "gestor1")
    conf = client.post(f"/comercial/solicitudes/{sid}/confirmar", headers=hg)
    assert conf.status_code == 200, conf.text
    ha = login(client, "admin")
    prog = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=ha,
    )
    assert prog.status_code == 200, prog.text
    return sid


def _jefes_mundo(db, mundo):
    jefe_rec = _user(
        db,
        username="jefe.recreacion",
        email="jefe.recreacion@t.com",
        full_name="Jefe Recreación",
        cargo="Jefe de Recreación",
        is_admin=True,
    )
    return {
        "jefe_rec": jefe_rec,
        "jefe_m": mundo["jefe"],
        "super": mundo["superadmin"],
    }


def test_jefes_supervision_sin_duplicados(db, mundo):
    _jefes_mundo(db, mundo)
    ids = [u.id for u in jefes_supervision(db)]
    assert len(ids) == len(set(ids))
    assert mundo["jefe"].id in ids
    assert mundo["superadmin"].id in ids


def test_url_destino_incluye_solicitud_por_rol(db, mundo):
    sid = 42
    assert url_destino_para(mundo["admin"], sid) == f"/dashboard?vista=lista&solicitud={sid}"
    assert url_destino_para(mundo["superadmin"], sid) == f"/dashboard?vista=lista&solicitud={sid}"
    assert url_destino_para(mundo["rec1"], sid) == f"/dashboard?vista=lista&solicitud={sid}"
    assert url_destino_para(mundo["g1"], sid) == f"/dashboard?vista=validacion&solicitud={sid}"
    assert url_destino_para(mundo["p1"], sid) == f"/dashboard?vista=inicio&solicitud={sid}"
    assert url_destino_para(mundo["jefe"], sid) == f"/dashboard?vista=home&solicitud={sid}"
    assert "tipo=por_cancelar" in url_destino_para(mundo["admin"], sid, tipo="por_cancelar")
    assert f"solicitud={sid}" in url_destino_para(mundo["admin"], sid, tipo="por_cancelar")

    solicitante = _user(
        db, username="deportes1", email="dep@t.com", full_name="Deportes",
        cargo="Coordinador de Deportes", is_solicitante_area=True,
    )
    cotizador = _user(
        db, username="cotiza1", email="cot@t.com", full_name="Cotizador",
        cargo="Cotizador", is_cotizador=True,
    )
    assert url_destino_para(solicitante, sid) == f"/dashboard?vista=lista&solicitud={sid}"
    assert url_destino_para(cotizador, sid) == "/dashboard?vista=cotizaciones"


def test_promotor_recibe_programada_al_asignar_y_al_pasar_a_programado(client, mundo, db):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    avisos = _de_solicitud(_items(client, hp), sid, "asignacion")
    assert len(avisos) == 1
    assert avisos[0]["titulo"] == f"Solicitud #{sid} programada"
    assert "Gabriel" in avisos[0]["mensaje"] or "recreador" in avisos[0]["mensaje"].lower()
    assert f"solicitud={sid}" in (avisos[0]["url_destino"] or "")

    from app.models.solicitud import Solicitud
    sol = db.query(Solicitud).filter(Solicitud.id == sid).first()
    antes = db.query(Notificacion).filter(
        Notificacion.user_id == mundo["p1"].id,
        Notificacion.solicitud_id == sid,
        Notificacion.tipo == "asignacion",
    ).count()
    notificar_asignacion(
        db, sol, mundo["admin"], [mundo["rec1"].id], [mundo["rec1"].id],
        estado_anterior="pendiente",
    )
    db.commit()
    despues = db.query(Notificacion).filter(
        Notificacion.user_id == mundo["p1"].id,
        Notificacion.solicitud_id == sid,
        Notificacion.tipo == "asignacion",
    ).count()
    assert despues == antes + 1


def test_promotor_recibe_cancelacion_aprobada_y_directa(client, mundo):
    hp = login(client, "promo1")
    ha = login(client, "admin")
    hr = login(client, "recre1")
    hg = login(client, "gestor1")

    sid = _programar(client, mundo, hp)
    motivo = "La empresa aplazó el evento"
    pedido = client.post(
        f"/comercial/solicitudes/{sid}/cancelar",
        json={"motivo": motivo},
        headers=hp,
    )
    assert pedido.status_code == 200, pedido.text
    aprob = client.post(f"/solicitudes/{sid}/cancelacion/aprobar", headers=ha)
    assert aprob.status_code == 200, aprob.text
    avisos = _de_solicitud(_items(client, hp), sid, "cancelacion")
    assert any("Cancelación aprobada" in i["titulo"] and motivo in i["mensaje"] for i in avisos)
    rec = _de_solicitud(_items(client, hr), sid, "cancelacion")
    assert rec
    gestor = _de_solicitud(_items(client, hg), sid, "cancelacion")
    assert gestor

    sid2 = _programar(client, mundo, hp)
    directa = client.post(
        f"/solicitudes/{sid2}/cancelacion/directa",
        json={"motivo": "Cancelación operativa de Recreación"},
        headers=ha,
    )
    assert directa.status_code == 200, directa.text
    assert directa.json()["estado"] == "cancelado"
    avisos2 = _de_solicitud(_items(client, hp), sid2, "cancelacion")
    assert any(
        i["titulo"] == f"Solicitud #{sid2} cancelada"
        and "Cancelación operativa" in i["mensaje"]
        for i in avisos2
    )
    assert _de_solicitud(_items(client, hr), sid2, "cancelacion")
    assert _de_solicitud(_items(client, hg), sid2, "cancelacion")


def test_jefes_reciben_exactamente_una_copia_y_nunca_si_son_actor(client, mundo, db):
    jefes = _jefes_mundo(db, mundo)
    hp = login(client, "promo1")
    hg = login(client, "gestor1")
    ha = login(client, "admin")
    hj = login(client, "jefe")
    hs = login(client, "superadmin")
    hjr = login(client, "jefe.recreacion")

    creada = client.post("/solicitudes/", json=SOLICITUD, headers=hp)
    sid = creada.json()["id"]
    for headers in (hj, hs, hjr):
        copias = _de_solicitud(_items(client, headers), sid)
        assert len(copias) == 1, copias

    client.post(f"/comercial/solicitudes/{sid}/confirmar", headers=hg)
    for headers in (hj, hs, hjr):
        nuevas = [i for i in _de_solicitud(_items(client, headers), sid) if i["tipo"] == "nueva_solicitud"]
        assert len(nuevas) == 2  # radicación + validación, una por evento

    asignar = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=ha,
    )
    assert asignar.status_code == 200, asignar.text
    for headers in (hj, hs, hjr):
        asig = _de_solicitud(_items(client, headers), sid, "asignacion")
        assert len(asig) == 1, asig
        assert f"solicitud={sid}" in (asig[0]["url_destino"] or "")

    # El jefe actor no se autonotifica.
    motivo = "Ajuste interno"
    cancel = client.post(
        f"/solicitudes/{sid}/cancelacion/directa",
        json={"motivo": motivo},
        headers=hjr,
    )
    assert cancel.status_code == 200, cancel.text
    propias = _de_solicitud(_items(client, hjr), sid, "cancelacion")
    assert propias == []
    for headers in (hj, hs):
        copias = _de_solicitud(_items(client, headers), sid, "cancelacion")
        assert len(copias) == 1, copias
        assert motivo in copias[0]["mensaje"]

    promo = _de_solicitud(_items(client, hp), sid, "cancelacion")
    assert any(i["titulo"] == f"Solicitud #{sid} cancelada" for i in promo)
    assert jefes["jefe_rec"].id


def test_cancelacion_solicitada_url_lleva_solicitud(client, mundo):
    hp = login(client, "promo1")
    ha = login(client, "admin")
    hg = login(client, "gestor1")
    hj = login(client, "jefe")
    sid = _programar(client, mundo, hp)
    pedido = client.post(
        f"/comercial/solicitudes/{sid}/cancelar",
        json={"motivo": "Cambio de sede"},
        headers=hp,
    )
    assert pedido.status_code == 200, pedido.text
    admin = _de_solicitud(_items(client, ha), sid, "cancelacion")
    assert admin
    assert f"solicitud={sid}" in admin[0]["url_destino"]
    assert "tipo=por_cancelar" in admin[0]["url_destino"]
    gestor = _de_solicitud(_items(client, hg), sid, "cancelacion")
    assert gestor
    assert f"solicitud={sid}" in gestor[0]["url_destino"]
    jefe = _de_solicitud(_items(client, hj), sid, "cancelacion")
    assert len(jefe) == 1
    assert f"solicitud={sid}" in jefe[0]["url_destino"]
    assert "vista=home" in jefe[0]["url_destino"]


def test_get_solicitud_respeta_permisos_al_abrir_desde_notificacion(client, mundo):
    hp = login(client, "promo1")
    hp2 = login(client, "promo2")
    hg = login(client, "gestor1")
    hg2 = login(client, "gestor2")
    ha = login(client, "admin")
    hs = login(client, "superadmin")
    hr = login(client, "recre1")
    hr2 = login(client, "recre2")
    hj = login(client, "jefe")
    sid = _programar(client, mundo, hp)

    for headers in (hp, hg, ha, hs, hr, hj):
        r = client.get(f"/solicitudes/{sid}", headers=headers)
        assert r.status_code == 200, r.text
        assert r.json()["id"] == sid

    assert client.get(f"/solicitudes/{sid}", headers=hp2).status_code == 403
    assert client.get(f"/solicitudes/{sid}", headers=hg2).status_code == 403
    assert client.get(f"/solicitudes/{sid}", headers=hr2).status_code == 403
    assert client.get("/solicitudes/999999", headers=ha).status_code == 404
