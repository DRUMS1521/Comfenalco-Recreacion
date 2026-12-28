from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from app.models.enlace_publico import EnlacePublico
from app.models.notificacion import Notificacion
from app.models.solicitud import Solicitud, SolicitudHistorial
from app.services.enlace_publico_rate_limit import MAX_ENVIOS_IP
from tests.conftest import FECHA_EVENTO, _user, login

BOGOTA = ZoneInfo("America/Bogota")

SOLICITUD_PUBLICA = {
    "nombre": "Laura Méndez",
    "area": "Talento Humano",
    "fecha_evento": FECHA_EVENTO,
    "hora_inicio": "09:00",
    "hora_fin": "11:00",
    "ciudad": "Ibagué",
    "direccion": "Auditorio principal",
    "tipo_servicio": "Fiesta Infantil",
    "contacto": "Laura Méndez",
    "telefono_email": "3005556677",
    "observaciones": "Niños de 5 a 8 años",
}


def _jefe_recreacion(db):
    return _user(
        db,
        username="jefe.recreacion",
        email="jefe.recreacion@t.com",
        full_name="Carlos Jefe",
        cargo="Jefe de Recreación",
        is_admin=True,
    )


def _crear_enlace(client, headers, **payload):
    body = {"preset": "24h", "etiqueta": "Talento Humano"}
    body.update(payload)
    r = client.post("/enlaces-publicos/", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def test_secretaria_crea_enlace_con_preset(client, mundo):
    headers = login(client, "admin")
    data = _crear_enlace(client, headers, preset="2h")
    assert data["estado"] == "Activo"
    assert data["etiqueta"] == "Talento Humano"
    assert data["token"]
    assert len(data["token"]) >= 32
    assert data["token"].isdigit() is False
    assert "/solicitud/" in data["url"]
    assert data["solicitudes_count"] == 0
    expira = datetime.fromisoformat(data["expires_at"])
    ahora = datetime.now(timezone.utc)
    delta = expira - ahora
    assert timedelta(hours=1, minutes=50) < delta < timedelta(hours=2, minutes=10)


def test_caducidad_personalizada_america_bogota(client, mundo):
    headers = login(client, "admin")
    local = (datetime.now(BOGOTA) + timedelta(hours=5)).replace(second=0, microsecond=0)
    data = _crear_enlace(client, headers, preset=None, expira_en=local.strftime("%Y-%m-%dT%H:%M"))
    expira = datetime.fromisoformat(data["expires_at"]).astimezone(BOGOTA)
    assert expira.strftime("%Y-%m-%dT%H:%M") == local.strftime("%Y-%m-%dT%H:%M")


def test_jefe_y_superadmin_pueden_gestionar(client, db, mundo):
    _jefe_recreacion(db)
    for username in ("jefe.recreacion", "superadmin"):
        headers = login(client, username)
        creado = _crear_enlace(client, headers, etiqueta=username)
        listado = client.get("/enlaces-publicos/", headers=headers)
        assert listado.status_code == 200
        assert any(item["id"] == creado["id"] for item in listado.json())


def test_roles_ajenos_no_gestionan_enlaces(client, mundo):
    for username in ("recre1", "promo1", "gestor1", "jefe"):
        headers = login(client, username)
        r = client.post("/enlaces-publicos/", json={"preset": "24h"}, headers=headers)
        assert r.status_code == 403, username
        r = client.get("/enlaces-publicos/", headers=headers)
        assert r.status_code == 403, username


def test_consulta_publica_no_expone_datos_internos(client, mundo):
    headers = login(client, "admin")
    enlace = _crear_enlace(client, headers)
    r = client.get(f"/publico/enlaces/{enlace['token']}")
    assert r.status_code == 200
    data = r.json()
    assert data["activo"] is True
    assert "Fiesta Infantil" in data["tipos_actividad"]
    assert "Maestro de Ceremonia" in data["tipos_actividad"]
    texto = r.text.lower()
    for prohibido in ("admin@", "jennifer", "banco agrario", "user_id", "creado_por", "empresa_id"):
        assert prohibido not in texto


def test_multiples_envios_mientras_vigente(client, db, mundo):
    headers = login(client, "admin")
    enlace = _crear_enlace(client, headers)
    token = enlace["token"]
    r1 = client.post(f"/publico/enlaces/{token}/solicitudes", json=SOLICITUD_PUBLICA)
    r2 = client.post(
        f"/publico/enlaces/{token}/solicitudes",
        json={**SOLICITUD_PUBLICA, "nombre": "Pedro Ruiz", "hora_inicio": "14:00", "hora_fin": "16:00"},
    )
    assert r1.status_code == 201, r1.text
    assert r2.status_code == 201, r2.text
    assert r1.json()["radicado"] != r2.json()["radicado"]
    listado = client.get("/enlaces-publicos/", headers=headers).json()
    actual = next(item for item in listado if item["id"] == enlace["id"])
    assert actual["solicitudes_count"] == 2

    sol = db.query(Solicitud).filter(Solicitud.id == r1.json()["radicado"]).first()
    assert sol.estado == "pendiente"
    assert sol.origen_publico is True
    assert sol.enlace_publico_id == enlace["id"]
    assert sol.solicitante_externo_nombre == "Laura Méndez"
    assert sol.solicitante_externo_area == "Talento Humano"
    assert sol.user_id == mundo["admin"].id
    assert sol.cantidad_recreadores == 1
    assert sol.cantidad_personas == 1
    assert sol.tipo_publico == "Por definir"

    historial = (
        db.query(SolicitudHistorial)
        .filter(SolicitudHistorial.solicitud_id == sol.id)
        .all()
    )
    assert any(
        "Radicada vía enlace temporal por Laura Méndez (Talento Humano)" in (h.resumen or "")
        for h in historial
    )

    notifs = db.query(Notificacion).filter(Notificacion.solicitud_id == sol.id).all()
    destinatarios = {n.user_id for n in notifs}
    assert mundo["admin"].id in destinatarios
    assert mundo["superadmin"].id in destinatarios


def test_rechazo_tras_caducar_o_revocar(client, db, mundo):
    headers = login(client, "admin")
    vencido = _crear_enlace(client, headers, etiqueta="Vencido")
    fila = db.query(EnlacePublico).filter(EnlacePublico.id == vencido["id"]).first()
    fila.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db.commit()

    consulta = client.get(f"/publico/enlaces/{vencido['token']}")
    assert consulta.status_code == 200
    assert consulta.json()["activo"] is False
    envio = client.post(f"/publico/enlaces/{vencido['token']}/solicitudes", json=SOLICITUD_PUBLICA)
    assert envio.status_code == 410

    vigente = _crear_enlace(client, headers, etiqueta="Revocar")
    rev = client.post(f"/enlaces-publicos/{vigente['id']}/revocar", headers=headers)
    assert rev.status_code == 200
    assert rev.json()["estado"] == "Revocado"
    consulta = client.get(f"/publico/enlaces/{vigente['token']}")
    assert consulta.json()["activo"] is False
    envio = client.post(f"/publico/enlaces/{vigente['token']}/solicitudes", json=SOLICITUD_PUBLICA)
    assert envio.status_code == 410

    inexistente = client.get("/publico/enlaces/token-que-no-existe")
    assert inexistente.status_code == 200
    assert inexistente.json()["activo"] is False


def test_honeypot_no_crea_solicitud(client, db, mundo):
    headers = login(client, "admin")
    enlace = _crear_enlace(client, headers)
    antes = db.query(Solicitud).count()
    r = client.post(
        f"/publico/enlaces/{enlace['token']}/solicitudes",
        json={**SOLICITUD_PUBLICA, "sitio_web": "http://spam.test"},
    )
    assert r.status_code == 201
    assert r.json().get("radicado") in (None, 0)
    assert db.query(Solicitud).count() == antes


def test_rate_limit_envio_publico(client, mundo):
    headers = login(client, "admin")
    enlace = _crear_enlace(client, headers)
    token = enlace["token"]
    ultimo = None
    for i in range(MAX_ENVIOS_IP + 1):
        ultimo = client.post(
            f"/publico/enlaces/{token}/solicitudes",
            json={**SOLICITUD_PUBLICA, "observaciones": f"intento {i}"},
        )
    assert ultimo.status_code == 429


def test_hora_fin_debe_ser_mayor(client, mundo):
    headers = login(client, "admin")
    enlace = _crear_enlace(client, headers)
    r = client.post(
        f"/publico/enlaces/{enlace['token']}/solicitudes",
        json={**SOLICITUD_PUBLICA, "hora_inicio": "11:00", "hora_fin": "10:00"},
    )
    assert r.status_code == 422


def test_bandeja_secretaria_incluye_origen_publico(client, mundo):
    headers = login(client, "admin")
    enlace = _crear_enlace(client, headers)
    creado = client.post(
        f"/publico/enlaces/{enlace['token']}/solicitudes",
        json=SOLICITUD_PUBLICA,
    ).json()
    detalle = client.get(f"/solicitudes/{creado['radicado']}", headers=headers)
    assert detalle.status_code == 200
    data = detalle.json()
    assert data["origen_publico"] is True
    assert data["solicitante_externo_nombre"] == "Laura Méndez"
    assert data["solicitante_externo_area"] == "Talento Humano"
    assert data["estado"] == "pendiente"
