"""Panel 360° de empresas: resumen agregado y actividades paginadas."""
from app.core.estados import (
    ESTADO_FINALIZADO,
    ESTADO_PENDIENTE,
    ESTADO_POR_CORREGIR,
    ESTADO_PROGRAMADO,
    ESTADO_REPROG_RECREACION,
    ESTADO_VALIDACION,
)
from app.models.empresa import Empresa, EmpresaSucursal
from app.models.solicitud import Solicitud, SolicitudReprogramacion
from tests.conftest import login


def _empresa(db, nombre="Banco Agrario"):
    return db.query(Empresa).filter(Empresa.nombre == nombre).first()


def _solicitud(db, **kwargs):
    datos = dict(
        empresa="Banco Agrario",
        fecha_evento="2026-11-10",
        hora_inicio="09:00",
        hora_fin="11:00",
        ciudad="Ibagué",
        direccion="Cra 5 #10-20",
        cantidad_recreadores=2,
        cantidad_personas=40,
        tipo_publico="Adultos",
        tipo_servicio="Pausa Activa",
        contacto="Ana Pérez",
        telefono_email="3001234567",
        estado=ESTADO_FINALIZADO,
        categoria_origen="real",
    )
    datos.update(kwargs)
    sol = Solicitud(**datos)
    db.add(sol)
    db.commit()
    db.refresh(sol)
    return sol


def test_resumen_empresa_sin_actividades(client, mundo, db):
    empresa = _empresa(db, "Alpina S.A.")
    r = client.get(f"/empresas/{empresa.id}/resumen", headers=login(client, "admin"))
    assert r.status_code == 200, r.text
    data = r.json()
    kpis = data["kpis"]
    assert kpis["total_actividades"] == 0
    assert kpis["finalizadas"] == 0
    assert kpis["programadas"] == 0
    assert kpis["pendientes"] == 0
    assert kpis["por_corregir"] == 0
    assert kpis["reprogramadas"] == 0
    assert kpis["ultima_actividad_fecha"] is None
    assert kpis["total_sucursales"] == 0
    assert data["top_actividades"] == []
    assert data["promotores"] == []
    assert data["por_mes"] == []

    alias = client.get(f"/empresas/{empresa.id}/analitica", headers=login(client, "admin"))
    assert alias.status_code == 200, alias.text
    assert alias.json()["kpis"]["total_actividades"] == 0

    acts = client.get(f"/empresas/{empresa.id}/actividades", headers=login(client, "admin"))
    assert acts.status_code == 200, acts.text
    pagina = acts.json()
    assert pagina["items"] == []
    assert pagina["total"] == 0
    assert pagina["page"] == 1
    assert pagina["page_size"] == 15
    assert pagina["total_pages"] == 0


def test_resumen_cruza_empresa_id_y_nombre_historico(client, mundo, db):
    empresa = _empresa(db)
    sucursal = EmpresaSucursal(
        empresa_id=empresa.id,
        direccion="Calle 60 # 8-15",
        municipio="Ibagué",
        persona_contacto="Carlos Ruiz",
        celular="3109876543",
        activa=True,
    )
    db.add(sucursal)
    db.commit()
    db.refresh(sucursal)

    _solicitud(
        db,
        user_id=mundo["p1"].id,
        empresa_id=empresa.id,
        sucursal_id=None,
        tipo_servicio="Pausa Activa",
        estado=ESTADO_FINALIZADO,
        fecha_evento="2026-10-05",
    )
    _solicitud(
        db,
        user_id=mundo["p1"].id,
        empresa_id=empresa.id,
        sucursal_id=sucursal.id,
        tipo_servicio="Cardio Rumba",
        estado=ESTADO_PROGRAMADO,
        fecha_evento="2026-12-18",
        recreadores=[mundo["rec1"]],
    )
    _solicitud(
        db,
        user_id=mundo["p2"].id,
        empresa_id=None,
        empresa="  banco agrario  ",
        tipo_servicio="Pausa Activa",
        estado=ESTADO_PENDIENTE,
        fecha_evento="2026-11-20",
    )
    _solicitud(
        db,
        user_id=mundo["p2"].id,
        empresa_id=None,
        empresa="Otra Empresa Histórica",
        tipo_servicio="Rumba Kids",
        estado=ESTADO_FINALIZADO,
        fecha_evento="2026-11-21",
    )
    reprog = _solicitud(
        db,
        user_id=mundo["p1"].id,
        empresa_id=empresa.id,
        tipo_servicio="Dance Ball Fit",
        estado=ESTADO_REPROG_RECREACION,
        fecha_evento="2026-12-02",
    )
    db.add(SolicitudReprogramacion(
        solicitud_id=reprog.id,
        version=1,
        fecha_evento_anterior="2026-11-28",
        fecha_evento_nueva="2026-12-02",
        estado_circuito=ESTADO_REPROG_RECREACION,
        motivo="La empresa pidió otro día",
    ))
    db.commit()

    r = client.get(f"/empresas/{empresa.id}/resumen", headers=login(client, "jefe"))
    assert r.status_code == 200, r.text
    data = r.json()
    kpis = data["kpis"]
    assert kpis["total_actividades"] == 4
    assert kpis["finalizadas"] == 1
    assert kpis["programadas"] == 1
    assert kpis["pendientes"] == 1
    assert kpis["reprogramadas"] == 1
    assert kpis["ultima_actividad_fecha"] == "2026-12-18"
    assert kpis["total_sucursales"] == 1
    assert kpis["sucursales_activas"] == 1

    top = {item["actividad"]: item for item in data["top_actividades"]}
    assert top["Pausa Activa"]["cantidad"] == 2
    assert top["Pausa Activa"]["porcentaje"] == 50.0

    nombres = [p["promotor_nombre"] for p in data["promotores"]]
    assert nombres[0] == "Laura Gómez"
    laura = next(p for p in data["promotores"] if p["promotor_id"] == mundo["p1"].id)
    sofia = next(p for p in data["promotores"] if p["promotor_id"] == mundo["p2"].id)
    assert laura["total"] == 3
    assert laura["finalizadas"] == 1
    assert laura["reprogramaciones"] == 1
    assert sofia["total"] == 1
    assert sofia["pendientes"] == 1

    por_sede = {item["sucursal_id"]: item["total"] for item in data["por_sucursal"]}
    assert por_sede[None] == 3
    assert por_sede[sucursal.id] == 1
    assert data["sede_principal_actividades"] == 3

    meses = [item["mes"] for item in data["por_mes"]]
    assert meses == ["2026-10", "2026-11", "2026-12"]


def test_actividades_filtros_y_paginacion(client, mundo, db):
    empresa = _empresa(db)
    for i in range(1, 18):
        _solicitud(
            db,
            user_id=mundo["p1"].id if i % 2 else mundo["p2"].id,
            empresa_id=empresa.id,
            tipo_servicio="Pausa Activa" if i < 10 else "Cardio Rumba",
            estado=ESTADO_FINALIZADO if i < 12 else ESTADO_PROGRAMADO,
            fecha_evento=f"2026-12-{i:02d}",
            hora_inicio="08:00",
        )
    _solicitud(
        db,
        user_id=mundo["p1"].id,
        empresa_id=empresa.id,
        tipo_servicio="Rumba Kids",
        estado=ESTADO_POR_CORREGIR,
        fecha_evento="2026-12-20",
        ciudad="Espinal",
    )

    headers = login(client, "admin")
    pagina1 = client.get(
        f"/empresas/{empresa.id}/actividades",
        params={"page": 1, "page_size": 15},
        headers=headers,
    )
    assert pagina1.status_code == 200, pagina1.text
    data1 = pagina1.json()
    assert data1["total"] == 18
    assert data1["page"] == 1
    assert data1["page_size"] == 15
    assert data1["total_pages"] == 2
    assert len(data1["items"]) == 15
    assert data1["items"][0]["fecha"] >= data1["items"][-1]["fecha"]
    item = data1["items"][0]
    for campo in (
        "id", "fecha", "hora_inicio", "hora_fin", "actividad", "estado",
        "sucursal_nombre", "municipio", "ciudad", "promotor_nombre",
        "recreadores", "tiene_reprogramacion",
    ):
        assert campo in item
    assert item["sucursal_nombre"] == "Sede principal"

    pagina2 = client.get(
        f"/empresas/{empresa.id}/actividades",
        params={"page": 2, "page_size": 15},
        headers=headers,
    ).json()
    assert pagina2["page"] == 2
    assert len(pagina2["items"]) == 3
    ids = {i["id"] for i in data1["items"]} | {i["id"] for i in pagina2["items"]}
    assert len(ids) == 18

    filtrado = client.get(
        f"/empresas/{empresa.id}/actividades",
        params={
            "estado": ESTADO_PROGRAMADO,
            "fecha_desde": "2026-12-12",
            "fecha_hasta": "2026-12-17",
            "promotor_id": mundo["p2"].id,
            "search": "Cardio",
        },
        headers=headers,
    )
    assert filtrado.status_code == 200, filtrado.text
    cuerpo = filtrado.json()
    assert cuerpo["total"] >= 1
    for item in cuerpo["items"]:
        assert item["estado"] == ESTADO_PROGRAMADO
        assert item["actividad"] == "Cardio Rumba"
        assert item["promotor_nombre"] == "Sofía Ruiz"
        assert "2026-12-12" <= item["fecha"] <= "2026-12-17"

    tope = client.get(
        f"/empresas/{empresa.id}/actividades",
        params={"page_size": 200},
        headers=headers,
    )
    assert tope.status_code == 422


def test_resumen_no_mezcla_otra_empresa_con_fk(client, mundo, db):
    banco = _empresa(db, "Banco Agrario")
    alpina = _empresa(db, "Alpina S.A.")
    _solicitud(
        db,
        user_id=mundo["p1"].id,
        empresa="Banco Agrario",
        empresa_id=alpina.id,
        estado=ESTADO_FINALIZADO,
        fecha_evento="2026-09-01",
    )
    r = client.get(f"/empresas/{banco.id}/resumen", headers=login(client, "admin"))
    assert r.json()["kpis"]["total_actividades"] == 0
    r2 = client.get(f"/empresas/{alpina.id}/resumen", headers=login(client, "admin"))
    assert r2.json()["kpis"]["total_actividades"] == 1


def test_resumen_requiere_autenticacion(client, mundo, db):
    empresa = _empresa(db)
    r = client.get(f"/empresas/{empresa.id}/resumen")
    assert r.status_code in (401, 403)
    r2 = client.get(f"/empresas/{empresa.id}/actividades")
    assert r2.status_code in (401, 403)
    r3 = client.get("/empresas/99999/resumen", headers=login(client, "admin"))
    assert r3.status_code == 404


def test_actividades_incluye_recreadores_y_reprogramacion(client, mundo, db):
    empresa = _empresa(db)
    sol = _solicitud(
        db,
        user_id=mundo["p1"].id,
        empresa_id=empresa.id,
        estado=ESTADO_PROGRAMADO,
        fecha_evento="2026-12-15",
        recreador_id=mundo["rec1"].id,
        recreadores=[mundo["rec1"], mundo["rec2"]],
    )
    db.add(SolicitudReprogramacion(
        solicitud_id=sol.id,
        version=1,
        motivo="Cambio de sede",
        estado_circuito=ESTADO_PROGRAMADO,
    ))
    db.commit()

    r = client.get(f"/empresas/{empresa.id}/actividades", headers=login(client, "admin"))
    assert r.status_code == 200, r.text
    item = r.json()["items"][0]
    assert item["promotor_nombre"] == "Laura Gómez"
    assert set(item["recreadores"]) == {"Gabriel Vaquiro", "Andres Garcia"}
    assert item["tiene_reprogramacion"] is True
    assert item["actividad"] == "Pausa Activa"


def test_pendientes_incluye_validacion_comercial(client, mundo, db):
    empresa = _empresa(db)
    _solicitud(
        db,
        user_id=mundo["p1"].id,
        empresa_id=empresa.id,
        estado=ESTADO_VALIDACION,
        fecha_evento="2026-12-22",
    )
    r = client.get(f"/empresas/{empresa.id}/resumen", headers=login(client, "admin"))
    assert r.json()["kpis"]["pendientes"] == 1
    assert r.json()["kpis"]["total_actividades"] == 1


def test_gestor_accede_panel_360_empresas(client, mundo, db):
    empresa = _empresa(db)
    headers = login(client, "gestor1")

    lista = client.get("/empresas/", headers=headers)
    assert lista.status_code == 200, lista.text
    banco = next(e for e in lista.json() if e["id"] == empresa.id)
    assert banco["nit"]
    assert "sucursales" in banco

    detalle = client.get(f"/empresas/{empresa.id}", headers=headers)
    assert detalle.status_code == 200, detalle.text
    assert detalle.json()["nombre"] == empresa.nombre

    resumen = client.get(f"/empresas/{empresa.id}/resumen", headers=headers)
    assert resumen.status_code == 200, resumen.text
    assert "kpis" in resumen.json()

    analitica = client.get(f"/empresas/{empresa.id}/analitica", headers=headers)
    assert analitica.status_code == 200, analitica.text

    actividades = client.get(f"/empresas/{empresa.id}/actividades", headers=headers)
    assert actividades.status_code == 200, actividades.text
    assert "items" in actividades.json()

    municipios = client.get("/empresas/municipios", headers=headers)
    assert municipios.status_code == 200, municipios.text


def test_promotor_sigue_sin_panel_360_empresas(client, mundo, db):
    empresa = _empresa(db)
    headers = login(client, "promo1")
    assert client.get("/empresas/", headers=headers).status_code == 403
    assert client.get(f"/empresas/{empresa.id}", headers=headers).status_code == 403
    assert client.get(f"/empresas/{empresa.id}/resumen", headers=headers).status_code == 403
    assert client.get(f"/empresas/{empresa.id}/actividades", headers=headers).status_code == 403
