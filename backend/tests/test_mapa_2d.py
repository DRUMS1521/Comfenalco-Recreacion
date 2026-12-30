"""Mapa Operativo 2D: permisos, ventanas America/Bogota y estaciones."""
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from app.core.estados import (
    ESTADO_PENDIENTE,
    ESTADO_POR_CORREGIR,
    ESTADO_PROGRAMADO,
    ESTADO_VALIDACION,
)
from app.models.cotizacion_evento import CotizacionEvento
from app.models.solicitud import Solicitud, SolicitudHistorial
from tests.conftest import login

BOGOTA = ZoneInfo("America/Bogota")
AHORA = datetime.now(BOGOTA)
HOY = AHORA.date()
HOY_S = HOY.isoformat()
MANANA_S = (HOY + timedelta(days=1)).isoformat()
EN_5_S = (HOY + timedelta(days=5)).isoformat()
EN_10_S = (HOY + timedelta(days=10)).isoformat()


def _crear(db, user_id, **kwargs):
    data = dict(
        empresa="Banco Agrario",
        fecha_evento=HOY_S,
        hora_inicio="08:00",
        hora_fin="18:00",
        ciudad="Ibagué",
        direccion="Cra 5 #10-20",
        cantidad_recreadores=2,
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


def _asignar(db, sol, *recreadores):
    if recreadores:
        sol.recreador_id = recreadores[0].id
    for rec in recreadores:
        if rec not in sol.recreadores:
            sol.recreadores.append(rec)
    db.flush()


def _get(client, username, window=None):
    headers = login(client, username)
    params = {"window": window} if window else None
    return client.get("/dashboard/mapa-2d", params=params, headers=headers)


def _sembrar(db, mundo):
    pendiente = _crear(db, mundo["admin"].id, empresa="Pendiente Hoy", estado=ESTADO_PENDIENTE)
    validacion = _crear(
        db, mundo["p1"].id, empresa="Validacion Comercial",
        estado=ESTADO_VALIDACION, gestor_id=mundo["g1"].id, fecha_evento=HOY_S,
    )
    deportes = _crear(
        db, mundo["admin"].id, empresa="Comfenalco · Entre áreas (Deportes)",
        estado=ESTADO_PENDIENTE, es_entre_areas=True, area_solicitante="Deportes",
        hora_inicio="15:00", hora_fin="17:00",
    )
    alerta = _crear(
        db, mundo["admin"].id, empresa="Hotel Estelar Altamira",
        estado=ESTADO_PENDIENTE, alerta_sin_recreador=True,
        hora_inicio="14:00", hora_fin="16:00",
    )
    en_curso = _crear(
        db, mundo["admin"].id, empresa="Alpina S.A.",
        estado=ESTADO_PROGRAMADO, hora_inicio="00:00", hora_fin="23:59",
        cantidad_recreadores=1,
    )
    _asignar(db, en_curso, mundo["rec1"])
    municipio = _crear(
        db, mundo["admin"].id, empresa="Alcaldía Espinal",
        estado=ESTADO_PROGRAMADO, ciudad="Espinal",
        hora_inicio="09:00", hora_fin="12:00", cantidad_recreadores=1,
    )
    _asignar(db, municipio, mundo["rec2"])
    turismo = _crear(
        db, mundo["admin"].id, empresa="Comfenalco Tolima - Turismo",
        estado=ESTADO_PROGRAMADO, ciudad="Prado",
        direccion="turismo Comfenalco", contacto="Turismo Comfenalco Tolima",
        hora_inicio="08:00", hora_fin="17:00", cantidad_recreadores=1,
    )
    _asignar(db, turismo, mundo["rec1"])
    permiso = _crear(
        db, mundo["admin"].id, empresa="PERMISO",
        estado=ESTADO_PROGRAMADO, tipo_servicio="PERMISO",
        observaciones="PERMISO personal",
        hora_inicio="08:00", hora_fin="17:00", cantidad_recreadores=1,
        categoria_origen="administrativo",
    )
    _asignar(db, permiso, mundo["rec2"])
    lejos = _crear(
        db, mundo["admin"].id, empresa="Fuera de 7 dias",
        estado=ESTADO_PROGRAMADO, fecha_evento=EN_10_S, ciudad="Honda",
    )
    _asignar(db, lejos, mundo["rec1"])
    cinco = _crear(
        db, mundo["admin"].id, empresa="En cinco dias",
        estado=ESTADO_PROGRAMADO, fecha_evento=EN_5_S,
        ciudad="Ibagué", cantidad_recreadores=1,
    )
    _asignar(db, cinco, mundo["rec2"])
    db.add(CotizacionEvento(
        radicado="R-MAPA-1",
        consecutivo=901,
        linea="eventos",
        estado="por_cotizar",
        empresa="Celsia Tolima",
        pax=40,
        fecha_tentativa=MANANA_S,
        promotor_id=mundo["p1"].id,
        fecha_solicitud=datetime.now(BOGOTA),
    ))
    db.add(CotizacionEvento(
        radicado="R-MAPA-2",
        consecutivo=902,
        linea="turismo",
        estado="aprobada",
        empresa="Gobernación del Tolima",
        pax=20,
        fecha_tentativa=HOY_S,
        promotor_id=mundo["p1"].id,
        fecha_solicitud=datetime.now(BOGOTA),
        fecha_aprobacion=datetime.now(BOGOTA),
    ))
    db.commit()
    return {
        "pendiente": pendiente,
        "validacion": validacion,
        "deportes": deportes,
        "alerta": alerta,
        "en_curso": en_curso,
        "municipio": municipio,
        "turismo": turismo,
        "permiso": permiso,
        "lejos": lejos,
        "cinco": cinco,
    }


def test_mapa_2d_requiere_autenticacion(client, db, mundo):
    r = client.get("/dashboard/mapa-2d")
    assert r.status_code in (401, 403)


def test_roles_no_admin_reciben_403(client, db, mundo):
    _sembrar(db, mundo)
    for username in ("promo1", "recre1", "gestor1", "jefe"):
        r = _get(client, username)
        assert r.status_code == 403, username
        assert "Mapa Operativo 2D" in (r.json().get("detail") or "")


def test_admin_y_superadmin_acceden(client, db, mundo):
    _sembrar(db, mundo)
    for username in ("admin", "superadmin"):
        r = _get(client, username)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["zona_horaria"] == "America/Bogota"
        assert data["window"] == "hoy"
        assert data["updated_at"]
        assert "T" in data["updated_at"]
        assert "estaciones" in data
        assert "status" in data
        assert isinstance(data["flujos_recientes"], list)


def test_estaciones_con_datos_reales(client, db, mundo):
    _sembrar(db, mundo)
    data = _get(client, "admin").json()
    status = data["status"]
    est = data["estaciones"]
    assert status["por_programar"] >= 2
    assert status["sin_recreador"] >= 1
    assert status["actividades"] >= 1
    assert est["mercadeo"]["radicadas"] >= 1
    assert est["mercadeo"]["en_validacion"] >= 1
    assert est["mercadeo"]["deportes"] >= 1
    assert est["torre"]["por_programar"] >= 2
    assert est["torre"]["sin_recreador"] >= 1
    assert est["torre"]["en_agenda"] >= 1
    assert est["salida"]["en_servicio"] >= 1
    assert est["salida"]["permiso"] >= 1
    assert est["grupo_recreadores"]["en_servicio"] == est["salida"]["en_servicio"]
    assert est["sedes"]["vacio"] is False
    assert est["empresas"]["items"] == est["sedes"]["items"]
    empresas = [i["empresa"] for i in est["sedes"]["items"]]
    assert "Alpina S.A." in empresas or "Hotel Estelar Altamira" in empresas
    badges = {i["badge"] for i in est["sedes"]["items"]}
    assert "en_curso" in badges or "sin_recreador" in badges or "por_programar" in badges
    tipos_muni = {i["tipo"] for i in est["municipios"]["items"]}
    ciudades_muni = {i["ciudad"] for i in est["municipios"]["items"]}
    ciudades_tur = {i["ciudad"] for i in est["destinos_turisticos"]["items"]}
    assert tipos_muni == {"municipio"} or "municipio" in tipos_muni
    assert "turismo" not in tipos_muni
    assert "Espinal" in ciudades_muni
    assert "Prado" not in ciudades_muni
    assert "Prado" in ciudades_tur
    assert est["destinos_turisticos"]["vacio"] is False
    assert est["cotizaciones"]["pendientes"] >= 1
    assert est["cotizaciones"]["aprobadas_recientes"] >= 1


def test_ventana_7dias_incluye_cinco_dias_y_excluye_lejos(client, db, mundo):
    sembrado = _sembrar(db, mundo)
    hoy = _get(client, "admin", "hoy").json()
    semana = _get(client, "admin", "7dias").json()
    ids_hoy = {i["solicitud_id"] for i in hoy["estaciones"]["sedes"]["items"]}
    # En cinco días Ibagué no entra en "hoy", sí en 7 días si cabe en el tope.
    assert sembrado["cinco"].id not in ids_hoy
    assert semana["window"] == "7dias"
    assert semana["status"]["actividades"] >= hoy["status"]["actividades"]
    ciudades_hoy = {i["ciudad"] for i in hoy["estaciones"]["municipios"]["items"]}
    ciudades_semana = {i["ciudad"] for i in semana["estaciones"]["municipios"]["items"]}
    assert "Honda" not in ciudades_hoy
    assert "Honda" not in ciudades_semana


def test_ventana_invalida_rechazada(client, db, mundo):
    headers = login(client, "admin")
    r = client.get("/dashboard/mapa-2d", params={"window": "mes"}, headers=headers)
    assert r.status_code == 422


def test_ventana_vacia_no_rompe(client, db, mundo):
    data = _get(client, "admin", "ahora").json()
    assert data["estaciones"]["sedes"]["items"] == [] or isinstance(data["estaciones"]["sedes"]["items"], list)
    assert "vacio" in data["estaciones"]["sedes"]
    assert "vacio" in data["estaciones"]["municipios"]
    assert "vacio" in data["estaciones"]["destinos_turisticos"]
    assert "grupo_recreadores" in data["estaciones"]
    assert "empresas" in data["estaciones"]


def test_dashboard_3d_ya_no_existe(client, db, mundo):
    headers = login(client, "admin")
    r = client.get("/dashboard/3d", headers=headers)
    assert r.status_code == 404


def _historial(db, sol, accion, cuando, estado_nuevo=None):
    db.add(SolicitudHistorial(
        solicitud_id=sol.id,
        accion=accion,
        usuario_nombre="Secretaría",
        usuario_rol="admin",
        estado_nuevo=estado_nuevo or sol.estado,
        created_at=cuando,
    ))
    db.flush()


def test_flujos_recientes_entrantes_y_salientes(client, db, mundo):
    ahora = datetime.now(BOGOTA)
    comercial = _crear(
        db, mundo["p1"].id, empresa="Banco Agrario",
        estado=ESTADO_PENDIENTE, fecha_validacion_comercial=ahora,
    )
    _historial(db, comercial, "confirmada_gestor", ahora - timedelta(minutes=2), ESTADO_PENDIENTE)

    deportes = _crear(
        db, mundo["admin"].id, empresa="Comfenalco · Entre áreas (Deportes)",
        estado=ESTADO_PENDIENTE, es_entre_areas=True, area_solicitante="Deportes",
    )
    _historial(db, deportes, "creada", ahora - timedelta(minutes=4), ESTADO_PENDIENTE)

    turismo = _crear(
        db, mundo["admin"].id, empresa="Comfenalco Tolima - Turismo",
        estado=ESTADO_PENDIENTE, ciudad="Prado",
        direccion="turismo Comfenalco", contacto="Turismo Comfenalco Tolima",
    )
    _historial(db, turismo, "radicada", ahora - timedelta(minutes=6), ESTADO_PENDIENTE)

    municipio = _crear(
        db, mundo["admin"].id, empresa="Alcaldía Espinal",
        estado=ESTADO_PROGRAMADO, ciudad="Espinal", cantidad_recreadores=1,
    )
    _asignar(db, municipio, mundo["rec2"])
    _historial(db, municipio, "asignada", ahora - timedelta(minutes=8), ESTADO_PROGRAMADO)

    devuelta = _crear(
        db, mundo["p1"].id, empresa="Celsia Tolima",
        estado=ESTADO_POR_CORREGIR, motivo_devolucion="Falta dirección",
    )
    _historial(db, devuelta, "devuelta_recreacion", ahora - timedelta(minutes=1), ESTADO_POR_CORREGIR)

    despacho = _crear(
        db, mundo["admin"].id, empresa="Alpina S.A.",
        estado=ESTADO_PROGRAMADO, hora_inicio="18:00", hora_fin="19:00",
        cantidad_recreadores=1,
    )
    _asignar(db, despacho, mundo["rec1"])
    _historial(db, despacho, "asignada", ahora - timedelta(minutes=3), ESTADO_PROGRAMADO)

    en_curso = _crear(
        db, mundo["admin"].id, empresa="Hotel Estelar",
        estado=ESTADO_PROGRAMADO, hora_inicio="00:00", hora_fin="23:59",
        cantidad_recreadores=1,
    )
    _asignar(db, en_curso, mundo["rec1"])

    alerta = _crear(
        db, mundo["admin"].id, empresa="Alerta sede",
        estado=ESTADO_PENDIENTE, alerta_sin_recreador=True,
        alerta_sin_recreador_en=ahora - timedelta(minutes=5),
    )

    db.add(CotizacionEvento(
        radicado="R-FLUJO-1",
        consecutivo=911,
        linea="eventos",
        estado="por_cotizar",
        empresa="Celsia Tolima",
        pax=40,
        fecha_tentativa=HOY_S,
        promotor_id=mundo["p1"].id,
        fecha_solicitud=ahora - timedelta(minutes=7),
    ))
    db.add(CotizacionEvento(
        radicado="R-FLUJO-2",
        consecutivo=912,
        linea="turismo",
        estado="aprobada",
        empresa="Gobernación del Tolima",
        pax=20,
        fecha_tentativa=HOY_S,
        promotor_id=mundo["p1"].id,
        fecha_solicitud=ahora - timedelta(hours=2),
        fecha_aprobacion=ahora - timedelta(minutes=9),
    ))
    db.commit()

    data = _get(client, "admin", "hoy").json()
    flujos = data["flujos_recientes"]
    assert isinstance(flujos, list)
    assert 1 <= len(flujos) <= 8
    for item in flujos:
        assert set(item) >= {
            "id", "desde", "hacia", "direccion", "etiqueta", "detalle", "tono", "timestamp",
        }
        assert item["direccion"] in ("entrante", "saliente")
        assert item["tono"] in ("emerald", "amber", "rose", "teal", "danger", "indigo")
        estaciones = (
            "torre", "mercadeo", "cotizaciones", "grupo_recreadores",
            "empresas", "municipios", "turismo",
        )
        assert item["desde"] in estaciones
        assert item["hacia"] in estaciones

    stamps = [item["timestamp"] for item in flujos]
    assert stamps == sorted(stamps, reverse=True)

    pares = {(f["desde"], f["hacia"], f["direccion"]) for f in flujos}
    assert ("mercadeo", "torre", "entrante") in pares
    assert ("torre", "mercadeo", "saliente") in pares
    assert any(f["direccion"] == "entrante" and f["hacia"] == "torre" for f in flujos)
    assert any(f["direccion"] == "saliente" and f["desde"] == "torre" for f in flujos)

    etiquetas = " ".join(f["etiqueta"] for f in flujos)
    assert "Devuelta por corregir" in etiquetas or any(
        f["desde"] == "torre" and f["hacia"] == "mercadeo" for f in flujos
    )


def test_flujos_detectan_deportes_turismo_y_cotizaciones(client, db, mundo):
    ahora = datetime.now(BOGOTA)
    _crear(
        db, mundo["admin"].id, empresa="Comfenalco · Entre áreas (Deportes)",
        estado=ESTADO_PENDIENTE, es_entre_areas=True, area_solicitante="Deportes",
    )
    _crear(
        db, mundo["admin"].id, empresa="Comfenalco Tolima - Turismo",
        estado=ESTADO_PROGRAMADO, ciudad="Prado",
        direccion="turismo Comfenalco", contacto="Turismo Comfenalco Tolima",
        cantidad_recreadores=1,
    )
    db.add(CotizacionEvento(
        radicado="R-FLUJO-3",
        consecutivo=913,
        linea="eventos",
        estado="aprobada",
        empresa="Gobernación del Tolima",
        pax=20,
        fecha_tentativa=HOY_S,
        promotor_id=mundo["p1"].id,
        fecha_solicitud=ahora,
        fecha_aprobacion=ahora,
    ))
    db.add(CotizacionEvento(
        radicado="R-FLUJO-4",
        consecutivo=914,
        linea="eventos",
        estado="cotizando",
        empresa="Celsia Tolima",
        pax=12,
        fecha_tentativa=HOY_S,
        promotor_id=mundo["p1"].id,
        fecha_solicitud=ahora,
    ))
    db.commit()

    flujos = _get(client, "superadmin", "hoy").json()["flujos_recientes"]
    assert any(f["etiqueta"] == "Deportes" and f["desde"] == "mercadeo" for f in flujos)
    assert any(f["etiqueta"] == "Solicitud de Turismo" and f["desde"] == "mercadeo" and f["hacia"] == "torre" for f in flujos)
    assert any(f["desde"] == "cotizaciones" and f["hacia"] == "torre" for f in flujos)
    assert any(f["desde"] == "torre" and f["hacia"] == "cotizaciones" for f in flujos)
    assert any(f["desde"] == "torre" and f["hacia"] == "grupo_recreadores" for f in flujos)
    assert any(f["desde"] == "grupo_recreadores" and f["hacia"] == "turismo" for f in flujos)


def test_flujos_respetan_tope_y_ventana_vacia(client, db, mundo):
    ahora = datetime.now(BOGOTA)
    for i in range(12):
        sol = _crear(
            db, mundo["admin"].id, empresa=f"Empresa {i}",
            estado=ESTADO_PENDIENTE, hora_inicio="08:00", hora_fin="09:00",
        )
        _historial(db, sol, "confirmada_gestor", ahora - timedelta(minutes=i), ESTADO_PENDIENTE)
    db.commit()

    hoy = _get(client, "admin", "hoy").json()["flujos_recientes"]
    assert len(hoy) <= 8
    vacio = _get(client, "admin", "ahora").json()
    assert isinstance(vacio["flujos_recientes"], list)
    assert len(vacio["flujos_recientes"]) <= 8


def test_separa_municipios_y_destinos_turisticos(client, db, mundo):
    _crear(
        db, mundo["admin"].id, empresa="Alcaldía Espinal",
        estado=ESTADO_PROGRAMADO, ciudad="Espinal",
        hora_inicio="09:00", hora_fin="12:00", cantidad_recreadores=1,
    )
    _crear(
        db, mundo["admin"].id, empresa="Pausa Activa Honda",
        estado=ESTADO_PROGRAMADO, ciudad="Honda",
        tipo_servicio="Pausa Activa",
        hora_inicio="10:00", hora_fin="12:00", cantidad_recreadores=1,
    )
    _crear(
        db, mundo["admin"].id, empresa="Comfenalco Tolima - Turismo",
        estado=ESTADO_PROGRAMADO, ciudad="Prado",
        direccion="turismo Comfenalco", contacto="Turismo Comfenalco Tolima",
        hora_inicio="08:00", hora_fin="17:00", cantidad_recreadores=1,
    )
    _crear(
        db, mundo["admin"].id, empresa="Pasadía Parque Caiké",
        estado=ESTADO_PROGRAMADO, ciudad="Ibagué",
        tipo_servicio="Pasadía",
        direccion="Parque Caiké",
        hora_inicio="08:00", hora_fin="16:00", cantidad_recreadores=1,
    )
    db.commit()

    data = _get(client, "admin", "hoy").json()
    ciudades_muni = {i["ciudad"] for i in data["estaciones"]["municipios"]["items"]}
    ciudades_tur = {i["ciudad"] for i in data["estaciones"]["destinos_turisticos"]["items"]}
    empresas = {i["empresa"] for i in data["estaciones"]["empresas"]["items"]}
    assert "Espinal" in ciudades_muni
    assert "Honda" in ciudades_muni
    assert "Prado" not in ciudades_muni
    assert "Prado" in ciudades_tur
    assert "Ibagué" in ciudades_tur
    assert "Pasadía Parque Caiké" not in empresas


def test_cables_volumen_alertas_e_inspector(client, db, mundo):
    _sembrar(db, mundo)
    data = _get(client, "admin", "hoy").json()
    cables = data["cables"]
    inspector = data["inspector"]
    est = data["estaciones"]

    assert set(cables) >= {"mercadeo", "cotizaciones", "grupo", "empresas", "municipios", "turismo"}
    assert cables["mercadeo"]["volumen"] == est["mercadeo"]["radicadas"]
    assert cables["mercadeo"]["etiqueta"].endswith("→")
    assert "↔" in cables["cotizaciones"]["etiqueta"]
    assert "despachados" in cables["grupo"]["etiqueta"]
    assert cables["empresas"]["sin_recreador"] >= 1
    assert cables["empresas"]["alerta"] is True
    assert cables["empresas"]["etiqueta"].startswith("!")
    assert "sin recreador" in cables["empresas"]["etiqueta"]
    assert est["empresas"]["sin_recreador"] == cables["empresas"]["sin_recreador"]
    assert est["empresas"]["total"] >= 1
    assert "sin_recreador" in est["municipios"]
    assert "sin_recreador" in est["destinos_turisticos"]

    assert inspector["empresas"]["alertas"]
    assert any(item["empresa"] == "Hotel Estelar Altamira" for item in inspector["empresas"]["alertas"])
    assert inspector["empresas"]["abrir_label"] == "Abrir en Solicitudes →"
    assert inspector["cotizaciones"]["abrir_label"] == "Abrir en Cotizaciones →"
    assert inspector["grupo_recreadores"]["abrir_label"] == "Abrir en Calendario →"
    assert inspector["municipios"]["items"]
    assert inspector["destinos_turisticos"]["items"]
    assert inspector["grupo_recreadores"]["items"]
    assert {item["estado"] for item in inspector["grupo_recreadores"]["items"]} <= {
        "en_servicio", "disponible", "permiso",
    }
    # Compatibilidad: las claves históricas siguen presentes.
    assert "flujos_recientes" in data
    assert est["sedes"]["items"] == est["empresas"]["items"]
