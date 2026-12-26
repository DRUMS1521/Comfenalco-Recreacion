"""Flujo de solicitud y aprobación de cancelación de actividades."""
from sqlalchemy import inspect

from app.core.estados import (
    ESTADO_CANCELACION_POR_APROBAR,
    ESTADO_CANCELADO,
    ESTADO_PENDIENTE,
    ESTADO_POR_CORREGIR,
    ESTADO_PROGRAMADO,
    ESTADO_VALIDACION,
)
from app.core.migrations import aplicar_migraciones
from app.models.solicitud import Solicitud, SolicitudHistorial
from tests.conftest import FECHA_EVENTO, FECHA_REPROG, SOLICITUD, login

MOTIVO = "La empresa canceló el evento por fuerza mayor"
MOTIVO_RECHAZO = "La actividad sigue confirmada con la empresa"


_SEQ = {"n": 0}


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
