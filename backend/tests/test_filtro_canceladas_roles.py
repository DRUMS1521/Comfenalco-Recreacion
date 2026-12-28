"""Filtro estado=cancelado y conteos por_programar/canceladas, con aislamiento por rol."""
from datetime import date, datetime, time
from zoneinfo import ZoneInfo

import pytest

from app.core.jornada import dia_habil_anterior
from tests.conftest import FECHA_EVENTO, SOLICITUD, login

MOTIVO = "La empresa canceló el evento y pidió no reprogramar"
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

_SEQ = {"n": 0}


def _payload(empresa="Banco Agrario"):
    _SEQ["n"] += 1
    n = _SEQ["n"]
    hora = 7 + (n % 10)
    return dict(
        SOLICITUD,
        empresa=empresa,
        fecha_evento=FECHA_EVENTO,
        hora_inicio=f"{hora:02d}:00",
        hora_fin=f"{hora:02d}:45",
        observaciones=f"Filtro canceladas caso {n}",
    )


def _radicar(client, headers, empresa="Banco Agrario"):
    r = client.post("/solicitudes/", json=_payload(empresa), headers=headers)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _confirmar(client, sid, gestor):
    r = client.post(f"/comercial/solicitudes/{sid}/confirmar", headers=gestor)
    assert r.status_code == 200, r.text
    return sid


def _programar(client, sid, recreador_id, admin):
    r = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "programado", "recreador_ids": [recreador_id]},
        headers=admin,
    )
    assert r.status_code == 200, r.text
    return sid


def _cancelar(client, sid, solicitante, admin):
    r = client.post(
        f"/comercial/solicitudes/{sid}/cancelar",
        json={"motivo": MOTIVO},
        headers=solicitante,
    )
    assert r.status_code == 200, r.text
    aprob = client.post(f"/solicitudes/{sid}/cancelacion/aprobar", headers=admin)
    assert aprob.status_code == 200, aprob.text
    assert aprob.json()["estado"] == "cancelado"
    return sid


def _ids(items):
    return {item["id"] for item in items}


def _armar_mundo_canceladas(client, mundo):
    hp1 = login(client, "promo1")
    hp2 = login(client, "promo2")
    hg1 = login(client, "gestor1")
    hg2 = login(client, "gestor2")
    ha = login(client, "admin")

    p1_prog = _confirmar(client, _radicar(client, hp1, "Banco Agrario"), hg1)
    p2_prog = _confirmar(client, _radicar(client, hp2, "Alpina S.A."), hg2)

    p1_cancel = _programar(client, _confirmar(client, _radicar(client, hp1, "Coomeva"), hg1), mundo["rec1"].id, ha)
    _cancelar(client, p1_cancel, hp1, ha)

    p2_cancel = _programar(client, _confirmar(client, _radicar(client, hp2, "Postobón"), hg2), mundo["rec2"].id, ha)
    _cancelar(client, p2_cancel, hp2, ha)

    return {
        "p1_prog": p1_prog,
        "p2_prog": p2_prog,
        "p1_cancel": p1_cancel,
        "p2_cancel": p2_cancel,
        "hp1": hp1,
        "hp2": hp2,
        "hg1": hg1,
        "hg2": hg2,
        "ha": ha,
        "hs": login(client, "superadmin"),
        "hj": login(client, "jefe"),
        "hr1": login(client, "recre1"),
        "hr2": login(client, "recre2"),
    }


def test_secretaria_y_superadmin_filtran_canceladas(client, mundo):
    datos = _armar_mundo_canceladas(client, mundo)
    for headers in (datos["ha"], datos["hs"]):
        filtradas = client.get(
            "/solicitudes/paginadas",
            params={"estado": "cancelado", "page_size": 100, "tipo_solicitud": "todas"},
            headers=headers,
        )
        assert filtradas.status_code == 200, filtradas.text
        ids = _ids(filtradas.json()["items"])
        assert datos["p1_cancel"] in ids
        assert datos["p2_cancel"] in ids
        assert datos["p1_prog"] not in ids

        lista = client.get("/solicitudes/", params={"estado": "cancelado"}, headers=headers)
        assert lista.status_code == 200, lista.text
        assert datos["p1_cancel"] in _ids(lista.json())
        assert datos["p2_cancel"] in _ids(lista.json())

        resumen = client.get("/solicitudes/resumen", headers=headers).json()
        assert resumen["canceladas"] >= 2
        assert resumen["por_estado"].get("cancelado", 0) >= 2
        kpis = client.get("/solicitudes/kpis", headers=headers).json()
        assert kpis["canceladas"] >= 2


def test_recreador_solo_ve_canceladas_asignadas(client, mundo):
    datos = _armar_mundo_canceladas(client, mundo)

    agenda1 = client.get("/solicitudes/", headers=datos["hr1"]).json()
    assert datos["p1_cancel"] not in _ids(agenda1)

    propias = client.get("/solicitudes/", params={"estado": "cancelado"}, headers=datos["hr1"])
    assert propias.status_code == 200, propias.text
    ids1 = _ids(propias.json())
    assert datos["p1_cancel"] in ids1
    assert datos["p2_cancel"] not in ids1
    assert all(s["estado"] == "cancelado" for s in propias.json())

    ajenas = client.get("/solicitudes/", params={"estado": "cancelado"}, headers=datos["hr2"])
    ids2 = _ids(ajenas.json())
    assert datos["p2_cancel"] in ids2
    assert datos["p1_cancel"] not in ids2

    resumen1 = client.get("/solicitudes/resumen", headers=datos["hr1"]).json()
    resumen2 = client.get("/solicitudes/resumen", headers=datos["hr2"]).json()
    assert resumen1["canceladas"] >= 1
    assert resumen2["canceladas"] >= 1
    assert resumen1["canceladas"] != resumen1["canceladas"] + resumen2["canceladas"]

    detalle_ajeno = client.get(f"/solicitudes/{datos['p2_cancel']}", headers=datos["hr1"])
    assert detalle_ajeno.status_code in (403, 404)


def test_promotor_solo_ve_sus_canceladas_y_por_programar(client, mundo):
    datos = _armar_mundo_canceladas(client, mundo)

    lista = client.get("/comercial/solicitudes", params={"estado": "cancelado"}, headers=datos["hp1"])
    assert lista.status_code == 200, lista.text
    ids = _ids(lista.json())
    assert datos["p1_cancel"] in ids
    assert datos["p2_cancel"] not in ids
    assert all(s["estado"] == "cancelado" for s in lista.json())

    pendientes = client.get("/comercial/solicitudes", params={"estado": "pendiente"}, headers=datos["hp1"]).json()
    assert datos["p1_prog"] in _ids(pendientes)
    assert datos["p2_prog"] not in _ids(pendientes)

    dash = client.get("/comercial/dashboard", headers=datos["hp1"]).json()["kpis"]
    assert dash["canceladas"] >= 1
    assert dash["por_programar"] >= 1

    dash2 = client.get("/comercial/dashboard", headers=datos["hp2"]).json()["kpis"]
    lista2 = client.get("/comercial/solicitudes", params={"estado": "cancelado"}, headers=datos["hp2"]).json()
    assert datos["p2_cancel"] in _ids(lista2)
    assert datos["p1_cancel"] not in _ids(lista2)
    assert dash2["canceladas"] >= 1


def test_gestores_aislados_en_canceladas_y_por_programar(client, mundo):
    datos = _armar_mundo_canceladas(client, mundo)

    for headers, propia_c, ajena_c, propia_p, ajena_p in (
        (datos["hg1"], datos["p1_cancel"], datos["p2_cancel"], datos["p1_prog"], datos["p2_prog"]),
        (datos["hg2"], datos["p2_cancel"], datos["p1_cancel"], datos["p2_prog"], datos["p1_prog"]),
    ):
        canceladas = client.get("/comercial/solicitudes", params={"estado": "cancelado"}, headers=headers)
        assert canceladas.status_code == 200, canceladas.text
        ids_c = _ids(canceladas.json())
        assert propia_c in ids_c
        assert ajena_c not in ids_c

        pendientes = client.get("/comercial/solicitudes", params={"estado": "pendiente"}, headers=headers).json()
        ids_p = _ids(pendientes)
        assert propia_p in ids_p
        assert ajena_p not in ids_p

        dash = client.get("/comercial/dashboard", params={"estado": "cancelado"}, headers=headers).json()["kpis"]
        assert dash["canceladas"] >= 1
        assert dash["por_programar"] >= 1

        cola = client.get("/comercial/cola", params={"estado": "cancelado"}, headers=headers)
        assert cola.status_code == 200, cola.text
        body = cola.json()
        assert propia_c in _ids(body["canceladas"])
        assert ajena_c not in _ids(body["canceladas"])
        assert propia_p in _ids(body["por_programar"])
        assert ajena_p not in _ids(body["por_programar"])
        assert body["conteos"]["canceladas"] >= 1
        assert body["conteos"]["por_programar"] >= 1


def test_jefe_mercadeo_ve_canceladas_del_area_comercial(client, mundo):
    datos = _armar_mundo_canceladas(client, mundo)
    lista = client.get("/comercial/solicitudes", params={"estado": "cancelado"}, headers=datos["hj"])
    assert lista.status_code == 200, lista.text
    ids = _ids(lista.json())
    assert datos["p1_cancel"] in ids
    assert datos["p2_cancel"] in ids

    pendientes = client.get("/comercial/solicitudes", params={"estado": "pendiente"}, headers=datos["hj"]).json()
    assert datos["p1_prog"] in _ids(pendientes)
    assert datos["p2_prog"] in _ids(pendientes)

    dash = client.get("/comercial/dashboard", headers=datos["hj"]).json()["kpis"]
    assert dash["canceladas"] >= 2
    assert dash["por_programar"] >= 2


def test_promotor_no_puede_espiar_cola_ni_canceladas_ajenas(client, mundo):
    datos = _armar_mundo_canceladas(client, mundo)
    cola = client.get("/comercial/cola", headers=datos["hp1"])
    assert cola.status_code == 403
    detalle = client.get(f"/solicitudes/{datos['p2_cancel']}", headers=datos["hp1"])
    assert detalle.status_code in (403, 404)
