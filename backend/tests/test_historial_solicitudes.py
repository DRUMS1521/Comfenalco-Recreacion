from datetime import datetime
from zoneinfo import ZoneInfo

from app.core.migrations import aplicar_migraciones
from app.models.solicitud import Solicitud, SolicitudHistorial
from app.models.user import User
from tests.conftest import FECHA_EVENTO, FECHA_REPROG, SOLICITUD, _user, login

BOGOTA = ZoneInfo("America/Bogota")


def _programar_comercial(client, mundo, headers_promo=None):
    hp = headers_promo or login(client, "promo1")
    sid = client.post("/solicitudes/", json=SOLICITUD, headers=hp).json()["id"]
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


def test_migracion_historial_idempotente(engine):
    primero = aplicar_migraciones(engine)
    segundo = aplicar_migraciones(engine)
    assert primero["errores"] == []
    assert segundo["errores"] == []
    assert "solicitud_historial" not in segundo["aplicadas"]


def test_ciclo_completo_deja_historial_inmutable(client, mundo, db):
    hp = login(client, "promo1")
    ha = login(client, "admin")
    hg = login(client, "gestor1")

    creada = client.post("/solicitudes/", json=SOLICITUD, headers=hp)
    assert creada.status_code == 201, creada.text
    sid = creada.json()["id"]

    confirmar = client.post(f"/comercial/solicitudes/{sid}/confirmar", headers=hg)
    assert confirmar.status_code == 200, confirmar.text

    devolver = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "por corregir", "motivo": "Falta el número de asistentes reales"},
        headers=ha,
    )
    assert devolver.status_code == 200, devolver.text

    devolver_promo = client.post(
        f"/comercial/solicitudes/{sid}/devolver-promotor",
        json={"motivo": "Corrige la cantidad de personas"},
        headers=hg,
    )
    assert devolver_promo.status_code == 200, devolver_promo.text

    correccion = dict(SOLICITUD, cantidad_personas=55, observaciones="Aforo corregido")
    corregir = client.post(
        f"/comercial/solicitudes/{sid}/corregir",
        json=correccion,
        headers=hp,
    )
    assert corregir.status_code == 200, corregir.text

    reconfirmar = client.post(f"/comercial/solicitudes/{sid}/confirmar", headers=hg)
    assert reconfirmar.status_code == 200, reconfirmar.text

    asignar = client.patch(
        f"/solicitudes/{sid}/estado",
        json={
            "estado": "programado",
            "recreador_ids": [mundo["rec1"].id],
            "hora_inicio_recreador": "17:30",
            "hora_fin_recreador": "19:00",
            "motivo_cambio_horario": "Llegada anticipada para montaje",
        },
        headers=ha,
    )
    assert asignar.status_code == 200, asignar.text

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

    aprobar = client.post(
        f"/solicitudes/{sid}/reprogramacion/aprobar",
        json={"recreador_ids": [mundo["rec2"].id]},
        headers=ha,
    )
    assert aprobar.status_code == 200, aprobar.text

    sol = db.query(Solicitud).filter(Solicitud.id == sid).first()
    sol.fecha_evento = datetime.now(BOGOTA).date().isoformat()
    db.commit()

    finalizar = client.patch(
        f"/solicitudes/{sid}/finalizar",
        json={"observacion": "Actividad cumplida"},
        headers=ha,
    )
    assert finalizar.status_code == 200, finalizar.text

    detalle = client.get(f"/solicitudes/{sid}/historial", headers=ha)
    assert detalle.status_code == 200, detalle.text
    data = detalle.json()
    acciones = [h["accion"] for h in data["historial"]]
    assert "creada" in acciones
    assert "devuelta_recreacion" in acciones
    assert "reenviada_promotor" in acciones
    assert "asignada" in acciones
    assert "horario_recreador_ajustado" in acciones
    assert "reprogramacion_solicitada" in acciones
    assert "finalizada" in acciones

    correccion_ev = next(h for h in data["historial"] if h["accion"] == "reenviada_promotor")
    cambios = correccion_ev.get("cambios") or []
    assert any(
        c.get("campo") == "cantidad_personas" and str(c.get("despues")) == "55"
        for c in cambios
    )

    reprog_ev = next(h for h in data["historial"] if h["accion"] == "reprogramacion_solicitada")
    assert reprog_ev["motivo"]
    assert reprog_ev["cambios"]["fecha_evento_nueva"] == FECHA_REPROG
    assert reprog_ev["usuario_nombre"]
    assert reprog_ev["usuario_rol"]
    assert "-05:00" in (reprog_ev["created_at"] or "")

    filas = db.query(SolicitudHistorial).filter(SolicitudHistorial.solicitud_id == sid).all()
    assert len(filas) >= 6
    ids_antes = {f.id for f in filas}
    # La bitácora no se reescribe al consultar.
    client.get(f"/solicitudes/{sid}/historial", headers=ha)
    ids_despues = {
        f.id for f in db.query(SolicitudHistorial).filter(SolicitudHistorial.solicitud_id == sid).all()
    }
    assert ids_antes == ids_despues


def test_busqueda_paginacion_y_filtros(client, mundo):
    hp = login(client, "promo1")
    ha = login(client, "admin")
    sid = _programar_comercial(client, mundo, hp)

    otra = dict(SOLICITUD, empresa="Alpina S.A.", contacto="Pedro Ruiz", tipo_servicio="Rumba")
    sid2 = client.post("/solicitudes/", json=otra, headers=hp).json()["id"]
    client.post(f"/comercial/solicitudes/{sid2}/confirmar", headers=login(client, "gestor1"))

    por_id = client.get("/historial/solicitudes", params={"q": f"#{sid}"}, headers=ha)
    assert por_id.status_code == 200, por_id.text
    assert [i["id"] for i in por_id.json()["items"]] == [sid]

    por_id_plano = client.get("/historial/solicitudes", params={"q": str(sid)}, headers=ha)
    assert [i["id"] for i in por_id_plano.json()["items"]] == [sid]

    por_nombre = client.get("/historial/solicitudes", params={"q": "Laura Gómez"}, headers=ha)
    assert por_nombre.status_code == 200
    assert any(i["id"] == sid for i in por_nombre.json()["items"])

    por_contacto = client.get("/historial/solicitudes", params={"q": "Ana Pérez"}, headers=ha)
    assert any(i["id"] == sid for i in por_contacto.json()["items"])

    por_empresa = client.get("/historial/solicitudes", params={"q": "Banco Agrario"}, headers=ha)
    assert any(i["id"] == sid for i in por_empresa.json()["items"])

    por_nit = client.get("/historial/solicitudes", params={"q": "860.003.020-1"}, headers=ha)
    assert any(i["id"] == sid for i in por_nit.json()["items"])

    por_recreador = client.get("/historial/solicitudes", params={"q": "Gabriel Vaquiro"}, headers=ha)
    assert any(i["id"] == sid for i in por_recreador.json()["items"])

    por_username = client.get("/historial/solicitudes", params={"q": "recre1"}, headers=ha)
    assert any(i["id"] == sid for i in por_username.json()["items"])

    filtrado = client.get(
        "/historial/solicitudes",
        params={"estado": "programado", "page": 1, "page_size": 1},
        headers=ha,
    )
    assert filtrado.status_code == 200
    body = filtrado.json()
    assert body["page"] == 1
    assert body["page_size"] == 1
    assert body["total"] >= 1
    assert len(body["items"]) == 1
    assert body["items"][0]["estado"] == "programado"
    assert "eventos_count" in body["items"][0]


def test_acceso_historial_por_rol(client, mundo, db):
    hp = login(client, "promo1")
    sid = client.post("/solicitudes/", json=SOLICITUD, headers=hp).json()["id"]

    _user(
        db,
        username="jefe.recreacion",
        email="jefe.recreacion@t.com",
        full_name="Adriana Recreación",
        cargo="Jefe de Recreación",
        is_admin=True,
        is_super_admin=False,
    )
    _user(
        db,
        username="cotiza1",
        email="cotiza@t.com",
        full_name="Persona Cotizaciones",
        cargo="Persona de Cotizaciones",
        is_cotizador=True,
    )

    permitidos = ["superadmin", "admin", "jefe.recreacion"]
    for username in permitidos:
        headers = login(client, username)
        lista = client.get("/historial/solicitudes", headers=headers)
        detalle = client.get(f"/solicitudes/{sid}/historial", headers=headers)
        assert lista.status_code == 200, (username, lista.text)
        assert detalle.status_code == 200, (username, detalle.text)
        assert detalle.json()["id"] == sid

    prohibidos_lista = ["recre1", "promo1", "gestor1", "jefe", "cotiza1"]
    for username in prohibidos_lista:
        headers = login(client, username)
        lista = client.get("/historial/solicitudes", headers=headers)
        assert lista.status_code == 403, (username, lista.status_code, lista.text)

    # Recreador y cotizador no ven la línea de tiempo de una solicitud ajena.
    for username in ["recre1", "cotiza1", "promo2"]:
        headers = login(client, username)
        detalle = client.get(f"/solicitudes/{sid}/historial", headers=headers)
        assert detalle.status_code == 403, (username, detalle.status_code, detalle.text)

    # Promotor dueño, su Gestor y Jefe de Mercadeo sí ven la trazabilidad.
    for username in ["promo1", "gestor1", "jefe"]:
        headers = login(client, username)
        detalle = client.get(f"/solicitudes/{sid}/historial", headers=headers)
        assert detalle.status_code == 200, (username, detalle.text)
        assert detalle.json()["id"] == sid
        assert detalle.json()["historial"]


def test_filtro_por_fecha_evento(client, mundo):
    hp = login(client, "promo1")
    ha = login(client, "admin")
    hg = login(client, "gestor1")

    sid_a = client.post(
        "/solicitudes/",
        json=dict(SOLICITUD, fecha_evento=FECHA_EVENTO, direccion="Fecha A"),
        headers=hp,
    ).json()["id"]
    sid_b = client.post(
        "/solicitudes/",
        json=dict(SOLICITUD, fecha_evento=FECHA_REPROG, direccion="Fecha B", contacto="Otra persona"),
        headers=hp,
    ).json()["id"]
    client.post(f"/comercial/solicitudes/{sid_a}/confirmar", headers=hg)
    client.post(f"/comercial/solicitudes/{sid_b}/confirmar", headers=hg)

    solo_desde = client.get(
        "/historial/solicitudes",
        params={"fecha_desde": FECHA_EVENTO, "fecha_hasta": FECHA_EVENTO},
        headers=ha,
    )
    assert solo_desde.status_code == 200, solo_desde.text
    ids_dia = {i["id"] for i in solo_desde.json()["items"]}
    assert sid_a in ids_dia
    assert sid_b not in ids_dia

    solo_hasta = client.get(
        "/historial/solicitudes",
        params={"fecha_hasta": FECHA_EVENTO},
        headers=ha,
    )
    assert solo_hasta.status_code == 200
    ids_hasta = {i["id"] for i in solo_hasta.json()["items"]}
    assert sid_a in ids_hasta
    assert sid_b not in ids_hasta

    solo_inicio = client.get(
        "/historial/solicitudes",
        params={"fecha_desde": FECHA_REPROG},
        headers=ha,
    )
    ids_desde = {i["id"] for i in solo_inicio.json()["items"]}
    assert sid_b in ids_desde
    assert sid_a not in ids_desde

    rango = client.get(
        "/historial/solicitudes",
        params={"fecha_desde": FECHA_EVENTO, "fecha_hasta": FECHA_REPROG, "q": "Banco Agrario"},
        headers=ha,
    )
    ids_rango = {i["id"] for i in rango.json()["items"]}
    assert sid_a in ids_rango
    assert sid_b in ids_rango

    invalida = client.get(
        "/historial/solicitudes",
        params={"fecha_desde": "25-12-2026"},
        headers=ha,
    )
    assert invalida.status_code == 400


def test_solicitud_antigua_sin_historial_devuelve_base_honesta(client, mundo, db):
    ha = login(client, "admin")
    creador = mundo["p1"]
    sol = Solicitud(
        empresa="Empresa Antigua",
        fecha_evento=FECHA_EVENTO,
        hora_inicio="08:00",
        hora_fin="09:00",
        ciudad="Ibagué",
        direccion="Calle 1",
        cantidad_recreadores=1,
        cantidad_personas=10,
        tipo_publico="Adultos",
        tipo_servicio="Pausa Activa",
        contacto="Contacto Viejo",
        telefono_email="3000000000",
        estado="pendiente",
        user_id=creador.id,
    )
    db.add(sol)
    db.commit()
    db.refresh(sol)

    r = client.get(f"/solicitudes/{sol.id}/historial", headers=ha)
    assert r.status_code == 200, r.text
    historial = r.json()["historial"]
    assert historial
    base = historial[0]
    assert base["es_historico_base"] is True
    assert base["created_at"]
    assert db.query(SolicitudHistorial).filter(SolicitudHistorial.solicitud_id == sol.id).count() == 0
