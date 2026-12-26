from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from sqlalchemy import text

from app.core.estados import (
    ESTADO_POR_CORREGIR,
    ESTADO_PROGRAMADO,
    ESTADO_REPROG_COMERCIAL,
    ESTADO_REPROG_RECREACION,
    ESTADO_VALIDACION,
    PREFIJO_RECHAZO_REPROGRAMACION,
)
from app.core.jornada import evaluar_ventana
from app.core.migrations import aplicar_migraciones
from tests.conftest import FECHA_EVENTO, FECHA_REPROG, FECHA_REPROG_2, SOLICITUD, login

BOGOTA = ZoneInfo("America/Bogota")


def _bogota(y, m, d, hh, mm=0):
    return datetime(y, m, d, hh, mm, tzinfo=BOGOTA)


def test_ventana_dentro_de_franja_manana():
    r = evaluar_ventana("2026-12-22", _bogota(2026, 12, 18, 9, 0))
    assert r["permitido"] is True
    assert r["en_jornada"] is True
    assert r["anticipacion_ok"] is True


def test_ventana_dentro_de_franja_tarde():
    r = evaluar_ventana("2026-12-22", _bogota(2026, 12, 18, 15, 30))
    assert r["permitido"] is True


def test_ventana_fuera_almuerzo_y_noche():
    almuerzo = evaluar_ventana("2026-12-22", _bogota(2026, 12, 18, 13, 0))
    noche = evaluar_ventana("2026-12-22", _bogota(2026, 12, 18, 21, 0))
    assert almuerzo["permitido"] is False
    assert almuerzo["en_jornada"] is False
    assert noche["permitido"] is False
    assert noche["en_jornada"] is False


def test_ventana_fin_de_semana():
    r = evaluar_ventana("2026-12-22", _bogota(2026, 12, 19, 10, 0))  # sábado
    assert r["permitido"] is False
    assert r["en_jornada"] is False


def test_ventana_un_dia_habil_antes_vs_mismo_dia():
    # Servicio el martes 22: el lunes 21 a las 16:00 aún se puede.
    lunes_tarde = evaluar_ventana("2026-12-22", _bogota(2026, 12, 21, 16, 0))
    assert lunes_tarde["permitido"] is True
    # El mismo martes ya no.
    mismo_dia = evaluar_ventana("2026-12-22", _bogota(2026, 12, 22, 9, 0))
    assert mismo_dia["permitido"] is False
    assert mismo_dia["anticipacion_ok"] is False


def test_ventana_noche_anterior_a_las_9pm():
    # Lunes 21 a las 9 PM: jornada cerrada y plazo del martes vencido (lunes 17:00).
    r = evaluar_ventana("2026-12-22", _bogota(2026, 12, 21, 21, 0))
    assert r["permitido"] is False
    assert r["en_jornada"] is False
    assert r["anticipacion_ok"] is False


def test_ventana_lunes_vs_viernes_5pm():
    # Servicio el lunes 21: el viernes 18 a las 17:00 todavía alcanza.
    viernes_cierre = evaluar_ventana("2026-12-21", _bogota(2026, 12, 18, 17, 0))
    assert viernes_cierre["permitido"] is True
    viernes_noche = evaluar_ventana("2026-12-21", _bogota(2026, 12, 18, 17, 1))
    assert viernes_noche["permitido"] is False
    lunes_manana = evaluar_ventana("2026-12-21", _bogota(2026, 12, 21, 8, 0))
    assert lunes_manana["permitido"] is False
    assert lunes_manana["anticipacion_ok"] is False


def test_migracion_reprogramaciones_idempotente(engine):
    primero = aplicar_migraciones(engine)
    segundo = aplicar_migraciones(engine)
    assert primero["errores"] == []
    assert segundo["errores"] == []
    assert segundo["aplicadas"] == []


@pytest.fixture()
def ventana_abierta(monkeypatch):
    fijo = _bogota(2026, 12, 18, 10, 0)

    def _ahora(ahora=None):
        if ahora is None:
            return fijo
        if ahora.tzinfo is None:
            return ahora.replace(tzinfo=BOGOTA)
        return ahora.astimezone(BOGOTA)

    monkeypatch.setattr("app.core.jornada.ahora_bogota", _ahora)
    return fijo


def _programar(client, mundo, headers_promo, fecha=FECHA_EVENTO):
    payload = dict(SOLICITUD, fecha_evento=fecha)
    sid = client.post("/solicitudes/", json=payload, headers=headers_promo).json()["id"]
    hg = login(client, "gestor1")
    client.post(f"/comercial/solicitudes/{sid}/confirmar", headers=hg)
    ha = login(client, "admin")
    r = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=ha,
    )
    assert r.status_code == 200, r.text
    return sid


REPROG = {
    "fecha_evento": FECHA_REPROG,
    "hora_inicio": "09:00",
    "hora_fin": "11:00",
    "tipo_servicio": "Pausa Activa",
    "motivo": "La empresa pidió mover la actividad",
}


def test_snapshot_antes_despues_y_desvincula_recreador(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    hr = login(client, "recre1")
    agenda = client.get("/solicitudes/", headers=hr).json()
    assert any(s["id"] == sid for s in agenda)

    r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=hp)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["estado"] == ESTADO_REPROG_COMERCIAL
    assert data["fecha_evento"] == FECHA_REPROG
    assert data["tipo_servicio"] == "Pausa Activa"
    assert data["recreador_id"] is None
    assert data["recreadores_asignados"] == []
    assert len(data["reprogramaciones"]) == 1
    snap = data["reprogramaciones"][0]
    assert snap["fecha_evento_anterior"] == FECHA_EVENTO
    assert snap["hora_inicio_anterior"] == SOLICITUD["hora_inicio"]
    assert snap["tipo_servicio_anterior"] == SOLICITUD["tipo_servicio"]
    assert snap["fecha_evento_nueva"] == FECHA_REPROG
    assert snap["hora_inicio_nueva"] == "09:00"
    assert snap["tipo_servicio_nueva"] == "Pausa Activa"
    assert snap["estado_anterior"] == ESTADO_PROGRAMADO
    assert snap["motivo"] == REPROG["motivo"]
    assert "Gabriel" in (snap["recreadores_anteriores"] or "")

    agenda2 = client.get("/solicitudes/", headers=hr).json()
    assert all(s["id"] != sid for s in agenda2)

    ha = login(client, "admin")
    recreacion = client.get("/solicitudes/", headers=ha).json()
    assert all(s["id"] != sid for s in recreacion)


def test_flujo_completo_promotor_gestor_recreacion(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=hp)
    assert r.status_code == 200, r.text

    hg = login(client, "gestor1")
    cola = client.get("/comercial/cola", headers=hg).json()
    assert any(s["id"] == sid for s in cola["reprogramaciones"])
    assert all(s["id"] != sid for s in cola["en_validacion"])

    apr = client.post(f"/comercial/solicitudes/{sid}/reprogramacion/aprobar", headers=hg)
    assert apr.status_code == 200, apr.text
    assert apr.json()["estado"] == ESTADO_REPROG_RECREACION

    ha = login(client, "admin")
    bandeja = client.get("/solicitudes/reprogramaciones", headers=ha).json()
    assert any(s["id"] == sid for s in bandeja)
    item = next(s for s in bandeja if s["id"] == sid)
    assert item["reprogramaciones"][0]["fecha_evento_anterior"] == FECHA_EVENTO
    assert item["fecha_evento"] == FECHA_REPROG

    reasig = client.post(
        f"/solicitudes/{sid}/reprogramacion/aprobar",
        json={"recreador_ids": [mundo["rec2"].id]},
        headers=ha,
    )
    assert reasig.status_code == 200, reasig.text
    assert reasig.json()["estado"] == ESTADO_PROGRAMADO
    assert reasig.json()["recreador_id"] == mundo["rec2"].id

    hr = login(client, "recre2")
    agenda = client.get("/solicitudes/", headers=hr).json()
    vista = next(s for s in agenda if s["id"] == sid)
    assert vista["fecha_evento"] == FECHA_REPROG
    assert vista["hora_inicio"] == "09:00"


def test_rechazo_gestor_pasa_a_por_corregir_sin_reactivar(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=hp)
    hg = login(client, "gestor1")
    r = client.post(
        f"/comercial/solicitudes/{sid}/reprogramacion/rechazar",
        json={"motivo": "El nuevo horario choca con otra empresa"},
        headers=hg,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["estado"] == ESTADO_POR_CORREGIR
    assert data["motivo_congelacion"] == "El nuevo horario choca con otra empresa"
    assert data["motivo_devolucion"].startswith(PREFIJO_RECHAZO_REPROGRAMACION)
    assert "El nuevo horario choca con otra empresa" in data["motivo_devolucion"]
    assert data["recreador_id"] is None
    assert data["recreadores_asignados"] == []
    hr = login(client, "recre1")
    assert all(s["id"] != sid for s in client.get("/solicitudes/", headers=hr).json())


def test_rechazo_recreacion_pasa_a_por_corregir_sin_reactivar(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=hp)
    hg = login(client, "gestor1")
    client.post(f"/comercial/solicitudes/{sid}/reprogramacion/aprobar", headers=hg)
    ha = login(client, "admin")
    r = client.post(
        f"/solicitudes/{sid}/reprogramacion/rechazar",
        json={"motivo": "No hay recreadores en la nueva fecha"},
        headers=ha,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["estado"] == ESTADO_POR_CORREGIR
    assert data["motivo_devolucion"].startswith(PREFIJO_RECHAZO_REPROGRAMACION)
    assert "No hay recreadores en la nueva fecha" in data["motivo_devolucion"]
    assert data["recreadores_asignados"] == []
    hr = login(client, "recre1")
    assert all(s["id"] != sid for s in client.get("/solicitudes/", headers=hr).json())
    recreacion = client.get("/solicitudes/", headers=ha, params={"estado": ESTADO_POR_CORREGIR}).json()
    vista = next(s for s in recreacion if s["id"] == sid)
    assert vista["motivo_devolucion"].startswith(PREFIJO_RECHAZO_REPROGRAMACION)


def test_permisos_reprogramacion(client, mundo, ventana_abierta):
    hp1 = login(client, "promo1")
    hp2 = login(client, "promo2")
    sid = _programar(client, mundo, hp1)

    ajeno = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=hp2)
    assert ajeno.status_code == 403

    client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=hp1)
    hg2 = login(client, "gestor2")
    r = client.post(f"/comercial/solicitudes/{sid}/reprogramacion/aprobar", headers=hg2)
    assert r.status_code == 403
    r2 = client.post(
        f"/comercial/solicitudes/{sid}/reprogramacion/rechazar",
        json={"motivo": "No es mío"},
        headers=hg2,
    )
    assert r2.status_code == 403


def test_backend_bloquea_fuera_de_ventana(client, mundo, monkeypatch):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    noche = _bogota(2026, 12, 21, 21, 0)

    def _ahora(ahora=None):
        return noche

    monkeypatch.setattr("app.core.jornada.ahora_bogota", _ahora)
    r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=hp)
    assert r.status_code == 400
    assert "jornada laboral" in r.json()["detail"].lower() or "anticipación" in r.json()["detail"].lower()


def test_busqueda_empresas_por_nit_y_nombre(client, mundo):
    h = login(client, "promo1")
    por_nit = client.get("/empresas/catalogo", params={"q": "860.003"}, headers=h).json()
    assert any(e["nombre"] == "Banco Agrario" for e in por_nit)
    assert all("Alpina" not in e["nombre"] for e in por_nit)

    por_nit_plano = client.get("/empresas/catalogo", params={"q": "860003020"}, headers=h).json()
    assert any(e["nombre"] == "Banco Agrario" for e in por_nit_plano)
    assert all(set(e.keys()) <= {"id", "nombre"} for e in por_nit_plano)

    por_nombre = client.get("/empresas/catalogo", params={"q": "alp"}, headers=h).json()
    assert any(e["nombre"] == "Alpina S.A." for e in por_nombre)
    assert all("Banco" not in e["nombre"] for e in por_nombre)


def test_no_reprograma_solicitud_pendiente(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    sid = client.post("/solicitudes/", json=SOLICITUD, headers=hp).json()["id"]
    hg = login(client, "gestor1")
    client.post(f"/comercial/solicitudes/{sid}/confirmar", headers=hg)
    r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=hp)
    assert r.status_code == 400, r.text
    assert "programadas" in r.json()["detail"].lower()
    ha = login(client, "admin")
    r_admin = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=ha)
    assert r_admin.status_code == 400


def test_gestor_reprograma_equipo_salta_validacion_comercial(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    hg = login(client, "gestor1")
    r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=hg)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["estado"] == ESTADO_REPROG_RECREACION
    assert data["recreador_id"] is None
    snap = data["reprogramaciones"][0]
    assert snap["estado_circuito"] == ESTADO_REPROG_RECREACION
    assert snap["solicitado_por_id"] == mundo["g1"].id
    ha = login(client, "admin")
    bandeja = client.get("/solicitudes/reprogramaciones", headers=ha).json()
    assert any(s["id"] == sid for s in bandeja)


def test_gestor_no_reprograma_solicitud_ajena(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    hg2 = login(client, "gestor2")
    r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=hg2)
    assert r.status_code == 403


def test_jefe_mercadeo_reprograma_directo_a_recreacion(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    hj = login(client, "jefe")
    r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=hj)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["estado"] == ESTADO_REPROG_RECREACION
    assert data["reprogramaciones"][0]["estado_circuito"] == ESTADO_REPROG_RECREACION
    assert data["reprogramaciones"][0]["solicitado_por_id"] == mundo["jefe"].id


def test_admin_reprograma_sin_jornada_y_pasa_a_recreacion(client, mundo, monkeypatch):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    noche = _bogota(2026, 12, 21, 21, 0)

    def _ahora(ahora=None):
        return noche

    monkeypatch.setattr("app.core.jornada.ahora_bogota", _ahora)
    ha = login(client, "admin")
    r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=ha)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["estado"] == ESTADO_REPROG_RECREACION
    assert data["fecha_evento"] == FECHA_REPROG
    assert data["recreadores_asignados"] == []
    snap = data["reprogramaciones"][0]
    assert snap["estado_circuito"] == ESTADO_REPROG_RECREACION
    assert snap["fecha_evento_anterior"] == FECHA_EVENTO
    bandeja = client.get("/solicitudes/reprogramaciones", headers=ha).json()
    assert any(s["id"] == sid for s in bandeja)


def test_superadmin_reprograma_sin_jornada(client, mundo, monkeypatch):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    noche = _bogota(2026, 12, 21, 21, 0)

    def _ahora(ahora=None):
        return noche

    monkeypatch.setattr("app.core.jornada.ahora_bogota", _ahora)
    hs = login(client, "superadmin")
    r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=hs)
    assert r.status_code == 200, r.text
    assert r.json()["estado"] == ESTADO_REPROG_RECREACION
    ventana = client.get(
        "/comercial/reprogramacion/ventana",
        params={"fecha_evento": FECHA_EVENTO},
        headers=hs,
    )
    assert ventana.status_code == 200, ventana.text


def test_admin_sigue_validando_horario_basico(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    ha = login(client, "admin")
    malo = dict(REPROG, hora_inicio="11:00", hora_fin="09:00")
    r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=malo, headers=ha)
    assert r.status_code in (400, 422)
    fecha_mala = dict(REPROG, fecha_evento="no-es-fecha")
    r2 = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=fecha_mala, headers=ha)
    assert r2.status_code == 422


def test_gestor_sigue_sujeto_a_jornada(client, mundo, monkeypatch):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    noche = _bogota(2026, 12, 21, 21, 0)

    def _ahora(ahora=None):
        return noche

    monkeypatch.setattr("app.core.jornada.ahora_bogota", _ahora)
    hg = login(client, "gestor1")
    r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=hg)
    assert r.status_code == 400


def test_recreador_no_puede_reprogramar(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    hr = login(client, "recre1")
    r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=hr)
    assert r.status_code == 403


def _dejar_por_corregir_tras_rechazo(client, mundo, hp):
    sid = _programar(client, mundo, hp)
    client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=hp)
    hg = login(client, "gestor1")
    rechazo = client.post(
        f"/comercial/solicitudes/{sid}/reprogramacion/rechazar",
        json={"motivo": "No hay cupo comercial"},
        headers=hg,
    )
    assert rechazo.status_code == 200, rechazo.text
    assert rechazo.json()["estado"] == ESTADO_POR_CORREGIR
    return sid


def test_admin_ve_por_corregir_y_puede_reprogramarla(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    sid = _dejar_por_corregir_tras_rechazo(client, mundo, hp)
    ha = login(client, "admin")
    lista = client.get("/solicitudes/", headers=ha, params={"estado": ESTADO_POR_CORREGIR}).json()
    assert any(s["id"] == sid for s in lista)
    bloqueo = client.patch(
        f"/solicitudes/{sid}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=ha,
    )
    assert bloqueo.status_code == 400
    nueva = dict(REPROG, fecha_evento=FECHA_REPROG_2, motivo="Nueva fecha tras el rechazo")
    r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=nueva, headers=ha)
    assert r.status_code == 200, r.text
    assert r.json()["estado"] == ESTADO_REPROG_RECREACION


def test_promotor_corrige_fecha_y_reenvia_tras_rechazo(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    sid = _dejar_por_corregir_tras_rechazo(client, mundo, hp)
    correccion = dict(SOLICITUD, fecha_evento=FECHA_REPROG_2, hora_inicio="10:00", hora_fin="12:00")
    r = client.post(f"/comercial/solicitudes/{sid}/corregir", json=correccion, headers=hp)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["estado"] == ESTADO_VALIDACION
    assert data["fecha_evento"] == FECHA_REPROG_2
    assert data["motivo_devolucion"] in (None, "")
    hg = login(client, "gestor1")
    conf = client.post(f"/comercial/solicitudes/{sid}/confirmar", headers=hg)
    assert conf.status_code == 200, conf.text
    assert conf.json()["estado"] == "pendiente"


def test_promotor_reprograma_tras_rechazo(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    sid = _dejar_por_corregir_tras_rechazo(client, mundo, hp)
    nueva = dict(REPROG, fecha_evento=FECHA_REPROG_2, motivo="Nueva fecha pedida por la empresa")
    r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=nueva, headers=hp)
    assert r.status_code == 200, r.text
    assert r.json()["estado"] == ESTADO_REPROG_COMERCIAL
    assert r.json()["fecha_evento"] == FECHA_REPROG_2


def test_superadmin_reprograma_tras_rechazo(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    sid = _dejar_por_corregir_tras_rechazo(client, mundo, hp)
    hs = login(client, "superadmin")
    nueva = dict(REPROG, fecha_evento=FECHA_REPROG_2, motivo="Nueva fecha tras el rechazo")
    r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=nueva, headers=hs)
    assert r.status_code == 200, r.text
    assert r.json()["estado"] == ESTADO_REPROG_RECREACION


def test_por_corregir_normal_no_se_reprograma(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    sid = client.post("/solicitudes/", json=SOLICITUD, headers=hp).json()["id"]
    hg = login(client, "gestor1")
    client.post(
        f"/comercial/solicitudes/{sid}/devolver",
        json={"motivo": "Falta la dirección exacta"},
        headers=hg,
    )
    r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=REPROG, headers=hp)
    assert r.status_code == 400, r.text


def test_migracion_congelada_a_por_corregir(engine, db, mundo):
    db.execute(
        text(
            "INSERT INTO solicitudes ("
            "empresa, fecha_evento, hora_inicio, hora_fin, ciudad, direccion, "
            "cantidad_recreadores, cantidad_personas, tipo_publico, tipo_servicio, "
            "contacto, telefono_email, estado, user_id, motivo_congelacion"
            ") VALUES ("
            "'Banco Agrario', '2026-12-22', '18:00', '19:00', 'Ibagué', 'Cra 5', "
            "2, 40, 'Adultos', 'Dance Ball Fit', 'Ana', '3001234567', "
            "'congelada', :uid, 'Sin recreadores ese día'"
            ")"
        ),
        {"uid": mundo["p1"].id},
    )
    db.commit()
    primero = aplicar_migraciones(engine)
    assert primero["errores"] == []
    assert "solicitudes.congelada_a_por_corregir" in primero["aplicadas"]
    migrada = db.execute(
        text(
            "SELECT estado, motivo_devolucion, motivo_congelacion FROM solicitudes "
            "WHERE motivo_congelacion = 'Sin recreadores ese día'"
        )
    ).mappings().first()
    assert migrada is not None
    assert migrada["estado"] == ESTADO_POR_CORREGIR
    assert migrada["motivo_devolucion"].startswith(PREFIJO_RECHAZO_REPROGRAMACION)
    assert "Sin recreadores ese día" in migrada["motivo_devolucion"]
    segundo = aplicar_migraciones(engine)
    assert segundo["errores"] == []
    assert segundo["aplicadas"] == []
    sigue = db.execute(
        text(
            "SELECT estado FROM solicitudes WHERE motivo_congelacion = 'Sin recreadores ese día'"
        )
    ).scalar()
    assert sigue == ESTADO_POR_CORREGIR
    leftover = db.execute(text("SELECT COUNT(*) FROM solicitudes WHERE estado = 'congelada'")).scalar()
    assert leftover == 0


def _detalle_error(respuesta):
    detail = respuesta.json().get("detail")
    if isinstance(detail, str):
        return detail.lower()
    if isinstance(detail, list):
        return " ".join(str(item.get("msg") or item) for item in detail).lower()
    return str(detail).lower()


def _payload_actual(**overrides):
    base = {
        "fecha_evento": SOLICITUD["fecha_evento"],
        "hora_inicio": SOLICITUD["hora_inicio"],
        "hora_fin": SOLICITUD["hora_fin"],
        "tipo_servicio": SOLICITUD["tipo_servicio"],
        "motivo": "La empresa pidió ajustar la programación",
    }
    base.update(overrides)
    return base


def test_rechaza_reprogramacion_identica_a_la_actual(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    identica = _payload_actual()
    r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=identica, headers=hp)
    assert r.status_code in (400, 422), r.text
    texto = _detalle_error(r)
    assert "cambiar al menos" in texto or "programación actual" in texto

    misma_con_espacios = _payload_actual(
        hora_inicio="18:00:00",
        hora_fin="19:00:00",
        tipo_servicio="  Dance Ball Fit  ",
        fecha_evento=FECHA_EVENTO,
    )
    r2 = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=misma_con_espacios, headers=hp)
    assert r2.status_code in (400, 422), r2.text


def test_rechaza_campos_vacios_cero_o_horario_invalido(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    sid = _programar(client, mundo, hp)
    ha = login(client, "admin")
    casos = [
        _payload_actual(fecha_evento=""),
        _payload_actual(fecha_evento="0"),
        _payload_actual(fecha_evento="no-es-fecha"),
        _payload_actual(tipo_servicio=""),
        _payload_actual(tipo_servicio="   "),
        _payload_actual(tipo_servicio="0"),
        _payload_actual(hora_inicio=""),
        _payload_actual(hora_inicio="0"),
        _payload_actual(hora_fin=""),
        _payload_actual(hora_fin="0"),
        _payload_actual(motivo=""),
        _payload_actual(motivo="   "),
        _payload_actual(motivo="0"),
        dict(REPROG, hora_inicio="10:00", hora_fin="10:00"),
        dict(REPROG, hora_inicio="11:00", hora_fin="09:00"),
    ]
    for payload in casos:
        r = client.post(f"/comercial/solicitudes/{sid}/reprogramar", json=payload, headers=ha)
        assert r.status_code in (400, 422), (payload, r.status_code, r.text)
        assert _detalle_error(r)


def test_acepta_cambio_solo_fecha_hora_o_actividad(client, mundo, ventana_abierta):
    hp = login(client, "promo1")
    ha = login(client, "admin")

    sid_fecha = _programar(client, mundo, hp)
    solo_fecha = _payload_actual(fecha_evento=FECHA_REPROG)
    r_fecha = client.post(
        f"/comercial/solicitudes/{sid_fecha}/reprogramar", json=solo_fecha, headers=ha
    )
    assert r_fecha.status_code == 200, r_fecha.text
    assert r_fecha.json()["fecha_evento"] == FECHA_REPROG
    assert r_fecha.json()["hora_inicio"] == SOLICITUD["hora_inicio"]
    assert r_fecha.json()["tipo_servicio"] == SOLICITUD["tipo_servicio"]

    sid_hora = _programar(client, mundo, hp)
    solo_hora = _payload_actual(hora_inicio="17:00", hora_fin="19:00")
    r_hora = client.post(
        f"/comercial/solicitudes/{sid_hora}/reprogramar", json=solo_hora, headers=ha
    )
    assert r_hora.status_code == 200, r_hora.text
    assert r_hora.json()["fecha_evento"] == SOLICITUD["fecha_evento"]
    assert r_hora.json()["hora_inicio"] == "17:00"
    assert r_hora.json()["hora_fin"] == "19:00"

    sid_act = _programar(client, mundo, hp)
    solo_act = _payload_actual(tipo_servicio="Pausa Activa")
    r_act = client.post(
        f"/comercial/solicitudes/{sid_act}/reprogramar", json=solo_act, headers=ha
    )
    assert r_act.status_code == 200, r_act.text
    assert r_act.json()["tipo_servicio"] == "Pausa Activa"
    assert r_act.json()["fecha_evento"] == SOLICITUD["fecha_evento"]
    assert r_act.json()["hora_inicio"] == SOLICITUD["hora_inicio"]

