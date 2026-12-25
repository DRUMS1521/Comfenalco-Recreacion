"""PDF profesional de cotización de planes turísticos Comfenalco Tolima."""
from __future__ import annotations

import os
from datetime import date
from io import BytesIO
from typing import Any, Dict, List

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    KeepTogether,
    ListFlowable,
    ListItem,
    NextPageTemplate,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

VERDE = colors.HexColor("#1A6B3A")
VERDE_CLARO = colors.HexColor("#16A34A")
VERDE_OSCURO = colors.HexColor("#14532D")
TINTA = colors.HexColor("#0F172A")
GRIS = colors.HexColor("#64748B")
GRIS_CLARO = colors.HexColor("#F8FAFC")
LINEA = colors.HexColor("#E5E7EB")
CREMA = colors.HexColor("#F0FDF4")

LOGO = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "assets",
    "logo-comfenalco.png",
)

TERMINOS = [
    "Precios sujetos a cambios de temporada.",
    "Cotización basada en la cantidad de personas y cupo indicado (si viajan menos personas, el valor podría aumentar).",
    "Niños menores de 4 años solo pagan seguro.",
]


def _money(valor) -> str:
    try:
        return "$" + f"{float(valor or 0):,.0f}".replace(",", ".")
    except (TypeError, ValueError):
        return "$0"


def _estilos():
    base = getSampleStyleSheet()
    return {
        "kicker": ParagraphStyle(
            "kicker", parent=base["Normal"], fontName="Helvetica-Bold",
            fontSize=9, leading=12, textColor=VERDE, alignment=TA_CENTER, tracking=1,
        ),
        "portada_titulo": ParagraphStyle(
            "portada_titulo", parent=base["Normal"], fontName="Helvetica-Bold",
            fontSize=22, leading=26, textColor=TINTA, alignment=TA_CENTER,
        ),
        "portada_sub": ParagraphStyle(
            "portada_sub", parent=base["Normal"], fontName="Helvetica",
            fontSize=12, leading=16, textColor=GRIS, alignment=TA_CENTER,
        ),
        "gracias": ParagraphStyle(
            "gracias", parent=base["Normal"], fontName="Helvetica",
            fontSize=11, leading=16, textColor=TINTA, alignment=TA_CENTER,
        ),
        "seccion": ParagraphStyle(
            "seccion", parent=base["Normal"], fontName="Helvetica-Bold",
            fontSize=11, leading=14, textColor=VERDE, spaceAfter=6,
        ),
        "cuerpo": ParagraphStyle(
            "cuerpo", parent=base["Normal"], fontName="Helvetica",
            fontSize=10, leading=14, textColor=TINTA, alignment=TA_JUSTIFY,
        ),
        "item": ParagraphStyle(
            "item", parent=base["Normal"], fontName="Helvetica",
            fontSize=10, leading=14, textColor=TINTA,
        ),
        "celda": ParagraphStyle(
            "celda", parent=base["Normal"], fontName="Helvetica",
            fontSize=9, leading=12, textColor=TINTA,
        ),
        "celdaB": ParagraphStyle(
            "celdaB", parent=base["Normal"], fontName="Helvetica-Bold",
            fontSize=9, leading=12, textColor=TINTA,
        ),
        "encabezado": ParagraphStyle(
            "encabezado", parent=base["Normal"], fontName="Helvetica-Bold",
            fontSize=8, leading=10, textColor=colors.white,
        ),
        "nota": ParagraphStyle(
            "nota", parent=base["Normal"], fontName="Helvetica",
            fontSize=8.5, leading=12, textColor=GRIS,
        ),
        "total": ParagraphStyle(
            "total", parent=base["Normal"], fontName="Helvetica-Bold",
            fontSize=13, leading=16, textColor=colors.white, alignment=TA_RIGHT,
        ),
        "meta": ParagraphStyle(
            "meta", parent=base["Normal"], fontName="Helvetica",
            fontSize=10, leading=14, textColor=TINTA, alignment=TA_CENTER,
        ),
    }


def _dibujar_logo(canvas, x, y, size=18 * mm):
    canvas.setFillColor(colors.white)
    canvas.roundRect(x, y, size, size, 2 * mm, stroke=0, fill=1)
    try:
        canvas.drawImage(LOGO, x + 1.5 * mm, y + 1.5 * mm, width=size - 3 * mm, height=size - 3 * mm, mask="auto")
    except Exception:
        canvas.setFillColor(VERDE)
        canvas.setFont("Helvetica-Bold", 8)
        canvas.drawCentredString(x + size / 2, y + size / 2 - 2, "CT")


def _portada(canvas, doc):
    ancho, alto = A4
    canvas.saveState()
    canvas.setFillColor(VERDE)
    canvas.rect(0, alto - 42 * mm, ancho, 42 * mm, stroke=0, fill=1)
    canvas.setFillColor(VERDE_CLARO)
    canvas.rect(0, alto - 46 * mm, ancho, 4 * mm, stroke=0, fill=1)
    _dibujar_logo(canvas, 18 * mm, alto - 34 * mm, 20 * mm)
    canvas.setFillColor(colors.white)
    canvas.setFont("Helvetica-Bold", 14)
    canvas.drawString(42 * mm, alto - 22 * mm, "COMFENALCO TOLIMA")
    canvas.setFont("Helvetica", 9)
    canvas.drawString(42 * mm, alto - 28 * mm, "Turismo · Recreación y Deportes")
    canvas.setFont("Helvetica-Bold", 10)
    canvas.drawRightString(ancho - 18 * mm, alto - 22 * mm, doc.meta.get("numero") or "")
    canvas.setFont("Helvetica", 8)
    canvas.drawRightString(ancho - 18 * mm, alto - 28 * mm, doc.meta.get("fecha") or "")

    canvas.setFillColor(VERDE)
    canvas.rect(0, 0, ancho, 18 * mm, stroke=0, fill=1)
    canvas.setFillColor(colors.white)
    canvas.setFont("Helvetica", 8)
    canvas.drawCentredString(ancho / 2, 8 * mm, "Comfenalco Tolima · Turismo · Ibagué")
    canvas.restoreState()


def _interior(canvas, doc):
    ancho, alto = A4
    canvas.saveState()
    canvas.setFillColor(VERDE)
    canvas.rect(0, alto - 22 * mm, ancho, 22 * mm, stroke=0, fill=1)
    _dibujar_logo(canvas, 16 * mm, alto - 19 * mm, 14 * mm)
    canvas.setFillColor(colors.white)
    canvas.setFont("Helvetica-Bold", 11)
    canvas.drawString(33 * mm, alto - 11 * mm, "Turismo Comfenalco Tolima")
    canvas.setFont("Helvetica", 8)
    canvas.drawString(33 * mm, alto - 16 * mm, "Cotización de plan turístico")
    canvas.setFont("Helvetica-Bold", 9)
    canvas.drawRightString(ancho - 16 * mm, alto - 13 * mm, doc.meta.get("numero") or "")
    canvas.setStrokeColor(VERDE)
    canvas.setLineWidth(0.8)
    canvas.line(16 * mm, 14 * mm, ancho - 16 * mm, 14 * mm)
    canvas.setFont("Helvetica", 7)
    canvas.setFillColor(GRIS)
    canvas.drawString(16 * mm, 9 * mm, "Comfenalco Tolima · Turismo · Ibagué")
    canvas.drawRightString(ancho - 16 * mm, 9 * mm, f"Página {doc.page}")
    canvas.restoreState()


def _tabla_cotizacion(datos: Dict[str, Any], est) -> Table:
    filas = [[
        Paragraph("Categoría", est["encabezado"]),
        Paragraph("Tarifa unitaria", est["encabezado"]),
        Paragraph("Cantidad", est["encabezado"]),
        Paragraph("Subtotal", est["encabezado"]),
    ]]
    for linea in datos.get("lineas") or []:
        if not linea.get("cantidad"):
            continue
        filas.append([
            Paragraph(str(linea.get("etiqueta") or linea.get("categoria")), est["celda"]),
            Paragraph(_money(linea.get("tarifa")), est["celda"]),
            Paragraph(str(linea.get("cantidad") or 0), est["celda"]),
            Paragraph(_money(linea.get("subtotal")), est["celdaB"]),
        ])
    tabla = Table(filas, colWidths=[70 * mm, 38 * mm, 30 * mm, 40 * mm], repeatRows=1)
    estilo = [
        ("BACKGROUND", (0, 0), (-1, 0), VERDE),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LINEBELOW", (0, 1), (-1, -2), 0.4, LINEA),
        ("BOX", (0, 0), (-1, -1), 0.4, LINEA),
    ]
    for fila in range(1, len(filas)):
        if fila % 2 == 0:
            estilo.append(("BACKGROUND", (0, fila), (-1, fila), GRIS_CLARO))
    tabla.setStyle(TableStyle(estilo))
    return tabla


def generar_pdf_turismo(datos: Dict[str, Any]) -> bytes:
    est = _estilos()
    buffer = BytesIO()
    doc = BaseDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=28 * mm,
        bottomMargin=20 * mm,
        title=f"Cotización {datos.get('numero')}",
        author="Turismo Comfenalco Tolima",
    )
    doc.meta = {
        "numero": datos.get("numero") or "",
        "fecha": date.today().strftime("%d/%m/%Y"),
    }
    marco_portada = Frame(18 * mm, 24 * mm, A4[0] - 36 * mm, A4[1] - 78 * mm, id="portada")
    marco_interior = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="interior")
    doc.addPageTemplates([
        PageTemplate(id="portada", frames=[marco_portada], onPage=_portada),
        PageTemplate(id="interior", frames=[marco_interior], onPage=_interior),
    ])

    destinatario = datos.get("nombre_destinatario") or datos.get("cliente") or "Afiliado"
    historia: List[Any] = [
        Spacer(1, 18 * mm),
        Paragraph("TURISMO COMFENALCO TOLIMA", est["kicker"]),
        Spacer(1, 4 * mm),
        Paragraph("Cotización de plan turístico", est["portada_titulo"]),
        Spacer(1, 3 * mm),
        Paragraph(datos.get("destino_nombre") or "Plan turístico", est["portada_sub"]),
        Spacer(1, 10 * mm),
        Paragraph(f"<b>Consecutivo:</b> {datos.get('numero') or '—'}", est["meta"]),
        Paragraph(f"<b>Fecha:</b> {date.today().strftime('%d/%m/%Y')}", est["meta"]),
        Paragraph(f"<b>Cliente / destinatario:</b> {destinatario}", est["meta"]),
        Spacer(1, 10 * mm),
        Paragraph(
            "Gracias por cotizar con Turismo Comfenalco Tolima. "
            "Preparamos esta propuesta con el destino, el itinerario y las tarifas "
            "de referencia para que puedas planear el viaje con tranquilidad.",
            est["gracias"],
        ),
        NextPageTemplate("interior"),
        PageBreak(),
        Paragraph("DESCRIPCIÓN DEL VIAJE", est["seccion"]),
        Paragraph(datos.get("destino_descripcion") or "Plan turístico publicado por Comfenalco Tolima.", est["cuerpo"]),
        Spacer(1, 3 * mm),
        Paragraph(
            f"<b>Tipo:</b> {datos.get('destino_tipo') or '—'} · "
            f"<b>Duración:</b> {datos.get('destino_duracion') or '—'} · "
            f"<b>Salida:</b> Ibagué",
            est["item"],
        ),
    ]
    if datos.get("destino_incluye"):
        historia.append(Spacer(1, 2 * mm))
        historia.append(Paragraph(f"<b>Incluye:</b> {datos['destino_incluye']}", est["cuerpo"]))

    historia.append(Spacer(1, 6 * mm))
    historia.append(Paragraph("ITINERARIO", est["seccion"]))
    itinerario = datos.get("destino_itinerario") or []
    if itinerario:
        historia.append(ListFlowable(
            [ListItem(Paragraph(str(paso), est["item"]), leftIndent=8) for paso in itinerario],
            bulletType="bullet",
            start="•",
            leftIndent=12,
        ))
    else:
        historia.append(Paragraph("Itinerario por confirmar con Turismo.", est["nota"]))

    historia.append(Spacer(1, 8 * mm))
    historia.append(Paragraph("COTIZACIÓN FINAL", est["seccion"]))
    historia.append(Paragraph(
        f"<b>Tipo de compra:</b> {datos.get('tipo_compra_nombre') or datos.get('tipo_compra')} · "
        f"<b>Total de personas:</b> {datos.get('total_personas')} · "
        f"<b>Buses:</b> {datos.get('buses_ocupados') or 1}",
        est["item"],
    ))
    if datos.get("tarifas_provisionales"):
        historia.append(Spacer(1, 2 * mm))
        historia.append(Paragraph(
            datos.get("aviso_tarifas")
            or "Tarifas provisionales de referencia web. No sustituyen la base oficial de Turismo.",
            est["nota"],
        ))
    historia.append(Spacer(1, 3 * mm))
    historia.append(_tabla_cotizacion(datos, est))
    historia.append(Spacer(1, 4 * mm))

    total = Table(
        [[Paragraph("TOTAL FINAL", est["encabezado"]),
          Paragraph(_money(datos.get("total")), est["total"])]],
        colWidths=[110 * mm, 68 * mm],
    )
    total.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), VERDE_OSCURO),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ("LEFTPADDING", (0, 0), (0, -1), 8),
        ("RIGHTPADDING", (-1, 0), (-1, 0), 8),
    ]))
    historia.append(total)
    historia.append(Spacer(1, 5 * mm))
    historia.append(Paragraph(
        "Te invitamos a comunicarte con Turismo Comfenalco Tolima para realizar la reserva "
        "y confirmar disponibilidad del plan.",
        est["cuerpo"],
    ))

    bloque = [Spacer(1, 8 * mm), Paragraph("TÉRMINOS Y CONDICIONES", est["seccion"])]
    for texto in TERMINOS:
        bloque.append(Paragraph(f"• {texto}", est["item"]))
        bloque.append(Spacer(1, 1.5 * mm))
    historia.append(KeepTogether(bloque))

    doc.build(historia)
    return buffer.getvalue()
