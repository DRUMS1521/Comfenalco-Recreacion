"""Estadísticas estrictamente por rol: nadie ve el consolidado ajeno."""
from app.core.estados import (
    ESTADO_FINALIZADO,
    ESTADO_PENDIENTE,
    ESTADO_POR_CORREGIR,
    ESTADO_PROGRAMADO,
    ESTADO_VALIDACION,
)
from app.models.solicitud import Solicitud
from tests.conftest import _user, login


def _crear(db, user_id, **kwargs):
    data = dict(
        empresa="Banco Agrario",
        fecha_evento="2026-12-10",
        hora_inicio="08:00",
        hora_fin="10:00",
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


def _asignar(db, sol, recreador):
    sol.recreador_id = recreador.id
    if recreador not in sol.recreadores:
        sol.recreadores.append(recreador)
    db.flush()


def _sembrar(db, mundo):
    p1_fin = _crear(
        db, mundo["p1"].id,
        empresa="P1 Finalizada",
        fecha_evento="2026-11-05",
        estado=ESTADO_FINALIZADO,
        tipo_servicio="Pausa Activa",
        gestor_id=mundo["g1"].id,
    )
    _asignar(db, p1_fin, mundo["rec1"])

    p1_prog = _crear(
        db, mundo["p1"].id,
        empresa="P1 Programada",
        fecha_evento="2026-12-12",
        estado=ESTADO_PROGRAMADO,
        tipo_servicio="Rumba Kids",
        gestor_id=mundo["g1"].id,
    )
    _asignar(db, p1_prog, mundo["rec1"])

    p1_val = _crear(
        db, mundo["p1"].id,
        empresa="P1 Validación",
        fecha_evento="2026-12-18",
        estado=ESTADO_VALIDACION,
        tipo_servicio="Cardio Rumba",
        gestor_id=mundo["g1"].id,
    )

    p2_fin = _crear(
        db, mundo["p2"].id,
        empresa="P2 Finalizada",
        fecha_evento="2026-11-20",
        estado=ESTADO_FINALIZADO,
        tipo_servicio="Dance Ball Fit",
        hora_inicio="09:00",
        hora_fin="12:00",
        gestor_id=mundo["g2"].id,
    )
    _asignar(db, p2_fin, mundo["rec2"])

    p2_corr = _crear(
        db, mundo["p2"].id,
        empresa="P2 Por corregir",
        fecha_evento="2026-12-08",
        estado=ESTADO_POR_CORREGIR,
        tipo_servicio="Otro",
        gestor_id=mundo["g2"].id,
    )
    _asignar(db, p2_corr, mundo["rec2"])

    rec2_only = _crear(
        db, mundo["admin"].id,
        empresa="Solo Recreador 2",
        fecha_evento="2026-12-15",
        estado=ESTADO_PROGRAMADO,
        tipo_servicio="Rumba Dorada",
    )
    _asignar(db, rec2_only, mundo["rec2"])

    db.commit()
    return {
        "p1_fin": p1_fin, "p1_prog": p1_prog, "p1_val": p1_val,
        "p2_fin": p2_fin, "p2_corr": p2_corr, "rec2_only": rec2_only,
    }


def _panel(client, username, **params):
    headers = login(client, username)
    r = client.get("/stats/panel", params=params, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def test_admin_ve_consolidado_y_puede_filtrar_recreador(client, db, mundo):
    _sembrar(db, mundo)
    data = _panel(client, "admin")
    assert data["alcance_rol"] == "consolidado_area"
    assert data["alcance_label"] == "Consolidado del área"
    assert "Consolidado" in data["alcance_badge"]
    assert data["area"] == "recreacion"
    assert data["puede_filtrar_recreador"] is True
    assert data["puede_alternar_area"] is True
    assert data["por_recreador"]
    # Admin de Recreación no opera solicitudes en validación comercial.
    assert data["total_solicitudes"] == 5
    assert data["finalizadas"] == 2
    assert data["programadas"] == 2
    assert data["por_corregir"] == 1
    assert data["pendientes"] == 0
    assert data["tasa_cumplimiento"] == 40.0
    assert data["horas_finalizadas"] == 5.0  # 2h + 3h
    assert data["promedio_horas_actividad"] == 2.5

    filtrado = _panel(client, "admin", recreador_id=mundo["rec1"].id)
    assert filtrado["total_solicitudes"] == 2
    assert filtrado["finalizadas"] == 1
    assert filtrado["programadas"] == 1
    assert filtrado["filtros_aplicados"]["recreador_id"] == mundo["rec1"].id


def test_superadmin_ve_consolidado(client, db, mundo):
    _sembrar(db, mundo)
    data = _panel(client, "superadmin")
    assert data["rol"] == "admin"
    assert data["total_solicitudes"] == 5
    assert data["puede_alternar_area"] is True


def test_recreador_solo_ve_sus_actividades_asignadas(client, db, mundo):
    _sembrar(db, mundo)
    data = _panel(client, "recre1")
    assert data["alcance_rol"] == "mis_actividades"
    assert data["alcance_label"] == "Mis actividades"
    assert data["alcance_badge"] == "Mis actividades · Recreador"
    assert data["puede_filtrar_recreador"] is False
    assert data["total_solicitudes"] == 2
    assert data["finalizadas"] == 1
    assert data["programadas"] == 1
    assert data["horas_finalizadas"] == 2.0

    otro = _panel(client, "recre2")
    assert otro["total_solicitudes"] == 3
    assert otro["finalizadas"] == 1
    assert otro["horas_finalizadas"] == 3.0


def test_recreador_ignora_recreador_id_ajeno(client, db, mundo):
    _sembrar(db, mundo)
    propio = _panel(client, "recre1")
    intento = _panel(client, "recre1", recreador_id=mundo["rec2"].id)
    assert intento["total_solicitudes"] == propio["total_solicitudes"] == 2
    assert intento["finalizadas"] == propio["finalizadas"]
    assert intento["filtros_aplicados"]["recreador_id"] is None
    assert intento["puede_filtrar_recreador"] is False


def test_promotor_solo_ve_sus_solicitudes(client, db, mundo):
    _sembrar(db, mundo)
    data = _panel(client, "promo1")
    assert data["alcance_rol"] == "mis_solicitudes"
    assert data["alcance_badge"] == "Mis solicitudes · Promotor"
    assert data["puede_filtrar_recreador"] is False
    assert data["total_solicitudes"] == 3
    assert data["finalizadas"] == 1
    assert data["programadas"] == 1
    assert data["pendientes"] == 1  # en validación comercial

    otro = _panel(client, "promo2")
    assert otro["total_solicitudes"] == 2
    assert otro["por_corregir"] == 1


def test_promotor_ignora_filtros_que_amplian_alcance(client, db, mundo):
    _sembrar(db, mundo)
    data = _panel(
        client, "promo1",
        recreador_id=mundo["rec2"].id,
    )
    assert data["total_solicitudes"] == 3
    assert data["filtros_aplicados"]["recreador_id"] is None


def test_gestor_solo_ve_solicitudes_de_sus_promotores(client, db, mundo):
    _sembrar(db, mundo)
    g1 = _panel(client, "gestor1")
    assert g1["alcance_rol"] == "equipo_comercial"
    assert g1["alcance_label"] == "Mi equipo comercial"
    assert g1["alcance_badge"] == "Mi equipo · Gestor"
    assert g1["total_solicitudes"] == 3
    assert g1["finalizadas"] == 1

    g2 = _panel(client, "gestor2")
    assert g2["total_solicitudes"] == 2
    assert g2["por_corregir"] == 1

    intento = _panel(client, "gestor1", recreador_id=mundo["rec2"].id)
    assert intento["total_solicitudes"] == 3
    assert intento["filtros_aplicados"]["recreador_id"] is None


def test_jefe_mercadeo_ve_area_comercial(client, db, mundo):
    _sembrar(db, mundo)
    data = _panel(client, "jefe")
    assert data["alcance_rol"] == "area_comercial"
    assert data["alcance_label"] == "Área comercial"
    # El jefe ve el consolidado empresarial: solicitudes de promotores y el
    # circuito comercial. La actividad interna de Recreación queda fuera.
    assert data["area"] == "empresarial"
    assert data["puede_alternar_area"] is False
    assert data["total_solicitudes"] == 5
    assert data["pendientes"] == 1


def test_cotizador_solo_ve_sus_solicitudes(client, db, mundo):
    _sembrar(db, mundo)
    cot = _user(
        db, username="cotiza", email="cotiza@t.com", full_name="Cotizador",
        cargo="Persona de Cotizaciones", is_cotizador=True,
    )
    propia = _crear(
        db, cot.id,
        empresa="Cotización propia",
        estado=ESTADO_PENDIENTE,
        fecha_evento="2026-12-02",
    )
    db.commit()

    data = _panel(client, "cotiza")
    assert data["rol"] == "cotizador"
    assert data["alcance_label"] == "Mis solicitudes"
    assert data["total_solicitudes"] == 1
    assert data["pendientes"] == 1
    assert propia.id  # la solicitud propia existe y es la única visible

    intento = _panel(client, "cotiza", recreador_id=mundo["rec1"].id)
    assert intento["total_solicitudes"] == 1


def test_panel_sin_datos_devuelve_ceros(client, mundo):
    data = _panel(client, "recre1")
    assert data["total_solicitudes"] == 0
    assert data["tasa_cumplimiento"] == 0.0
    assert data["promedio_horas_actividad"] == 0.0
    assert data["tendencia_mensual"] == []
    assert data["por_tipo_servicio"] == []


def test_tendencia_y_ranking_respetan_filtros_de_fecha(client, db, mundo):
    _sembrar(db, mundo)
    data = _panel(client, "admin", fecha_desde="2026-12-01", fecha_hasta="2026-12-31")
    assert data["total_solicitudes"] == 3
    meses = [p["mes"] for p in data["tendencia_mensual"]]
    assert meses == ["2026-12"]
    assert data["tendencia_mensual"][0]["total"] == 3
    nombres = [t["nombre"] for t in data["por_tipo_servicio"]]
    assert "Pausa Activa" not in nombres  # esa finalizada es de noviembre


def test_endpoints_legacy_siguen_cerrados_a_roles_individuales(client, mundo):
    recre = login(client, "recre1")
    promo = login(client, "promo1")
    assert client.get("/stats/admin", headers=recre).status_code == 403
    assert client.get("/stats/empresarial", headers=promo).status_code == 403
    assert client.get("/stats/recreador", headers=promo).status_code == 403


def _empresa_id(db, nombre):
    from app.models.empresa import Empresa
    emp = db.query(Empresa).filter(Empresa.nombre == nombre).first()
    assert emp is not None
    return emp.id


def test_areas_recreacion_y_empresarial_devuelven_metricas_distintas(client, db, mundo):
    sembrado = _sembrar(db, mundo)
    banco_id = _empresa_id(db, "Banco Agrario")
    alpina_id = _empresa_id(db, "Alpina S.A.")

    emp_fin = _crear(
        db, mundo["p1"].id,
        empresa="Banco Agrario",
        empresa_id=banco_id,
        fecha_evento="2026-12-04",
        estado=ESTADO_FINALIZADO,
        tipo_servicio="Pausa Activa",
        cantidad_personas=35,
        hora_inicio="08:00",
        hora_fin="11:00",
        gestor_id=mundo["g1"].id,
    )
    _asignar(db, emp_fin, mundo["rec1"])

    emp_prog = _crear(
        db, mundo["p2"].id,
        empresa="Alpina S.A.",
        empresa_id=alpina_id,
        fecha_evento="2026-12-06",
        estado=ESTADO_PROGRAMADO,
        tipo_servicio="Cardio Rumba",
        cantidad_personas=18,
        gestor_id=mundo["g2"].id,
    )
    _asignar(db, emp_prog, mundo["rec2"])

    interna = _crear(
        db, mundo["admin"].id,
        empresa="Programa interno CRU",
        fecha_evento="2026-12-07",
        estado=ESTADO_PROGRAMADO,
        tipo_servicio="Rumba Dorada",
        cantidad_personas=12,
    )
    _asignar(db, interna, mundo["rec1"])
    db.commit()

    recreacion = _panel(client, "admin", area="recreacion")
    empresarial = _panel(client, "admin", view="empresarial")

    assert recreacion["area"] == "recreacion"
    assert empresarial["area"] == "empresarial"
    assert recreacion["alcance_badge"] == "Consolidado · Recreación"
    assert empresarial["alcance_badge"] == "Consolidado · Empresarial"
    assert recreacion["puede_filtrar_recreador"] is True
    assert empresarial["puede_filtrar_recreador"] is False
    assert empresarial["puede_filtrar_empresa"] is True
    assert empresarial["puede_filtrar_promotor"] is True

    # Recreación incluye la actividad interna; Empresarial no.
    assert recreacion["total_solicitudes"] != empresarial["total_solicitudes"]
    assert recreacion["por_recreador"]
    assert recreacion["por_empresa"] == []
    assert empresarial["por_empresa"]
    assert empresarial["por_promotor"]
    assert empresarial["empresas_atendidas"] >= 2
    assert empresarial["asistentes"] > 0
    assert "Programa interno CRU" not in {e["nombre"] for e in empresarial["por_empresa"]}
    assert sembrado["p1_val"].id  # la validación comercial entra en Empresarial
    assert empresarial["pendientes"] >= 1
    assert recreacion["pendientes"] == 0


def test_empresarial_filtra_por_empresa_promotor_y_actividad(client, db, mundo):
    _sembrar(db, mundo)
    banco_id = _empresa_id(db, "Banco Agrario")
    alpina_id = _empresa_id(db, "Alpina S.A.")
    _crear(
        db, mundo["p1"].id,
        empresa="Banco Agrario",
        empresa_id=banco_id,
        fecha_evento="2026-12-04",
        estado=ESTADO_FINALIZADO,
        tipo_servicio="Pausa Activa",
        cantidad_personas=40,
        gestor_id=mundo["g1"].id,
    )
    _crear(
        db, mundo["p2"].id,
        empresa="Alpina S.A.",
        empresa_id=alpina_id,
        fecha_evento="2026-12-06",
        estado=ESTADO_PROGRAMADO,
        tipo_servicio="Cardio Rumba",
        cantidad_personas=22,
        gestor_id=mundo["g2"].id,
    )
    db.commit()

    por_empresa = _panel(client, "admin", area="empresarial", empresa_id=banco_id)
    assert por_empresa["filtros_aplicados"]["empresa_id"] == banco_id
    assert por_empresa["empresas_atendidas"] == 1
    assert all(e["nombre"] == "Banco Agrario" for e in por_empresa["por_empresa"])
    assert por_empresa["total_solicitudes"] >= 1

    por_promotor = _panel(client, "admin", area="empresarial", promotor_id=mundo["p1"].id)
    assert por_promotor["filtros_aplicados"]["promotor_id"] == mundo["p1"].id
    assert por_promotor["total_solicitudes"] >= 1
    assert all(p["id"] == mundo["p1"].id for p in por_promotor["por_promotor"])

    por_actividad = _panel(
        client, "admin",
        area="empresarial",
        tipo_servicio="Pausa Activa",
        empresa_id=banco_id,
        promotor_id=mundo["p1"].id,
        fecha_desde="2026-12-01",
        fecha_hasta="2026-12-31",
    )
    assert por_actividad["total_solicitudes"] >= 1
    assert por_actividad["filtros_aplicados"]["tipo_servicio"] == "Pausa Activa"
    assert por_actividad["filtros_aplicados"]["empresa_id"] == banco_id
    assert por_actividad["filtros_aplicados"]["promotor_id"] == mundo["p1"].id
    nombres = [t["nombre"] for t in por_actividad["por_tipo_servicio"]]
    assert nombres == ["Pausa Activa"]


def test_recreacion_sigue_filtrando_por_recreador(client, db, mundo):
    _sembrar(db, mundo)
    data = _panel(client, "admin", area="recreacion", recreador_id=mundo["rec1"].id)
    assert data["area"] == "recreacion"
    assert data["filtros_aplicados"]["recreador_id"] == mundo["rec1"].id
    assert data["total_solicitudes"] == 2
    assert data["filtros_aplicados"]["empresa_id"] is None
    assert data["filtros_aplicados"]["promotor_id"] is None


def test_roles_sin_ambas_areas_no_pueden_saltar_de_pestana(client, db, mundo):
    _sembrar(db, mundo)

    recre = _panel(client, "recre1", area="empresarial", recreador_id=mundo["rec2"].id)
    assert recre["area"] == "recreacion"
    assert recre["puede_alternar_area"] is False
    assert recre["puede_filtrar_recreador"] is False
    assert recre["filtros_aplicados"]["recreador_id"] is None
    assert recre["total_solicitudes"] == 2

    promo = _panel(client, "promo1", area="recreacion", recreador_id=mundo["rec2"].id)
    assert promo["area"] == "empresarial"
    assert promo["puede_alternar_area"] is False
    assert promo["puede_filtrar_promotor"] is False
    assert promo["por_promotor"] == []
    assert promo["total_solicitudes"] == 3
    assert promo["filtros_aplicados"]["recreador_id"] is None

    intento = _panel(client, "promo1", area="empresarial", promotor_id=mundo["p2"].id)
    assert intento["total_solicitudes"] == 3
    assert intento["filtros_aplicados"]["promotor_id"] is None

    gestor = _panel(client, "gestor1", area="empresarial", promotor_id=mundo["p2"].id)
    assert gestor["area"] == "empresarial"
    assert gestor["filtros_aplicados"]["promotor_id"] is None
    assert gestor["total_solicitudes"] == 3
    ids_equipo = {p["id"] for p in gestor["promotores"]}
    assert mundo["p1"].id in ids_equipo
    assert mundo["p2"].id not in ids_equipo


def _sembrar_filtros_recreacion(db, mundo):
    banco_id = _empresa_id(db, "Banco Agrario")
    alpina_id = _empresa_id(db, "Alpina S.A.")
    match = _crear(
        db, mundo["p1"].id,
        empresa="Banco Agrario",
        empresa_id=banco_id,
        fecha_evento="2026-12-10",
        estado=ESTADO_PROGRAMADO,
        tipo_servicio="Pausa Activa",
        gestor_id=mundo["g1"].id,
    )
    _asignar(db, match, mundo["rec1"])
    otra_empresa = _crear(
        db, mundo["p1"].id,
        empresa="Alpina S.A.",
        empresa_id=alpina_id,
        fecha_evento="2026-12-11",
        estado=ESTADO_PROGRAMADO,
        tipo_servicio="Pausa Activa",
        gestor_id=mundo["g1"].id,
    )
    _asignar(db, otra_empresa, mundo["rec1"])
    otro_promotor = _crear(
        db, mundo["p2"].id,
        empresa="Banco Agrario",
        empresa_id=banco_id,
        fecha_evento="2026-12-12",
        estado=ESTADO_PROGRAMADO,
        tipo_servicio="Pausa Activa",
        gestor_id=mundo["g2"].id,
    )
    _asignar(db, otro_promotor, mundo["rec1"])
    otro_tipo = _crear(
        db, mundo["p1"].id,
        empresa="Banco Agrario",
        empresa_id=banco_id,
        fecha_evento="2026-12-13",
        estado=ESTADO_PROGRAMADO,
        tipo_servicio="Rumba Kids",
        gestor_id=mundo["g1"].id,
    )
    _asignar(db, otro_tipo, mundo["rec1"])
    otra_fecha = _crear(
        db, mundo["p1"].id,
        empresa="Banco Agrario",
        empresa_id=banco_id,
        fecha_evento="2026-11-08",
        estado=ESTADO_FINALIZADO,
        tipo_servicio="Pausa Activa",
        gestor_id=mundo["g1"].id,
    )
    _asignar(db, otra_fecha, mundo["rec1"])
    otro_recreador = _crear(
        db, mundo["p1"].id,
        empresa="Banco Agrario",
        empresa_id=banco_id,
        fecha_evento="2026-12-14",
        estado=ESTADO_PROGRAMADO,
        tipo_servicio="Pausa Activa",
        gestor_id=mundo["g1"].id,
    )
    _asignar(db, otro_recreador, mundo["rec2"])
    db.commit()
    return {"banco_id": banco_id, "alpina_id": alpina_id}


def test_panel_recreacion_filtra_empresa_promotor_actividad_fecha_y_recreador(client, db, mundo):
    datos = _sembrar_filtros_recreacion(db, mundo)
    data = _panel(
        client, "admin",
        view="recreacion",
        desde="2026-12-01",
        hasta="2026-12-31",
        tipo_servicio="Pausa Activa",
        empresa_id=datos["banco_id"],
        promotor_id=mundo["p1"].id,
        recreador_id=mundo["rec1"].id,
    )
    assert data["area"] == "recreacion"
    assert data["total_solicitudes"] == 1
    assert data["programadas"] == 1
    assert data["puede_filtrar_empresa"] is True
    assert data["puede_filtrar_promotor"] is True
    assert data["filtros_aplicados"]["empresa_id"] == datos["banco_id"]
    assert data["filtros_aplicados"]["promotor_id"] == mundo["p1"].id
    assert data["filtros_aplicados"]["recreador_id"] == mundo["rec1"].id
    assert data["empresas"]
    assert data["promotores"]


def test_promotor_no_puede_filtrar_otro_promotor_en_su_vista(client, db, mundo):
    _sembrar(db, mundo)
    propio = _panel(client, "promo1")
    intento = _panel(client, "promo1", promotor_id=mundo["p2"].id)
    assert propio["puede_filtrar_promotor"] is False
    assert intento["total_solicitudes"] == propio["total_solicitudes"]
    assert intento["filtros_aplicados"]["promotor_id"] is None
    assert intento["promotores"] == []
