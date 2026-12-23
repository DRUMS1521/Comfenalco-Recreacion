"""Flujo de cotizaciones Eventos/Turismo, motor financiero y aislamiento por rol."""
import json

from app.models.cotizacion_evento import ParametroLaboralEvento
from app.services.cotizacion_evento_motor import (
    calcular_item_evento,
    calcular_turismo,
    resumen_eventos,
)
from tests.conftest import _user, login

CAMPOS_INTERNOS = {
    "proveedor", "politica_pct", "politica_valor", "politica_total", "politica_global",
    "costo_antes_iva", "pyg", "subsidio", "subsidio_pct", "costos_totales",
    "base_gravada", "base_exenta", "es_recreador",
}


def _cotizador(db):
    return _user(
        db, username="cotiza", email="cotiza@t.com", full_name="Andrea Armero",
        cargo="Persona de Cotizaciones", is_cotizador=True,
    )


def _payload_solicitud(**extra):
    data = {
        "empresa": "Celsia Tolima",
        "linea": "eventos",
        "tipo_evento": "Día de la Familia",
        "fecha_tentativa": "2026-12-28",
        "lugar": "Sede Celsia",
        "ciudad": "Ibagué",
        "pax": 120,
        "requerimientos": "Almuerzo y recreación",
    }
    data.update(extra)
    return data


def _items_eventos(politica_sonido=10):
    return [
        {"concepto": "Almuerzo ejecutivo", "proveedor": "Restaurante El Solar",
         "cantidad": 120, "valor_unitario": 36000, "politica_pct": 10, "regimen_iva": "exento"},
        {"concepto": "Estación de refrigerio", "proveedor": "Panadería La Ibaguereña",
         "cantidad": 120, "valor_unitario": 16300, "politica_pct": 10, "regimen_iva": "incluido"},
        {"concepto": "Sillas y mesas", "proveedor": "Eventos Ibagué S.A.S.",
         "cantidad": 120, "valor_unitario": 13400, "politica_pct": 10, "regimen_iva": "19"},
        {"concepto": "Sonido y luces", "proveedor": "Audio Tolima",
         "cantidad": 1, "valor_unitario": 1100000, "politica_pct": politica_sonido, "regimen_iva": "19"},
    ]


def _texto(data) -> str:
    return json.dumps(data, ensure_ascii=False).lower()


def test_motor_eventos_politica_iva_y_resumen():
    exento = calcular_item_evento(120, 36000, 10, "exento")
    assert exento["subtotal"] == 4320000
    assert exento["total_neto"] == 4752000
    assert exento["iva_valor"] == 0

    iva = calcular_item_evento(120, 13400, 10, "19")
    assert iva["costo_antes_iva"] == 1768800
    assert iva["total_neto"] == 2104872

    incluido = calcular_item_evento(120, 16300, 10, "incluido")
    assert incluido["total_neto"] == 2151600
    assert round(incluido["costo_antes_iva"] * 1.19, 0) == 2151600

    editado = calcular_item_evento(1, 1100000, 15, "19")
    assert editado["total_neto"] == 1505350

    items = [
        {**calcular_item_evento(120, 36000, 10, "exento"), "regimen_iva": "exento"},
        {**calcular_item_evento(120, 16300, 10, "incluido"), "regimen_iva": "incluido"},
        {**calcular_item_evento(120, 13400, 10, "19"), "regimen_iva": "19"},
        {**calcular_item_evento(1, 1100000, 15, "19"), "regimen_iva": "19"},
        {**calcular_item_evento(1, 840000, 10, "19"), "regimen_iva": "19"},
        {**calcular_item_evento(1, 1200000, 10, "19"), "regimen_iva": "19"},
        {**calcular_item_evento(4, 157400, 10, "incluido"), "regimen_iva": "incluido"},
        {**calcular_item_evento(4, 69700, 10, "exento"), "regimen_iva": "exento"},
    ]
    resumen = resumen_eventos(items, 120)
    assert resumen["total_pagar"] == 14183422
    assert resumen["base_exenta"] == 5058680
    assert resumen["base_gravada"] == 7667850.42
    assert resumen["iva_total"] == 1456891.58
    assert resumen["valor_pax"] == 118195.18


def test_motor_turismo_matriz_y_subsidio():
    items = [
        {"cantidad": 2, "valor_unitario": 1650000},
        {"cantidad": 80, "valor_unitario": 16000},
        {"cantidad": 80, "valor_unitario": 36000},
        {"cantidad": 80, "valor_unitario": 3700},
        {"cantidad": 80, "valor_unitario": 10000},
        {"cantidad": 3, "valor_unitario": 157400},
        {"cantidad": 3, "valor_unitario": 69700},
    ]
    calc = calcular_turismo(items, 80, 28, 22, 18, 12)
    assert calc["costos_totales"] == 9237300
    tarifas = {m["categoria"]: m["tarifa"] for m in calc["matriz"]}
    assert tarifas == {"A": 92000, "B": 104000, "C": 115000, "D": 127000}
    assert calc["ventas_totales"] == 8458000
    assert calc["subsidio"] == 779300
    assert calc["subsidio_pct"] == 8.44


def test_flujo_completo_y_aislamiento_promotor(client, mundo, db):
    _cotizador(db)
    db.add(ParametroLaboralEvento(
        clave="jornada_recreador", nombre="Jornada", valor=157400, vigencia_anio=2026,
    ))
    db.commit()

    promo = login(client, "promo1")
    creado = client.post("/cotizaciones-eventos/", json=_payload_solicitud(), headers=promo)
    assert creado.status_code == 201, creado.text
    cot = creado.json()
    assert cot["radicado"].startswith("113102001-R-")
    assert cot["estado"] == "por_cotizar"
    assert cot["cotizacion_final"] is None
    assert "pyg" not in cot
    cid = cot["id"]

    # El promotor no arma P&G ni ve catálogo interno
    assert client.put(f"/cotizaciones-eventos/{cid}/pyg", json={"items": _items_eventos()}, headers=promo).status_code == 403
    assert client.get("/cotizaciones-eventos/catalogo", headers=promo).status_code == 403
    detalle_promo = client.get(f"/cotizaciones-eventos/{cid}", headers=promo).json()
    blob = _texto(detalle_promo)
    for campo in CAMPOS_INTERNOS:
        assert campo not in detalle_promo
        assert f'"{campo}"' not in blob
    assert "restaurante el solar" not in blob
    assert detalle_promo["total"] is None

    cotiza = login(client, "cotiza")
    pyg = client.put(
        f"/cotizaciones-eventos/{cid}/pyg",
        json={"items": _items_eventos(10), "politica_global": 10, "pax": 120},
        headers=cotiza,
    )
    assert pyg.status_code == 200, pyg.text
    assert pyg.json()["estado"] == "cotizando"
    assert pyg.json()["pyg"]["items"][0]["politica_pct"] == 10

    pyg15 = client.put(
        f"/cotizaciones-eventos/{cid}/pyg",
        json={"items": _items_eventos(15), "politica_global": 10, "pax": 120},
        headers=cotiza,
    )
    assert pyg15.status_code == 200
    sonido = next(i for i in pyg15.json()["pyg"]["items"] if i["concepto"] == "Sonido y luces")
    assert sonido["politica_pct"] == 15
    assert sonido["total_neto"] == 1505350

    enviado = client.post(f"/cotizaciones-eventos/{cid}/enviar-vobo", headers=cotiza)
    assert enviado.status_code == 200
    assert enviado.json()["estado"] == "en_vobo"

    # Aún en VoBo: el promotor no ve la final ni datos internos
    en_vobo = client.get(f"/cotizaciones-eventos/{cid}", headers=promo).json()
    assert en_vobo["cotizacion_final"] is None
    assert en_vobo["total"] is None
    assert "pyg" not in en_vobo
    assert client.get(f"/cotizaciones-eventos/{cid}/pdf", headers=promo).status_code == 403

    jefe = login(client, "superadmin")
    sin_motivo = client.post(f"/cotizaciones-eventos/{cid}/corregir", json={"motivo": ""}, headers=jefe)
    assert sin_motivo.status_code == 422

    corregir = client.post(
        f"/cotizaciones-eventos/{cid}/corregir",
        json={"motivo": "Ajustar menú del almuerzo"},
        headers=jefe,
    )
    assert corregir.status_code == 200
    assert corregir.json()["estado"] == "por_corregir"
    assert corregir.json()["motivo_correccion"] == "Ajustar menú del almuerzo"

    client.put(
        f"/cotizaciones-eventos/{cid}/pyg",
        json={"items": _items_eventos(15), "politica_global": 10},
        headers=cotiza,
    )
    reenvio = client.post(f"/cotizaciones-eventos/{cid}/enviar-vobo", headers=cotiza)
    assert reenvio.json()["version"] == 2
    assert reenvio.json()["estado"] == "en_vobo"

    aprobada = client.post(f"/cotizaciones-eventos/{cid}/aprobar", headers=jefe)
    assert aprobada.status_code == 200
    assert aprobada.json()["estado"] == "aprobada"
    assert aprobada.json()["aprobado_por_nombre"]

    final = client.get(f"/cotizaciones-eventos/{cid}", headers=promo).json()
    assert final["cotizacion_final"] is not None
    assert final["total"]
    limpia = final["cotizacion_final"]
    blob_final = _texto(final)
    for prohibido in ("proveedor", "politica", "pyg", "subsidio", "restaurante el solar", "audio tolima"):
        assert prohibido not in blob_final
    assert "items" in limpia
    assert all("concepto" in i and "valor_unitario" in i for i in limpia["items"])
    pdf = client.get(f"/cotizaciones-eventos/{cid}/pdf", headers=promo)
    assert pdf.status_code == 200
    assert pdf.headers["content-type"].startswith("application/pdf")
    assert pdf.content[:4] == b"%PDF"


def test_turismo_pyg_y_promotor_no_ve_subsidio(client, mundo, db):
    _cotizador(db)
    promo = login(client, "promo1")
    creado = client.post("/cotizaciones-eventos/", json=_payload_solicitud(
        linea="turismo", tipo_evento="Pasadía Parque Caiké", pax=80, empresa="Celsia Tolima",
    ), headers=promo)
    assert creado.status_code == 201, creado.text
    assert creado.json()["radicado"].startswith("113102016-R-")
    cid = creado.json()["id"]

    cotiza = login(client, "cotiza")
    items = [
        {"concepto": "Bus de turismo", "proveedor": "Flota Tolima Turismo", "cantidad": 2, "valor_unitario": 1650000},
        {"concepto": "Ingreso parque", "proveedor": "Parque Caiké", "cantidad": 80, "valor_unitario": 16000},
        {"concepto": "Almuerzo", "proveedor": "Restaurante Caiké", "cantidad": 80, "valor_unitario": 36000},
        {"concepto": "Seguro asistencia", "proveedor": "Asistencia Médica", "cantidad": 80, "valor_unitario": 3700},
        {"concepto": "Imprevistos", "proveedor": "Comfenalco", "cantidad": 80, "valor_unitario": 10000},
        {"concepto": "Recreadores", "proveedor": "Comfenalco - Recreación", "cantidad": 3, "valor_unitario": 157400},
        {"concepto": "Viáticos staff", "proveedor": "Comfenalco - Recreación", "cantidad": 3, "valor_unitario": 69700},
    ]
    pyg = client.put(
        f"/cotizaciones-eventos/{cid}/pyg",
        json={"items": items, "pax": 80, "pax_a": 28, "pax_b": 22, "pax_c": 18, "pax_d": 12,
              "incluye": "Transporte, ingreso, almuerzo, seguro y recreación"},
        headers=cotiza,
    )
    assert pyg.status_code == 200, pyg.text
    data = pyg.json()["pyg"]
    assert data["costos_totales"] == 9237300
    assert data["ventas_totales"] == 8458000
    assert data["subsidio"] == 779300
    tarifas = {m["categoria"]: m["tarifa"] for m in data["matriz"]}
    assert tarifas["A"] == 92000 and tarifas["D"] == 127000

    client.post(f"/cotizaciones-eventos/{cid}/enviar-vobo", headers=cotiza)
    client.post(f"/cotizaciones-eventos/{cid}/aprobar", headers=login(client, "admin"))

    final = client.get(f"/cotizaciones-eventos/{cid}", headers=promo).json()
    blob = _texto(final)
    assert "subsidio" not in blob
    assert "flota tolima" not in blob
    assert "pyg" not in final
    assert final["cotizacion_final"]["tarifas"]
    assert all("proveedor" not in t for t in final["cotizacion_final"]["tarifas"])


def test_promotor_no_ve_cotizacion_ajena(client, mundo, db):
    _cotizador(db)
    a = client.post("/cotizaciones-eventos/", json=_payload_solicitud(), headers=login(client, "promo1"))
    b = client.get(f"/cotizaciones-eventos/{a.json()['id']}", headers=login(client, "promo2"))
    assert b.status_code == 403


def test_recreadores_usan_parametros(client, mundo, db):
    _cotizador(db)
    db.add(ParametroLaboralEvento(clave="jornada_recreador", nombre="Jornada", valor=157400, vigencia_anio=2026))
    db.add(ParametroLaboralEvento(clave="seguro_staff", nombre="Seguro", valor=3700, vigencia_anio=2026))
    db.commit()
    r = client.post(
        "/cotizaciones-eventos/calcular-recreadores",
        json={"recreadores": 4, "jornadas": 1, "almuerzos": 4, "seguros": 4},
        headers=login(client, "cotiza"),
    )
    assert r.status_code == 200, r.text
    assert r.json()["total"] > 0
    conceptos = [d["concepto"] for d in r.json()["detalle"]]
    assert "Jornada recreador" in conceptos
