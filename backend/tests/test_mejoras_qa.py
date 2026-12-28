"""Idempotencia, N+1, volumen y concurrencia del flujo comercial."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

from sqlalchemy import event

from app.models.solicitud import Solicitud, SolicitudEvento, SolicitudReprogramacion
from tests.conftest import SOLICITUD, login


def test_doble_envio_identico_crea_una_sola_solicitud(client, mundo, db):
    hp = login(client, "promo1")
    r1 = client.post("/solicitudes/", json=SOLICITUD, headers=hp)
    r2 = client.post("/solicitudes/", json=SOLICITUD, headers=hp)
    assert r1.status_code == 201, r1.text
    assert r2.status_code in (200, 201), r2.text
    assert r1.json()["id"] == r2.json()["id"]
    assert db.query(Solicitud).filter(Solicitud.user_id == mundo["p1"].id).count() == 1


def test_idempotency_key_repite_la_misma_solicitud(client, mundo, db):
    hp = login(client, "promo1")
    headers = {**hp, "Idempotency-Key": "radicar-movil-001"}
    r1 = client.post("/solicitudes/", json=SOLICITUD, headers=headers)
    otra = dict(SOLICITUD, direccion="Otra dirección")
    r2 = client.post("/solicitudes/", json=otra, headers=headers)
    assert r1.status_code == 201, r1.text
    assert r2.status_code in (200, 201), r2.text
    assert r1.json()["id"] == r2.json()["id"]
    assert r2.json()["direccion"] == SOLICITUD["direccion"]
    assert db.query(Solicitud).count() == 1


def test_envios_paralelos_con_la_misma_clave_no_duplican(client, mundo, db):
    hp = login(client, "promo1")
    headers = {**hp, "Idempotency-Key": "paralelo-001"}

    def enviar(_):
        return client.post("/solicitudes/", json=SOLICITUD, headers=headers)

    with ThreadPoolExecutor(max_workers=4) as pool:
        respuestas = list(pool.map(enviar, range(4)))
    ids = {r.json()["id"] for r in respuestas if r.status_code in (200, 201)}
    assert ids, [r.status_code for r in respuestas]
    assert len(ids) == 1
    assert db.query(Solicitud).count() == 1


def _contar_queries(engine, fn):
    contador = {"n": 0}

    def _before(conn, cursor, statement, parameters, context, executemany):
        contador["n"] += 1

    event.listen(engine, "before_cursor_execute", _before)
    try:
        resultado = fn()
    finally:
        event.remove(engine, "before_cursor_execute", _before)
    return resultado, contador["n"]


def _sembrar(db, mundo, n):
    ahora = datetime.now(timezone.utc)
    for i in range(n):
        db.add(Solicitud(
            empresa="Banco Agrario",
            fecha_evento=(datetime(2026, 12, 1) + timedelta(days=i % 27)).date().isoformat(),
            hora_inicio="09:00",
            hora_fin="11:00",
            ciudad="Ibagué",
            direccion="Cra 5",
            cantidad_recreadores=1,
            cantidad_personas=20,
            tipo_publico="Adultos",
            tipo_servicio="Pausa Activa",
            contacto="Ana",
            telefono_email="300",
            estado="en validacion comercial" if i % 4 == 0 else "pendiente",
            user_id=mundo["p1"].id,
            gestor_id=mundo["g1"].id,
            categoria_origen="real",
            created_at=ahora,
        ))
    db.commit()


def test_listados_comerciales_queries_constantes(client, mundo, db, engine):
    _sembrar(db, mundo, 40)
    hj = login(client, "jefe")
    hg = login(client, "gestor1")
    hp = login(client, "promo1")

    def medir():
        _, q40_jefe = _contar_queries(engine, lambda: client.get("/comercial/solicitudes", headers=hj))
        _, q40_cola = _contar_queries(engine, lambda: client.get("/comercial/cola", headers=hg))
        _, q40_dash = _contar_queries(engine, lambda: client.get("/comercial/dashboard", headers=hj))
        return q40_jefe, q40_cola, q40_dash

    q40_jefe, q40_cola, q40_dash = medir()
    _sembrar(db, mundo, 160)
    lista = client.get("/comercial/solicitudes", headers=hp)
    assert lista.status_code == 200
    assert len(lista.json()) == 200
    _, q200_jefe = _contar_queries(engine, lambda: client.get("/comercial/solicitudes", headers=hj))
    _, q200_cola = _contar_queries(engine, lambda: client.get("/comercial/cola", headers=hg))
    _, q200_dash = _contar_queries(engine, lambda: client.get("/comercial/dashboard", headers=hj))

    # El N+1 anterior crecía 1 query por fila (~40 → ~200). Ahora el conteo no escala.
    assert q200_jefe <= q40_jefe + 3, (q40_jefe, q200_jefe)
    assert q200_cola <= q40_cola + 3, (q40_cola, q200_cola)
    assert q200_dash <= q40_dash + 3, (q40_dash, q200_dash)
    assert q200_jefe < 30
    assert q200_cola < 30


def test_busqueda_empresas_nit_sin_cargar_todo_en_python(client, mundo):
    hp = login(client, "promo1")
    r = client.get("/empresas/catalogo", params={"q": "860003020"}, headers=hp)
    assert r.status_code == 200
    assert any(e["nombre"] == "Banco Agrario" for e in r.json())
    assert all("nit" not in e and "celular" not in e for e in r.json())
    r2 = client.get("/empresas/catalogo", params={"q": "alp"}, headers=hp)
    assert any(e["nombre"] == "Alpina S.A." for e in r2.json())


def test_aprobaciones_concurrentes_no_duplican_historial(client, mundo, db):
    hp = login(client, "promo1")
    hg = login(client, "gestor1")
    sid = client.post("/solicitudes/", json=dict(SOLICITUD, direccion="Concurrente 1"), headers=hp).json()["id"]

    def confirmar(_):
        return client.post(f"/comercial/solicitudes/{sid}/confirmar", headers=hg)

    with ThreadPoolExecutor(max_workers=2) as pool:
        resultados = list(pool.map(confirmar, range(2)))
    codes = sorted(r.status_code for r in resultados)
    assert 200 in codes
    assert all(c in (200, 400) for c in codes)
    sol = db.query(Solicitud).filter(Solicitud.id == sid).first()
    db.refresh(sol)
    assert sol.estado == "pendiente"
    eventos = db.query(SolicitudEvento).filter(
        SolicitudEvento.solicitud_id == sid,
        SolicitudEvento.accion == "confirmada_gestor",
    ).all()
    assert len(eventos) == 1


def test_aprobar_y_rechazar_reprogramacion_en_paralelo(client, mundo, db, monkeypatch):
    from datetime import datetime
    from zoneinfo import ZoneInfo
    from tests.test_reprogramacion import REPROG, _programar

    bogota = ZoneInfo("America/Bogota")
    fijo = datetime(2026, 12, 18, 10, 0, tzinfo=bogota)

    def _ahora(ahora=None):
        if ahora is None:
            return fijo
        if ahora.tzinfo is None:
            return ahora.replace(tzinfo=bogota)
        return ahora.astimezone(bogota)

    monkeypatch.setattr("app.core.jornada.ahora_bogota", _ahora)
    hp = login(client, "promo1")
    hg = login(client, "gestor1")
    sid = _programar(client, mundo, hp)
    r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=hp)
    assert r.status_code == 200, r.text

    def aprobar(_):
        return client.post(f"/comercial/solicitudes/{sid}/reprogramacion/aprobar", headers=hg)

    def rechazar(_):
        return client.post(
            f"/comercial/solicitudes/{sid}/reprogramacion/rechazar",
            json={"motivo": "Cruce concurrente"},
            headers=hg,
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        fut_a = pool.submit(aprobar, 1)
        fut_r = pool.submit(rechazar, 1)
        ra, rr = fut_a.result(), fut_r.result()

    sol = db.query(Solicitud).filter(Solicitud.id == sid).first()
    db.refresh(sol)
    # Tras el PR #67 el rechazo restaura la programación original y vuelve a
    # "programado". Si gana la aprobación, queda en "reprogramacion por aprobar".
    if ra.status_code == 200:
        assert rr.status_code != 200
        assert sol.estado == "reprogramacion por aprobar"
    else:
        assert rr.status_code == 200, rr.text
        assert sol.estado == "programado"
    snaps = db.query(SolicitudReprogramacion).filter(SolicitudReprogramacion.solicitud_id == sid).all()
    assert len(snaps) == 1
    exitos = [r for r in (ra, rr) if r.status_code == 200]
    assert len(exitos) == 1
