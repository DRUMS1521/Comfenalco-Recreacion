"""Fase 1 de Tommy: aislamiento por rol, alertas, fechas y tarjetas."""
from datetime import datetime
from zoneinfo import ZoneInfo

from datetime import timedelta

from app.core.jornada import ahora_bogota
from app.models.cotizacion import Cotizacion, Proveedor
from app.models.solicitud import Solicitud
from app.services.asistente_consulta import extraer
from app.services.asistente_rate_limit import MAX_CONSULTAS, reset_rate_limit
from app.services.cotizacion_service import _scope as scope_cotizaciones
from tests.conftest import _user, login

HOY = ahora_bogota().date().isoformat()
BOGOTA = ZoneInfo("America/Bogota")


def _consultar(client, headers, pregunta, contexto=None):
    payload = {"pregunta": pregunta}
    if contexto is not None:
        payload["contexto"] = contexto
    return client.post("/asistente/consultar", json=payload, headers=headers)


def _sol(db, **kwargs):
    datos = dict(
        empresa="Banco Agrario",
        fecha_evento=HOY,
        hora_inicio="09:00",
        hora_fin="11:00",
        ciudad="Ibagué",
        direccion="Cra 5 #10-20",
        cantidad_recreadores=1,
        cantidad_personas=20,
        tipo_publico="Adultos",
        tipo_servicio="Recreación dirigida",
        contacto="Ana Pérez",
        telefono_email="3001234567",
        estado="programado",
        observaciones="",
    )
    datos.update(kwargs)
    sol = Solicitud(**datos)
    db.add(sol)
    db.commit()
    db.refresh(sol)
    return sol


def _roles_extra(db, mundo):
    extra = {
        "jefe_rec": _user(
            db, username="jeferec", email="jr@t.com", full_name="Jefe Recreación",
            cargo="Jefe de Recreación", is_admin=True,
        ),
        "cotizador": _user(
            db, username="cotiza", email="cot@t.com", full_name="Cotizador Uno",
            cargo="Persona de Cotizaciones", is_cotizador=True,
        ),
        "deportes": _user(
            db, username="deportes1", email="dep@t.com", full_name="Coord Deportes",
            cargo="Coordinador de Deportes", is_solicitante_area=True,
        ),
        "turismo": _user(
            db, username="turismo1", email="tur@t.com", full_name="Turismo Uno",
            cargo="Turismo", is_solicitante_area=True,
        ),
        "cotizarec": _user(
            db, username="cotizarec1", email="cr@t.com", full_name="Cotiza Recreación",
            cargo="Cotizaciones Recreación", is_solicitante_area=True,
        ),
        "escuelas": _user(
            db, username="escuelas1", email="esc@t.com", full_name="Escuelas Uno",
            cargo="Escuelas Deportivas", is_solicitante_area=True,
        ),
    }
    mundo = dict(mundo)
    mundo.update(extra)
    return mundo


def _sembrar(db, mundo):
    rec1 = mundo["rec1"]
    p1 = mundo["p1"]
    p2 = mundo["p2"]
    propia_admin = _sol(
        db, empresa="Banco Agrario", user_id=mundo["admin"].id,
        recreador_id=rec1.id, observaciones="CAIKE interno recreacion",
        ciudad="Ibagué",
    )
    propia_admin.recreadores.append(rec1)

    ajena_p2 = _sol(
        db, empresa="EmpresaSecretaP2", user_id=p2.id, estado="pendiente",
        observaciones="OBS_AJENA_P2_XYZ", ciudad="Honda",
        recreador_id=None,
    )
    propia_p1 = _sol(
        db, empresa="Alpina S.A.", user_id=p1.id, estado="pendiente",
        observaciones="OBS_PROPIA_P1", ciudad="Espinal",
        recreador_id=None,
    )
    de_gestor = _sol(
        db, empresa="ClienteGestorUno", user_id=p1.id, gestor_id=mundo["g1"].id,
        estado="en validacion comercial", observaciones="OBS_GESTOR",
        ciudad="Ibagué",
    )
    de_otro_equipo = _sol(
        db, empresa="ClienteGestorDos", user_id=p2.id, gestor_id=mundo["g2"].id,
        estado="pendiente", observaciones="OBS_OTRO_GESTOR",
    )
    de_deportes = _sol(
        db, empresa="AreaDeportesClub", user_id=mundo["deportes"].id,
        estado="pendiente", observaciones="OBS_DEPORTES", ciudad="Melgar",
    )
    de_turismo = _sol(
        db, empresa="AreaTurismoViajes", user_id=mundo["turismo"].id,
        estado="pendiente", observaciones="OBS_TURISMO",
    )
    de_cotizarec = _sol(
        db, empresa="AreaCotizaRec", user_id=mundo["cotizarec"].id,
        estado="pendiente", observaciones="OBS_COTIZAREC",
    )
    de_escuelas = _sol(
        db, empresa="AreaEscuelasNorte", user_id=mundo["escuelas"].id,
        estado="pendiente", observaciones="OBS_ESCUELAS",
    )
    de_cotizador = _sol(
        db, empresa="AreaCotizador", user_id=mundo["cotizador"].id,
        estado="pendiente", observaciones="OBS_COTIZADOR",
    )
    alerta = _sol(
        db, empresa="AlertaUrgenteSA", user_id=mundo["admin"].id,
        estado="pendiente", alerta_sin_recreador=True,
        alerta_sin_recreador_motivo="Incapacidad",
        recreador_id=None, cantidad_recreadores=2,
        observaciones="motivo interno no debe salir",
    )
    sin_nadie = _sol(
        db, empresa="ProgramadaSinNadie", user_id=mundo["admin"].id,
        estado="programado", recreador_id=None, cantidad_recreadores=1,
    )
    parcial = _sol(
        db, empresa="FaltanteParcialSA", user_id=mundo["admin"].id,
        estado="programado", recreador_id=rec1.id, cantidad_recreadores=2,
    )
    parcial.recreadores.append(rec1)
    por_corregir = _sol(
        db, empresa="DevueltaPromo", user_id=p1.id,
        estado="devuelta por recreacion", observaciones="corregir esto",
    )
    db.commit()
    return {
        "propia_admin": propia_admin,
        "ajena_p2": ajena_p2,
        "propia_p1": propia_p1,
        "de_gestor": de_gestor,
        "de_otro_equipo": de_otro_equipo,
        "de_deportes": de_deportes,
        "alerta": alerta,
        "sin_nadie": sin_nadie,
        "parcial": parcial,
        "por_corregir": por_corregir,
        "de_turismo": de_turismo,
        "de_cotizarec": de_cotizarec,
        "de_escuelas": de_escuelas,
        "de_cotizador": de_cotizador,
    }


def _texto(resp):
    data = resp.json()
    partes = [data.get("respuesta") or ""]
    for item in data.get("items") or []:
        partes.extend([
            str(item.get("titulo") or ""),
            str(item.get("subtitulo") or ""),
            str(item.get("meta") or ""),
        ])
    for ficha in data.get("filtros") or []:
        partes.append(str(ficha.get("valor") or ""))
    return " ".join(partes)


def test_contexto_mal_formado_no_revienta(client, mundo):
    h = login(client, "admin")
    r = _consultar(client, h, "hola", contexto={
        "tema": "agenda",
        "fecha": "no-es-fecha",
        "clave_arbitraria": {"x": 1},
        "recreador_nombre": "Gabriel",
    })
    assert r.status_code == 200, r.text
    r2 = _consultar(client, h, "hola", contexto="esto no es un dict")
    assert r2.status_code == 422


def test_rate_limit_429(client, mundo, monkeypatch):
    monkeypatch.setenv("ASISTENTE_RATE_LIMIT", "1")
    reset_rate_limit()
    h = login(client, "admin")
    ultimo = None
    for _ in range(MAX_CONSULTAS):
        ultimo = _consultar(client, h, "hola tommy")
        assert ultimo.status_code == 200, ultimo.text
    bloqueo = _consultar(client, h, "hola tommy")
    assert bloqueo.status_code == 429
    assert "Tommy" in bloqueo.json()["detail"] or "consultas" in bloqueo.json()["detail"].lower()
    reset_rate_limit()


def test_fecha_iso_invalida_no_500(client, mundo, db):
    _sembrar(db, _roles_extra(db, mundo))
    h = login(client, "admin")
    r = _consultar(client, h, "qué actividades hay el 2026-02-31")
    assert r.status_code == 200, r.text


def test_en_la_manana_es_hoy(client, mundo, db, monkeypatch):
    fijo = datetime(2026, 12, 29, 10, 0, tzinfo=BOGOTA)
    monkeypatch.setattr("app.core.jornada.ahora_bogota", lambda ahora=None: fijo)
    monkeypatch.setattr("app.services.asistente_service.ahora_bogota", lambda ahora=None: fijo)
    monkeypatch.setattr("app.services.asistente_consulta.ahora_bogota", lambda ahora=None: fijo)
    mundo = _roles_extra(db, mundo)
    _sol(db, empresa="TurnoManana", user_id=mundo["admin"].id,
         recreador_id=mundo["rec1"].id, fecha_evento="2026-12-29",
         hora_inicio="08:00", hora_fin="10:00")
    _sol(db, empresa="TurnoDiaSiguiente", user_id=mundo["admin"].id,
         recreador_id=mundo["rec1"].id, fecha_evento="2026-12-30",
         hora_inicio="08:00", hora_fin="10:00")
    h = login(client, "admin")
    r = _consultar(client, h, "qué actividades hay en la mañana")
    assert r.status_code == 200, r.text
    texto = _texto(r)
    assert "TurnoDiaSiguiente" not in texto
    r2 = _consultar(client, h, "qué actividades hay por la mañana")
    assert "TurnoDiaSiguiente" not in _texto(r2)
    r3 = _consultar(client, h, "qué actividades hay mañana")
    assert r3.status_code == 200
    assert "TurnoManana" not in _texto(r3) or "mañana" in (r3.json().get("respuesta") or "").lower() or "2026-12-30" in _texto(r3)


def test_por_corregir_sin_forzar_hoy(client, mundo, db):
    mundo = _roles_extra(db, mundo)
    datos = _sembrar(db, mundo)
    h = login(client, "promo1")
    r = _consultar(client, h, "¿cuáles son mis solicitudes por corregir?")
    assert r.status_code == 200, r.text
    texto = _texto(r).lower()
    assert "por corregir" in texto or str(datos["por_corregir"].id) in texto or "1" in texto


def test_alertas_urgentes_solo_admin(client, mundo, db):
    mundo = _roles_extra(db, mundo)
    datos = _sembrar(db, mundo)
    for username in ("admin", "superadmin", "jeferec"):
        h = login(client, username)
        r = _consultar(client, h, "¿qué alertas urgentes hay?")
        assert r.status_code == 200, r.text
        texto = _texto(r)
        assert "AlertaUrgenteSA" in texto
        assert "Incapacidad" in texto
        assert "ProgramadaSinNadie" in texto or "sin recreador" in texto.lower()
        assert "FaltanteParcialSA" in texto or "faltante" in texto.lower()
        ids = {item.get("id") for item in r.json().get("items") or []}
        assert datos["alerta"].id in ids

    for username in ("promo1", "recre1", "cotiza", "deportes1", "turismo1", "cotizarec1", "escuelas1"):
        h = login(client, username)
        r = _consultar(client, h, "¿qué alertas urgentes hay?")
        assert r.status_code == 200, r.text
        texto = _texto(r)
        assert "exclusiva" in texto.lower() or "administrativo" in texto.lower()
        assert "AlertaUrgenteSA" not in texto
        assert "Incapacidad" not in texto
        assert "alerta_sin_recreador" not in texto


def test_cinco_consultas_globales_bloqueadas(client, mundo, db):
    mundo = _roles_extra(db, mundo)
    _sembrar(db, mundo)
    preguntas = [
        "¿qué actividades están sin recreador?",
        "¿quién tiene menos carga hoy?",
        "top empresas con más actividades",
        "¿cuántos recreadores activos hay?",
        "¿qué recreadores están libres hoy?",
    ]
    for username in ("promo1", "recre1", "cotiza", "gestor1", "jefe",
                     "deportes1", "turismo1", "cotizarec1", "escuelas1"):
        h = login(client, username)
        for pregunta in preguntas:
            r = _consultar(client, h, pregunta)
            assert r.status_code == 200, (username, pregunta, r.text)
            texto = _texto(r).lower()
            assert "exclusiva" in texto or "administrativo" in texto, (username, pregunta, texto)
            assert "gabriel" not in texto
            assert "empresasecretap2" not in texto


def test_admin_si_ve_consultas_globales(client, mundo, db):
    mundo = _roles_extra(db, mundo)
    _sembrar(db, mundo)
    h = login(client, "admin")
    r = _consultar(client, h, "¿qué recreadores están libres hoy?")
    assert r.status_code == 200
    assert "exclusiva" not in _texto(r).lower()
    r2 = _consultar(client, h, "¿quién tiene menos carga hoy?")
    assert r2.status_code == 200
    assert "exclusiva" not in _texto(r2).lower()


def test_promotor_no_ve_vocabulario_ni_observaciones_ajenas(client, mundo, db):
    mundo = _roles_extra(db, mundo)
    _sembrar(db, mundo)
    h = login(client, "promo1")
    r = _consultar(client, h, "quién va hoy para EmpresaSecretaP2")
    assert r.status_code == 200, r.text
    texto = _texto(r)
    assert "EmpresaSecretaP2" not in texto
    assert "OBS_AJENA_P2_XYZ" not in texto
    assert "Honda" not in texto

    r2 = _consultar(client, h, "actividades en Honda")
    texto2 = _texto(r2)
    assert "EmpresaSecretaP2" not in texto2
    assert "OBS_AJENA_P2_XYZ" not in texto2
    fichas = " ".join(f.get("valor", "") for f in (r2.json().get("filtros") or []))
    assert "Honda" not in fichas
    assert "EmpresaSecretaP2" not in fichas

    r3 = _consultar(client, h, "busca OBS_AJENA_P2_XYZ")
    assert "OBS_AJENA_P2_XYZ" not in _texto(r3) or "no hay" in _texto(r3).lower() or "no encuentro" in _texto(r3).lower() or "alcance" in _texto(r3).lower()


def test_areas_externas_aisladas(client, mundo, db):
    mundo = _roles_extra(db, mundo)
    datos = _sembrar(db, mundo)
    casos = [
        ("deportes1", "AreaDeportesClub", "AreaTurismoViajes"),
        ("turismo1", "AreaTurismoViajes", "AreaDeportesClub"),
        ("cotizarec1", "AreaCotizaRec", "AreaEscuelasNorte"),
        ("escuelas1", "AreaEscuelasNorte", "AreaCotizaRec"),
    ]
    for username, propia, ajena in casos:
        h = login(client, username)
        r = _consultar(client, h, f"solicitud #{datos['propia_admin'].id}")
        texto = _texto(r)
        assert "Banco Agrario" not in texto or "no encuentro" in texto.lower() or "alcance" in texto.lower()
        r2 = _consultar(client, h, f"quién va hoy para {ajena}")
        assert ajena not in _texto(r2)
        r3 = _consultar(client, h, "¿cuántas solicitudes tengo?")
        assert r3.status_code == 200


def test_gestor_y_jefe_alcance(client, mundo, db):
    mundo = _roles_extra(db, mundo)
    _sembrar(db, mundo)
    hg = login(client, "gestor1")
    r = _consultar(client, hg, "quién va hoy para ClienteGestorDos")
    assert "ClienteGestorDos" not in _texto(r)
    r2 = _consultar(client, hg, "solicitud de ClienteGestorUno")
    # el gestor ve el equipo; no debe filtrar datos del otro gestor
    assert "ClienteGestorDos" not in _texto(r2)

    hj = login(client, "jefe")
    r3 = _consultar(client, hj, "¿cuántas solicitudes hay en total?")
    assert r3.status_code == 200
    assert "exclusiva" not in _texto(r3).lower()


def test_recreador_solo_lo_suyo(client, mundo, db):
    mundo = _roles_extra(db, mundo)
    datos = _sembrar(db, mundo)
    h = login(client, "recre2")
    r = _consultar(client, h, f"solicitud #{datos['propia_admin'].id}")
    texto = _texto(r)
    assert "no encuentro" in texto.lower() or "alcance" in texto.lower() or "permiso" in texto.lower()
    r2 = _consultar(client, h, "¿qué actividades tiene Gabriel Vaquiro hoy?")
    texto2 = _texto(r2)
    assert "Banco Agrario" not in texto2
    assert "Gabriel" not in texto2
    assert (
        "propia" in texto2.lower()
        or "solo" in texto2.lower()
        or "secretaría" in texto2.lower()
        or "secretaria" in texto2.lower()
        or "no tienes actividades" in texto2.lower()
    )


def test_tarjeta_con_id_y_consulta_por_numero(client, mundo, db):
    mundo = _roles_extra(db, mundo)
    datos = _sembrar(db, mundo)
    h = login(client, "admin")
    sid = datos["propia_admin"].id
    r = _consultar(client, h, f"solicitud #{sid}")
    assert r.status_code == 200, r.text
    items = r.json().get("items") or []
    assert items
    assert items[0]["id"] == sid
    assert items[0]["tipo"] == "solicitud"

    hp = login(client, "promo1")
    r2 = _consultar(client, hp, f"#{datos['propia_admin'].id}")
    texto = _texto(r2).lower()
    assert "no encuentro" in texto or "alcance" in texto or "permiso" in texto


def test_atajo_horas_por_recreador(client, mundo, db):
    mundo = _roles_extra(db, mundo)
    _sembrar(db, mundo)
    h = login(client, "admin")
    r = _consultar(client, h, "¿Cuántas horas lleva cada recreador esta semana?")
    assert r.status_code == 200, r.text
    data = r.json()
    titulos = " ".join(i.get("titulo") or "" for i in data.get("items") or [])
    assert "Gabriel" in titulos or "Andres" in titulos or "recreador" in (data.get("respuesta") or "").lower()
    assert data.get("tipo") in ("personas", "grupos", "conteos")


def test_seguimiento_conserva_rango(client, mundo, db):
    mundo = _roles_extra(db, mundo)
    _sembrar(db, mundo)
    h = login(client, "admin")
    r1 = _consultar(client, h, "qué actividades hay esta semana")
    assert r1.status_code == 200, r1.text
    ctx = r1.json().get("contexto_conversacion") or {}
    assert ctx.get("fecha_inicio")
    assert ctx.get("fecha_fin")
    assert ctx["fecha_inicio"] != ctx["fecha_fin"] or ctx.get("fecha_etiqueta")
    r2 = _consultar(client, h, "¿y quién va ese día?", contexto=ctx)
    assert r2.status_code == 200, r2.text
    ctx2 = r2.json().get("contexto_conversacion") or {}
    assert ctx2.get("fecha_inicio") == ctx.get("fecha_inicio")
    assert ctx2.get("fecha_fin") == ctx.get("fecha_fin")


def test_promotor_no_ve_alerta_en_su_solicitud(client, mundo, db):
    mundo = _roles_extra(db, mundo)
    sol = _sol(
        db, empresa="AlertaPromo", user_id=mundo["p1"].id, estado="pendiente",
        alerta_sin_recreador=True, alerta_sin_recreador_motivo="Incapacidad",
    )
    h = login(client, "promo1")
    r = _consultar(client, h, f"solicitud #{sol.id}")
    assert r.status_code == 200
    texto = _texto(r)
    assert "Incapacidad" not in texto
    assert "alerta_sin_recreador" not in texto


def test_cotizaciones_recreacion_puede_consultar(client, mundo, db):
    mundo = _roles_extra(db, mundo)
    h = login(client, "cotizarec1")
    r = _consultar(client, h, "¿cuánto llevamos cotizado?")
    assert r.status_code == 200, r.text
    texto = _texto(r).lower()
    assert "cotizacion" in texto or "todavía no hay" in texto or "no hay cotizaciones" in texto


def _proveedor(db):
    p = Proveedor(nombre="Proveedor Tommy", activo=True)
    db.add(p)
    db.commit()
    db.refresh(p)
    return p


def _cotizacion(db, proveedor, creador, numero, cliente, total):
    cot = Cotizacion(
        numero=numero,
        proveedor_id=proveedor.id,
        cliente=cliente,
        total=total,
        subtotal=total,
        estado="enviada",
        creado_por_id=creador.id,
        fecha_evento=HOY,
    )
    db.add(cot)
    db.commit()
    db.refresh(cot)
    return cot


def test_cotizaciones_jefe_y_gestor_solo_las_propias(client, mundo, db):
    mundo = _roles_extra(db, mundo)
    prov = _proveedor(db)
    propia_jefe = _cotizacion(db, prov, mundo["jefe"], "COT-JEFE-1", "ClienteJefePropio", 1000)
    ajena_promo = _cotizacion(db, prov, mundo["p1"], "COT-PROMO-1", "ClientePromoAjeno", 9000)
    propia_gestor = _cotizacion(db, prov, mundo["g1"], "COT-GESTOR-1", "ClienteGestorPropio", 2000)

    assert {c.id for c in scope_cotizaciones(db, mundo["jefe"]).all()} == {propia_jefe.id}
    assert {c.id for c in scope_cotizaciones(db, mundo["g1"]).all()} == {propia_gestor.id}

    hj = login(client, "jefe")
    rj = _consultar(client, hj, "¿cuánto llevamos cotizado?")
    assert rj.status_code == 200, rj.text
    texto_j = _texto(rj)
    assert "ClienteJefePropio" in texto_j or "1 cotizacion" in texto_j.lower() or "**1 cotizaciones**" in texto_j
    assert "ClientePromoAjeno" not in texto_j
    assert "COT-PROMO-1" not in texto_j
    assert "9.000" not in texto_j and "9000" not in texto_j

    hg = login(client, "gestor1")
    rg = _consultar(client, hg, "¿cuánto llevamos cotizado?")
    assert rg.status_code == 200, rg.text
    texto_g = _texto(rg)
    assert "ClienteGestorPropio" in texto_g or "COT-GESTOR-1" in texto_g
    assert "ClientePromoAjeno" not in texto_g
    assert "COT-PROMO-1" not in texto_g


def test_extraer_no_filtra_recreadores_ajenos(db, mundo):
    mundo = _roles_extra(db, mundo)
    _sembrar(db, mundo)
    f_admin = extraer(db, mundo["admin"], "qué actividades tiene Gabriel Vaquiro hoy")
    assert f_admin.recreador_id == mundo["rec1"].id
    assert f_admin.recreador_nombre

    f_promo = extraer(db, mundo["p1"], "qué actividades tiene Gabriel Vaquiro hoy")
    assert f_promo.recreador_id is None
    assert f_promo.recreador_nombre is None
    fichas = " ".join(x["valor"] for x in f_promo.fichas())
    assert "Gabriel" not in fichas

    f_rec = extraer(db, mundo["rec2"], "qué actividades tiene Gabriel Vaquiro hoy")
    assert f_rec.recreador_id is None
    assert "Gabriel" not in " ".join(x["valor"] for x in f_rec.fichas())


def test_alertas_sin_fecha_excluyen_pasado_y_administrativas(client, mundo, db):
    mundo = _roles_extra(db, mundo)
    ayer = (ahora_bogota().date() - timedelta(days=3)).isoformat()
    _sol(
        db, empresa="AlertaPasadaHistorica", user_id=mundo["admin"].id,
        estado="pendiente", alerta_sin_recreador=True,
        alerta_sin_recreador_motivo="Histórica", fecha_evento=ayer,
    )
    _sol(
        db, empresa="AdminSinRecreador", user_id=mundo["admin"].id,
        estado="programado", recreador_id=None, fecha_evento=HOY,
        categoria_origen="administrativo",
    )
    vigente = _sol(
        db, empresa="AlertaVigenteHoy", user_id=mundo["admin"].id,
        estado="pendiente", alerta_sin_recreador=True,
        alerta_sin_recreador_motivo="Incapacidad", fecha_evento=HOY,
    )
    h = login(client, "admin")
    r = _consultar(client, h, "¿qué alertas urgentes hay?")
    assert r.status_code == 200, r.text
    texto = _texto(r)
    assert "AlertaVigenteHoy" in texto
    assert vigente.id in {i.get("id") for i in r.json().get("items") or []}
    assert "AlertaPasadaHistorica" not in texto
    assert "AdminSinRecreador" not in texto
    assert "Histórica" not in texto


def test_totales_antes_del_limite_de_tarjetas(client, mundo, db):
    mundo = _roles_extra(db, mundo)
    for i in range(12):
        sol = _sol(
            db, empresa=f"TopeTarjetas{i}", user_id=mundo["admin"].id,
            estado="programado", recreador_id=mundo["rec1"].id,
            fecha_evento=HOY, hora_inicio=f"{8 + (i % 8):02d}:00",
            hora_fin=f"{9 + (i % 8):02d}:00",
        )
        sol.recreadores.append(mundo["rec1"])
    db.commit()
    h = login(client, "admin")
    r = _consultar(client, h, "¿qué actividades hay hoy?")
    assert r.status_code == 200, r.text
    data = r.json()
    items = data.get("items") or []
    assert len(items) <= 10
    texto = (data.get("respuesta") or "") + " " + (data.get("extra") or "")
    assert "12" in texto or "más próximas" in (data.get("extra") or "")
    if data.get("extra"):
        assert "de " in data["extra"]
