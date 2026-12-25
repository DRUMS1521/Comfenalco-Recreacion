from sqlalchemy import create_engine, inspect, text

from app.core.estados import ACCION_HORARIO_AJUSTADO_ASIGNACION
from app.core.migrations import aplicar_migraciones
from app.models.solicitud import Solicitud, SolicitudEvento
from tests.conftest import SOLICITUD, login


def _crear_pendiente(client, headers, **overrides):
    payload = dict(SOLICITUD, hora_inicio="09:00", hora_fin="11:00", cantidad_recreadores=1)
    payload.update(overrides)
    r = client.post("/solicitudes/", json=payload, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def test_migracion_agrega_horas_originales_sin_perder_datos():
    engine = create_engine("sqlite:///:memory:")
    with engine.connect() as conn:
        conn.execute(text(
            "CREATE TABLE solicitudes ("
            "id INTEGER PRIMARY KEY, empresa VARCHAR, fecha_evento VARCHAR, "
            "hora_inicio VARCHAR, hora_fin VARCHAR, ciudad VARCHAR, direccion VARCHAR, "
            "cantidad_recreadores INTEGER, cantidad_personas INTEGER, tipo_publico VARCHAR, "
            "tipo_servicio VARCHAR, contacto VARCHAR, telefono_email VARCHAR, "
            "estado VARCHAR, user_id INTEGER)"
        ))
        conn.execute(text(
            "INSERT INTO solicitudes (id, empresa, fecha_evento, hora_inicio, hora_fin, "
            "ciudad, direccion, cantidad_recreadores, cantidad_personas, tipo_publico, "
            "tipo_servicio, contacto, telefono_email, estado, user_id) VALUES "
            "(1, 'Banco Agrario', '2026-12-30', '09:00', '11:00', 'Ibagué', 'Cra 5', "
            "1, 20, 'Adultos', 'Rumba', 'Ana', '300', 'pendiente', 1)"
        ))
        conn.commit()

    primero = aplicar_migraciones(engine)
    segundo = aplicar_migraciones(engine)
    assert primero["errores"] == []
    assert segundo["errores"] == []
    assert "solicitudes.hora_inicio_original" in primero["aplicadas"]
    assert "solicitudes.hora_fin_original" in primero["aplicadas"]
    assert "solicitudes.hora_inicio_original" not in segundo["aplicadas"]

    cols = {c["name"] for c in inspect(engine).get_columns("solicitudes")}
    assert "hora_inicio_original" in cols
    assert "hora_fin_original" in cols
    with engine.connect() as conn:
        fila = conn.execute(text(
            "SELECT hora_inicio, hora_fin, hora_inicio_original, hora_fin_original "
            "FROM solicitudes WHERE id = 1"
        )).one()
    assert fila[0] == "09:00"
    assert fila[1] == "11:00"
    assert fila[2] is None
    assert fila[3] is None


def test_asignar_ampliando_horas_guarda_original_e_historial(client, mundo, db):
    ha = login(client, "admin")
    sol = _crear_pendiente(client, ha)
    r = client.patch(
        f"/solicitudes/{sol['id']}/estado",
        json={
            "estado": "programado",
            "recreador_ids": [mundo["rec1"].id],
            "hora_inicio": "09:00",
            "hora_fin": "12:30",
            "motivo_cambio_horario": "Montaje",
        },
        headers=ha,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["hora_inicio"] == "09:00"
    assert data["hora_fin"] == "12:30"
    assert data["hora_inicio_original"] == "09:00"
    assert data["hora_fin_original"] == "11:00"

    evento = (
        db.query(SolicitudEvento)
        .filter(
            SolicitudEvento.solicitud_id == sol["id"],
            SolicitudEvento.accion == ACCION_HORARIO_AJUSTADO_ASIGNACION,
        )
        .first()
    )
    assert evento is not None
    assert evento.actor_id == mundo["admin"].id
    assert "09:00–11:00 → 09:00–12:30" in (evento.motivo or "")
    assert "Montaje" in (evento.motivo or "")

    detalle = client.get(f"/solicitudes/{sol['id']}", headers=ha).json()
    assert detalle["hora_inicio_original"] == "09:00"
    assert detalle["hora_fin_original"] == "11:00"


def test_asignar_reduciendo_horas_y_segundo_ajuste_no_pisa_original(client, mundo, db):
    ha = login(client, "admin")
    sol = _crear_pendiente(client, ha, hora_inicio="08:00", hora_fin="12:00")
    primera = client.patch(
        f"/solicitudes/{sol['id']}/estado",
        json={
            "estado": "programado",
            "recreador_ids": [mundo["rec1"].id],
            "hora_inicio": "09:00",
            "hora_fin": "11:00",
        },
        headers=ha,
    )
    assert primera.status_code == 200, primera.text
    assert primera.json()["hora_inicio_original"] == "08:00"
    assert primera.json()["hora_fin_original"] == "12:00"

    segunda = client.patch(
        f"/solicitudes/{sol['id']}/estado",
        json={
            "estado": "programado",
            "recreador_ids": [mundo["rec1"].id],
            "hora_inicio": "09:30",
            "hora_fin": "11:30",
        },
        headers=ha,
    )
    assert segunda.status_code == 200, segunda.text
    data = segunda.json()
    assert data["hora_inicio"] == "09:30"
    assert data["hora_fin"] == "11:30"
    assert data["hora_inicio_original"] == "08:00"
    assert data["hora_fin_original"] == "12:00"

    eventos = (
        db.query(SolicitudEvento)
        .filter(
            SolicitudEvento.solicitud_id == sol["id"],
            SolicitudEvento.accion == ACCION_HORARIO_AJUSTADO_ASIGNACION,
        )
        .all()
    )
    assert len(eventos) == 2


def test_rechazo_hora_fin_menor_o_igual(client, mundo):
    ha = login(client, "admin")
    sol = _crear_pendiente(client, ha)
    for inicio, fin in (("11:00", "11:00"), ("12:00", "10:00")):
        r = client.patch(
            f"/solicitudes/{sol['id']}/estado",
            json={
                "estado": "programado",
                "recreador_ids": [mundo["rec1"].id],
                "hora_inicio": inicio,
                "hora_fin": fin,
            },
            headers=ha,
        )
        assert r.status_code in (400, 422), r.text

    actual = client.get(f"/solicitudes/{sol['id']}", headers=ha).json()
    assert actual["estado"] == "pendiente"
    assert actual["hora_inicio"] == "09:00"
    assert actual["hora_fin"] == "11:00"
    assert actual["hora_inicio_original"] is None


def test_conflicto_usa_horario_ampliado(client, mundo):
    ha = login(client, "admin")
    ocupada = _crear_pendiente(
        client, ha, empresa="Alpina S.A.", hora_inicio="11:00", hora_fin="13:00",
    )
    asignar = client.patch(
        f"/solicitudes/{ocupada['id']}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=ha,
    )
    assert asignar.status_code == 200, asignar.text

    libre = _crear_pendiente(client, ha, hora_inicio="09:00", hora_fin="11:00")
    original = client.get(
        f"/solicitudes/{libre['id']}/validacion",
        params={"recreador_ids": str(mundo["rec1"].id)},
        headers=ha,
    )
    assert original.status_code == 200, original.text
    assert original.json()["hay_conflicto"] is False

    ampliado = client.get(
        f"/solicitudes/{libre['id']}/validacion",
        params={
            "recreador_ids": str(mundo["rec1"].id),
            "hora_inicio": "09:00",
            "hora_fin": "12:00",
        },
        headers=ha,
    )
    assert ampliado.status_code == 200, ampliado.text
    data = ampliado.json()
    assert data["hay_conflicto"] is True
    conflictos = data["recreadores"][0]["conflictos"]
    assert any(c["solicitud_id"] == ocupada["id"] for c in conflictos)
    assert data["recreadores"][0]["horas_nuevas"] == 3.0

    invalido = client.get(
        f"/solicitudes/{libre['id']}/validacion",
        params={
            "recreador_ids": str(mundo["rec1"].id),
            "hora_inicio": "12:00",
            "hora_fin": "11:00",
        },
        headers=ha,
    )
    assert invalido.status_code == 400


def test_roles_autorizados_pueden_ajustar_y_otros_no(client, mundo):
    ha = login(client, "admin")
    hs = login(client, "superadmin")
    hr = login(client, "recre1")
    hp = login(client, "promo1")

    sol_sec = _crear_pendiente(client, ha)
    r_sec = client.patch(
        f"/solicitudes/{sol_sec['id']}/estado",
        json={
            "estado": "programado",
            "recreador_ids": [mundo["rec1"].id],
            "hora_inicio": "08:30",
            "hora_fin": "11:00",
        },
        headers=ha,
    )
    assert r_sec.status_code == 200, r_sec.text
    assert r_sec.json()["hora_fin_original"] == "11:00"

    sol_jefe = _crear_pendiente(client, ha, hora_inicio="14:00", hora_fin="16:00")
    r_jefe = client.patch(
        f"/solicitudes/{sol_jefe['id']}/estado",
        json={
            "estado": "programado",
            "recreador_ids": [mundo["rec2"].id],
            "hora_inicio": "14:00",
            "hora_fin": "17:00",
        },
        headers=hs,
    )
    assert r_jefe.status_code == 200, r_jefe.text
    assert r_jefe.json()["hora_inicio_original"] == "14:00"
    assert r_jefe.json()["hora_fin"] == "17:00"

    sol_bloq = _crear_pendiente(client, ha, hora_inicio="18:00", hora_fin="19:00")
    for headers in (hr, hp):
        prohibido = client.patch(
            f"/solicitudes/{sol_bloq['id']}/estado",
            json={
                "estado": "programado",
                "recreador_ids": [mundo["rec1"].id],
                "hora_inicio": "18:00",
                "hora_fin": "20:00",
            },
            headers=headers,
        )
        assert prohibido.status_code == 403

    db_sol = mundo  # keep fixture used
    assert db_sol["admin"].cargo == "Secretaria de Recreación"
    assert db_sol["superadmin"].cargo == "Jefe de Recreación"


def test_asignar_sin_cambiar_hora_no_llena_original(client, mundo, db):
    ha = login(client, "admin")
    sol = _crear_pendiente(client, ha)
    r = client.patch(
        f"/solicitudes/{sol['id']}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=ha,
    )
    assert r.status_code == 200, r.text
    assert r.json()["hora_inicio_original"] is None
    assert r.json()["hora_fin_original"] is None
    eventos = (
        db.query(SolicitudEvento)
        .filter(
            SolicitudEvento.solicitud_id == sol["id"],
            SolicitudEvento.accion == ACCION_HORARIO_AJUSTADO_ASIGNACION,
        )
        .all()
    )
    assert eventos == []
    orm = db.query(Solicitud).filter(Solicitud.id == sol["id"]).first()
    db.refresh(orm)
    assert orm.hora_inicio == "09:00"
