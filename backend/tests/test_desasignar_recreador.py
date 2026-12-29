"""Desasignar recreadores de un evento programado y alerta urgente."""
from sqlalchemy import inspect

from app.core.migrations import aplicar_migraciones
from app.models.notificacion import Notificacion
from app.models.solicitud import Solicitud, SolicitudHistorial
from tests.conftest import FECHA_EVENTO, SOLICITUD, login


def _crear(client, headers, **overrides):
    payload = dict(SOLICITUD)
    payload.update(overrides)
    r = client.post("/solicitudes/", json=payload, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def _programar(client, headers, sid, recreador_ids):
    r = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "programado", "recreador_ids": recreador_ids},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    return r.json()


def _desasignar(client, headers, sid, recreador_id, motivo="Incapacidad", detalle=None):
    body = {"recreador_id": recreador_id, "motivo": motivo}
    if detalle is not None:
        body["detalle_motivo"] = detalle
    return client.post(
        f"/solicitudes/{sid}/desasignar-recreador",
        json=body,
        headers=headers,
    )


def _notifs(db, user_id, solicitud_id):
    return (
        db.query(Notificacion)
        .filter(
            Notificacion.user_id == user_id,
            Notificacion.solicitud_id == solicitud_id,
        )
        .all()
    )


def test_migracion_alerta_sin_recreador_idempotente(engine):
    primero = aplicar_migraciones(engine)
    segundo = aplicar_migraciones(engine)
    assert primero["errores"] == []
    assert segundo["errores"] == []
    cols = {c["name"] for c in inspect(engine).get_columns("solicitudes")}
    assert "alerta_sin_recreador" in cols
    assert "alerta_sin_recreador_motivo" in cols
    assert "alerta_sin_recreador_en" in cols
    assert "solicitudes.alerta_sin_recreador" not in segundo["aplicadas"]


def test_desasignar_uno_de_varios_sigue_programado_y_libera_horario(client, mundo, db):
    ha = login(client, "admin")
    hs = login(client, "superadmin")
    hp = login(client, "promo1")
    sol = _crear(client, ha, cantidad_recreadores=2, hora_inicio="09:00", hora_fin="11:00")
    _programar(client, ha, sol["id"], [mundo["rec1"].id, mundo["rec2"].id])

    r = _desasignar(client, ha, sol["id"], mundo["rec1"].id, motivo="Permiso")
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["estado"] == "programado"
    assert data["alerta_sin_recreador"] is False
    ids = {item["id"] for item in data["recreadores_asignados"]}
    assert ids == {mundo["rec2"].id}
    assert data["recreador_id"] == mundo["rec2"].id
    assert data["recreadores_faltantes"] == 1

    otra = _crear(
        client, ha,
        empresa="Alpina S.A.",
        cantidad_recreadores=1,
        hora_inicio="09:00",
        hora_fin="11:00",
        fecha_evento=FECHA_EVENTO,
    )
    libre = client.patch(
        f"/solicitudes/{otra['id']}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=ha,
    )
    assert libre.status_code == 200, libre.text

    rec_notifs = _notifs(db, mundo["rec1"].id, sol["id"])
    assert any(n.tipo == "desasignacion" for n in rec_notifs)
    jefe_notifs = _notifs(db, mundo["superadmin"].id, sol["id"])
    assert any(n.tipo == "desasignacion" for n in jefe_notifs)
    promo_notifs = _notifs(db, mundo["p1"].id, sol["id"])
    assert not any(n.tipo == "desasignacion" for n in promo_notifs)
    # El listado del promotor tampoco debe recibir la alerta.
    propias = client.get("/solicitudes/", headers=hp).json()
    assert all(item["id"] != sol["id"] or item.get("user_id") == mundo["p1"].id for item in propias)

    hist = (
        db.query(SolicitudHistorial)
        .filter(
            SolicitudHistorial.solicitud_id == sol["id"],
            SolicitudHistorial.accion == "recreador_desasignado",
        )
        .all()
    )
    assert hist
    assert "Permiso" in (hist[-1].motivo or "")
    assert "Gabriel" in (hist[-1].resumen or "")

    # Super Admin también puede desasignar.
    otra_prog = _crear(client, ha, cantidad_recreadores=2, hora_inicio="14:00", hora_fin="16:00")
    _programar(client, ha, otra_prog["id"], [mundo["rec1"].id, mundo["rec2"].id])
    r_super = _desasignar(client, hs, otra_prog["id"], mundo["rec2"].id, motivo="Incapacidad")
    assert r_super.status_code == 200, r_super.text
    # Secretaria recibe aviso cuando otro admin hizo el cambio.
    sec_notifs = _notifs(db, mundo["admin"].id, otra_prog["id"])
    assert any(n.tipo == "desasignacion" for n in sec_notifs)


def test_desasignar_ultimo_pasa_a_pendiente_con_alerta(client, mundo, db):
    ha = login(client, "admin")
    hp = login(client, "promo1")
    sol = _crear(client, ha, cantidad_recreadores=1, hora_inicio="08:00", hora_fin="10:00")
    _programar(client, ha, sol["id"], [mundo["rec1"].id])

    r = _desasignar(
        client, ha, sol["id"], mundo["rec1"].id,
        motivo="Otro", detalle="Cruce con cita médica",
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["estado"] == "pendiente"
    assert data["alerta_sin_recreador"] is True
    assert "Cruce con cita médica" in (data["alerta_sin_recreador_motivo"] or "")
    assert data["alerta_sin_recreador_en"]
    assert data["recreadores_asignados"] == []
    assert data["recreador_id"] is None

    otra = _crear(
        client, ha,
        empresa="Alpina S.A.",
        cantidad_recreadores=1,
        hora_inicio="08:00",
        hora_fin="10:00",
        fecha_evento=FECHA_EVENTO,
    )
    libre = client.patch(
        f"/solicitudes/{otra['id']}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=ha,
    )
    assert libre.status_code == 200, libre.text

    rec_notifs = _notifs(db, mundo["rec1"].id, sol["id"])
    assert any("desasign" in (n.titulo + n.mensaje).lower() for n in rec_notifs)
    jefe_notifs = _notifs(db, mundo["superadmin"].id, sol["id"])
    assert any("urgente" in (n.titulo + n.mensaje).lower() or "sin recreador" in (n.titulo + n.mensaje).lower() for n in jefe_notifs)
    promo_notifs = _notifs(db, mundo["p1"].id, sol["id"])
    assert not any(n.tipo == "desasignacion" for n in promo_notifs)
    promo_inbox = client.get("/notificaciones", headers=hp).json()
    assert not any(
        i.get("solicitud_id") == sol["id"] and i.get("tipo") == "desasignacion"
        for i in promo_inbox.get("items", [])
    )

    db.expire_all()
    fila = db.query(Solicitud).filter(Solicitud.id == sol["id"]).first()
    assert bool(fila.alerta_sin_recreador) is True
    hist = (
        db.query(SolicitudHistorial)
        .filter(
            SolicitudHistorial.solicitud_id == sol["id"],
            SolicitudHistorial.accion == "recreador_desasignado",
        )
        .first()
    )
    assert hist is not None
    assert hist.estado_nuevo == "pendiente"
    assert "alerta urgente" in (hist.resumen or "").lower()


def test_reasignar_limpia_alerta_sin_recreador(client, mundo, db):
    ha = login(client, "admin")
    sol = _crear(client, ha, cantidad_recreadores=1, hora_inicio="15:00", hora_fin="16:00")
    _programar(client, ha, sol["id"], [mundo["rec1"].id])
    baja = _desasignar(client, ha, sol["id"], mundo["rec1"].id, motivo="Incapacidad")
    assert baja.status_code == 200, baja.text
    assert baja.json()["alerta_sin_recreador"] is True

    otra = _programar(client, ha, sol["id"], [mundo["rec2"].id])
    assert otra["estado"] == "programado"
    assert otra["alerta_sin_recreador"] is False
    assert otra["alerta_sin_recreador_motivo"] is None
    assert otra["alerta_sin_recreador_en"] is None
    db.expire_all()
    fila = db.query(Solicitud).filter(Solicitud.id == sol["id"]).first()
    assert not fila.alerta_sin_recreador
    assert fila.alerta_sin_recreador_motivo is None
    assert fila.alerta_sin_recreador_en is None


def test_permisos_y_motivo_obligatorio(client, mundo):
    ha = login(client, "admin")
    hp = login(client, "promo1")
    hr = login(client, "recre1")
    sol = _crear(client, ha, cantidad_recreadores=1)
    _programar(client, ha, sol["id"], [mundo["rec1"].id])

    promo = _desasignar(client, hp, sol["id"], mundo["rec1"].id, motivo="Permiso")
    assert promo.status_code == 403, promo.text
    recre = _desasignar(client, hr, sol["id"], mundo["rec1"].id, motivo="Permiso")
    assert recre.status_code == 403, recre.text

    vacio = client.post(
        f"/solicitudes/{sol['id']}/desasignar-recreador",
        json={"recreador_id": mundo["rec1"].id, "motivo": "   "},
        headers=ha,
    )
    assert vacio.status_code in (400, 422), vacio.text

    sin_motivo = client.post(
        f"/solicitudes/{sol['id']}/desasignar-recreador",
        json={"recreador_id": mundo["rec1"].id},
        headers=ha,
    )
    assert sin_motivo.status_code in (400, 422), sin_motivo.text

    otro_sin_detalle = _desasignar(client, ha, sol["id"], mundo["rec1"].id, motivo="Otro")
    assert otro_sin_detalle.status_code in (400, 422), otro_sin_detalle.text


def test_promotor_no_ve_alerta_ni_motivo_interno(client, mundo):
    hp = login(client, "promo1")
    hg = login(client, "gestor1")
    ha = login(client, "admin")
    hs = login(client, "superadmin")
    creada = client.post("/solicitudes/", json=dict(SOLICITUD, cantidad_recreadores=1), headers=hp)
    assert creada.status_code == 201, creada.text
    sid = creada.json()["id"]
    conf = client.post(f"/comercial/solicitudes/{sid}/confirmar", headers=hg)
    assert conf.status_code == 200, conf.text
    _programar(client, ha, sid, [mundo["rec1"].id])
    baja = _desasignar(client, ha, sid, mundo["rec1"].id, motivo="Incapacidad")
    assert baja.status_code == 200, baja.text
    assert baja.json()["alerta_sin_recreador"] is True
    assert baja.json()["alerta_sin_recreador_motivo"] == "Incapacidad"

    detalle_promo = client.get(f"/solicitudes/{sid}", headers=hp)
    assert detalle_promo.status_code == 200, detalle_promo.text
    cuerpo = detalle_promo.json()
    assert cuerpo["alerta_sin_recreador"] is False
    assert cuerpo["alerta_sin_recreador_motivo"] is None
    assert cuerpo["alerta_sin_recreador_en"] is None

    lista_promo = client.get("/solicitudes/", headers=hp)
    assert lista_promo.status_code == 200, lista_promo.text
    propia = next(item for item in lista_promo.json() if item["id"] == sid)
    assert propia["alerta_sin_recreador"] is False
    assert propia["alerta_sin_recreador_motivo"] is None
    assert propia["alerta_sin_recreador_en"] is None

    for headers in (ha, hs):
        visto = client.get(f"/solicitudes/{sid}", headers=headers).json()
        assert visto["alerta_sin_recreador"] is True
        assert visto["alerta_sin_recreador_motivo"] == "Incapacidad"
        assert visto["alerta_sin_recreador_en"]
        listado = client.get("/solicitudes/", headers=headers).json()
        fila = next(item for item in listado if item["id"] == sid)
        assert fila["alerta_sin_recreador"] is True
        assert fila["alerta_sin_recreador_motivo"] == "Incapacidad"


def _texto_historial(payload) -> str:
    partes = []
    for item in payload.get("historial") or []:
        partes.extend([
            str(item.get("accion") or ""),
            str(item.get("accion_etiqueta") or ""),
            str(item.get("motivo") or ""),
            str(item.get("resumen") or ""),
            str(item.get("cambios") or ""),
        ])
    return " | ".join(partes).lower()


def test_promotor_no_ve_desasignacion_en_historial(client, mundo, db):
    from tests.conftest import _user

    hp = login(client, "promo1")
    hg = login(client, "gestor1")
    ha = login(client, "admin")
    hs = login(client, "superadmin")
    _user(
        db,
        username="jefe.recreacion",
        email="jefe.recreacion@t.com",
        full_name="Adriana Recreación",
        cargo="Jefe de Recreación",
        is_admin=True,
        is_super_admin=False,
    )
    hj = login(client, "jefe.recreacion")

    creada = client.post("/solicitudes/", json=dict(SOLICITUD, cantidad_recreadores=1), headers=hp)
    assert creada.status_code == 201, creada.text
    sid = creada.json()["id"]
    conf = client.post(f"/comercial/solicitudes/{sid}/confirmar", headers=hg)
    assert conf.status_code == 200, conf.text
    _programar(client, ha, sid, [mundo["rec1"].id])
    baja = _desasignar(client, ha, sid, mundo["rec1"].id, motivo="Incapacidad")
    assert baja.status_code == 200, baja.text

    detalle = client.get(f"/solicitudes/{sid}", headers=hp)
    assert detalle.status_code == 200, detalle.text
    cuerpo = detalle.json()
    assert cuerpo["alerta_sin_recreador"] is False
    assert cuerpo["alerta_sin_recreador_motivo"] is None
    assert cuerpo["alerta_sin_recreador_en"] is None
    detalle_txt = str(cuerpo).lower()
    assert "incapacidad" not in detalle_txt
    assert "alerta urgente" not in detalle_txt

    hist_promo = client.get(f"/solicitudes/{sid}/historial", headers=hp)
    assert hist_promo.status_code == 200, hist_promo.text
    data_promo = hist_promo.json()
    acciones = [item.get("accion") for item in data_promo.get("historial") or []]
    assert "recreador_desasignado" not in acciones
    texto_promo = _texto_historial(data_promo)
    assert "incapacidad" not in texto_promo
    assert "alerta urgente" not in texto_promo
    assert "recreador_desasignado" not in texto_promo

    inbox = client.get("/notificaciones", headers=hp).json()
    inbox_txt = str(inbox).lower()
    assert "incapacidad" not in inbox_txt
    assert "alerta urgente" not in inbox_txt
    assert not any(
        i.get("solicitud_id") == sid and i.get("tipo") == "desasignacion"
        for i in inbox.get("items", [])
    )

    for headers in (ha, hj, hs):
        hist = client.get(f"/solicitudes/{sid}/historial", headers=headers)
        assert hist.status_code == 200, hist.text
        data = hist.json()
        evento = next(
            item for item in data["historial"]
            if item.get("accion") == "recreador_desasignado"
        )
        assert "Incapacidad" in (evento.get("motivo") or "")
        assert "alerta urgente" in (evento.get("resumen") or "").lower()
        visto = client.get(f"/solicitudes/{sid}", headers=headers).json()
        assert visto["alerta_sin_recreador"] is True
        assert visto["alerta_sin_recreador_motivo"] == "Incapacidad"


def test_alertas_quedan_arriba_en_por_programar(client, mundo):
    ha = login(client, "admin")
    normal = _crear(client, ha, empresa="Pendiente normal", cantidad_recreadores=1)
    urgente = _crear(client, ha, empresa="Urgente sin recreador", cantidad_recreadores=1)
    _programar(client, ha, urgente["id"], [mundo["rec1"].id])
    baja = _desasignar(client, ha, urgente["id"], mundo["rec1"].id, motivo="Permiso")
    assert baja.status_code == 200, baja.text

    pagina = client.get(
        "/solicitudes/paginadas",
        params={"estado": "pendiente", "tipo_solicitud": "todas", "page_size": 20},
        headers=ha,
    )
    assert pagina.status_code == 200, pagina.text
    items = pagina.json()["items"]
    ids = [item["id"] for item in items]
    assert urgente["id"] in ids
    assert ids[0] == urgente["id"]
    assert pagina.json()["kpis"]["alertas_sin_recreador"] >= 1

    filtradas = client.get(
        "/solicitudes/paginadas",
        params={"estado": "todas", "alerta_sin_recreador": True, "page_size": 20},
        headers=ha,
    )
    assert filtradas.status_code == 200, filtradas.text
    assert all(item["alerta_sin_recreador"] for item in filtradas.json()["items"])
    assert normal["id"] not in {item["id"] for item in filtradas.json()["items"]}
