"""Flujo de solicitud y aprobación de cancelación de actividades."""
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import inspect

from app.core.estados import (
    ESTADO_CANCELACION_POR_APROBAR,
    ESTADO_CANCELADO,
    ESTADO_PENDIENTE,
    ESTADO_POR_CORREGIR,
    ESTADO_PROGRAMADO,
    ESTADO_VALIDACION,
)
from app.core.jornada import dia_habil_anterior, evaluar_ventana_cancelacion
from app.core.migrations import aplicar_migraciones
from app.models.solicitud import Solicitud, SolicitudHistorial
from tests.conftest import FECHA_EVENTO, FECHA_REPROG, SOLICITUD, login

MOTIVO = "La empresa canceló el evento por fuerza mayor"
MOTIVO_RECHAZO = "La actividad sigue confirmada con la empresa"
BOGOTA = ZoneInfo("America/Bogota")


_SEQ = {"n": 0}


def _bogota(y, m, d, hh, mm=0):
    return datetime(y, m, d, hh, mm, tzinfo=BOGOTA)


def _fijar_ahora(monkeypatch, fijo):
    def _ahora(ahora=None):
        if ahora is None:
            return fijo
        if ahora.tzinfo is None:
            return ahora.replace(tzinfo=BOGOTA)
        return ahora.astimezone(BOGOTA)

    monkeypatch.setattr("app.core.jornada.ahora_bogota", _ahora)
    return fijo


@pytest.fixture(autouse=True)
def ventana_cancelacion_abierta(monkeypatch):
    """Las cancelaciones de programado exigen jornada; el resto de tests corre en ventana abierta."""
    fecha = date.fromisoformat(FECHA_EVENTO)
    dia = dia_habil_anterior(fecha, 5)
    fijo = datetime.combine(dia, time(10, 0), tzinfo=BOGOTA)
    return _fijar_ahora(monkeypatch, fijo)


def _radicar(client, headers, fecha=FECHA_EVENTO):
    _SEQ["n"] += 1
    payload = dict(
        SOLICITUD,
        fecha_evento=fecha,
        observaciones=f"Cancelacion caso {_SEQ['n']}",
        hora_inicio=f"{8 + (_SEQ['n'] % 8):02d}:00",
        hora_fin=f"{9 + (_SEQ['n'] % 8):02d}:00",
    )
    r = client.post("/solicitudes/", json=payload, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _pendiente(client, headers_promo):
    sid = _radicar(client, headers_promo)
    hg = login(client, "gestor1")
    conf = client.post(f"/comercial/solicitudes/{sid}/confirmar", headers=hg)
    assert conf.status_code == 200, conf.text
    return sid


def _programar(client, mundo, headers_promo, fecha=FECHA_EVENTO):
    sid = _pendiente(client, headers_promo)
    ha = login(client, "admin")
    r = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=ha,
    )
    assert r.status_code == 200, r.text
    return sid


def _por_corregir(client, headers_promo):
    sid = _pendiente(client, headers_promo)
    ha = login(client, "admin")
    r = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "por corregir", "motivo": "Falta el contacto de portería"},
        headers=ha,
    )
    assert r.status_code == 200, r.text
    return sid


def test_migracion_columnas_cancelacion_idempotente(engine):
    primero = aplicar_migraciones(engine)
    segundo = aplicar_migraciones(engine)
    assert primero["errores"] == []
    assert segundo["errores"] == []
    cols = {c["name"] for c in inspect(engine).get_columns("solicitudes")}
    for col in (
        "estado_previo_cancelacion",
        "motivo_cancelacion",
        "cancelacion_solicitada_por_id",
        "fecha_solicitud_cancelacion",
        "motivo_rechazo_cancelacion",
    ):
        assert col in cols


def test_promotor_solicita_cancelacion_programada(client, mundo, db):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    r = client.post(
        f"/comercial/solicitudes/{sid}/cancelar",
        json={"motivo": MOTIVO},
        headers=hp,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["estado"] == ESTADO_CANCELACION_POR_APROBAR
    assert data["estado_previo_cancelacion"] == ESTADO_PROGRAMADO
    assert data["motivo_cancelacion"] == MOTIVO
    assert data["cancelacion_solicitada_por_id"] == mundo["p1"].id
    assert data["fecha_solicitud_cancelacion"]
    assert data["recreador_id"] == mundo["rec1"].id

    historial = db.query(SolicitudHistorial).filter(
        SolicitudHistorial.solicitud_id == sid,
        SolicitudHistorial.accion == "cancelacion_solicitada",
    ).all()
    assert historial
    assert historial[-1].estado_anterior == ESTADO_PROGRAMADO
    assert historial[-1].estado_nuevo == ESTADO_CANCELACION_POR_APROBAR
    assert MOTIVO in (historial[-1].motivo or "")

    ha = login(client, "admin")
    avisos_admin = client.get("/notificaciones", headers=ha).json()["items"]
    assert any(i["solicitud_id"] == sid and i["tipo"] == "cancelacion" for i in avisos_admin)

    hg = login(client, "gestor1")
    avisos_gestor = client.get("/notificaciones", headers=hg).json()["items"]
    assert any(
        i["solicitud_id"] == sid and i["tipo"] == "cancelacion" and "promotor" in (i["titulo"] + i["mensaje"]).lower()
        for i in avisos_gestor
    )

    hr = login(client, "recre1")
    agenda = client.get("/solicitudes/", headers=hr).json()
    assert any(s["id"] == sid and s["estado"] == ESTADO_CANCELACION_POR_APROBAR for s in agenda)


def test_gestor_solicita_cancelacion_pendiente(client, mundo):
    hp = login(client, "promo1")
    sid = _pendiente(client, hp)
    hg = login(client, "gestor1")
    r = client.post(
        f"/comercial/solicitudes/{sid}/cancelar",
        json={"motivo": MOTIVO},
        headers=hg,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["estado"] == ESTADO_CANCELACION_POR_APROBAR
    assert data["estado_previo_cancelacion"] == ESTADO_PENDIENTE
    assert data["cancelacion_solicitada_por_id"] == mundo["g1"].id

    ha = login(client, "admin")
    avisos_gestor = client.get("/notificaciones", headers=hg).json()["items"]
    assert all(
        not (i["solicitud_id"] == sid and "promotor" in (i.get("titulo") or "").lower())
        for i in avisos_gestor
    )
    bandeja = client.get("/solicitudes/cancelaciones", headers=ha).json()
    assert any(s["id"] == sid for s in bandeja)


def test_roles_no_autorizados_y_estados_no_cancelables(client, mundo):
    hp = login(client, "promo1")
    hp2 = login(client, "promo2")
    hg2 = login(client, "gestor2")
    hr = login(client, "recre1")
    ha = login(client, "admin")
    hj = login(client, "jefe")

    sid_val = _radicar(client, hp)
    r = client.post(f"/comercial/solicitudes/{sid_val}/cancelar", json={"motivo": MOTIVO}, headers=hp)
    assert r.status_code == 400

    sid = _programar(client, mundo, hp)
    for headers in (hp2, hg2, hr, ha, hj):
        denied = client.post(
            f"/comercial/solicitudes/{sid}/cancelar",
            json={"motivo": MOTIVO},
            headers=headers,
        )
        assert denied.status_code == 403, denied.text

    vacio = client.post(
        f"/comercial/solicitudes/{sid}/cancelar",
        json={"motivo": "   "},
        headers=hp,
    )
    assert vacio.status_code == 422

    cancel_ok = client.post(
        f"/comercial/solicitudes/{sid}/cancelar",
        json={"motivo": MOTIVO},
        headers=hp,
    )
    assert cancel_ok.status_code == 200, cancel_ok.text
    otra = client.post(
        f"/comercial/solicitudes/{sid}/cancelar",
        json={"motivo": MOTIVO},
        headers=hp,
    )
    assert otra.status_code == 400

    promo_aprueba = client.post(f"/solicitudes/{sid}/cancelacion/aprobar", headers=hp)
    assert promo_aprueba.status_code == 403


def test_no_cancela_finalizado_eliminado_ni_reprogramacion(client, mundo, db):
    hp = login(client, "promo1")
    ha = login(client, "admin")
    sid = _programar(client, mundo, hp)

    sol = db.query(Solicitud).filter(Solicitud.id == sid).first()
    sol.estado = "finalizado"
    db.commit()
    r = client.post(f"/comercial/solicitudes/{sid}/cancelar", json={"motivo": MOTIVO}, headers=hp)
    assert r.status_code == 400

    sid2 = _programar(client, mundo, hp, fecha=FECHA_REPROG)
    sol2 = db.query(Solicitud).filter(Solicitud.id == sid2).first()
    sol2.estado = "eliminado"
    db.commit()
    r2 = client.post(f"/comercial/solicitudes/{sid2}/cancelar", json={"motivo": MOTIVO}, headers=hp)
    assert r2.status_code == 400

    sid3 = _programar(client, mundo, hp)
    sol3 = db.query(Solicitud).filter(Solicitud.id == sid3).first()
    sol3.estado = "en reprogramacion comercial"
    db.commit()
    r3 = client.post(f"/comercial/solicitudes/{sid3}/cancelar", json={"motivo": MOTIVO}, headers=hp)
    assert r3.status_code == 400

    sid4 = _programar(client, mundo, hp)
    sol4 = db.query(Solicitud).filter(Solicitud.id == sid4).first()
    sol4.estado = "reprogramacion por aprobar"
    db.commit()
    r4 = client.post(f"/comercial/solicitudes/{sid4}/cancelar", json={"motivo": MOTIVO}, headers=hp)
    assert r4.status_code == 400

    sid5 = _radicar(client, hp)
    r5 = client.post(f"/comercial/solicitudes/{sid5}/cancelar", json={"motivo": MOTIVO}, headers=hp)
    assert r5.status_code == 400
    detalle = client.get(f"/solicitudes/{sid5}", headers=hp).json()
    assert detalle["estado"] == ESTADO_VALIDACION


def test_aprobar_cancela_libera_agenda_y_notifica(client, mundo, db):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    hr = login(client, "recre1")
    agenda_antes = client.get("/solicitudes/", headers=hr).json()
    assert any(s["id"] == sid for s in agenda_antes)

    otra = dict(SOLICITUD, fecha_evento=FECHA_EVENTO, hora_inicio="19:00", hora_fin="20:00")
    sid_otra = client.post("/solicitudes/", json=otra, headers=hp).json()["id"]
    hg = login(client, "gestor1")
    client.post(f"/comercial/solicitudes/{sid_otra}/confirmar", headers=hg)
    ha = login(client, "admin")
    horas_antes = client.get(
        f"/solicitudes/{sid_otra}/validacion",
        params={"recreador_ids": str(mundo["rec1"].id)},
        headers=ha,
    )
    assert horas_antes.status_code == 200, horas_antes.text
    horas_semana_antes = horas_antes.json()["recreadores"][0]["horas_semana"]
    assert horas_semana_antes > 0

    client.post(f"/comercial/solicitudes/{sid}/cancelar", json={"motivo": MOTIVO}, headers=hp)
    horas_pendiente = client.get(
        f"/solicitudes/{sid_otra}/validacion",
        params={"recreador_ids": str(mundo["rec1"].id)},
        headers=ha,
    ).json()["recreadores"][0]["horas_semana"]
    assert horas_pendiente == horas_semana_antes

    r = client.post(f"/solicitudes/{sid}/cancelacion/aprobar", headers=ha)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["estado"] == ESTADO_CANCELADO
    assert data["recreador_id"] == mundo["rec1"].id
    assert data["fecha_evento"] == FECHA_EVENTO

    agenda = client.get("/solicitudes/", headers=hr).json()
    assert all(s["id"] != sid for s in agenda)

    horas_despues = client.get(
        f"/solicitudes/{sid_otra}/validacion",
        params={"recreador_ids": str(mundo["rec1"].id)},
        headers=ha,
    ).json()["recreadores"][0]["horas_semana"]
    assert horas_despues == 0

    historial = db.query(SolicitudHistorial).filter(
        SolicitudHistorial.solicitud_id == sid,
        SolicitudHistorial.accion == "cancelacion_aprobada_recreacion",
    ).all()
    assert historial
    assert historial[-1].estado_nuevo == ESTADO_CANCELADO

    avisos_promo = client.get("/notificaciones", headers=hp).json()["items"]
    assert any(i["solicitud_id"] == sid and i["tipo"] == "cancelacion" for i in avisos_promo)
    avisos_rec = client.get("/notificaciones", headers=hr).json()["items"]
    assert any(
        i["solicitud_id"] == sid and i["tipo"] == "cancelacion" and "libre" in (i["mensaje"] or "").lower()
        for i in avisos_rec
    )
    avisos_gestor = client.get("/notificaciones", headers=hg).json()["items"]
    assert any(i["solicitud_id"] == sid and i["tipo"] == "cancelacion" for i in avisos_gestor)

    resumen = client.get("/solicitudes/resumen", headers=ha).json()
    assert resumen["por_estado"].get("cancelado", 0) >= 1
    assert resumen.get("canceladas", 0) >= 1

    filtradas = client.get(
        "/solicitudes/paginadas",
        params={"estado": "cancelado", "page_size": 100, "tipo_solicitud": "todas"},
        headers=ha,
    ).json()
    assert any(s["id"] == sid for s in filtradas["items"])

    stats = client.get("/stats/admin", headers=ha)
    assert stats.status_code == 200, stats.text
    por_estado = stats.json().get("por_estado") or {}
    assert por_estado.get("cancelado", 0) >= 1


def test_rechazo_exige_motivo_y_restaura_estado_exacto(client, mundo, db):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    ha = login(client, "admin")
    detalle_antes = client.get(f"/solicitudes/{sid}", headers=ha).json()
    recreadores_antes = [r["id"] for r in detalle_antes["recreadores_asignados"]]
    fecha_antes = detalle_antes["fecha_evento"]
    inicio_antes = detalle_antes["hora_inicio"]
    fin_antes = detalle_antes["hora_fin"]

    client.post(f"/comercial/solicitudes/{sid}/cancelar", json={"motivo": MOTIVO}, headers=hp)

    sin_motivo = client.post(
        f"/solicitudes/{sid}/cancelacion/rechazar",
        json={"motivo": "  "},
        headers=ha,
    )
    assert sin_motivo.status_code == 422

    r = client.post(
        f"/solicitudes/{sid}/cancelacion/rechazar",
        json={"motivo": MOTIVO_RECHAZO},
        headers=ha,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["estado"] == ESTADO_PROGRAMADO
    assert data["fecha_evento"] == fecha_antes
    assert data["hora_inicio"] == inicio_antes
    assert data["hora_fin"] == fin_antes
    assert [x["id"] for x in data["recreadores_asignados"]] == recreadores_antes
    assert data["motivo_rechazo_cancelacion"] == MOTIVO_RECHAZO

    hr = login(client, "recre1")
    agenda = client.get("/solicitudes/", headers=hr).json()
    assert any(s["id"] == sid and s["estado"] == ESTADO_PROGRAMADO for s in agenda)

    historial = db.query(SolicitudHistorial).filter(
        SolicitudHistorial.solicitud_id == sid,
        SolicitudHistorial.accion == "cancelacion_rechazada_recreacion",
    ).all()
    assert historial
    assert historial[-1].estado_nuevo == ESTADO_PROGRAMADO
    assert MOTIVO_RECHAZO in (historial[-1].motivo or "")

    avisos_promo = client.get("/notificaciones", headers=hp).json()["items"]
    assert any(
        i["solicitud_id"] == sid and "rechaz" in (i["titulo"] + i["mensaje"]).lower()
        for i in avisos_promo
    )


def test_rechazo_restaura_por_corregir_y_devuelta(client, mundo):
    hp = login(client, "promo1")
    sid = _por_corregir(client, hp)
    hg = login(client, "gestor1")
    pedido = client.post(
        f"/comercial/solicitudes/{sid}/cancelar",
        json={"motivo": MOTIVO},
        headers=hg,
    )
    assert pedido.status_code == 200, pedido.text
    previo = pedido.json()["estado_previo_cancelacion"]
    assert previo in {ESTADO_POR_CORREGIR, "devuelta por recreacion"}

    ha = login(client, "admin")
    r = client.post(
        f"/solicitudes/{sid}/cancelacion/rechazar",
        json={"motivo": MOTIVO_RECHAZO},
        headers=ha,
    )
    assert r.status_code == 200, r.text
    assert r.json()["estado"] == previo


def test_patch_estado_no_puede_saltar_el_circuito(client, mundo):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    ha = login(client, "admin")
    directo = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "cancelado"},
        headers=ha,
    )
    assert directo.status_code in (400, 422)

    client.post(f"/comercial/solicitudes/{sid}/cancelar", json={"motivo": MOTIVO}, headers=hp)
    bloqueado = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=ha,
    )
    assert bloqueado.status_code == 400


def _detalle_cancelacion(respuesta):
    return (respuesta.json().get("detail") or "").lower()


def _dia_semana_antes(fecha_evento, weekday):
    cursor = fecha_evento - timedelta(days=1)
    while cursor.weekday() != weekday:
        cursor -= timedelta(days=1)
    return cursor


def test_ventana_cancelacion_usa_mensaje_propio():
    abierta = evaluar_ventana_cancelacion("2026-12-22", _bogota(2026, 12, 18, 10, 0))
    assert abierta["permitido"] is True
    assert "cancelación" in abierta["mensaje"].lower()

    noche = evaluar_ventana_cancelacion("2026-12-22", _bogota(2026, 12, 18, 21, 0))
    assert noche["permitido"] is False
    assert "cancelación de una actividad programada" in noche["regla"].lower()
    assert noche["detalle"] == "fuera de jornada"

    vencida = evaluar_ventana_cancelacion("2026-12-22", _bogota(2026, 12, 22, 9, 0))
    assert vencida["permitido"] is False
    assert vencida["detalle"] == "ya venció el plazo límite el 21/12/2026 a las 5:00 p. m."


def test_cancelar_programado_dentro_de_jornada_con_anticipacion(client, mundo, monkeypatch):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    fecha = date.fromisoformat(FECHA_EVENTO)
    _fijar_ahora(monkeypatch, datetime.combine(dia_habil_anterior(fecha, 2), time(9, 30), tzinfo=BOGOTA))
    r = client.post(
        f"/comercial/solicitudes/{sid}/cancelar",
        json={"motivo": MOTIVO},
        headers=hp,
    )
    assert r.status_code == 200, r.text
    assert r.json()["estado"] == ESTADO_CANCELACION_POR_APROBAR
    assert r.json()["estado_previo_cancelacion"] == ESTADO_PROGRAMADO


def test_gestor_cancelar_programado_dentro_de_jornada(client, mundo, monkeypatch):
    hp = login(client, "promo1")
    hg = login(client, "gestor1")
    sid = _programar(client, mundo, hp)
    fecha = date.fromisoformat(FECHA_EVENTO)
    _fijar_ahora(monkeypatch, datetime.combine(dia_habil_anterior(fecha, 2), time(15, 0), tzinfo=BOGOTA))
    r = client.post(
        f"/comercial/solicitudes/{sid}/cancelar",
        json={"motivo": MOTIVO},
        headers=hg,
    )
    assert r.status_code == 200, r.text
    assert r.json()["cancelacion_solicitada_por_id"] == mundo["g1"].id


@pytest.mark.parametrize("caso", ["noche", "mediodia", "sabado", "domingo"])
def test_cancelar_programado_fuera_de_horario_laboral(client, mundo, db, monkeypatch, caso):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    fecha = date.fromisoformat(FECHA_EVENTO)
    habil = dia_habil_anterior(fecha, 2)
    if caso == "noche":
        cuando = datetime.combine(habil, time(21, 0), tzinfo=BOGOTA)
    elif caso == "mediodia":
        cuando = datetime.combine(habil, time(12, 30), tzinfo=BOGOTA)
    elif caso == "sabado":
        cuando = datetime.combine(_dia_semana_antes(fecha, 5), time(10, 0), tzinfo=BOGOTA)
    else:
        cuando = datetime.combine(_dia_semana_antes(fecha, 6), time(10, 0), tzinfo=BOGOTA)
    _fijar_ahora(monkeypatch, cuando)
    r = client.post(
        f"/comercial/solicitudes/{sid}/cancelar",
        json={"motivo": MOTIVO},
        headers=hp,
    )
    assert r.status_code == 400, f"{caso}: {r.text}"
    detalle = _detalle_cancelacion(r)
    assert "cancelación de una actividad programada" in detalle
    assert "fuera de jornada" in detalle
    sol = db.query(Solicitud).filter(Solicitud.id == sid).first()
    assert sol.estado == ESTADO_PROGRAMADO


def test_cancelar_programado_mismo_dia_o_despues_del_cierre(client, mundo, db, monkeypatch):
    hp = login(client, "promo1")
    sid_hoy = _programar(client, mundo, hp)
    sid_tarde = _programar(client, mundo, hp)
    fecha = date.fromisoformat(FECHA_EVENTO)
    limite = dia_habil_anterior(fecha, 1)
    limite_txt = limite.strftime("%d/%m/%Y")

    _fijar_ahora(monkeypatch, datetime.combine(fecha, time(9, 0), tzinfo=BOGOTA))
    mismo_dia = client.post(
        f"/comercial/solicitudes/{sid_hoy}/cancelar",
        json={"motivo": MOTIVO},
        headers=hp,
    )
    assert mismo_dia.status_code == 400, mismo_dia.text
    detalle_hoy = _detalle_cancelacion(mismo_dia)
    assert "cancelación de una actividad programada" in detalle_hoy
    assert f"ya venció el plazo límite el {limite_txt} a las 5:00 p. m." in detalle_hoy

    _fijar_ahora(monkeypatch, datetime.combine(limite, time(17, 1), tzinfo=BOGOTA))
    despues_cierre = client.post(
        f"/comercial/solicitudes/{sid_tarde}/cancelar",
        json={"motivo": MOTIVO},
        headers=hp,
    )
    assert despues_cierre.status_code == 400, despues_cierre.text
    detalle_tarde = _detalle_cancelacion(despues_cierre)
    assert "fuera de jornada" in detalle_tarde
    assert f"ya venció el plazo límite el {limite_txt} a las 5:00 p. m." in detalle_tarde

    for sid in (sid_hoy, sid_tarde):
        sol = db.query(Solicitud).filter(Solicitud.id == sid).first()
        assert sol.estado == ESTADO_PROGRAMADO


def test_cancelar_pendiente_fuera_de_ventana_sigue_permitido(client, mundo, monkeypatch):
    hp = login(client, "promo1")
    sid = _pendiente(client, hp)
    fecha = date.fromisoformat(FECHA_EVENTO)
    _fijar_ahora(monkeypatch, datetime.combine(_dia_semana_antes(fecha, 5), time(21, 0), tzinfo=BOGOTA))
    r = client.post(
        f"/comercial/solicitudes/{sid}/cancelar",
        json={"motivo": MOTIVO},
        headers=hp,
    )
    assert r.status_code == 200, r.text
    assert r.json()["estado"] == ESTADO_CANCELACION_POR_APROBAR
    assert r.json()["estado_previo_cancelacion"] == ESTADO_PENDIENTE


def test_endpoint_ventana_acepta_accion_cancelar(client, mundo):
    hp = login(client, "promo1")
    r = client.get(
        "/comercial/reprogramacion/ventana",
        params={"fecha_evento": FECHA_EVENTO, "accion": "cancelar"},
        headers=hp,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["accion"] == "cancelar"
    assert "cancelación de una actividad programada" in data["regla"].lower()
