"""Solicitantes de Área: radicación directa, aislamiento y cotizaciones."""
from app.core.migrations import aplicar_migraciones
from app.core.roles import CARGOS_SOLICITANTES_AREA, es_solicitante_area
from app.models.user import User
from tests.conftest import FECHA_EVENTO, FECHA_REPROG, SOLICITUD, _user, login

CARGOS = [
    ("deportes1", "Coordinador de Deportes"),
    ("turismo1", "Turismo"),
    ("cotizarec1", "Cotizaciones Recreación"),
    ("escuelas1", "Escuelas Deportivas"),
]


def _crear_solicitantes(db):
    creados = {}
    for username, cargo in CARGOS:
        creados[username] = _user(
            db,
            username=username,
            email=f"{username}@t.com",
            full_name=cargo,
            cargo=cargo,
            is_solicitante_area=True,
        )
    return creados


def _payload(**extra):
    data = dict(SOLICITUD)
    data.update(extra)
    return data


def test_migracion_is_solicitante_area_idempotente(engine):
    primero = aplicar_migraciones(engine)
    segundo = aplicar_migraciones(engine)
    assert primero["errores"] == []
    assert segundo["errores"] == []
    assert "users.is_solicitante_area" not in segundo["aplicadas"]


def test_superadmin_crea_y_edita_los_4_roles(client, mundo, db):
    hs = login(client, "superadmin")
    for i, cargo in enumerate(sorted(CARGOS_SOLICITANTES_AREA)):
        creado = client.post(
            "/users/",
            json={
                "username": f"area{i}",
                "email": f"area{i}@t.com",
                "password": "clave123",
                "full_name": cargo,
                "cargo": cargo,
            },
            headers=hs,
        )
        assert creado.status_code == 201, creado.text
        body = creado.json()
        assert body["cargo"] == cargo
        assert body["is_solicitante_area"] is True
        assert body["is_promotor"] is False
        assert body["is_admin"] is False
        user = db.query(User).filter(User.username == f"area{i}").first()
        assert es_solicitante_area(user)

    editado = client.patch(
        "/users/" + str(db.query(User).filter(User.username == "area0").first().id),
        json={"cargo": "Turismo"},
        headers=hs,
    )
    assert editado.status_code == 200, editado.text
    assert editado.json()["cargo"] == "Turismo"
    assert editado.json()["is_solicitante_area"] is True


def test_radicacion_directa_a_pendiente_sin_validacion_comercial(client, mundo, db):
    _crear_solicitantes(db)
    headers = login(client, "deportes1")
    creada = client.post("/solicitudes/", json=_payload(), headers=headers)
    assert creada.status_code == 201, creada.text
    body = creada.json()
    assert body["estado"] == "pendiente"
    assert body["estado"] != "en validacion comercial"

    admin = login(client, "admin")
    bandeja = client.get("/solicitudes/", params={"estado": "pendiente"}, headers=admin)
    assert bandeja.status_code == 200
    assert any(s["id"] == body["id"] for s in bandeja.json())

    gestor = login(client, "gestor1")
    comercial = client.get("/comercial/solicitudes", headers=gestor)
    assert comercial.status_code == 200
    ids = [s["id"] for s in comercial.json()]
    assert body["id"] not in ids


def test_catalogo_empresas_y_solicitud_interna(client, mundo, db):
    _crear_solicitantes(db)
    headers = login(client, "turismo1")
    catalogo = client.get("/empresas/catalogo", headers=headers)
    assert catalogo.status_code == 200, catalogo.text
    assert any(e["nombre"] == "Banco Agrario" for e in catalogo.json())

    interna = client.post(
        "/solicitudes/",
        json=_payload(empresa="Torneo interno de Turismo", empresa_id=None),
        headers=headers,
    )
    assert interna.status_code == 201, interna.text
    assert interna.json()["empresa"] == "Torneo interno de Turismo"
    assert interna.json()["estado"] == "pendiente"


def test_aislamiento_listado_detalle_calendario_e_historial(client, mundo, db):
    _crear_solicitantes(db)
    h_dep = login(client, "deportes1")
    h_tur = login(client, "turismo1")
    propia = client.post("/solicitudes/", json=_payload(observaciones="propia deportes"), headers=h_dep)
    ajena = client.post("/solicitudes/", json=_payload(observaciones="propia turismo"), headers=h_tur)
    assert propia.status_code == 201, propia.text
    assert ajena.status_code == 201, ajena.text
    sid_propia = propia.json()["id"]
    sid_ajena = ajena.json()["id"]

    lista = client.get("/solicitudes/", headers=h_dep)
    assert lista.status_code == 200
    ids = {s["id"] for s in lista.json()}
    assert sid_propia in ids
    assert sid_ajena not in ids

    paginadas = client.get("/solicitudes/paginadas", params={"estado": "todas"}, headers=h_dep)
    assert paginadas.status_code == 200
    ids_pag = {s["id"] for s in paginadas.json()["items"]}
    assert sid_propia in ids_pag
    assert sid_ajena not in ids_pag

    cal = client.get(
        "/solicitudes/",
        params={"fecha_desde": FECHA_EVENTO, "fecha_hasta": FECHA_EVENTO},
        headers=h_dep,
    )
    assert cal.status_code == 200
    ids_cal = {s["id"] for s in cal.json()}
    assert sid_propia in ids_cal
    assert sid_ajena not in ids_cal

    detalle_ok = client.get(f"/solicitudes/{sid_propia}", headers=h_dep)
    assert detalle_ok.status_code == 200
    detalle_no = client.get(f"/solicitudes/{sid_ajena}", headers=h_dep)
    assert detalle_no.status_code == 403

    hist_ok = client.get(f"/solicitudes/{sid_propia}/historial", headers=h_dep)
    assert hist_ok.status_code == 200, hist_ok.text
    assert hist_ok.json()["historial"]
    hist_no = client.get(f"/solicitudes/{sid_ajena}/historial", headers=h_dep)
    assert hist_no.status_code == 403


def test_cotizaciones_solo_cotizaciones_recreacion(client, mundo, db):
    _crear_solicitantes(db)
    for username in ("deportes1", "turismo1", "escuelas1"):
        headers = login(client, username)
        r = client.get("/cotizaciones-hub/", headers=headers)
        assert r.status_code == 403, (username, r.status_code, r.text)

    headers = login(client, "cotizarec1")
    r = client.get("/cotizaciones-hub/", headers=headers)
    assert r.status_code == 200, r.text
    eventos = client.get("/cotizaciones-eventos/", headers=headers)
    assert eventos.status_code == 200, eventos.text


def test_reprogramar_y_cancelar_propias(client, mundo, db, monkeypatch):
    monkeypatch.setattr(
        "app.services.reprogramacion_service.exigir_ventana",
        lambda *a, **k: {"permitido": True},
    )
    monkeypatch.setattr(
        "app.services.reprogramacion_service.exigir_fecha_nueva",
        lambda *a, **k: None,
    )
    monkeypatch.setattr(
        "app.services.cancelacion_service.exigir_ventana_cancelacion",
        lambda *a, **k: {"permitido": True},
    )
    users = _crear_solicitantes(db)
    headers = login(client, "escuelas1")
    sid = client.post("/solicitudes/", json=_payload(), headers=headers).json()["id"]
    admin = login(client, "admin")
    prog = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=admin,
    )
    assert prog.status_code == 200, prog.text

    reprog = client.post(
        f"/comercial/solicitudes/{sid}/reprogramar",
        json={
            "fecha_evento": FECHA_REPROG,
            "hora_inicio": "09:00",
            "hora_fin": "11:00",
            "tipo_servicio": "Pausa Activa",
            "motivo": "El área pidió mover la actividad",
        },
        headers=headers,
    )
    assert reprog.status_code == 200, reprog.text
    assert reprog.json()["estado"] == "reprogramacion por aprobar"

    aprobar = client.post(
        f"/solicitudes/{sid}/reprogramacion/aprobar",
        json={"recreador_ids": [mundo["rec1"].id]},
        headers=admin,
    )
    assert aprobar.status_code == 200, aprobar.text

    cancel = client.post(
        f"/comercial/solicitudes/{sid}/cancelar",
        json={"motivo": "El área canceló el evento interno"},
        headers=headers,
    )
    assert cancel.status_code == 200, cancel.text
    assert cancel.json()["estado"] == "cancelacion por aprobar"

    ajeno = login(client, "deportes1")
    denegado = client.post(
        f"/comercial/solicitudes/{sid}/cancelar",
        json={"motivo": "No es mía"},
        headers=ajeno,
    )
    assert denegado.status_code == 403
    assert users["escuelas1"].id


def test_secretaria_programa_notifica_al_solicitante(client, mundo, db):
    _crear_solicitantes(db)
    headers = login(client, "deportes1")
    sid = client.post("/solicitudes/", json=_payload(), headers=headers).json()["id"]
    admin = login(client, "admin")
    prog = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=admin,
    )
    assert prog.status_code == 200, prog.text
    notas = client.get("/notificaciones/", headers=headers)
    assert notas.status_code == 200, notas.text
    titulos = " ".join(n.get("titulo") or "" for n in notas.json().get("items") or notas.json())
    assert str(sid) in titulos or any(
        (n.get("solicitud_id") == sid) for n in (notas.json().get("items") or notas.json() or [])
    )
