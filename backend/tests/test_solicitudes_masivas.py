"""Solicitudes masivas: festivos, lotes, validación, programación y choques."""
from datetime import date, timedelta

from app.core.festivos_colombia import (
    domingo_pascua,
    es_festivo_colombia,
    festivos_colombia,
    nombre_festivo,
    siguiente_lunes,
)
from app.models.empresa import Empresa, EmpresaSucursal
from app.models.solicitud import Solicitud
from tests.conftest import SOLICITUD, fecha_futura, login
from tests.test_contacto_automatico import _crear_empresa, _payload


def _fechas_habiles(cantidad, inicio_dias=21):
    fechas = []
    cursor = date.fromisoformat(fecha_futura(inicio_dias))
    while len(fechas) < cantidad:
        if cursor.weekday() < 5 and not es_festivo_colombia(cursor):
            fechas.append(cursor.isoformat())
        cursor += timedelta(days=1)
    return fechas


def _payload_masiva(**extra):
    fechas = extra.pop("fechas", None) or [
        {"fecha": f} for f in _fechas_habiles(3)
    ]
    data = dict(SOLICITUD, fechas=fechas, patron_recurrencia="Semanal · 3 fechas")
    data.pop("fecha_evento", None)
    data.update(extra)
    return data


def test_pascua_y_festivos_fijos_2026():
    assert domingo_pascua(2026) == date(2026, 4, 5)
    mapa = dict(festivos_colombia(2026))
    assert mapa["2026-01-01"] == "Año Nuevo"
    assert mapa["2026-05-01"] == "Día del Trabajo"
    assert mapa["2026-07-20"] == "Día de la Independencia"
    assert mapa["2026-08-07"] == "Batalla de Boyacá"
    assert mapa["2026-12-08"] == "Inmaculada Concepción"
    assert mapa["2026-12-25"] == "Navidad"


def test_ley_emiliani_y_semana_santa_2026():
    mapa = dict(festivos_colombia(2026))
    assert mapa["2026-01-12"] == "Día de los Reyes Magos"
    assert mapa["2026-03-23"] == "Día de San José"
    assert mapa["2026-04-02"] == "Jueves Santo"
    assert mapa["2026-04-03"] == "Viernes Santo"
    assert mapa["2026-05-18"] == "Ascensión del Señor"
    assert mapa["2026-06-08"] == "Corpus Christi"
    assert mapa["2026-06-15"] == "Sagrado Corazón de Jesús"
    assert mapa["2026-06-29"] == "San Pedro y San Pablo"
    assert mapa["2026-08-17"] == "Asunción de la Virgen"
    assert mapa["2026-10-12"] == "Día de la Raza"
    assert mapa["2026-11-02"] == "Día de Todos los Santos"
    assert mapa["2026-11-16"] == "Independencia de Cartagena"
    assert siguiente_lunes(date(2026, 1, 6)) == date(2026, 1, 12)
    assert "2026-07-13" not in mapa  # Chiquinquirá no forma parte de la regla pedida
    assert nombre_festivo("2026-04-03") == "Viernes Santo"
    assert es_festivo_colombia("2026-01-12") is True
    assert es_festivo_colombia("2026-01-13") is False


def test_festivos_2027_pascua_y_emiliani():
    assert domingo_pascua(2027) == date(2027, 3, 28)
    mapa = dict(festivos_colombia(2027))
    assert mapa["2027-03-25"] == "Jueves Santo"
    assert mapa["2027-03-26"] == "Viernes Santo"
    assert mapa["2027-07-05"] == "San Pedro y San Pablo"
    assert mapa["2027-10-18"] == "Día de la Raza"


def test_promotor_crea_lote_pendiente_gestor(client, mundo):
    r = client.post("/solicitudes/masiva", json=_payload_masiva(), headers=login(client, "promo1"))
    assert r.status_code == 201, r.text
    lote = r.json()
    assert lote["codigo"].startswith("LOTE-")
    assert lote["total_fechas"] == 3
    assert lote["pendientes_gestor"] == 3
    assert lote["estado"] == "pendiente_gestor"
    assert all(f["estado"] == "en validacion comercial" for f in lote["fechas"])

    lista = client.get("/solicitudes/", headers=login(client, "promo1"))
    assert lista.status_code == 200
    hijas = [s for s in lista.json() if s.get("lote_id") == lote["id"]]
    assert len(hijas) == 3
    assert all(s["lote_codigo"] == lote["codigo"] for s in hijas)


def test_gestor_y_secretaria_crean_lote_pendiente(client, mundo):
    g = client.post("/solicitudes/masiva", json=_payload_masiva(), headers=login(client, "gestor1"))
    assert g.status_code == 201, g.text
    assert g.json()["estado"] == "pendiente"
    assert g.json()["pendientes"] == 3

    s = client.post(
        "/solicitudes/masiva",
        json=_payload_masiva(hora_inicio="09:00", hora_fin="10:00"),
        headers=login(client, "admin"),
    )
    assert s.status_code == 201, s.text
    assert s.json()["pendientes"] == 3
    assert all(f["estado"] == "pendiente" for f in s.json()["fechas"])


def test_tope_fechas_min_max_y_duplicadas(client, mundo):
    headers = login(client, "admin")
    una = client.post(
        "/solicitudes/masiva",
        json=_payload_masiva(fechas=[{"fecha": _fechas_habiles(1)[0]}]),
        headers=headers,
    )
    assert una.status_code in (400, 422), una.text

    muchas = [{"fecha": f} for f in _fechas_habiles(101, inicio_dias=10)]
    tope = client.post("/solicitudes/masiva", json=_payload_masiva(fechas=muchas), headers=headers)
    assert tope.status_code in (400, 422), tope.text

    misma = _fechas_habiles(2)
    dup = client.post(
        "/solicitudes/masiva",
        json=_payload_masiva(fechas=[{"fecha": misma[0]}, {"fecha": misma[0]}]),
        headers=headers,
    )
    assert dup.status_code in (400, 422), dup.text


def test_contacto_automatico_en_lote_sin_pii_catalogo_promotor(client, mundo, db):
    empresa, sucursal = _crear_empresa(client, db, con_sucursal=True)
    hp = login(client, "promo1")
    catalogo = client.get("/empresas/catalogo", headers=hp)
    item = next(e for e in catalogo.json() if e["id"] == empresa.id)
    assert item["tiene_contacto"] is True
    assert "persona_contacto" not in item
    assert "María López" not in catalogo.text

    payload = _payload(empresa, sucursal)
    payload.pop("fecha_evento", None)
    payload["fechas"] = [{"fecha": f} for f in _fechas_habiles(2)]
    r = client.post("/solicitudes/masiva", json=payload, headers=hp)
    assert r.status_code == 201, r.text
    lote = r.json()
    detalle = client.get(f"/lotes/{lote['id']}", headers=hp)
    assert detalle.status_code == 200, detalle.text
    hija = db.query(Solicitud).filter(Solicitud.lote_id == lote["id"]).first()
    assert hija.contacto == "Carlos Ruiz"
    assert hija.telefono_email == "3109876543"
    assert hija.ciudad == "Ibagué"
    assert hija.direccion == "Calle 60 # 8-15"
    assert lote["municipio"] == "Ibagué"
    assert lote["direccion"] == "Calle 60 # 8-15"


def test_lote_override_ubicacion_no_muta_empresa(client, mundo, db):
    empresa, sucursal = _crear_empresa(client, db, con_sucursal=True)
    payload = _payload(
        empresa,
        sucursal,
        ciudad="Espinal",
        direccion="Cancha municipal",
        contacto="Contacto Lote",
        telefono_email="3005556677",
    )
    payload.pop("fecha_evento", None)
    payload["fechas"] = [{"fecha": f} for f in _fechas_habiles(2)]
    r = client.post("/solicitudes/masiva", json=payload, headers=login(client, "admin"))
    assert r.status_code == 201, r.text
    lote = r.json()
    assert lote["municipio"] == "Espinal"
    assert lote["direccion"] == "Cancha municipal"
    db.refresh(empresa)
    db.refresh(sucursal)
    assert empresa.direccion == "Cra 5 # 12-40"
    assert sucursal.direccion == "Calle 60 # 8-15"


def test_lote_sin_direccion_en_bd_devuelve_error(client, mundo, db):
    empresa, _ = _crear_empresa(client, db)
    empresa.direccion = None
    db.commit()
    payload = _payload(empresa)
    payload.pop("fecha_evento", None)
    payload["fechas"] = [{"fecha": f} for f in _fechas_habiles(2)]
    r = client.post("/solicitudes/masiva", json=payload, headers=login(client, "admin"))
    assert r.status_code in (400, 422), r.text
    detalle = r.json().get("detail")
    texto = detalle if isinstance(detalle, str) else " ".join(
        item.get("msg") or "" for item in (detalle or [])
    )
    assert "direcci" in texto.lower()


def test_gestor_aprueba_lote_con_exclusion(client, mundo):
    creado = client.post("/solicitudes/masiva", json=_payload_masiva(), headers=login(client, "promo1"))
    lote = creado.json()
    excluir = lote["fechas"][0]["id"]
    r = client.post(
        f"/lotes/{lote['id']}/revisar-gestor",
        json={"accion": "aprobar", "excluir_solicitud_ids": [excluir]},
        headers=login(client, "gestor1"),
    )
    assert r.status_code == 200, r.text
    data = r.json()
    estados = {f["id"]: f["estado"] for f in data["fechas"]}
    assert estados[excluir] == "cancelado"
    assert data["pendientes"] == 2
    assert data["canceladas"] == 1
    assert all(estados[f["id"]] == "pendiente" for f in data["fechas"] if f["id"] != excluir)


def test_secretaria_programa_parcial_y_choque_409(client, mundo, db):
    creado = client.post(
        "/solicitudes/masiva",
        json=_payload_masiva(cantidad_recreadores=1),
        headers=login(client, "admin"),
    )
    lote = creado.json()
    primera = lote["fechas"][0]
    segunda = lote["fechas"][1]
    admin = login(client, "admin")

    ocupada = client.post(
        "/solicitudes/",
        json=dict(SOLICITUD, fecha_evento=primera["fecha"], hora_inicio="18:00", hora_fin="19:00", cantidad_recreadores=1),
        headers=admin,
    )
    assert ocupada.status_code == 201, ocupada.text
    prog_ocupada = client.patch(
        f"/solicitudes/{ocupada.json()['id']}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=admin,
    )
    assert prog_ocupada.status_code == 200, prog_ocupada.text

    choque = client.post(
        f"/lotes/{lote['id']}/programar-fecha/{primera['id']}",
        json={"recreador_ids": [mundo["rec1"].id]},
        headers=admin,
    )
    assert choque.status_code == 409, choque.text
    assert "choque" in choque.json()["detail"].lower() or "horario" in choque.json()["detail"].lower()

    ok = client.post(
        f"/lotes/{lote['id']}/programar-fecha/{segunda['id']}",
        json={"recreador_ids": [mundo["rec2"].id]},
        headers=admin,
    )
    assert ok.status_code == 200, ok.text
    cuerpo = ok.json()
    assert cuerpo["solicitud"]["estado"] == "programado"
    assert cuerpo["solicitud"]["lote_id"] == lote["id"]
    assert cuerpo["lote"]["estado"] == "parcial"
    assert cuerpo["lote"]["programadas"] == 1
    assert cuerpo["lote"]["pendientes"] == 2

    hija = db.query(Solicitud).filter(Solicitud.id == segunda["id"]).first()
    assert hija.estado == "programado"
    assert hija.lote_id == lote["id"]


def test_devolver_y_cancelar_lote_respetan_programadas(client, mundo, db):
    creado = client.post(
        "/solicitudes/masiva",
        json=_payload_masiva(cantidad_recreadores=1),
        headers=login(client, "admin"),
    )
    lote = creado.json()
    admin = login(client, "admin")
    primera = lote["fechas"][0]
    segunda = lote["fechas"][1]
    tercera = lote["fechas"][2]

    prog = client.post(
        f"/lotes/{lote['id']}/programar-fecha/{primera['id']}",
        json={"recreador_ids": [mundo["rec1"].id]},
        headers=admin,
    )
    assert prog.status_code == 200, prog.text

    devolver = client.post(
        f"/lotes/{lote['id']}/devolver",
        json={"motivo": "Falta confirmar el aforo"},
        headers=admin,
    )
    assert devolver.status_code == 200, devolver.text
    estados = {f["id"]: f["estado"] for f in devolver.json()["fechas"]}
    assert estados[primera["id"]] == "programado"
    assert estados[segunda["id"]] in {"por corregir", "devuelta por recreacion"}
    assert estados[tercera["id"]] in {"por corregir", "devuelta por recreacion"}

    otro = client.post(
        "/solicitudes/masiva",
        json=_payload_masiva(cantidad_recreadores=1, hora_inicio="08:00", hora_fin="09:00"),
        headers=admin,
    )
    lote2 = otro.json()
    prog2 = client.post(
        f"/lotes/{lote2['id']}/programar-fecha/{lote2['fechas'][0]['id']}",
        json={"recreador_ids": [mundo["rec2"].id]},
        headers=admin,
    )
    assert prog2.status_code == 200, prog2.text
    cancel = client.post(
        f"/lotes/{lote2['id']}/cancelar",
        json={"motivo": "La empresa aplazó el programa"},
        headers=admin,
    )
    assert cancel.status_code == 200, cancel.text
    estados2 = {f["id"]: f["estado"] for f in cancel.json()["fechas"]}
    assert estados2[lote2["fechas"][0]["id"]] == "programado"
    assert estados2[lote2["fechas"][1]["id"]] == "cancelado"
    programada = db.query(Solicitud).filter(Solicitud.id == lote2["fechas"][0]["id"]).first()
    assert programada.estado == "programado"
    assert programada.recreador_id == mundo["rec2"].id


def _fechas_mismo_mes(cantidad=3):
    fechas = _fechas_habiles(cantidad + 4, inicio_dias=21)
    mes = fechas[0][:7]
    mismas = [f for f in fechas if f.startswith(mes)]
    while len(mismas) < cantidad:
        fechas = _fechas_habiles(cantidad + 10, inicio_dias=21)
        mes = fechas[0][:7]
        mismas = [f for f in fechas if f.startswith(mes)]
    return mismas[:cantidad]


def test_disponibilidad_recreadores_disponible_ocupado_y_horas(client, mundo):
    fechas = _fechas_mismo_mes(3)
    creado = client.post(
        "/solicitudes/masiva",
        json=_payload_masiva(cantidad_recreadores=1, fechas=[{"fecha": f} for f in fechas]),
        headers=login(client, "admin"),
    )
    lote = creado.json()
    primera = lote["fechas"][0]
    admin = login(client, "admin")
    ocupada = client.post(
        "/solicitudes/",
        json=dict(SOLICITUD, fecha_evento=primera["fecha"], hora_inicio="18:00", hora_fin="19:00", cantidad_recreadores=1),
        headers=admin,
    )
    assert ocupada.status_code == 201, ocupada.text
    prog = client.patch(
        f"/solicitudes/{ocupada.json()['id']}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=admin,
    )
    assert prog.status_code == 200, prog.text

    r = client.get(
        f"/lotes/{lote['id']}/disponibilidad",
        params={"solicitud_id": primera["id"], "hora_inicio": "18:00", "hora_fin": "19:00"},
        headers=admin,
    )
    assert r.status_code == 200, r.text
    filas = {item["id"]: item for item in r.json()["recreadores"]}
    ocupado = filas[mundo["rec1"].id]
    libre = filas[mundo["rec2"].id]
    assert ocupado["disponible"] is False
    assert ocupado["conflicto"]["solicitud_id"] == ocupada.json()["id"]
    assert ocupado["conflicto"]["hora_inicio"] == "18:00"
    assert ocupado["horas_semana"] >= 1
    assert libre["disponible"] is True
    assert libre["conflicto"] is None
    nombres = [item["nombre"] for item in r.json()["recreadores"]]
    disponibles = [item for item in r.json()["recreadores"] if item["disponible"]]
    ocupados = [item for item in r.json()["recreadores"] if not item["disponible"]]
    assert r.json()["recreadores"][: len(disponibles)] == disponibles
    assert all(item["disponible"] for item in r.json()["recreadores"][: len(disponibles)])
    assert ocupados
    assert nombres


def test_disponibilidad_mes_y_programar_mes_con_409(client, mundo):
    fechas = _fechas_mismo_mes(3)
    creado = client.post(
        "/solicitudes/masiva",
        json=_payload_masiva(cantidad_recreadores=1, fechas=[{"fecha": f} for f in fechas]),
        headers=login(client, "admin"),
    )
    lote = creado.json()
    admin = login(client, "admin")
    mes = fechas[0][:7]
    ocupada = client.post(
        "/solicitudes/",
        json=dict(SOLICITUD, fecha_evento=fechas[0], hora_inicio="18:00", hora_fin="19:00", cantidad_recreadores=1),
        headers=admin,
    )
    client.patch(
        f"/solicitudes/{ocupada.json()['id']}/estado",
        json={"estado": "programado", "recreador_ids": [mundo["rec1"].id]},
        headers=admin,
    )

    disp = client.get(
        f"/lotes/{lote['id']}/disponibilidad-mes",
        params={"mes": mes, "recreador_ids": str(mundo["rec1"].id)},
        headers=admin,
    )
    assert disp.status_code == 200, disp.text
    cuerpo = disp.json()
    ids_libres = {item["solicitud_id"] for item in cuerpo["libres"]}
    ids_choque = {item["solicitud_id"] for item in cuerpo["con_choque"]}
    assert lote["fechas"][0]["id"] in ids_choque
    assert lote["fechas"][1]["id"] in ids_libres
    assert cuerpo["con_choque"][0]["choques"]

    choque = client.post(
        f"/lotes/{lote['id']}/programar-mes",
        json={"solicitud_ids": [lote["fechas"][0]["id"]], "recreador_ids": [mundo["rec1"].id]},
        headers=admin,
    )
    assert choque.status_code == 409, choque.text

    ok = client.post(
        f"/lotes/{lote['id']}/programar-mes",
        json={
            "solicitud_ids": [lote["fechas"][1]["id"], lote["fechas"][2]["id"]],
            "recreador_ids": [mundo["rec1"].id],
        },
        headers=admin,
    )
    assert ok.status_code == 200, ok.text
    actualizado = ok.json()["lote"]
    estados = {f["id"]: f["estado"] for f in actualizado["fechas"]}
    assert estados[lote["fechas"][1]["id"]] == "programado"
    assert estados[lote["fechas"][2]["id"]] == "programado"
    assert estados[lote["fechas"][0]["id"]] == "pendiente"


def test_permisos_listado_lotes(client, mundo):
    client.post("/solicitudes/masiva", json=_payload_masiva(), headers=login(client, "promo1"))
    propios = client.get("/lotes", headers=login(client, "promo1"))
    assert propios.status_code == 200
    assert len(propios.json()) == 1
    ajenos = client.get("/lotes", headers=login(client, "promo2"))
    assert ajenos.status_code == 200
    assert ajenos.json() == []
    gestor = client.get("/lotes", headers=login(client, "gestor1"))
    assert len(gestor.json()) == 1
    admin = client.get("/lotes", headers=login(client, "admin"))
    assert len(admin.json()) == 1
