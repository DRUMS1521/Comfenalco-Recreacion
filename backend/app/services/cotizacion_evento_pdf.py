"""PDF corporativo limpio de la cotización final (sin costos internos)."""
from __future__ import annotations

import os
from datetime import date
from io import BytesIO
from typing import Any, Dict, List

from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    KeepTogether,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

VERDE = colors.HexColor("#1A6B3A")
VERDE_OSCURO = colors.HexColor("#14532D")
TINTA = colors.HexColor("#0F172A")
GRIS = colors.HexColor("#64748B")
GRIS_CLARO = colors.HexColor("#F8FAFC")
LINEA = colors.HexColor("#E5E7EB")

LOGO = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                    "assets", "logo-comfenalco.png")


def _money(valor) -> str:
    try:
        return "$" + f"{float(valor or 0):,.0f}".replace(",", ".")
    except (TypeError, ValueError):
        return "$0"


def _estilos():
    base = getSampleStyleSheet()
    return {
        "seccion": ParagraphStyle("seccion", parent=base["Normal"], fontName="Helvetica-Bold",
                                  fontSize=9, leading=12, textColor=VERDE, spaceAfter=4),
        "campo": ParagraphStyle("campo", parent=base["Normal"], fontName="Helvetica",
                                fontSize=8, leading=11, textColor=GRIS),
        "valor": ParagraphStyle("valor", parent=base["Normal"], fontName="Helvetica-Bold",
                                fontSize=9.5, leading=12, textColor=TINTA),
        "celda": ParagraphStyle("celda", parent=base["Normal"], fontName="Helvetica",
                                fontSize=8.5, leading=11, textColor=TINTA),
        "celdaB": ParagraphStyle("celdaB", parent=base["Normal"], fontName="Helvetica-Bold",
                                 fontSize=8.5, leading=11, textColor=TINTA),
        "encabezado": ParagraphStyle("encabezado", parent=base["Normal"], fontName="Helvetica-Bold",
                                     fontSize=8, leading=10, textColor=colors.white),
        "nota": ParagraphStyle("nota", parent=base["Normal"], fontName="Helvetica",
                               fontSize=8, leading=11, textColor=GRIS),
        "total": ParagraphStyle("total", parent=base["Normal"], fontName="Helvetica-Bold",
                                fontSize=12, leading=14, textColor=colors.white, alignment=TA_RIGHT),
    }


def _membrete(canvas, doc):
    ancho, alto = A4
    canvas.setFillColor(VERDE)
    canvas.rect(0, alto - 28 * mm, ancho, 28 * mm, stroke=0, fill=1)
    canvas.setFillColor(colors.white)
    canvas.roundRect(16 * mm, alto - 23 * mm, 18 * mm, 18 * mm, 2 * mm, stroke=0, fill=1)
    try:
        canvas.drawImage(LOGO, 17.5 * mm, alto - 21.5 * mm, width=15 * mm, height=15 * mm, mask="auto")
    except Exception:
        pass
    canvas.setFillColor(colors.white)
    canvas.setFont("Helvetica-Bold", 13)
    canvas.drawString(38 * mm, alto - 13 * mm, "COMFENALCO TOLIMA")
    canvas.setFont("Helvetica", 8)
    canvas.drawString(38 * mm, alto - 18 * mm, "Recreación, Turismo y Deportes")
    canvas.setFont("Helvetica-Bold", 10)
    canvas.drawRightString(ancho - 16 * mm, alto - 13 * mm, doc.meta["radicado"])
    canvas.setFont("Helvetica", 8)
    canvas.drawRightString(ancho - 16 * mm, alto - 18 * mm, doc.meta["fecha"])
    canvas.setStrokeColor(VERDE)
    canvas.setLineWidth(0.8)
    canvas.line(16 * mm, 14 * mm, ancho - 16 * mm, 14 * mm)
    canvas.setFont("Helvetica", 7)
    canvas.setFillColor(GRIS)
    canvas.drawString(16 * mm, 10 * mm, "Comfenalco Tolima · Recreación · Ibagué")
    canvas.drawRightString(ancho - 16 * mm, 10 * mm, f"Página {doc.page}")


def _tabla_items_eventos(items: List[Dict[str, Any]], est) -> Table:
    filas = [[
        Paragraph("Concepto", est["encabezado"]),
        Paragraph("Cant.", est["encabezado"]),
        Paragraph("Valor unitario", est["encabezado"]),
        Paragraph("IVA", est["encabezado"]),
        Paragraph("Total", est["encabezado"]),
    ]]
    for it in items:
        filas.append([
            Paragraph(str(it.get("concepto") or ""), est["celda"]),
            Paragraph(str(it.get("cantidad") or ""), est["celda"]),
            Paragraph(_money(it.get("valor_unitario")), est["celda"]),
            Paragraph(_money(it.get("iva")), est["celda"]),
            Paragraph(_money(it.get("total")), est["celdaB"]),
        ])
    tabla = Table(filas, colWidths=[78 * mm, 18 * mm, 32 * mm, 24 * mm, 28 * mm], repeatRows=1)
    estilo = [
        ("BACKGROUND", (0, 0), (-1, 0), VERDE),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LINEBELOW", (0, 1), (-1, -2), 0.4, LINEA),
        ("BOX", (0, 0), (-1, -1), 0.4, LINEA),
    ]
    for fila in range(1, len(filas)):
        if fila % 2 == 0:
            estilo.append(("BACKGROUND", (0, fila), (-1, fila), GRIS_CLARO))
    tabla.setStyle(TableStyle(estilo))
    return tabla


def _tabla_tarifas(tarifas: List[Dict[str, Any]], est) -> Table:
    filas = [[
        Paragraph("Categoría", est["encabezado"]),
        Paragraph("Tarifa por persona", est["encabezado"]),
        Paragraph("PAX", est["encabezado"]),
        Paragraph("Total", est["encabezado"]),
    ]]
    nombres = {"A": "Categoría A", "B": "Categoría B", "C": "Categoría C", "D": "Categoría D"}
    for t in tarifas:
        filas.append([
            Paragraph(nombres.get(t.get("categoria"), t.get("categoria")), est["celda"]),
            Paragraph(_money(t.get("tarifa")), est["celda"]),
            Paragraph(str(t.get("pax") or 0), est["celda"]),
            Paragraph(_money(t.get("recaudo")), est["celdaB"]),
        ])
    tabla = Table(filas, colWidths=[50 * mm, 45 * mm, 30 * mm, 55 * mm], repeatRows=1)
    tabla.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), VERDE),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LINEBELOW", (0, 1), (-1, -2), 0.4, LINEA),
        ("BOX", (0, 0), (-1, -1), 0.4, LINEA),
    ]))
    return tabla


def generar_pdf_limpio(vista: Dict[str, Any]) -> bytes:
    est = _estilos()
    buffer = BytesIO()
    doc = BaseDocTemplate(
        buffer, pagesize=A4,
        leftMargin=16 * mm, rightMargin=16 * mm, topMargin=36 * mm, bottomMargin=20 * mm,
        title=f"Cotización {vista.get('radicado')}",
        author="Comfenalco Tolima",
    )
    doc.meta = {
        "radicado": vista.get("radicado") or "",
        "fecha": date.today().strftime("%d/%m/%Y"),
    }
    marco = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="cuerpo")
    doc.addPageTemplates([PageTemplate(id="membrete", frames=[marco], onPage=_membrete)])

    historia = [
        Paragraph("COTIZACIÓN COMERCIAL", est["seccion"]),
        Paragraph(f"<b>Empresa:</b> {vista.get('empresa') or '—'}", est["valor"]),
        Paragraph(
            f"Evento: {vista.get('tipo_evento') or '—'} · PAX: {vista.get('pax') or '—'} · "
            f"Lugar: {vista.get('lugar') or vista.get('ciudad') or '—'} · "
            f"Fecha: {vista.get('fecha_tentativa') or '—'}",
            est["campo"],
        ),
        Spacer(1, 5 * mm),
    ]
    if vista.get("linea") == "turismo":
        historia.append(Paragraph("TARIFAS POR CATEGORÍA", est["seccion"]))
        historia.append(_tabla_tarifas(vista.get("tarifas") or [], est))
        if vista.get("incluye"):
            historia.append(Spacer(1, 3 * mm))
            historia.append(Paragraph(f"<b>El plan incluye:</b> {vista['incluye']}", est["nota"]))
        elif vista.get("items"):
            incluye = ", ".join(i.get("concepto") for i in vista["items"] if i.get("concepto"))
            historia.append(Spacer(1, 3 * mm))
            historia.append(Paragraph(f"<b>El plan incluye:</b> {incluye}", est["nota"]))
    else:
        historia.append(Paragraph("DETALLE COMERCIAL", est["seccion"]))
        historia.append(_tabla_items_eventos(vista.get("items") or [], est))

    historia.append(Spacer(1, 4 * mm))
    total = Table(
        [[Paragraph("TOTAL A PAGAR", est["encabezado"]),
          Paragraph(_money(vista.get("total")), est["total"])],
         [Paragraph(f"Valor por PAX: {_money(vista.get('valor_pax'))}", est["encabezado"]),
          Paragraph("", est["total"])]],
        colWidths=[110 * mm, 70 * mm],
    )
    total.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), VERDE_OSCURO),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("SPAN", (0, 1), (-1, 1)),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("LEFTPADDING", (0, 0), (0, -1), 8),
        ("RIGHTPADDING", (-1, 0), (-1, 0), 8),
    ]))
    historia.append(total)

    bloque = [Spacer(1, 6 * mm), Paragraph("CONDICIONES COMERCIALES", est["seccion"])]
    for texto in vista.get("condiciones") or []:
        bloque.append(Paragraph(f"• {texto}", est["nota"]))
        bloque.append(Spacer(1, 1.2 * mm))
    historia.append(KeepTogether(bloque))
    historia.append(Spacer(1, 8 * mm))
    historia.append(Paragraph(
        "Documento comercial para el cliente. No incluye costos internos, proveedores ni márgenes.",
        est["nota"],
    ))
    doc.build(historia)
    return buffer.getvalue()
