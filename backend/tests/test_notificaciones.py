"""Centro de notificaciones: disparos por rol, aislamiento y lectura."""
from datetime import datetime
from zoneinfo import ZoneInfo

from app.core.migrations import aplicar_migraciones
from app.models.notificacion import Notificacion
from app.models.solicitud import Solicitud
from tests.conftest import FECHA_EVENTO, FECHA_REPROG, SOLICITUD, login

BOGOTA = ZoneInfo("America/Bogota")


def _items(client, headers, **params):
    params.setdefault("limit", 100)
    r = client.get("/notificaciones", params=params, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def _tipos(payload):
    return [i["tipo"] for i in payload["items"]]


def _titulos(payload):
    return " | ".join(i["titulo"] + " " + i["mensaje"] for i in payload["items"])


def test_migracion_crea_tabla_notificaciones(engine):
    from sqlalchemy import inspect

    resumen = aplicar_migraciones(engine)
    assert resumen["errores"] == []
    tablas = set(inspect(engine).get_table_names())
    assert "notificaciones" in tablas
    cols = {c["name"] for c in inspect(engine).get_columns("notificaciones")}
    for col in (
        "id", "user_id", "tipo", "titulo", "mensaje", "solicitud_id",
        "url_destino", "leida", "created_at",
    ):
        assert col in cols


def test_ciclo_completo_dispara_por_rol_sin_autonotificar(client, mundo, db):
    hp = login(client, "promo1")
    hg = login(client, "gestor1")
    ha = login(client, "admin")
    hs = login(client, "superadmin")
    hr = login(client, "recre1")
    hj = login(client, "jefe")

    creada = client.post("/solicitudes/", json=SOLICITUD, headers=hp)
    assert creada.status_code == 201, creada.text
    sid = creada.json()["id"]

    gestor = _items(client, hg)
    assert gestor["unread_count"] >= 1
    assert any(i["solicitud_id"] == sid and i["tipo"] == "nueva_solicitud" for i in gestor["items"])
    jefe_m = _items(client, hj)
    assert any(i["solicitud_id"] == sid for i in jefe_m["items"])
    promo = _items(client, hp)
    assert all(i["solicitud_id"] != sid for i in promo["items"])

    motivo = "Falta el NIT y el contacto de portería"
    devolver = client.post(
        f"/comercial/solicitudes/{sid}/devolver",
        json={"motivo": motivo},
        headers=hg,
    )
    assert devolver.status_code == 200, devolver.text
    promo = _items(client, hp)
    devueltas = [i for i in promo["items"] if i["tipo"] == "devuelta" and i["solicitud_id"] == sid]
    assert devueltas, promo
    assert motivo in devueltas[0]["mensaje"]
    gestor = _items(client, hg)
    assert all(
        not (i["tipo"] == "devuelta" and i["solicitud_id"] == sid and "portería" in i["mensaje"])
        for i in gestor["items"]
    )

    correccion = dict(SOLICITUD, observaciones="NIT y contacto corregidos")
    corregir = client.post(
        f"/comercial/solicitudes/{sid}/corregir",
        json=correccion,
        headers=hp,
    )
    assert corregir.status_code == 200, corregir.text
    gestor = _items(client, hg)
    assert any(i["tipo"] == "corregida" and i["solicitud_id"] == sid for i in gestor["items"])

    confirmar = client.post(f"/comercial/solicitudes/{sid}/confirmar", headers=hg)
    assert confirmar.status_code == 200, confirmar.text
    admin = _items(client, ha)
    assert any(
        i["solicitud_id"] == sid and i["tipo"] == "nueva_solicitud" for i in admin["items"]
    )

    asignar = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=ha,
    )
    assert asignar.status_code == 200, asignar.text
    rec = _items(client, hr)
    asignadas = [i for i in rec["items"] if i["tipo"] == "asignacion" and i["solicitud_id"] == sid]
    assert asignadas, rec
    assert f"#{sid}" in asignadas[0]["titulo"] or f"#{sid}" in asignadas[0]["mensaje"]
    assert "Banco Agrario" in asignadas[0]["mensaje"]
    promo = _items(client, hp)
    assert any(i["tipo"] == "asignacion" and i["solicitud_id"] == sid for i in promo["items"])
    admin = _items(client, ha)
    assert all(
        not (i["tipo"] == "asignacion" and i["solicitud_id"] == sid) for i in admin["items"]
    )

    ajuste = client.patch(
        f"/solicitudes/{sid}/estado",
        json={
            "estado": "programado",
            "recreador_ids": [mundo["rec1"].id],
            "hora_inicio_recreador": "17:00",
            "hora_fin_recreador": "19:30",
            "motivo_cambio_horario": "Montaje previo",
        },
        headers=ha,
    )
    assert ajuste.status_code == 200, ajuste.text
    rec = _items(client, hr)
    assert any(i["tipo"] == "cambio_horario" and i["solicitud_id"] == sid for i in rec["items"])

    reprog = client.post(
        f"/comercial/solicitudes/{sid}/reprogramar",
        json={
            "fecha_evento": FECHA_REPROG,
            "hora_inicio": "09:00",
            "hora_fin": "11:00",
            "tipo_servicio": "Pausa Activa",
            "motivo": "La empresa pidió mover la actividad",
        },
        headers=ha,
    )
    assert reprog.status_code == 200, reprog.text
    # Recreación salta la validación comercial. El actor (admin) no se autonotifica.
    admin = _items(client, ha)
    assert all(
        not (i["tipo"] == "reprogramacion" and i["solicitud_id"] == sid) for i in admin["items"]
    )
    superadmin = _items(client, hs)
    assert any(i["tipo"] == "reprogramacion" and i["solicitud_id"] == sid for i in superadmin["items"])
    rec = _items(client, hr)
    assert any(i["tipo"] == "reprogramacion" and i["solicitud_id"] == sid for i in rec["items"])

    aprobar_r = client.post(
        f"/solicitudes/{sid}/reprogramacion/aprobar",
        json={"recreador_ids": [mundo["rec2"].id]},
        headers=ha,
    )
    assert aprobar_r.status_code == 200, aprobar_r.text
    rec2 = _items(client, login(client, "recre2"))
    assert any(i["tipo"] == "asignacion" and i["solicitud_id"] == sid for i in rec2["items"])

    sol = db.query(Solicitud).filter(Solicitud.id == sid).first()
    sol.fecha_evento = datetime.now(BOGOTA).date().isoformat()
    db.commit()

    finalizar = client.patch(
        f"/solicitudes/{sid}/finalizar",
        json={"observacion": "Llegaron 10 personas extra"},
        headers=login(client, "recre2"),
    )
    assert finalizar.status_code == 200, finalizar.text
    admin = _items(client, ha)
    fins = [i for i in admin["items"] if i["tipo"] == "finalizada" and i["solicitud_id"] == sid]
    assert fins, admin
    assert "10 personas extra" in fins[0]["mensaje"]
    superadmin = _items(client, hs)
    assert any(
        i["tipo"] == "finalizada" and i["solicitud_id"] == sid and "novedad" in i["titulo"].lower()
        for i in superadmin["items"]
    )
    promo = _items(client, hp)
    assert any(i["tipo"] == "finalizada" and i["solicitud_id"] == sid for i in promo["items"])
    rec2_final = _items(client, login(client, "recre2"))
    assert all(
        not (i["tipo"] == "finalizada" and i["solicitud_id"] == sid) for i in rec2_final["items"]
    )


def test_aislamiento_lectura_since_id_y_leer_todas(client, mundo):
    hp = login(client, "promo1")
    hg = login(client, "gestor1")
    hg2 = login(client, "gestor2")

    client.post("/solicitudes/", json=SOLICITUD, headers=hp)
    gestor = _items(client, hg)
    assert gestor["items"]
    nid = gestor["items"][0]["id"]
    latest = gestor["latest_id"]
    assert latest >= nid

    ajeno = client.patch(f"/notificaciones/{nid}/leer", headers=hg2)
    assert ajeno.status_code == 404

    propio = client.patch(f"/notificaciones/{nid}/leer", headers=hg)
    assert propio.status_code == 200, propio.text
    assert propio.json()["leida"] is True

    despues = _items(client, hg, since_id=latest)
    assert despues["items"] == []
    assert despues["latest_id"] == latest

    client.post("/solicitudes/", json=dict(SOLICITUD, empresa="Alpina S.A."), headers=hp)
    nuevas = _items(client, hg, since_id=latest)
    assert nuevas["items"]
    assert all(i["id"] > latest for i in nuevas["items"])
    assert nuevas["latest_id"] > latest

    no_leidas = _items(client, hg, solo_no_leidas=True)
    assert all(i["leida"] is False for i in no_leidas["items"])

    todas = client.post("/notificaciones/leer-todas", headers=hg)
    assert todas.status_code == 200, todas.text
    vacias = _items(client, hg, solo_no_leidas=True)
    assert vacias["unread_count"] == 0
    assert vacias["items"] == []

    otro = _items(client, hg2)
    assert otro["unread_count"] == 0


def test_created_at_en_hora_colombia(client, mundo, db):
    hp = login(client, "promo1")
    hg = login(client, "gestor1")
    client.post("/solicitudes/", json=SOLICITUD, headers=hp)
    data = _items(client, hg)
    assert data["items"]
    stamp = data["items"][0]["created_at"]
    assert "-05:00" in stamp or stamp.endswith("-0500")
    fila = db.query(Notificacion).filter(Notificacion.id == data["items"][0]["id"]).first()
    assert fila is not None
    assert fila.user_id == mundo["g1"].id


def test_admin_directo_notifica_secretaria_no_a_si_mismo(client, mundo):
    ha = login(client, "admin")
    hs = login(client, "superadmin")
    creada = client.post("/solicitudes/", json=SOLICITUD, headers=ha)
    assert creada.status_code == 201, creada.text
    sid = creada.json()["id"]
    propia = _items(client, ha)
    assert all(i["solicitud_id"] != sid for i in propia["items"])
    # Supervisión recibe una sola copia del evento, sin duplicados.
    ajena = _items(client, hs)
    copias = [i for i in ajena["items"] if i["solicitud_id"] == sid]
    assert len(copias) == 1
    assert copias[0]["tipo"] == "nueva_solicitud"
