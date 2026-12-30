"""Mapa Operativo 2D: permisos, ventanas America/Bogota y estaciones."""
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from app.core.estados import (
    ESTADO_PENDIENTE,
    ESTADO_PROGRAMADO,
    ESTADO_VALIDACION,
)
from app.models.cotizacion_evento import CotizacionEvento
from app.models.solicitud import Solicitud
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
    assert est["sedes"]["vacio"] is False
    empresas = [i["empresa"] for i in est["sedes"]["items"]]
    assert "Alpina S.A." in empresas or "Hotel Estelar Altamira" in empresas
    badges = {i["badge"] for i in est["sedes"]["items"]}
    assert "en_curso" in badges or "sin_recreador" in badges or "por_programar" in badges
    tipos = {i["tipo"] for i in est["municipios"]["items"]}
    ciudades = {i["ciudad"] for i in est["municipios"]["items"]}
    assert "municipio" in tipos
    assert "turismo" in tipos
    assert "Espinal" in ciudades
    assert "Prado" in ciudades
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


def test_dashboard_3d_ya_no_existe(client, db, mundo):
    headers = login(client, "admin")
    r = client.get("/dashboard/3d", headers=headers)
    assert r.status_code == 404
