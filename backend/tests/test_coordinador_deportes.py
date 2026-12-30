"""Coordinador de Deportes: modalidades, aislamiento y etiquetas de origen."""
from app.core.entre_areas import NOMBRE_ENTRE_AREAS_DEPORTES
from app.core.migrations import aplicar_migraciones
from app.core.roles import es_coordinador_deportes
from app.models.solicitud import Solicitud
from tests.conftest import FECHA_EVENTO, SOLICITUD, _user, login


def _deportes(db):
    return _user(
        db,
        username="deportes1",
        email="deportes1@t.com",
        full_name="Laura Deportes",
        cargo="Coordinador de Deportes",
        is_solicitante_area=True,
    )


def _turismo(db):
    return _user(
        db,
        username="turismo1",
        email="turismo1@t.com",
        full_name="Turismo Área",
        cargo="Turismo",
        is_solicitante_area=True,
    )


def _payload_empresa(**extra):
    data = dict(SOLICITUD)
    data.update(extra)
    return data


def _payload_entre_areas(**extra):
    data = {
        "es_entre_areas": True,
        "fecha_evento": FECHA_EVENTO,
        "hora_inicio": "08:00",
        "hora_fin": "10:00",
        "ciudad": "Ibagué",
        "direccion": "Parque Deportivo",
        "cantidad_recreadores": 2,
        "tipo_publico": "Familiar / Mixto",
        "tipo_servicio": "Rumba Kids",
        "contacto": "Laura Deportes",
        "telefono_email": "3001112233",
        "observaciones": "Llevar hidratación",
        "asistentes_aprox": 35,
    }
    data.update(extra)
    return data


def test_migracion_entre_areas_idempotente(engine):
    primero = aplicar_migraciones(engine)
    segundo = aplicar_migraciones(engine)
    assert primero["errores"] == []
    assert segundo["errores"] == []
    assert "solicitudes.es_entre_areas" not in segundo["aplicadas"]
    assert "solicitudes.area_solicitante" not in segundo["aplicadas"]
    assert "solicitudes.asistentes_aprox" not in segundo["aplicadas"]


def test_rol_coordinador_deportes(db, mundo):
    user = _deportes(db)
    assert es_coordinador_deportes(user)
    assert user.cargo == "Coordinador de Deportes"


def test_para_empresa_entra_a_pendiente_con_etiqueta_deportes(client, mundo, db):
    _deportes(db)
    headers = login(client, "deportes1")
    creada = client.post("/solicitudes/", json=_payload_empresa(), headers=headers)
    assert creada.status_code == 201, creada.text
    body = creada.json()
    assert body["estado"] == "pendiente"
    assert body["area_solicitante"] == "Deportes"
    assert body["es_entre_areas"] is False
    assert body["empresa"] == "Banco Agrario"

    admin = login(client, "admin")
    bandeja = client.get("/solicitudes/", params={"estado": "pendiente"}, headers=admin)
    assert any(s["id"] == body["id"] and s["area_solicitante"] == "Deportes" for s in bandeja.json())

    notas = client.get("/notificaciones/", headers=admin)
    assert notas.status_code == 200, notas.text
    items = notas.json().get("items") or notas.json()
    propias = [n for n in items if n.get("solicitud_id") == body["id"]]
    assert propias
    texto = " ".join(f"{n.get('titulo', '')} {n.get('mensaje', '')}" for n in propias)
    assert "Deportes" in texto


def test_entre_areas_sin_empresa_id_y_nombre_visible(client, mundo, db):
    _deportes(db)
    headers = login(client, "deportes1")
    creada = client.post("/solicitudes/", json=_payload_entre_areas(), headers=headers)
    assert creada.status_code == 201, creada.text
    body = creada.json()
    assert body["estado"] == "pendiente"
    assert body["es_entre_areas"] is True
    assert body["area_solicitante"] == "Deportes"
    assert body["empresa_id"] is None
    assert body["sucursal_id"] is None
    assert NOMBRE_ENTRE_AREAS_DEPORTES in body["empresa"]
    assert "Parque Deportivo" in body["empresa"]
    assert body["tipo_publico"] == "Familiar / Mixto"
    assert body["asistentes_aprox"] == 35
    assert body["cantidad_personas"] == 35
    assert body["direccion"] == "Parque Deportivo"
    assert body["contacto"] == "Laura Deportes"

    detalle = client.get(f"/solicitudes/{body['id']}", headers=login(client, "admin"))
    assert detalle.status_code == 200, detalle.text
    assert detalle.json()["es_entre_areas"] is True

    fila = db.query(Solicitud).filter(Solicitud.id == body["id"]).first()
    assert fila.empresa_id is None
    assert fila.es_entre_areas is True

    notas = client.get("/notificaciones/", headers=login(client, "admin"))
    items = notas.json().get("items") or notas.json()
    texto = " ".join(
        f"{n.get('titulo', '')} {n.get('mensaje', '')}"
        for n in items
        if n.get("solicitud_id") == body["id"]
    )
    assert "Deportes" in texto
    assert "Entre áreas" in texto


def test_entre_areas_asistentes_opcionales(client, mundo, db):
    _deportes(db)
    headers = login(client, "deportes1")
    payload = _payload_entre_areas()
    payload.pop("asistentes_aprox")
    creada = client.post("/solicitudes/", json=payload, headers=headers)
    assert creada.status_code == 201, creada.text
    assert creada.json()["asistentes_aprox"] is None
    assert creada.json()["cantidad_personas"] == 0


def test_turismo_no_puede_radicar_entre_areas(client, mundo, db):
    _turismo(db)
    headers = login(client, "turismo1")
    denegado = client.post("/solicitudes/", json=_payload_entre_areas(), headers=headers)
    assert denegado.status_code == 403, denegado.text


def test_aislamiento_y_endpoints_administrativos(client, mundo, db):
    _deportes(db)
    _turismo(db)
    h_dep = login(client, "deportes1")
    propia = client.post("/solicitudes/", json=_payload_entre_areas(), headers=h_dep)
    ajena = client.post("/solicitudes/", json=_payload_empresa(observaciones="turismo"), headers=login(client, "turismo1"))
    assert propia.status_code == 201, propia.text
    assert ajena.status_code == 201, ajena.text
    sid_propia = propia.json()["id"]
    sid_ajena = ajena.json()["id"]

    lista = client.get("/solicitudes/", headers=h_dep)
    ids = {s["id"] for s in lista.json()}
    assert sid_propia in ids
    assert sid_ajena not in ids

    assert client.get(f"/solicitudes/{sid_propia}", headers=h_dep).status_code == 200
    assert client.get(f"/solicitudes/{sid_ajena}", headers=h_dep).status_code == 403
    assert client.patch(
        f"/solicitudes/{sid_ajena}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=h_dep,
    ).status_code == 403

    assert client.get("/users/", headers=h_dep).status_code == 403
    assert client.get("/stats/admin", headers=h_dep).status_code == 403
    assert client.get("/cotizaciones-hub/", headers=h_dep).status_code == 403
    assert client.get("/empresas/", headers=h_dep).status_code == 403
    catalogo = client.get("/empresas/catalogo", headers=h_dep)
    assert catalogo.status_code == 200, catalogo.text
    crear_emp = client.post(
        "/empresas/",
        json={"nombre": "Empresa Pirata", "nit": "900.000.000-1"},
        headers=h_dep,
    )
    assert crear_emp.status_code == 403


def test_calendario_admin_ve_solicitud_entre_areas(client, mundo, db):
    _deportes(db)
    headers = login(client, "deportes1")
    creada = client.post("/solicitudes/", json=_payload_entre_areas(), headers=headers)
    sid = creada.json()["id"]
    admin = login(client, "admin")
    prog = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=admin,
    )
    assert prog.status_code == 200, prog.text
    cal = client.get(
        "/solicitudes/",
        params={"fecha_desde": FECHA_EVENTO, "fecha_hasta": FECHA_EVENTO},
        headers=admin,
    )
    assert cal.status_code == 200
    fila = next(s for s in cal.json() if s["id"] == sid)
    assert fila["es_entre_areas"] is True
    assert fila["area_solicitante"] == "Deportes"
    assert fila["empresa_id"] is None
