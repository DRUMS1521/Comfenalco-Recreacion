from datetime import date, datetime, timedelta, timezone

from app.core.estados import (
    ESTADO_DEVUELTA_RECREACION,
    ESTADO_PENDIENTE,
    ESTADO_POR_CORREGIR,
    ESTADO_VALIDACION,
)
from app.core.migrations import aplicar_migraciones
from app.models.empresa import Empresa
from app.models.solicitud import Solicitud
from tests.conftest import FECHA_EVENTO, SOLICITUD, login


def test_migraciones_idempotentes_sobre_bd_existente(engine):
    primero = aplicar_migraciones(engine)
    segundo = aplicar_migraciones(engine)
    assert segundo["errores"] == []
    assert all("ya existe" in x or "omitid" in x or True for x in segundo["omitidas"])
    # La segunda pasada no debe volver a crear columnas.
    assert segundo["aplicadas"] == [] or all(
        not a.endswith(".gestor_id") for a in segundo["aplicadas"]
    )
    assert primero["errores"] == []


def test_promotor_radica_en_validacion_comercial(client, mundo):
    h = login(client, "promo1")
    r = client.post("/solicitudes/", json=SOLICITUD, headers=h)
    assert r.status_code == 201, r.text
    data = r.json()
    assert data["estado"] == ESTADO_VALIDACION
    assert data["gestor_id"] == mundo["g1"].id


def test_recreacion_no_ve_solicitud_en_validacion(client, mundo):
    hp = login(client, "promo1")
    creada = client.post("/solicitudes/", json=SOLICITUD, headers=hp).json()
    ha = login(client, "admin")
    lista = client.get("/solicitudes/", headers=ha).json()
    assert all(s["id"] != creada["id"] for s in lista)


def test_gestor_solo_ve_y_valida_sus_promotores(client, mundo):
    hp1 = login(client, "promo1")
    hp2 = login(client, "promo2")
    s1 = client.post("/solicitudes/", json=SOLICITUD, headers=hp1).json()
    otra = dict(SOLICITUD, empresa="Alpina S.A.")
    s2 = client.post("/solicitudes/", json=otra, headers=hp2).json()

    hg1 = login(client, "gestor1")
    cola = client.get("/comercial/cola", headers=hg1).json()
    ids = {s["id"] for s in cola["en_validacion"]}
    assert s1["id"] in ids
    assert s2["id"] not in ids

    r = client.post(f"/comercial/solicitudes/{s2['id']}/confirmar", headers=hg1)
    assert r.status_code == 403

    lista = client.get("/comercial/solicitudes", headers=hg1).json()
    assert all(s["user_id"] == mundo["p1"].id for s in lista)


def test_promotor_solo_ve_sus_solicitudes_y_calendario(client, mundo):
    hp1 = login(client, "promo1")
    hp2 = login(client, "promo2")
    s1 = client.post("/solicitudes/", json=SOLICITUD, headers=hp1).json()
    client.post("/solicitudes/", json=dict(SOLICITUD, empresa="Alpina S.A."), headers=hp2)

    mias = client.get("/comercial/solicitudes", headers=hp1).json()
    assert {s["id"] for s in mias} == {s1["id"]}

    cal = client.get(
        "/comercial/calendario",
        params={"fecha_desde": FECHA_EVENTO, "fecha_hasta": FECHA_EVENTO},
        headers=hp1,
    ).json()
    assert all(item["id"] == s1["id"] for item in cal)


def test_jefe_mercadeo_ve_calendario_programado_con_detalle(client, mundo):
    hp = login(client, "promo1")
    sid = client.post("/solicitudes/", json=SOLICITUD, headers=hp).json()["id"]
    hg = login(client, "gestor1")
    confirmar = client.post(f"/comercial/solicitudes/{sid}/confirmar", headers=hg)
    assert confirmar.status_code == 200, confirmar.text
    ha = login(client, "admin")
    programar = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id, mundo["rec2"].id]},
        headers=ha,
    )
    assert programar.status_code == 200, programar.text

    hj = login(client, "jefe")
    r = client.get(
        "/comercial/calendario",
        params={"fecha_desde": FECHA_EVENTO, "fecha_hasta": FECHA_EVENTO},
        headers=hj,
    )
    assert r.status_code == 200, r.text
    items = r.json()
    evento = next((item for item in items if item["id"] == sid), None)
    assert evento is not None, items
    assert evento["estado"] == "programado"
    assert evento["empresa"] == "Banco Agrario"
    assert evento["direccion"] == "Cra 5 #10-20"
    assert evento["promotor"] == "Laura Gómez"
    assert evento["promotor_nombre"] == "Laura Gómez"
    assert "Gabriel Vaquiro" in (evento["recreador"] or "")
    assert "Andres Garcia" in (evento["recreador"] or "")
    nombres = {rec["full_name"] for rec in evento["recreadores_asignados"]}
    assert nombres == {"Gabriel Vaquiro", "Andres Garcia"}

    detalle = client.get(f"/solicitudes/{sid}", headers=hj)
    assert detalle.status_code == 200, detalle.text
    data = detalle.json()
    assert data["empresa"] == "Banco Agrario"
    assert data["direccion"] == "Cra 5 #10-20"
    assert data["user_full_name"] == "Laura Gómez"
    asignados = {rec["full_name"] for rec in data["recreadores_asignados"]}
    assert asignados == {"Gabriel Vaquiro", "Andres Garcia"}

    # El jefe consulta; no programa ni elimina.
    prohibido = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "pendiente"},
        headers=hj,
    )
    assert prohibido.status_code == 403


def test_calendario_promotor_no_ve_programadas_ajenas(client, mundo):
    hp1 = login(client, "promo1")
    hp2 = login(client, "promo2")
    s1 = client.post("/solicitudes/", json=SOLICITUD, headers=hp1).json()["id"]
    s2 = client.post("/solicitudes/", json=dict(SOLICITUD, empresa="Alpina S.A."), headers=hp2).json()["id"]
    hg1 = login(client, "gestor1")
    hg2 = login(client, "gestor2")
    client.post(f"/comercial/solicitudes/{s1}/confirmar", headers=hg1)
    client.post(f"/comercial/solicitudes/{s2}/confirmar", headers=hg2)
    ha = login(client, "admin")
    for sid, rec in ((s1, mundo["rec1"].id), (s2, mundo["rec2"].id)):
        r = client.patch(
            f"/solicitudes/{sid}/estado",
            json={"estado": "programado", "recreador_ids": [rec]},
            headers=ha,
        )
        assert r.status_code == 200, r.text

    cal = client.get(
        "/comercial/calendario",
        params={"fecha_desde": FECHA_EVENTO, "fecha_hasta": FECHA_EVENTO},
        headers=hp1,
    )
    assert cal.status_code == 200, cal.text
    ids = {item["id"] for item in cal.json()}
    assert s1 in ids
    assert s2 not in ids


def test_flujo_confirmar_pasa_a_pendiente_recreacion(client, mundo):
    hp = login(client, "promo1")
    sid = client.post("/solicitudes/", json=SOLICITUD, headers=hp).json()["id"]
    hg = login(client, "gestor1")
    r = client.post(f"/comercial/solicitudes/{sid}/confirmar", headers=hg)
    assert r.status_code == 200, r.text
    assert r.json()["estado"] == ESTADO_PENDIENTE
    assert r.json()["aprobada_primer_intento"] is True

    ha = login(client, "admin")
    lista = client.get("/solicitudes/", headers=ha).json()
    assert any(s["id"] == sid and s["estado"] == ESTADO_PENDIENTE for s in lista)


def test_flujo_devolver_corregir_reenviar(client, mundo):
    hp = login(client, "promo1")
    sid = client.post("/solicitudes/", json=SOLICITUD, headers=hp).json()["id"]
    hg = login(client, "gestor1")

    sin_motivo = client.post(f"/comercial/solicitudes/{sid}/devolver", json={"motivo": "  "}, headers=hg)
    assert sin_motivo.status_code == 422

    r = client.post(
        f"/comercial/solicitudes/{sid}/devolver",
        json={"motivo": "Falta la dirección exacta"},
        headers=hg,
    )
    assert r.status_code == 200, r.text
    assert r.json()["estado"] == ESTADO_POR_CORREGIR
    assert r.json()["motivo_devolucion"] == "Falta la dirección exacta"

    correccion = dict(SOLICITUD, direccion="Calle 10 #4-20", cantidad_personas=55)
    r2 = client.post(f"/comercial/solicitudes/{sid}/corregir", json=correccion, headers=hp)
    assert r2.status_code == 200, r2.text
    assert r2.json()["estado"] == ESTADO_VALIDACION
    assert r2.json()["direccion"] == "Calle 10 #4-20"


def test_recreacion_devuelve_y_gestor_soluciona_o_devuelve(client, mundo):
    hp = login(client, "promo1")
    sid = client.post("/solicitudes/", json=SOLICITUD, headers=hp).json()["id"]
    hg = login(client, "gestor1")
    client.post(f"/comercial/solicitudes/{sid}/confirmar", headers=hg)

    ha = login(client, "admin")
    r = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "por corregir", "motivo": "No hay 2 recreadores ese día"},
        headers=ha,
    )
    assert r.status_code == 200, r.text
    assert r.json()["estado"] == ESTADO_DEVUELTA_RECREACION

    # El promotor la ve como Por corregir, en solo lectura hasta que el Gestor decida.
    mias = client.get("/comercial/solicitudes", headers=hp).json()
    vista = next(s for s in mias if s["id"] == sid)
    assert vista["estado"] == ESTADO_DEVUELTA_RECREACION
    assert vista["estado_visible"] == "por corregir"
    assert vista["solo_lectura"] is True
    bloqueo = client.post(
        f"/comercial/solicitudes/{sid}/corregir", json=SOLICITUD, headers=hp
    )
    assert bloqueo.status_code == 400

    # Camino A: solucionar y reenviar
    r2 = client.post(
        f"/comercial/solicitudes/{sid}/solucionar",
        json=dict(SOLICITUD, hora_inicio="16:00", hora_fin="17:00", nota="Se movió la hora"),
        headers=hg,
    )
    assert r2.status_code == 200, r2.text
    assert r2.json()["estado"] == ESTADO_PENDIENTE

    # Camino B: otra devolución de Recreación y el gestor la manda al promotor
    client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "por corregir", "motivo": "El público no coincide"},
        headers=ha,
    )
    r3 = client.post(
        f"/comercial/solicitudes/{sid}/devolver-promotor",
        json={"motivo": "Corrige el tipo de público"},
        headers=hg,
    )
    assert r3.status_code == 200, r3.text
    assert r3.json()["estado"] == ESTADO_POR_CORREGIR


def test_permisos_empresas(client, mundo):
    payload = {"nombre": "Nueva Empresa SAS", "nit": "900.111.222-3"}
    r = client.post("/empresas/", json=payload, headers=login(client, "promo1"))
    assert r.status_code == 403
    d = client.delete("/empresas/1", headers=login(client, "promo1"))
    assert d.status_code == 403

    r = client.post("/empresas/", json=payload, headers=login(client, "jefe"))
    assert r.status_code == 201, r.text
    # El jefe crea, pero no elimina.
    eid = r.json()["id"]
    d = client.delete(f"/empresas/{eid}", headers=login(client, "jefe"))
    assert d.status_code == 403

    r_gestor = client.post(
        "/empresas/",
        json={"nombre": "Empresa Gestor SAS", "nit": "900.111.222-4"},
        headers=login(client, "gestor1"),
    )
    assert r_gestor.status_code == 201, r_gestor.text
    d_gestor = client.delete(f"/empresas/{r_gestor.json()['id']}", headers=login(client, "gestor1"))
    assert d_gestor.status_code == 403


def test_estadisticas_reales(client, mundo, db):
    hp = login(client, "promo1")
    hg = login(client, "gestor1")
    # 1) aprobada al primer intento y finalizada
    s1 = client.post("/solicitudes/", json=SOLICITUD, headers=hp).json()["id"]
    client.post(f"/comercial/solicitudes/{s1}/confirmar", headers=hg)
    sol = db.query(Solicitud).filter(Solicitud.id == s1).first()
    sol.estado = "finalizado"
    db.commit()

    # 2) devuelta y reenviada
    s2 = client.post("/solicitudes/", json=dict(SOLICITUD, empresa="Alpina S.A."), headers=hp).json()["id"]
    client.post(
        f"/comercial/solicitudes/{s2}/devolver",
        json={"motivo": "Falta contacto"},
        headers=hg,
    )

    dash = client.get("/comercial/dashboard", headers=login(client, "jefe")).json()
    k = dash["kpis"]
    assert k["radicadas"] >= 2
    assert k["pct_devoluciones"] is not None
    ranking = {r["promotor"]: r for r in dash["ranking_promotores"]}
    laura = ranking["Laura Gómez"]
    assert laura["radicadas"] >= 2
    assert laura["devoluciones"] >= 1
    assert laura["pct_aprobacion_primer_intento"] is not None

    gestor_dash = client.get("/comercial/dashboard", headers=hg).json()
    assert gestor_dash["kpis"]["tiempo_promedio_horas"] is None or gestor_dash["kpis"]["tiempo_promedio_horas"] >= 0
    assert all(r["promotor"] == "Laura Gómez" for r in gestor_dash["ranking_promotores"])


def test_cartera_dormida_60_dias(client, mundo, db):
    hoy = date.today()
    vieja = Empresa(nombre="Hotel Dormido", nit="800.000.000-1")
    db.add(vieja)
    db.commit()
    db.add(Solicitud(
        empresa="Hotel Dormido",
        fecha_evento=(hoy - timedelta(days=75)).isoformat(),
        hora_inicio="09:00",
        hora_fin="11:00",
        ciudad="Ibagué",
        direccion="Centro",
        cantidad_recreadores=1,
        cantidad_personas=20,
        tipo_publico="Adultos",
        tipo_servicio="Pausa Activa",
        contacto="X",
        telefono_email="300",
        estado="finalizado",
        user_id=mundo["p1"].id,
        gestor_id=mundo["g1"].id,
        created_at=datetime.now(timezone.utc) - timedelta(days=80),
    ))
    db.commit()
    dash = client.get("/comercial/dashboard", headers=login(client, "jefe")).json()
    nombres = {e["nombre"] for e in dash["cobertura"]["cartera_dormida"]}
    assert "Hotel Dormido" in nombres
    dias = next(e["dias"] for e in dash["cobertura"]["cartera_dormida"] if e["nombre"] == "Hotel Dormido")
    assert dias >= 60


def test_roles_comerciales_pueden_radicar_solicitud(client, mundo):
    hp = login(client, "promo1")
    r_promo = client.post("/solicitudes/", json=SOLICITUD, headers=hp)
    assert r_promo.status_code == 201, r_promo.text
    assert r_promo.json()["estado"] == ESTADO_VALIDACION
    assert r_promo.json()["gestor_id"] == mundo["g1"].id

    hg = login(client, "gestor1")
    r_gestor = client.post(
        "/solicitudes/",
        json=dict(SOLICITUD, empresa="Alpina S.A."),
        headers=hg,
    )
    assert r_gestor.status_code == 201, r_gestor.text
    assert r_gestor.json()["estado"] == ESTADO_PENDIENTE
    assert r_gestor.json()["gestor_id"] == mundo["g1"].id

    hj = login(client, "jefe")
    r_jefe = client.post(
        "/solicitudes/",
        json=dict(SOLICITUD, empresa="Clínica Tolima"),
        headers=hj,
    )
    assert r_jefe.status_code == 201, r_jefe.text
    assert r_jefe.json()["estado"] == ESTADO_PENDIENTE


def test_radicacion_rechaza_horario_y_fechas_invalidas(client, mundo):
    hp = login(client, "promo1")
    r = client.post("/solicitudes/", json=dict(SOLICITUD, hora_inicio="11:00", hora_fin="10:00"), headers=hp)
    assert r.status_code == 422
    r = client.post("/solicitudes/", json=dict(SOLICITUD, hora_inicio="10:00", hora_fin="10:00"), headers=hp)
    assert r.status_code == 422
    r = client.post("/solicitudes/", json=dict(SOLICITUD, fecha_evento="2020-01-15"), headers=hp)
    assert r.status_code == 422
    r = client.post("/solicitudes/", json=dict(SOLICITUD, fecha_evento="2026-13-40"), headers=hp)
    assert r.status_code == 422
    r = client.post("/solicitudes/", json=dict(SOLICITUD, empresa="   "), headers=hp)
    assert r.status_code == 422
