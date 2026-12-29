"""Dashboard 3D: permisos, ventanas America/Bogota y sedes prioritarias."""
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from app.core.estados import (
    ESTADO_DEVUELTA_RECREACION,
    ESTADO_PENDIENTE,
    ESTADO_POR_CORREGIR,
    ESTADO_PROGRAMADO,
    ESTADO_REPROG_RECREACION,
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
AYER_S = (HOY - timedelta(days=1)).isoformat()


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
    return client.get("/dashboard/3d", params=params, headers=headers)


def _sembrar(db, mundo):
    inicio_curso = "00:00"
    fin_curso = "23:59"

    pendiente = _crear(db, mundo["admin"].id, empresa="Pendiente Hoy", estado=ESTADO_PENDIENTE)
    corregir = _crear(
        db, mundo["admin"].id, empresa="Por Corregir Hoy",
        estado=ESTADO_POR_CORREGIR, fecha_evento=HOY_S,
    )
    validacion = _crear(
        db, mundo["p1"].id, empresa="Validacion Comercial",
        estado=ESTADO_VALIDACION, gestor_id=mundo["g1"].id, fecha_evento=MANANA_S,
    )
    devuelta = _crear(
        db, mundo["p1"].id, empresa="Devuelta Recreacion",
        estado=ESTADO_DEVUELTA_RECREACION, gestor_id=mundo["g1"].id, fecha_evento=HOY_S,
    )
    reprog = _crear(
        db, mundo["admin"].id, empresa="Reprog Pendiente",
        estado=ESTADO_REPROG_RECREACION, fecha_evento=MANANA_S,
    )

    alerta = _crear(
        db, mundo["admin"].id, empresa="Sede Alerta Urgente",
        estado=ESTADO_PENDIENTE, fecha_evento=HOY_S,
        hora_inicio="07:00", hora_fin="09:00",
        alerta_sin_recreador=True, cantidad_recreadores=2,
    )
    alerta_pasada = _crear(
        db, mundo["admin"].id, empresa="Alerta Ayer",
        estado=ESTADO_PENDIENTE, fecha_evento=AYER_S,
        alerta_sin_recreador=True,
    )

    en_curso = _crear(
        db, mundo["admin"].id, empresa="Alpina S.A.",
        estado=ESTADO_PROGRAMADO, fecha_evento=HOY_S,
        hora_inicio=inicio_curso, hora_fin=fin_curso,
        ciudad="Ibagué", tipo_servicio="Cardio Rumba", cantidad_recreadores=2,
    )
    _asignar(db, en_curso, mundo["rec1"], mundo["rec2"])

    faltante = _crear(
        db, mundo["admin"].id, empresa="Alkosto",
        estado=ESTADO_PROGRAMADO, fecha_evento=HOY_S,
        hora_inicio="19:00", hora_fin="21:00",
        cantidad_recreadores=3,
    )
    _asignar(db, faltante, mundo["rec1"])

    extra_hoy = []
    for i, nombre in enumerate(("Sede Extra 1", "Sede Extra 2", "Sede Extra 3")):
        extra = _crear(
            db, mundo["admin"].id, empresa=nombre,
            estado=ESTADO_PROGRAMADO, fecha_evento=HOY_S,
            hora_inicio=f"{10 + i:02d}:00", hora_fin=f"{11 + i:02d}:00",
            cantidad_recreadores=1,
        )
        _asignar(db, extra, mundo["rec2"])
        extra_hoy.append(extra)

    municipio = _crear(
        db, mundo["admin"].id, empresa="Viaje Espinal",
        estado=ESTADO_PROGRAMADO, fecha_evento=HOY_S,
        hora_inicio="06:00", hora_fin="07:00",
        ciudad="Espinal", cantidad_recreadores=1,
    )
    _asignar(db, municipio, mundo["rec2"])

    turismo = _crear(
        db, mundo["admin"].id, empresa="Comfenalco Tolima - Turismo",
        estado=ESTADO_PROGRAMADO, fecha_evento=MANANA_S,
        hora_inicio="08:00", hora_fin="16:00",
        ciudad="Melgar", direccion="turismo Comfenalco",
        contacto="Turismo Comfenalco Tolima", cantidad_recreadores=1,
    )
    _asignar(db, turismo, mundo["rec1"])

    lejos = _crear(
        db, mundo["admin"].id, empresa="Fuera de 7 dias",
        estado=ESTADO_PROGRAMADO, fecha_evento=EN_10_S,
        ciudad="Honda",
    )
    _asignar(db, lejos, mundo["rec1"])

    cinco = _crear(
        db, mundo["admin"].id, empresa="En cinco dias",
        estado=ESTADO_PROGRAMADO, fecha_evento=EN_5_S,
        ciudad="Ibagué", cantidad_recreadores=1,
    )
    _asignar(db, cinco, mundo["rec2"])

    db.add(CotizacionEvento(
        radicado="R-3D-1",
        consecutivo=901,
        linea="eventos",
        estado="por_cotizar",
        empresa="Celsia Tolima",
        pax=40,
        fecha_tentativa=MANANA_S,
        promotor_id=mundo["p1"].id,
        fecha_solicitud=datetime.now(BOGOTA),
    ))
    db.commit()
    return {
        "pendiente": pendiente,
        "corregir": corregir,
        "validacion": validacion,
        "devuelta": devuelta,
        "reprog": reprog,
        "alerta": alerta,
        "alerta_pasada": alerta_pasada,
        "en_curso": en_curso,
        "faltante": faltante,
        "municipio": municipio,
        "turismo": turismo,
        "lejos": lejos,
        "cinco": cinco,
        "inicio_curso": inicio_curso,
        "fin_curso": fin_curso,
    }


def test_dashboard_3d_requiere_autenticacion(client, db, mundo):
    r = client.get("/dashboard/3d")
    assert r.status_code in (401, 403)


def test_roles_no_admin_reciben_403(client, db, mundo):
    _sembrar(db, mundo)
    for username in ("promo1", "recre1", "gestor1", "jefe"):
        r = _get(client, username)
        assert r.status_code == 403, username
        assert "Dashboard 3D" in (r.json().get("detail") or "")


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


def test_estructura_y_contadores_operativos(client, db, mundo):
    sembrado = _sembrar(db, mundo)
    data = _get(client, "admin").json()
    for clave in (
        "por_programar", "por_corregir", "validacion_comercial", "devueltas_recreacion",
        "reprogramaciones_pendientes", "alertas_urgentes", "faltantes_parciales",
        "recreadores_activos_total", "recreadores_en_campo", "recreadores_disponibles",
        "total_en_ventana", "total_municipios_ventana", "total_turismo_ventana",
        "tasa_cierre_pct", "cotizaciones_pendientes", "sedes_destacadas",
        "sedes_restantes_count", "programadas_por_salir", "actividades_hoy",
        "asignaciones_activas", "tareas_estacion",
        "rutas_activas", "pendientes_por_modulo",
    ):
        assert clave in data
    assert data["por_programar"] >= 2
    assert data["por_corregir"] >= 1
    assert data["validacion_comercial"] >= 1
    assert data["devueltas_recreacion"] >= 1
    assert data["reprogramaciones_pendientes"] >= 1
    assert data["alertas_urgentes"] >= 1
    assert data["cotizaciones_pendientes"] >= 1
    assert data["recreadores_activos_total"] >= 2
    assert data["recreadores_disponibles"] == (
        data["recreadores_activos_total"] - data["recreadores_en_campo"]
    )
    ids_alerta = {s["solicitud_id"] for s in data["sedes_destacadas"]}
    assert sembrado["alerta"].id in ids_alerta or data["alertas_urgentes"] >= 1
    assert sembrado["alerta_pasada"].id not in {
        s["solicitud_id"] for s in data["sedes_destacadas"]
    }


def test_ventana_ahora_hoy_y_7dias(client, db, mundo):
    sembrado = _sembrar(db, mundo)
    ahora = _get(client, "admin", "ahora").json()
    hoy = _get(client, "admin", "hoy").json()
    semana = _get(client, "admin", "7dias").json()
    default = _get(client, "admin").json()

    assert default["window"] == "hoy"
    assert ahora["window"] == "ahora"
    assert hoy["window"] == "hoy"
    assert semana["window"] == "7dias"
    assert hoy["total_en_ventana"] >= ahora["total_en_ventana"]
    assert semana["total_en_ventana"] >= hoy["total_en_ventana"]

    empresas_ahora = {s["empresa"] for s in ahora["sedes_destacadas"]}
    assert "Alpina S.A." in empresas_ahora or ahora["recreadores_en_campo"] >= 1
    assert all(s["en_curso"] for s in ahora["sedes_destacadas"])

    empresas_hoy = {s["empresa"] for s in hoy["sedes_destacadas"]}
    assert "Fuera de 7 dias" not in empresas_hoy
    ids_hoy_rutas = {r["solicitud_id"] for r in hoy["rutas_activas"]}
    assert sembrado["municipio"].id in ids_hoy_rutas
    assert any(r["tipo"] == "municipio" and r["destino"] == "Espinal" for r in hoy["rutas_activas"])

    ids_semana = {r["solicitud_id"] for r in semana["rutas_activas"]}
    assert sembrado["turismo"].id in ids_semana
    assert any(r["tipo"] == "turismo" for r in semana["rutas_activas"])
    assert sembrado["lejos"].id not in ids_semana
    assert semana["total_turismo_ventana"] >= 1
    assert semana["desde"] == HOY_S


def test_top_4_y_sedes_restantes(client, db, mundo):
    _sembrar(db, mundo)
    data = _get(client, "admin", "hoy").json()
    assert len(data["sedes_destacadas"]) <= 4
    assert data["sedes_restantes_count"] >= 1
    prioridades = data["sedes_destacadas"]
    assert prioridades[0]["alerta_sin_recreador"] is True
    sede = prioridades[0]
    for campo in (
        "solicitud_id", "empresa", "ciudad", "actividad", "estado",
        "hora_inicio", "hora_fin", "fecha", "recreadores_asignados",
        "recreadores_solicitados", "alerta_sin_recreador", "faltante_parcial", "en_curso",
    ):
        assert campo in sede


def test_faltante_parcial_y_alerta_urgente(client, db, mundo):
    sembrado = _sembrar(db, mundo)
    data = _get(client, "admin", "hoy").json()
    assert data["faltantes_parciales"] >= 1
    assert data["alertas_urgentes"] >= 1
    por_id = {s["solicitud_id"]: s for s in data["sedes_destacadas"]}
    if sembrado["faltante"].id in por_id:
        faltante = por_id[sembrado["faltante"].id]
        assert faltante["faltante_parcial"] is True
        assert faltante["recreadores_asignados"] == 1
        assert faltante["recreadores_solicitados"] == 3
    alerta = next(
        (s for s in data["sedes_destacadas"] if s["solicitud_id"] == sembrado["alerta"].id),
        None,
    )
    assert alerta is not None
    assert alerta["alerta_sin_recreador"] is True


def test_pendientes_por_modulo_incluye_solicitud_id(client, db, mundo):
    sembrado = _sembrar(db, mundo)
    data = _get(client, "admin").json()
    mods = data["pendientes_por_modulo"]
    for clave in ("solicitudes", "calendario", "empresas", "cotizaciones", "horas_extras", "estadisticas"):
        assert clave in mods
        assert "pendientes" in mods[clave]
        assert "items" in mods[clave]
        assert len(mods[clave]["items"]) <= 5
    ids = {item.get("solicitud_id") for item in mods["solicitudes"]["items"]}
    assert sembrado["pendiente"].id in ids or sembrado["alerta"].id in ids
    assert mods["solicitudes"]["destino"]["tab"] == "lista"
    assert data["flujo_retorno"] is True


def test_flujo_dos_tiempos_estacion_y_distrito(client, db, mundo):
    sembrado = _sembrar(db, mundo)
    ahora = _get(client, "admin", "ahora").json()
    hoy = _get(client, "admin", "hoy").json()
    ids_ahora = {s["solicitud_id"] for s in ahora["sedes_destacadas"]}
    ids_tareas = {s["solicitud_id"] for s in ahora["tareas_estacion"]}
    assert sembrado["en_curso"].id in ids_ahora
    if AHORA.hour < 19:
        assert sembrado["faltante"].id not in ids_ahora
        assert sembrado["faltante"].id in ids_tareas or hoy["programadas_por_salir"] >= 1
    assert hoy["programadas_por_salir"] == len(hoy["tareas_estacion"]) or hoy["programadas_por_salir"] >= len(hoy["tareas_estacion"])
    assert all(not s["en_curso"] for s in hoy["tareas_estacion"])


def test_actividades_hoy_no_suma_fechas_futuras(client, db, mundo):
    _sembrar(db, mundo)
    antes = _get(client, "admin", "hoy").json()
    hoy_n = antes["actividades_hoy"]
    futura = _crear(
        db, mundo["admin"].id, empresa="Asignada Futura",
        estado=ESTADO_PROGRAMADO, fecha_evento=EN_5_S,
        hora_inicio="09:00", hora_fin="11:00", cantidad_recreadores=1,
    )
    _asignar(db, futura, mundo["rec1"])
    db.commit()
    despues = _get(client, "admin", "7dias").json()
    assert despues["actividades_hoy"] == hoy_n
    assert despues["asignaciones_activas"] >= antes["asignaciones_activas"] + 1
    de_hoy = [
        s for s in db.query(Solicitud).all()
        if s.fecha_evento == HOY_S and s.estado not in ("eliminado", "cancelado")
    ]
    assert despues["actividades_hoy"] == len(de_hoy)


def test_window_invalida_rechazada(client, db, mundo):
    headers = login(client, "admin")
    r = client.get("/dashboard/3d", params={"window": "mes"}, headers=headers)
    assert r.status_code == 422
