"""Paginación en SQL, filtros de tipo y KPIs del listado de solicitudes."""
from datetime import date, timedelta

from app.core.estados import (
    ESTADO_FINALIZADO,
    ESTADO_PENDIENTE,
    ESTADO_POR_CORREGIR,
    ESTADO_PROGRAMADO,
    ESTADO_REPROG_RECREACION,
    PREFIJO_RECHAZO_REPROGRAMACION,
    ACCION_REPROGRAMACION_SOLICITADA,
)
from app.models.solicitud import Solicitud, SolicitudEvento, SolicitudReprogramacion
from tests.conftest import login


def _semana_actual():
    hoy = date.today()
    lunes = hoy - timedelta(days=hoy.weekday())
    return lunes, lunes + timedelta(days=6)


def _crear(db, user_id, **kwargs):
    data = dict(
        empresa="Banco Agrario",
        fecha_evento="2026-12-22",
        hora_inicio="08:00",
        hora_fin="09:00",
        ciudad="Ibagué",
        direccion="Cra 5 #10-20",
        cantidad_recreadores=1,
        cantidad_personas=20,
        tipo_publico="Adultos",
        tipo_servicio="Pausa Activa",
        contacto="Ana Pérez",
        telefono_email="3001234567",
        estado=ESTADO_PENDIENTE,
        user_id=user_id,
    )
    data.update(kwargs)
    sol = Solicitud(**data)
    db.add(sol)
    db.flush()
    return sol


def _sembrar(db, mundo):
    """25+ solicitudes mezclando nuevas, reprogramaciones y estados."""
    uid = mundo["p1"].id
    creadas = []

    for i in range(18):
        creadas.append(_crear(
            db, uid,
            empresa=f"Empresa Nueva {i:02d}",
            fecha_evento=f"2026-12-{(i % 20) + 1:02d}",
            hora_inicio=f"{8 + (i % 8):02d}:00",
            hora_fin=f"{9 + (i % 8):02d}:00",
            ciudad="Ibagué" if i % 2 == 0 else "Espinal",
            tipo_servicio="Pausa Activa" if i % 3 else "Rumba Kids",
            direccion=f"Calle {i} #1-10",
            estado=ESTADO_PENDIENTE if i < 12 else ESTADO_PROGRAMADO,
        ))

    # Reprogramación pendiente de Recreación
    repro_pendiente = _crear(
        db, uid,
        empresa="Reprog Pendiente SAS",
        fecha_evento="2026-12-18",
        ciudad="Ibagué",
        tipo_servicio="Cardio Rumba",
        estado=ESTADO_REPROG_RECREACION,
        motivo_reprogramacion="Cambio de sede",
    )
    db.add(SolicitudReprogramacion(
        solicitud_id=repro_pendiente.id, version=1,
        fecha_evento_anterior="2026-12-10", fecha_evento_nueva="2026-12-18",
        motivo="Cambio de sede", estado_circuito=ESTADO_REPROG_RECREACION,
        solicitado_por_id=uid,
    ))
    db.add(SolicitudEvento(
        solicitud_id=repro_pendiente.id, actor_id=uid,
        accion=ACCION_REPROGRAMACION_SOLICITADA,
        estado_anterior=ESTADO_PROGRAMADO, estado_nuevo=ESTADO_REPROG_RECREACION,
    ))
    creadas.append(repro_pendiente)

    # Ya reprogramada y vuelta a programado (historial)
    repro_ok = _crear(
        db, uid,
        empresa="Reprog Aprobada Ltda",
        fecha_evento="2026-12-20",
        ciudad="Melgar",
        tipo_servicio="Dance Ball Fit",
        estado=ESTADO_PROGRAMADO,
        motivo_reprogramacion="Nueva fecha pedida por la empresa",
    )
    db.add(SolicitudReprogramacion(
        solicitud_id=repro_ok.id, version=1,
        fecha_evento_anterior="2026-12-05", fecha_evento_nueva="2026-12-20",
        motivo="Nueva fecha pedida por la empresa", estado_circuito=ESTADO_PROGRAMADO,
        solicitado_por_id=uid,
    ))
    creadas.append(repro_ok)

    # Reprogramación rechazada: queda por corregir
    repro_rechazo = _crear(
        db, uid,
        empresa="Reprog Rechazada SA",
        fecha_evento="2026-12-21",
        ciudad="Ibagué",
        tipo_servicio="Pausa Activa",
        estado=ESTADO_POR_CORREGIR,
        motivo_congelacion="No hay recreadores",
        motivo_devolucion=f"{PREFIJO_RECHAZO_REPROGRAMACION}. No hay recreadores",
    )
    db.add(SolicitudReprogramacion(
        solicitud_id=repro_rechazo.id, version=1,
        fecha_evento_anterior="2026-12-08", fecha_evento_nueva="2026-12-21",
        motivo="Cambio interno", estado_circuito=ESTADO_POR_CORREGIR,
        motivo_rechazo="No hay recreadores", solicitado_por_id=uid,
    ))
    creadas.append(repro_rechazo)

    # Por corregir normal (no es reprogramación)
    creadas.append(_crear(
        db, uid,
        empresa="Corregir Normal",
        fecha_evento="2026-12-19",
        estado=ESTADO_POR_CORREGIR,
        motivo_devolucion="Falta el número de recreadores",
    ))

    lunes, _ = _semana_actual()
    creadas.append(_crear(
        db, uid,
        empresa="Finalizada Semana",
        fecha_evento=lunes.isoformat(),
        estado=ESTADO_FINALIZADO,
    ))
    creadas.append(_crear(
        db, uid,
        empresa="Finalizada Antigua",
        fecha_evento="2026-01-10",
        estado=ESTADO_FINALIZADO,
    ))
    creadas.append(_crear(
        db, uid,
        empresa="Tarea Administrativa",
        fecha_evento="2026-12-15",
        estado=ESTADO_PENDIENTE,
        categoria_origen="administrativo",
    ))
    # Extra nuevas para superar 25 filas visibles
    for i in range(6):
        creadas.append(_crear(
            db, uid,
            empresa=f"Extra Nueva {i}",
            fecha_evento=f"2026-11-{(i % 9) + 10:02d}",
            estado=ESTADO_PENDIENTE,
            ciudad="Honda",
        ))

    db.commit()
    return creadas


def test_listado_completo_sigue_siendo_lista(client, db, mundo):
    _sembrar(db, mundo)
    r = client.get("/solicitudes/", headers=login(client, "admin"))
    assert r.status_code == 200
    data = r.json()
    assert isinstance(data, list)
    assert len(data) >= 25


def test_paginacion_pagina_1_y_2(client, db, mundo):
    _sembrar(db, mundo)
    h = login(client, "admin")
    p1 = client.get("/solicitudes/paginadas", headers=h, params={"page": 1, "page_size": 10, "estado": "todas"})
    assert p1.status_code == 200, p1.text
    body1 = p1.json()
    assert body1["page"] == 1
    assert body1["page_size"] == 10
    assert len(body1["items"]) == 10
    assert body1["total"] >= 25
    assert body1["total_pages"] == body1["pages"]
    assert body1["total_pages"] == -(-body1["total"] // 10)
    ids1 = [s["id"] for s in body1["items"]]

    p2 = client.get("/solicitudes/paginadas", headers=h, params={"page": 2, "page_size": 10, "estado": "todas"})
    body2 = p2.json()
    assert body2["page"] == 2
    assert len(body2["items"]) == 10
    ids2 = [s["id"] for s in body2["items"]]
    assert set(ids1).isdisjoint(ids2)
    assert body2["total"] == body1["total"]


def test_page_size_default_20_y_valores_permitidos(client, db, mundo):
    _sembrar(db, mundo)
    h = login(client, "admin")
    r = client.get("/solicitudes/paginadas", headers=h, params={"estado": "todas"})
    assert r.status_code == 200
    body = r.json()
    assert body["page_size"] == 20
    assert len(body["items"]) == 20

    malo = client.get("/solicitudes/paginadas", headers=h, params={"page_size": 15})
    assert malo.status_code == 400


def test_filtro_colas_solicitudes_por_programar_y_por_reprogramar(client, db, mundo):
    _sembrar(db, mundo)
    h = login(client, "admin")
    todas = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"page_size": 100, "estado": "todas", "tipo_solicitud": "todas"},
    ).json()
    por_programar = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"page_size": 100, "estado": "todas", "tipo_solicitud": "por_programar"},
    ).json()
    por_reprogramar = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"page_size": 100, "estado": "todas", "tipo_solicitud": "por_reprogramar"},
    ).json()
    alias_nuevas = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"page_size": 100, "estado": "todas", "tipo_solicitud": "nuevas"},
    ).json()
    alias_repros = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"page_size": 100, "estado": "todas", "tipo_solicitud": "reprogramaciones"},
    ).json()

    empresas_programar = {s["empresa"] for s in por_programar["items"]}
    empresas_reprogramar = {s["empresa"] for s in por_reprogramar["items"]}
    assert todas["total"] >= 25
    assert all(s["estado"] == "pendiente" for s in por_programar["items"])
    assert "Empresa Nueva 00" in empresas_programar
    assert "Reprog Pendiente SAS" not in empresas_programar
    assert "Reprog Aprobada Ltda" not in empresas_programar
    assert "Reprog Rechazada SA" not in empresas_programar
    assert "Finalizada Semana" not in empresas_programar
    assert "Finalizada Antigua" not in empresas_programar
    assert por_programar["total"] >= 12

    assert "Reprog Pendiente SAS" in empresas_reprogramar
    assert "Reprog Rechazada SA" in empresas_reprogramar
    assert "Reprog Aprobada Ltda" not in empresas_reprogramar
    assert "Corregir Normal" not in empresas_reprogramar
    assert "Empresa Nueva 00" not in empresas_reprogramar
    assert all(
        s["estado"] in ("reprogramacion por aprobar", "por corregir")
        for s in por_reprogramar["items"]
    )
    assert por_reprogramar["total"] >= 2
    assert alias_nuevas["total"] == por_programar["total"]
    assert alias_repros["total"] == por_reprogramar["total"]


def test_cola_por_programar_ignora_kpi_incompatible(client, db, mundo):
    _sembrar(db, mundo)
    h = login(client, "admin")
    contradiccion = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"page_size": 100, "estado": "finalizado", "tipo_solicitud": "por_programar"},
    ).json()
    kpis = client.get("/solicitudes/kpis", headers=h).json()
    assert contradiccion["total"] >= 12
    assert all(s["estado"] == "pendiente" for s in contradiccion["items"])
    assert contradiccion["kpis"]["pendientes"] == kpis["pendientes"]
    assert contradiccion["kpis"]["finalizadas_total"] == kpis["finalizadas_total"]
    assert kpis["pendientes"] >= 12
    assert kpis["finalizadas_total"] == 2


def test_combinacion_estado_busqueda_fechas_admin_y_orden(client, db, mundo):
    _sembrar(db, mundo)
    h = login(client, "admin")

    pendientes = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"estado": "pendiente", "page_size": 100},
    ).json()
    assert pendientes["total"] >= 12
    assert all(s["estado"] == "pendiente" for s in pendientes["items"])

    busqueda = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"q": "honda", "estado": "todas", "page_size": 100},
    ).json()
    assert busqueda["total"] >= 6
    assert all(s["ciudad"].lower() == "honda" for s in busqueda["items"])

    servicio = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"q": "rumba kids", "estado": "todas", "page_size": 100},
    ).json()
    assert servicio["total"] >= 1
    assert all("rumba kids" in s["tipo_servicio"].lower() for s in servicio["items"])

    rango = client.get(
        "/solicitudes/paginadas", headers=h,
        params={
            "estado": "todas", "page_size": 100,
            "fecha_desde": "2026-12-18", "fecha_hasta": "2026-12-21",
        },
    ).json()
    assert rango["total"] >= 3
    assert all("2026-12-18" <= s["fecha_evento"] <= "2026-12-21" for s in rango["items"])

    sin_admin = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"estado": "todas", "page_size": 100, "incluir_administrativas": False},
    ).json()
    con_admin = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"estado": "todas", "page_size": 100, "incluir_administrativas": True},
    ).json()
    assert con_admin["total"] == sin_admin["total"] + 1
    assert any(s["empresa"] == "Tarea Administrativa" for s in con_admin["items"])
    assert all(s["empresa"] != "Tarea Administrativa" for s in sin_admin["items"])

    asc = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"estado": "todas", "page_size": 100, "orden": "fecha_asc"},
    ).json()["items"]
    desc = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"estado": "todas", "page_size": 100, "orden": "fecha_desc"},
    ).json()["items"]
    fechas_asc = [s["fecha_evento"] for s in asc]
    fechas_desc = [s["fecha_evento"] for s in desc]
    assert fechas_asc == sorted(fechas_asc)
    assert fechas_desc == sorted(fechas_desc, reverse=True)


def test_kpis_sql_independientes_del_tamano_de_pagina(client, db, mundo):
    _sembrar(db, mundo)
    h = login(client, "admin")
    chica = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"page": 1, "page_size": 10, "estado": "pendiente"},
    ).json()
    grande = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"page": 1, "page_size": 50, "estado": "todas"},
    ).json()
    kpis_ep = client.get("/solicitudes/kpis", headers=h).json()
    resumen = client.get("/solicitudes/resumen", headers=h).json()

    assert chica["kpis"]["pendientes"] == grande["kpis"]["pendientes"] == kpis_ep["pendientes"]
    assert chica["kpis"]["programadas"] == kpis_ep["programadas"]
    assert chica["kpis"]["por_corregir"] == kpis_ep["por_corregir"]
    assert chica["kpis"]["finalizadas_semana"] == kpis_ep["finalizadas_semana"]
    assert chica["kpis"]["finalizadas_total"] == kpis_ep["finalizadas_total"]
    assert chica["kpis"]["administrativas"] == kpis_ep["administrativas"] == 1
    assert chica["kpis"]["reprogramaciones_por_aprobar"] == 1
    assert kpis_ep["pendientes"] == resumen["por_estado"].get("pendiente", 0)
    assert kpis_ep["pendientes"] >= 12
    assert kpis_ep["finalizadas_total"] == 2
    assert kpis_ep["finalizadas_semana"] == 1
    # El KPI no se recorta al tamaño de la página filtrada
    assert chica["total"] == kpis_ep["pendientes"]
    assert len(chica["items"]) == 10
    assert chica["kpis"]["pendientes"] > 10


def test_default_pendientes_y_selector_de_estado(client, db, mundo):
    _sembrar(db, mundo)
    h = login(client, "admin")
    pendientes = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"estado": "pendiente", "page_size": 20, "tipo_solicitud": "todas"},
    ).json()
    assert pendientes["total"] >= 12
    assert all(s["estado"] == "pendiente" for s in pendientes["items"])
    assert all(s["estado"] != "finalizado" for s in pendientes["items"])
    assert all(s["estado"] != "programado" for s in pendientes["items"])

    for estado in ("pendiente", "programado", "finalizado", "por corregir"):
        body = client.get(
            "/solicitudes/paginadas", headers=h,
            params={"estado": estado, "page_size": 100, "tipo_solicitud": "todas"},
        ).json()
        assert body["total"] >= 1
        assert all(s["estado"] == estado for s in body["items"])

    todas = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"estado": "todas", "page_size": 100, "tipo_solicitud": "todas"},
    ).json()
    assert todas["total"] > pendientes["total"]


def test_orden_y_paginacion_en_las_tres_colas(client, db, mundo):
    _sembrar(db, mundo)
    h = login(client, "admin")
    for tipo, estado in (
        ("todas", "pendiente"),
        ("por_programar", "todas"),
        ("por_reprogramar", "todas"),
    ):
        asc = client.get(
            "/solicitudes/paginadas", headers=h,
            params={
                "tipo_solicitud": tipo, "estado": estado,
                "page": 1, "page_size": 10, "orden": "fecha_asc",
            },
        ).json()
        desc = client.get(
            "/solicitudes/paginadas", headers=h,
            params={
                "tipo_solicitud": tipo, "estado": estado,
                "page": 1, "page_size": 10, "orden": "fecha_desc",
            },
        ).json()
        assert asc["page_size"] == 10
        fechas_asc = [s["fecha_evento"] for s in asc["items"]]
        fechas_desc = [s["fecha_evento"] for s in desc["items"]]
        assert fechas_asc == sorted(fechas_asc)
        assert fechas_desc == sorted(fechas_desc, reverse=True)
        if asc["total"] > 10:
            p2 = client.get(
                "/solicitudes/paginadas", headers=h,
                params={
                    "tipo_solicitud": tipo, "estado": estado,
                    "page": 2, "page_size": 10, "orden": "fecha_asc",
                },
            ).json()
            assert p2["page"] == 2
            assert set(s["id"] for s in asc["items"]).isdisjoint(s["id"] for s in p2["items"])
            assert p2["total"] == asc["total"]

    repros = client.get(
        "/solicitudes/paginadas", headers=h,
        params={"tipo_solicitud": "por_reprogramar", "estado": "todas", "page_size": 100},
    ).json()
    estados = {s["estado"] for s in repros["items"]}
    assert "reprogramacion por aprobar" in estados
    assert "por corregir" in estados
    assert any(s.get("reprogramaciones") for s in repros["items"] if s["estado"] == "reprogramacion por aprobar")


def test_kpis_respetan_rol_recreador(client, db, mundo):
    _sembrar(db, mundo)
    # Asigna una programada al recreador
    sol = db.query(Solicitud).filter(Solicitud.empresa == "Empresa Nueva 12").first()
    sol.recreador_id = mundo["rec1"].id
    sol.recreadores = [mundo["rec1"]]
    db.commit()

    admin_kpis = client.get("/solicitudes/kpis", headers=login(client, "admin")).json()
    rec_kpis = client.get("/solicitudes/kpis", headers=login(client, "recre1")).json()
    assert rec_kpis["programadas"] == 1
    assert rec_kpis["programadas"] < admin_kpis["programadas"]
    assert rec_kpis["pendientes"] == 0
