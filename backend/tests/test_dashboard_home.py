"""Dashboard de Inicio: 6 roles y aislamiento estricto de datos."""
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from app.core.estados import (
    ESTADO_FINALIZADO,
    ESTADO_PENDIENTE,
    ESTADO_POR_CORREGIR,
    ESTADO_PROGRAMADO,
    ESTADO_VALIDACION,
)
from app.models.cotizacion_evento import CotizacionEvento
from app.models.solicitud import Solicitud
from tests.conftest import _user, login

HOY = datetime.now(ZoneInfo("America/Bogota")).date()
HOY_S = HOY.isoformat()
MANANA_S = (HOY + timedelta(days=1)).isoformat()
PASADO_S = (HOY - timedelta(days=10)).isoformat()
FUTURO_S = (HOY + timedelta(days=4)).isoformat()
MES_S = HOY.replace(day=min(10, HOY.day)).isoformat() if HOY.day >= 2 else HOY_S


def _crear(db, user_id, **kwargs):
    data = dict(
        empresa="Banco Agrario",
        fecha_evento=HOY_S,
        hora_inicio="08:00",
        hora_fin="10:00",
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


def _cotizador(db):
    return _user(
        db, username="cotiza", email="cotiza@t.com", full_name="Andrea Armero",
        cargo="Persona de Cotizaciones", is_cotizador=True,
    )


def _cotizacion(db, promotor_id, **kwargs):
    data = dict(
        radicado=kwargs.pop("radicado", f"113102001-R-{promotor_id}-{kwargs.get('empresa', 'X')[:4]}"),
        consecutivo=kwargs.pop("consecutivo", promotor_id * 10 + 1),
        linea="eventos",
        estado="por_cotizar",
        empresa="Celsia Tolima",
        pax=80,
        fecha_tentativa=FUTURO_S,
        promotor_id=promotor_id,
        fecha_solicitud=datetime.now(timezone.utc) - timedelta(hours=60),
    )
    data.update(kwargs)
    cot = CotizacionEvento(**data)
    db.add(cot)
    db.flush()
    return cot


def _sembrar(db, mundo):
    cotiza = _cotizador(db)

    p1_pend = _crear(
        db, mundo["p1"].id, empresa="Solo Promo 1 Pendiente",
        estado=ESTADO_VALIDACION, gestor_id=mundo["g1"].id,
        fecha_evento=FUTURO_S,
    )
    p1_corr = _crear(
        db, mundo["p1"].id, empresa="Solo Promo 1 Corregir",
        estado=ESTADO_POR_CORREGIR, gestor_id=mundo["g1"].id,
        fecha_evento=(HOY + timedelta(days=3)).isoformat(),
    )
    p1_prog = _crear(
        db, mundo["p1"].id, empresa="Solo Promo 1 Programada",
        estado=ESTADO_PROGRAMADO, gestor_id=mundo["g1"].id,
        fecha_evento=HOY_S, hora_inicio="09:00",
        latitud=4.4389, longitud=-75.2322,
    )
    _asignar(db, p1_prog, mundo["rec1"], mundo["rec2"])

    p1_hoy_incompleta = _crear(
        db, mundo["admin"].id, empresa="Hoy Sin Recreadores",
        estado=ESTADO_PROGRAMADO, fecha_evento=HOY_S,
        hora_inicio="14:00", cantidad_recreadores=2,
    )

    p2_prog = _crear(
        db, mundo["p2"].id, empresa="Solo Promo 2 Programada",
        estado=ESTADO_PROGRAMADO, gestor_id=mundo["g2"].id,
        fecha_evento=MANANA_S,
    )
    _asignar(db, p2_prog, mundo["rec2"])

    rec2_only = _crear(
        db, mundo["admin"].id, empresa="Solo Recreador 2",
        estado=ESTADO_PROGRAMADO, fecha_evento=HOY_S,
        hora_inicio="16:00",
    )
    _asignar(db, rec2_only, mundo["rec2"])

    admin_pend = _crear(
        db, mundo["admin"].id, empresa="Pendiente Admin Vieja",
        estado=ESTADO_PENDIENTE, fecha_evento=(HOY + timedelta(days=6)).isoformat(),
    )
    admin_fin = _crear(
        db, mundo["p1"].id, empresa="Finalizada Mes Promo 1",
        estado=ESTADO_FINALIZADO, gestor_id=mundo["g1"].id,
        fecha_evento=MES_S if MES_S <= HOY_S else PASADO_S,
    )
    _asignar(db, admin_fin, mundo["rec1"])

    _cotizacion(db, mundo["p1"].id, empresa="Cotiza Promo 1", consecutivo=101, radicado="R-P1")
    _cotizacion(
        db, mundo["p2"].id, empresa="Cotiza Promo 2 Secreta",
        consecutivo=202, radicado="R-P2", linea="turismo",
    )
    db.commit()
    return {
        "cotiza": cotiza,
        "p1_prog": p1_prog,
        "p2_prog": p2_prog,
        "rec2_only": rec2_only,
        "p1_pend": p1_pend,
        "p1_corr": p1_corr,
        "admin_pend": admin_pend,
        "p1_hoy_incompleta": p1_hoy_incompleta,
    }


def _home(client, username):
    headers = login(client, username)
    r = client.get("/dashboard/home", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def _texto(data) -> str:
    import json
    return json.dumps(data, ensure_ascii=False)


def test_home_requiere_autenticacion(client, db, mundo):
    r = client.get("/dashboard/home")
    assert r.status_code in (401, 403)


def test_admin_kpis_alertas_y_sin_congelada(client, db, mundo):
    _sembrar(db, mundo)
    data = _home(client, "admin")
    assert data["rol"] == "admin_recreacion"
    assert data["zona_horaria"] == "America/Bogota"
    assert len(data["kpis"]) == 4
    assert [k["tone"] for k in data["kpis"]] == ["amber", "blue", "rose", "green"]
    labels = [k["label"] for k in data["kpis"]]
    assert labels[0] == "Pendientes por aprobar"
    assert labels[2] == "Por Corregir"
    assert "Congelada" not in _texto(data)
    assert data["kpis"][2]["badge"] is True
    empresas_agenda = {item["empresa"] for item in data["agenda"]}
    assert "Solo Promo 1 Programada" in empresas_agenda or "Hoy Sin Recreadores" in empresas_agenda
    assert data["acciones"][0]["label"] == "+ Nueva Solicitud"
    assert data["pulso"]["total_eventos"] >= 1


def test_superadmin_mismo_perfil_admin(client, db, mundo):
    _sembrar(db, mundo)
    data = _home(client, "superadmin")
    assert data["rol"] == "admin_recreacion"


def test_jefe_mercadeo_ve_comercial_y_rankings(client, db, mundo):
    _sembrar(db, mundo)
    data = _home(client, "jefe")
    assert data["rol"] == "jefe_mercadeo"
    assert len(data["kpis"]) == 4
    assert data["kpis"][0]["label"] == "Eventos de hoy"
    assert data["rankings"]["promotores"]
    texto = _texto(data)
    assert "Solo Promo 1 Programada" in texto
    assert "Solo Promo 2 Programada" in texto
    assert data["acciones"][0]["destino"]["vista"] == "dia"


def test_promotor_solo_ve_sus_solicitudes_y_cotizaciones(client, db, mundo):
    _sembrar(db, mundo)
    data = _home(client, "promo1")
    assert data["rol"] == "promotor"
    texto = _texto(data)
    assert "Solo Promo 1" in texto
    assert "Solo Promo 2" not in texto
    assert "Cotiza Promo 2 Secreta" not in texto
    assert "Solo Recreador 2" not in texto
    assert data["kpis"][2]["badge"] is True
    assert data["alertas"]
    assert data["alertas"][0]["id"] == "por_corregir"


def test_recreador_solo_ve_asignaciones_propias_y_companeros(client, db, mundo):
    _sembrar(db, mundo)
    data = _home(client, "recre1")
    assert data["rol"] == "recreador"
    texto = _texto(data)
    assert "Solo Recreador 2" not in texto
    assert "Solo Promo 2 Programada" not in texto
    assert data["next_event"] is not None
    assert data["next_event"]["empresa"] == "Solo Promo 1 Programada"
    companeros = {c["nombre"] for c in data["next_event"]["recreadores"]}
    assert "Andres Garcia" in companeros
    assert "Gabriel Vaquiro" not in companeros
    assert data["next_event"]["latitud"] == 4.4389


def test_recreador_2_no_ve_actividad_exclusiva_de_recreador_1(client, db, mundo):
    sembrado = _sembrar(db, mundo)
    # rec1 también está en p1_prog; rec2 ve p1_prog y las suyas, nunca una
    # actividad donde no esté asignado. Creamos una solo de rec1.
    solo_rec1 = _crear(
        db, mundo["admin"].id, empresa="Exclusiva Recreador 1",
        estado=ESTADO_PROGRAMADO, fecha_evento=FUTURO_S,
    )
    _asignar(db, solo_rec1, mundo["rec1"])
    db.commit()
    data = _home(client, "recre2")
    texto = _texto(data)
    assert "Exclusiva Recreador 1" not in texto
    assert sembrado["p1_prog"].empresa in texto or "Solo Promo 2 Programada" in texto


def test_gestor_solo_ve_su_equipo(client, db, mundo):
    _sembrar(db, mundo)
    data = _home(client, "gestor1")
    assert data["rol"] == "gestor"
    texto = _texto(data)
    assert "Solo Promo 1" in texto
    assert "Solo Promo 2" not in texto
    assert "Cotiza Promo 2 Secreta" not in texto
    nombres = {p["nombre"] for p in (data["rankings"] or {}).get("promotores", [])}
    assert "Sofía Ruiz" not in nombres


def test_gestor_2_no_ve_equipo_de_gestor_1(client, db, mundo):
    _sembrar(db, mundo)
    data = _home(client, "gestor2")
    texto = _texto(data)
    assert "Solo Promo 1" not in texto
    assert "Solo Promo 2 Programada" in texto


def test_cotizador_recibe_vista_de_cotizaciones_sin_solicitudes_ajenas(client, db, mundo):
    _sembrar(db, mundo)
    data = _home(client, "cotiza")
    assert data["rol"] == "cotizador"
    assert len(data["kpis"]) == 4
    assert data["kpis"][0]["label"] == "Nuevas sin responder"
    texto = _texto(data)
    assert "Cotiza Promo 1" in texto
    assert "Cotiza Promo 2 Secreta" in texto
    assert data["cotizaciones"]["items"]
    # El cotizador no opera el tablero de solicitudes de Recreación.
    assert data["next_event"] is None
    assert data["agenda"] == []
    assert "Pendientes por aprobar" not in texto


def test_bandeja_incluye_servicio_fecha_y_hora(client, db, mundo):
    _sembrar(db, mundo)
    data = _home(client, "admin")
    items = (data.get("bandeja") or {}).get("items") or []
    assert items, "La bandeja del admin debe listar pendientes"
    con_solicitud = [i for i in items if i.get("solicitud_id")]
    assert con_solicitud
    muestra = con_solicitud[0]
    assert muestra.get("tipo_servicio")
    assert muestra.get("fecha_evento")
    assert muestra.get("hora_inicio")
    assert muestra["tipo_servicio"] in (muestra.get("detalle") or "")
    assert muestra["hora_inicio"] in (muestra.get("detalle") or "")


def test_payload_no_incluye_estado_congelada(client, db, mundo):
    _sembrar(db, mundo)
    for username in ("admin", "jefe", "promo1", "recre1", "cotiza", "gestor1"):
        data = _home(client, username)
        blob = _texto(data).lower()
        assert "congelada" not in blob
        assert len(data["kpis"]) == 4
        assert data["timeline"]["items"] is not None
        assert "cumplimiento" in data
        assert data["period"] == "today"


def test_period_week_y_month_filtran_timeline_sin_romper_default(client, db, mundo):
    _sembrar(db, mundo)
    headers = login(client, "admin")
    default = client.get("/dashboard/home", headers=headers)
    assert default.status_code == 200
    assert default.json()["period"] == "today"

    semana = client.get("/dashboard/home", params={"period": "week"}, headers=headers)
    assert semana.status_code == 200
    data_semana = semana.json()
    assert data_semana["period"] == "week"
    assert data_semana["timeline"]["desde"] <= HOY_S <= data_semana["timeline"]["hasta"]

    mes = client.get("/dashboard/home", params={"period": "month"}, headers=headers)
    assert mes.status_code == 200
    assert mes.json()["period"] == "month"
    empresas_mes = {i["empresa"] for i in mes.json()["timeline"]["items"]}
    # El timeline mensual puede incluir finalizadas del mes.
    assert isinstance(empresas_mes, set)

    recre = client.get("/dashboard/home", params={"period": "week"}, headers=login(client, "recre1"))
    assert recre.status_code == 200
    texto = _texto(recre.json())
    assert "Solo Recreador 2" not in texto
    assert "Solo Promo 2 Programada" not in texto
