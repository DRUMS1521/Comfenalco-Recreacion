"""PDF editorial de 3 hojas para cotizaciones de planes turísticos."""
from __future__ import annotations

import os
from datetime import date
from io import BytesIO
from typing import Any, Dict, List, Optional

from PIL import Image as PILImage
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfgen import canvas as pdfcanvas

VERDE = colors.HexColor("#1A6B3A")
VERDE_HEADER = colors.HexColor("#166534")
VERDE_HERO = colors.HexColor("#0F4C29")
VERDE_CLARO = colors.HexColor("#16A34A")
VERDE_SUAVE = colors.HexColor("#ECFDF5")
DORADO = colors.HexColor("#C4A35A")
TINTA = colors.HexColor("#0F172A")
GRIS = colors.HexColor("#64748B")
LINEA = colors.HexColor("#E5E7EB")
BLANCO = colors.white

ASSETS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets")
LOGO = os.path.join(ASSETS, "logo-comfenalco.png")
TURISMO_DIR = os.path.join(ASSETS, "turismo")

TERMINOS = [
    "Precios sujetos a cambios de temporada y disponibilidad vigente al momento de la reserva.",
    "Cotización basada en la cantidad de personas y cupo indicados; si viajan menos personas, el valor por persona podría aumentar.",
    "Los niños menores de 4 años solo pagan seguro de viaje.",
    "Vigencia y disponibilidad: esta cotización es informativa, no garantiza bloqueo de cupos y tiene validez de 15 días calendario o hasta agotar disponibilidad.",
    "Reserva y forma de pago: los cupos se confirman únicamente con el abono inicial definido y el pago total antes de la fecha límite de salida.",
    "Acreditación de categoría: las tarifas A, B y C aplican solo para afiliados activos verificados en Comfenalco Tolima; acompañantes no afiliados aplican tarifa categoría E (Particulares).",
    "Documentación obligatoria: todos los viajeros deben portar documento de identidad vigente (cédula, tarjeta de identidad o registro civil para menores; permiso autenticado si viajan sin padres).",
    "Cancelaciones y cambios: aplazamientos, cambios de pasajero o cancelaciones se rigen por las políticas vigentes de Comfenalco Tolima y de los operadores hoteleros y de transporte.",
    "Cambios operativos por fuerza mayor: el itinerario puede ajustarse por condiciones climáticas, cierres viales o fuerza mayor, priorizando la seguridad del grupo.",
    "Puntualidad y equipaje: se recomienda presentarse 30 minutos antes de la salida; el equipaje permitido se ajusta al operador de transporte y los objetos personales son responsabilidad de cada viajero.",
]


def _money(valor) -> str:
    try:
        return "$" + f"{float(valor or 0):,.0f}".replace(",", ".")
    except (TypeError, ValueError):
        return "$0"


def _foto_destino(datos: Dict[str, Any]) -> Optional[str]:
    slug = (datos.get("destino_slug") or "").strip()
    if not slug:
        return None
    ruta = os.path.join(TURISMO_DIR, f"{slug}.jpg")
    return ruta if os.path.isfile(ruta) else None


def _foto_hero(ruta: str, ancho: float, alto: float) -> ImageReader:
    """Recorta la foto al encuadre del hero para cubrir todo el ancho."""
    im = PILImage.open(ruta).convert("RGB")
    target = float(ancho) / float(alto)
    w, h = im.size
    ratio = w / float(h)
    if ratio > target:
        nuevo_w = int(h * target)
        left = max(0, (w - nuevo_w) // 2)
        im = im.crop((left, 0, left + nuevo_w, h))
    else:
        nuevo_h = int(w / target)
        top = max(0, (h - nuevo_h) // 2)
        im = im.crop((0, top, w, top + nuevo_h))
    buf = BytesIO()
    im.save(buf, format="JPEG", quality=88)
    buf.seek(0)
    return ImageReader(buf)


def _envolver(texto: str, fuente: str, tam: float, ancho: float) -> List[str]:
    palabras = (texto or "").split()
    if not palabras:
        return []
    lineas, actual = [], palabras[0]
    for palabra in palabras[1:]:
        prueba = f"{actual} {palabra}"
        if pdfmetrics.stringWidth(prueba, fuente, tam) <= ancho:
            actual = prueba
        else:
            lineas.append(actual)
            actual = palabra
    lineas.append(actual)
    return lineas


def _pie(c: pdfcanvas.Canvas, pagina: int) -> None:
    ancho, _alto = A4
    c.setFillColor(VERDE_HEADER)
    c.rect(0, 0, ancho, 14 * mm, stroke=0, fill=1)
    c.setFillColor(BLANCO)
    c.setFont("Helvetica", 8)
    c.drawString(16 * mm, 6 * mm, "Comfenalco Tolima · Turismo · Ibagué")
    c.drawRightString(ancho - 16 * mm, 6 * mm, f"Página {pagina} de 3")


def _logo(c: pdfcanvas.Canvas, x: float, y: float, size: float = 14 * mm) -> None:
    c.setFillColor(BLANCO)
    c.roundRect(x, y, size, size, 1.6 * mm, stroke=0, fill=1)
    try:
        c.drawImage(LOGO, x + 1.2 * mm, y + 1.2 * mm, width=size - 2.4 * mm, height=size - 2.4 * mm, mask="auto")
    except Exception:
        c.setFillColor(VERDE)
        c.setFont("Helvetica-Bold", 7)
        c.drawCentredString(x + size / 2, y + size / 2 - 2, "CT")


def _encabezado_interior(c: pdfcanvas.Canvas, datos: Dict[str, Any]) -> None:
    ancho, alto = A4
    c.setFillColor(VERDE_HEADER)
    c.rect(0, alto - 22 * mm, ancho, 22 * mm, stroke=0, fill=1)
    _logo(c, 14 * mm, alto - 19 * mm, 14 * mm)
    c.setFillColor(BLANCO)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(31 * mm, alto - 11 * mm, datos.get("destino_nombre") or "Plan turístico")
    c.setFont("Helvetica", 8)
    c.drawString(31 * mm, alto - 16 * mm, "Turismo Comfenalco Tolima")
    c.setFont("Helvetica-Bold", 9)
    c.drawRightString(ancho - 14 * mm, alto - 13 * mm, datos.get("numero") or "")


def _portada(c: pdfcanvas.Canvas, datos: Dict[str, Any]) -> None:
    ancho, alto = A4
    hero_h = 108 * mm
    foto = _foto_destino(datos)
    if foto:
        try:
            c.drawImage(_foto_hero(foto, ancho, hero_h), 0, alto - hero_h, width=ancho, height=hero_h, mask="auto")
        except Exception:
            foto = None
    if not foto:
        c.setFillColor(VERDE_HERO)
        c.rect(0, alto - hero_h, ancho, hero_h, stroke=0, fill=1)

    c.setFillColor(colors.Color(15 / 255, 76 / 255, 41 / 255, alpha=0.62))
    c.rect(0, alto - hero_h, ancho, hero_h, stroke=0, fill=1)

    _logo(c, 16 * mm, alto - 24 * mm, 16 * mm)
    c.setFillColor(BLANCO)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(35 * mm, alto - 16 * mm, "COMFENALCO TOLIMA · Turismo")
    c.setFont("Helvetica", 8)
    c.drawString(35 * mm, alto - 21 * mm, "Recreación y Deportes")

    badge = datos.get("numero") or "CTU"
    c.setFillColor(DORADO)
    c.roundRect(ancho - 52 * mm, alto - 22 * mm, 36 * mm, 8 * mm, 2 * mm, stroke=0, fill=1)
    c.setFillColor(VERDE_HERO)
    c.setFont("Helvetica-Bold", 9)
    c.drawCentredString(ancho - 34 * mm, alto - 19.2 * mm, badge)

    c.setFillColor(BLANCO)
    c.setFont("Helvetica", 10)
    c.drawString(16 * mm, alto - 78 * mm, "COTIZACIÓN DE PLAN TURÍSTICO")
    c.setFont("Helvetica-Bold", 22)
    titulo = datos.get("destino_nombre") or "Plan turístico"
    y = alto - 88 * mm
    for linea in _envolver(titulo, "Helvetica-Bold", 22, ancho - 32 * mm)[:2]:
        c.drawString(16 * mm, y, linea)
        y -= 8 * mm

    c.setFillColor(DORADO)
    c.rect(0, alto - hero_h - 3.2 * mm, ancho, 3.2 * mm, stroke=0, fill=1)
    c.setFillColor(VERDE_CLARO)
    c.rect(0, alto - hero_h - 5.2 * mm, ancho, 2 * mm, stroke=0, fill=1)

    # Tarjeta de datos clave
    card_y = alto - hero_h - 52 * mm
    c.setFillColor(colors.HexColor("#F8FAFC"))
    c.setStrokeColor(LINEA)
    c.roundRect(16 * mm, card_y, ancho - 32 * mm, 42 * mm, 3 * mm, stroke=1, fill=1)
    datos_clave = [
        ("Preparada para", datos.get("nombre_destinatario") or datos.get("cliente") or "Cliente"),
        ("Fecha", date.today().strftime("%d/%m/%Y")),
        ("Modalidad y personas", f"{datos.get('tipo_compra_nombre') or datos.get('tipo_compra') or '—'} · {datos.get('total_personas') or 0} personas"),
        ("Asesor comercial", datos.get("creado_por_nombre") or "Turismo Comfenalco Tolima"),
    ]
    c.setFillColor(TINTA)
    yy = card_y + 32 * mm
    for etiqueta, valor in datos_clave:
        c.setFillColor(GRIS)
        c.setFont("Helvetica", 8)
        c.drawString(22 * mm, yy, etiqueta.upper())
        c.setFillColor(TINTA)
        c.setFont("Helvetica-Bold", 10)
        c.drawString(68 * mm, yy, str(valor)[:62])
        yy -= 8.5 * mm

    # Bloque de agradecimiento
    thanks_y = 28 * mm
    c.setFillColor(VERDE_SUAVE)
    c.roundRect(16 * mm, thanks_y, ancho - 32 * mm, 38 * mm, 3 * mm, stroke=0, fill=1)
    c.setFillColor(VERDE_HEADER)
    c.setFont("Helvetica-Bold", 12)
    c.drawString(22 * mm, thanks_y + 26 * mm, "¡Gracias por cotizar con Turismo Comfenalco Tolima!")
    c.setFillColor(TINTA)
    c.setFont("Helvetica", 9.5)
    bienvenida = (
        "Preparamos esta propuesta con el destino, el itinerario y las tarifas de referencia "
        "para que puedan planear el viaje con tranquilidad. Estamos listos para acompañarles "
        "hasta concretar la reserva."
    )
    ty = thanks_y + 18 * mm
    for linea in _envolver(bienvenida, "Helvetica", 9.5, ancho - 44 * mm):
        c.drawString(22 * mm, ty, linea)
        ty -= 5 * mm

    _pie(c, 1)


def _incluye_items(texto: str) -> List[str]:
    if not texto:
        return ["Transporte turístico", "Acompañamiento de guía", "Asistencia médica"]
    partes = [p.strip(" .") for p in texto.split(",") if p.strip(" .")]
    return partes[:8] or [texto]


def _pagina_descripcion(c: pdfcanvas.Canvas, datos: Dict[str, Any]) -> None:
    ancho, alto = A4
    _encabezado_interior(c, datos)
    y = alto - 32 * mm

    c.setFillColor(VERDE_HEADER)
    c.setFont("Helvetica-Bold", 12)
    c.drawString(16 * mm, y, "Descripción del viaje")
    y -= 7 * mm
    c.setFillColor(TINTA)
    c.setFont("Helvetica", 9.5)
    for linea in _envolver(datos.get("destino_descripcion") or "Plan turístico publicado por Comfenalco Tolima.", "Helvetica", 9.5, ancho - 32 * mm):
        c.drawString(16 * mm, y, linea)
        y -= 5 * mm

    y -= 4 * mm
    c.setFillColor(VERDE_HEADER)
    c.setFont("Helvetica-Bold", 12)
    c.drawString(16 * mm, y, "Qué incluye la experiencia")
    y -= 8 * mm
    items = _incluye_items(datos.get("destino_incluye") or "")
    col_w = (ancho - 36 * mm) / 2
    start_y = y
    for idx, item in enumerate(items):
        col = idx % 2
        fila = idx // 2
        x = 16 * mm + col * (col_w + 4 * mm)
        iy = start_y - fila * 8 * mm
        c.setFillColor(VERDE_CLARO)
        c.circle(x + 2 * mm, iy + 1.2 * mm, 1.6 * mm, stroke=0, fill=1)
        c.setFillColor(TINTA)
        c.setFont("Helvetica", 9)
        c.drawString(x + 6 * mm, iy, item[:48])
    y = start_y - ((len(items) + 1) // 2) * 8 * mm - 6 * mm

    c.setFillColor(VERDE_HEADER)
    c.setFont("Helvetica-Bold", 12)
    c.drawString(16 * mm, y, "Itinerario")
    y -= 8 * mm
    itinerario = datos.get("destino_itinerario") or ["Itinerario por confirmar con Turismo."]
    x_linea = 20 * mm
    c.setStrokeColor(VERDE_CLARO)
    c.setLineWidth(1.6)
    alto_bloque = min(len(itinerario) * 16 * mm, y - 22 * mm)
    c.line(x_linea, y + 2 * mm, x_linea, y - alto_bloque + 8 * mm)
    for paso in itinerario:
        c.setFillColor(VERDE)
        c.circle(x_linea, y + 1.5 * mm, 2.1 * mm, stroke=0, fill=1)
        c.setFillColor(TINTA)
        c.setFont("Helvetica", 9)
        lineas = _envolver(str(paso), "Helvetica", 9, ancho - 40 * mm)
        for i, linea in enumerate(lineas[:3]):
            c.drawString(26 * mm, y - i * 4.4 * mm, linea)
        y -= max(12 * mm, 4.4 * mm * min(3, len(lineas)) + 6 * mm)
        if y < 24 * mm:
            break

    _pie(c, 2)


def _pagina_cotizacion(c: pdfcanvas.Canvas, datos: Dict[str, Any]) -> None:
    ancho, alto = A4
    _encabezado_interior(c, datos)
    y = alto - 32 * mm

    c.setFillColor(VERDE_HEADER)
    c.setFont("Helvetica-Bold", 12)
    c.drawString(16 * mm, y, "Lo cotizado")
    y -= 8 * mm

    headers = ["Categoría", "Tarifa", "Cantidad", "Subtotal"]
    cols = [78 * mm, 32 * mm, 28 * mm, 36 * mm]
    x0 = 16 * mm
    c.setFillColor(VERDE_HEADER)
    c.rect(x0, y - 2 * mm, sum(cols), 8 * mm, stroke=0, fill=1)
    c.setFillColor(BLANCO)
    c.setFont("Helvetica-Bold", 8)
    x = x0 + 2 * mm
    for i, h in enumerate(headers):
        c.drawString(x, y, h)
        x += cols[i]
    y -= 8 * mm

    lineas = [l for l in (datos.get("lineas") or []) if l.get("cantidad")]
    c.setFont("Helvetica", 9)
    for idx, linea in enumerate(lineas):
        if idx % 2 == 0:
            c.setFillColor(colors.HexColor("#F8FAFC"))
            c.rect(x0, y - 2.2 * mm, sum(cols), 7.5 * mm, stroke=0, fill=1)
        c.setFillColor(TINTA)
        valores = [
            str(linea.get("etiqueta") or linea.get("categoria") or ""),
            _money(linea.get("tarifa")),
            str(linea.get("cantidad") or 0),
            _money(linea.get("subtotal")),
        ]
        x = x0 + 2 * mm
        for i, valor in enumerate(valores):
            c.drawString(x, y, valor[:42])
            x += cols[i]
        y -= 7.5 * mm

    y -= 4 * mm
    c.setFillColor(VERDE_HEADER)
    c.roundRect(16 * mm, y - 18 * mm, ancho - 32 * mm, 22 * mm, 3 * mm, stroke=0, fill=1)
    c.setFillColor(BLANCO)
    c.setFont("Helvetica", 9)
    c.drawString(22 * mm, y - 4 * mm, "Total estimado")
    c.setFont("Helvetica-Bold", 16)
    c.drawRightString(ancho - 22 * mm, y - 6 * mm, _money(datos.get("total")))
    c.setFont("Helvetica", 8)
    detalle = (
        f"{datos.get('total_personas') or 0} personas · "
        f"{datos.get('buses_ocupados') or 1} bus(es) indicativo(s)"
    )
    if datos.get("tarifas_provisionales"):
        detalle += " · Tarifas provisionales de referencia web"
    c.drawString(22 * mm, y - 13 * mm, detalle)
    y -= 28 * mm

    c.setFillColor(VERDE_SUAVE)
    c.roundRect(16 * mm, y - 22 * mm, ancho - 32 * mm, 24 * mm, 3 * mm, stroke=0, fill=1)
    c.setFillColor(VERDE_HEADER)
    c.setFont("Helvetica-Bold", 10)
    c.drawString(22 * mm, y - 6 * mm, "Invitación a reservar")
    c.setFillColor(TINTA)
    c.setFont("Helvetica", 9)
    invitacion = (
        "Les invitamos a comunicarse con su asesor de Turismo Comfenalco Tolima "
        "para concretar la reserva y confirmar disponibilidad del plan."
    )
    ty = y - 12 * mm
    for linea in _envolver(invitacion, "Helvetica", 9, ancho - 44 * mm):
        c.drawString(22 * mm, ty, linea)
        ty -= 4.5 * mm
    y -= 32 * mm

    c.setStrokeColor(VERDE_HEADER)
    c.setLineWidth(1)
    c.setFillColor(colors.HexColor("#F8FAFC"))
    c.roundRect(16 * mm, 22 * mm, ancho - 32 * mm, y - 24 * mm, 3 * mm, stroke=1, fill=1)
    c.setFillColor(VERDE_HEADER)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(22 * mm, y - 7 * mm, "Términos y condiciones de viajes")
    c.setFillColor(TINTA)
    c.setFont("Helvetica", 7.4)
    ty = y - 13 * mm
    for idx, texto in enumerate(TERMINOS, start=1):
        for linea in _envolver(f"{idx}. {texto}", "Helvetica", 7.4, ancho - 48 * mm):
            if ty < 26 * mm:
                break
            c.drawString(22 * mm, ty, linea)
            ty -= 3.45 * mm
        ty -= 0.7 * mm

    _pie(c, 3)


def generar_pdf_turismo(datos: Dict[str, Any]) -> bytes:
    buffer = BytesIO()
    c = pdfcanvas.Canvas(buffer, pagesize=A4)
    c.setTitle(f"Cotización {datos.get('numero') or ''}")
    c.setAuthor("Turismo Comfenalco Tolima")
    _portada(c, datos)
    c.showPage()
    _pagina_descripcion(c, datos)
    c.showPage()
    _pagina_cotizacion(c, datos)
    c.save()
    return buffer.getvalue()
