"""Catálogo, cotización, PDF, permisos y envío de planes turísticos."""
from io import BytesIO

from pypdf import PdfReader

from tests.conftest import login


def _destino_tolu(client, headers):
    destinos = client.get("/cotizaciones-turismo/destinos", headers=headers)
    assert destinos.status_code == 200, destinos.text
    data = destinos.json()
    assert data, "El catálogo de destinos no debe quedar vacío"
    elegido = next(
        (d for d in data if "tolú" in d["nombre"].lower() or "tolu" in d["slug"] or "veñas" in " ".join(d.get("alias") or []).lower()),
        data[0],
    )
    return elegido


def _payload(destino, **extra):
    body = {
        "destino_id": destino["id"],
        "tipo_compra": "medio_bus",
        "capacidad_bus": 40,
        "total_personas": 20,
        "pax_a": 8,
        "pax_b": 6,
        "pax_c": 4,
        "pax_e": 2,
        "ninos_menores_4": 1,
        "cliente": "Celsia Tolima",
    }
    body.update(extra)
    return body


def _texto_pdf(contenido: bytes) -> str:
    reader = PdfReader(BytesIO(contenido))
    return "\n".join((page.extract_text() or "") for page in reader.pages)


def test_catalogo_destinos_publicados_incluye_tolu_y_bogota(client, mundo):
    headers = login(client, "promo1")
    r = client.get("/cotizaciones-turismo/destinos", headers=headers)
    assert r.status_code == 200, r.text
    destinos = r.json()
    nombres = " ".join(d["nombre"].lower() for d in destinos)
    slugs = {d["slug"] for d in destinos}
    assert "tolu-covenas" in slugs
    assert "pasadia-bogota" in slugs
    assert "bogotá" in nombres or "bogota" in nombres
    tolu = next(d for d in destinos if d["slug"] == "tolu-covenas")
    assert tolu["descripcion"]
    assert tolu["itinerario"]
    assert set(tolu["tarifas"]) >= {"A", "B", "C", "E"}
    assert tolu["tarifas_provisionales"] is True
    assert "provisionales" in (tolu.get("aviso_tarifas") or "").lower()
    bogota = next(d for d in destinos if d["slug"] == "pasadia-bogota")
    assert bogota["publicado"] is True
    assert all(bogota["tarifas"][k] > 0 for k in ("A", "B", "C", "E"))


def test_crear_cotizacion_turismo_y_totales(client, mundo):
    headers = login(client, "promo1")
    destino = _destino_tolu(client, headers)
    r = client.post("/cotizaciones-turismo/", json=_payload(destino), headers=headers)
    assert r.status_code == 201, r.text
    cot = r.json()
    assert cot["numero"].startswith("CTU-")
    assert cot["pax_a"] + cot["pax_b"] + cot["pax_c"] + cot["pax_e"] == 20
    esperado = (
        destino["tarifas"]["A"] * 8
        + destino["tarifas"]["B"] * 6
        + destino["tarifas"]["C"] * 4
        + destino["tarifas"]["E"] * 2
        + destino["tarifas"]["seguro_nino"] * 1
    )
    assert cot["total"] == esperado
    assert cot["buses_ocupados"] == 1
    historial = client.get("/cotizaciones-turismo/", headers=headers)
    assert historial.status_code == 200
    assert any(item["id"] == cot["id"] for item in historial.json())


def test_validacion_suma_categorias(client, mundo):
    headers = login(client, "promo1")
    destino = _destino_tolu(client, headers)
    r = client.post(
        "/cotizaciones-turismo/",
        json=_payload(destino, pax_a=1, pax_b=1, pax_c=1, pax_e=1),
        headers=headers,
    )
    assert r.status_code == 400
    assert "A+B+C+E" in r.json()["detail"]


def test_pdf_turismo_valido_con_contenido(client, mundo):
    headers = login(client, "promo1")
    destino = _destino_tolu(client, headers)
    creada = client.post("/cotizaciones-turismo/", json=_payload(destino), headers=headers).json()
    pdf = client.get(f"/cotizaciones-turismo/{creada['id']}/pdf", headers=headers)
    assert pdf.status_code == 200
    assert pdf.content.startswith(b"%PDF")
    reader = PdfReader(BytesIO(pdf.content))
    assert len(reader.pages) == 3
    imagenes = []
    for page in reader.pages:
        imagenes.extend(list(page.images))
    assert imagenes, "El PDF debe embeber al menos una imagen (foto del destino o logo)"
    texto = _texto_pdf(pdf.content)
    assert "Turismo" in texto or "TURISMO" in texto
    assert creada["numero"] in texto
    assert "Cotización de Plan Turístico" in texto or "COTIZACIÓN DE PLAN TURÍSTICO" in texto
    assert "Gracias por cotizar" in texto
    assert "Descripción del viaje" in texto
    assert "Itinerario" in texto
    assert "Categoría A" in texto or "Categoria A" in texto
    assert "Precios sujetos a cambios de temporada y disponibilidad" in texto
    assert "Los niños menores de 4 años solo pagan seguro de viaje" in texto
    assert "viajan menos personas" in texto.lower()
    assert "15 días calendario" in texto
    assert "abono inicial" in texto
    assert "categoría E" in texto or "categoria E" in texto
    assert "documento de identidad vigente" in texto
    assert "fuerza mayor" in texto
    assert "30 minutos antes de la salida" in texto
    assert "Términos y condiciones de viajes" in texto
    assert "Página 1 de 3" in texto
    assert "Página 3 de 3" in texto


def test_permisos_por_rol(client, mundo):
    promo = login(client, "promo1")
    otro = login(client, "promo2")
    recre = login(client, "recre1")
    destino = _destino_tolu(client, promo)
    creada = client.post("/cotizaciones-turismo/", json=_payload(destino), headers=promo).json()

    assert client.get("/cotizaciones-turismo/destinos", headers=recre).status_code == 403
    assert client.get(f"/cotizaciones-turismo/{creada['id']}", headers=otro).status_code == 403
    assert client.get(f"/cotizaciones-turismo/{creada['id']}/pdf", headers=otro).status_code == 403

    admin = login(client, "admin")
    assert client.get(f"/cotizaciones-turismo/{creada['id']}", headers=admin).status_code == 200
    jefe = login(client, "jefe")
    assert client.get("/cotizaciones-turismo/destinos", headers=jefe).status_code == 200


def test_envio_sin_smtp_registra_y_devuelve_mailto(client, mundo, monkeypatch):
    monkeypatch.setattr("app.services.email_service._hay_smtp", lambda: False)
    headers = login(client, "promo1")
    destino = _destino_tolu(client, headers)
    creada = client.post("/cotizaciones-turismo/", json=_payload(destino), headers=headers).json()
    r = client.post(
        f"/cotizaciones-turismo/{creada['id']}/enviar",
        json={"nombre_destinatario": "Ana Pérez", "correo_destino": "ana.perez@empresa.com"},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["ok"] is True
    assert data["modo"] == "sin_smtp"
    assert data["mailto"].startswith("mailto:ana.perez@empresa.com")
    detalle = client.get(f"/cotizaciones-turismo/{creada['id']}", headers=headers).json()
    assert detalle["nombre_destinatario"] == "Ana Pérez"
    assert detalle["correo_destino"] == "ana.perez@empresa.com"
    assert detalle["envios"]
    assert detalle["envios"][-1]["modo"] == "sin_smtp"


def test_grupo_grande_indica_varios_buses(client, mundo):
    headers = login(client, "promo1")
    destino = _destino_tolu(client, headers)
    r = client.post(
        "/cotizaciones-turismo/",
        json=_payload(destino, tipo_compra="grupo_grande", total_personas=60, pax_a=20, pax_b=20, pax_c=10, pax_e=10),
        headers=headers,
    )
    assert r.status_code == 201, r.text
    assert r.json()["buses_ocupados"] == 2
