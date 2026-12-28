"""Cotizaciones de planes turísticos: cálculo, persistencia y envío."""
from __future__ import annotations

import json
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional
from urllib.parse import quote

from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.cotizacion_turismo import CotizacionTurismo
from app.models.user import User
from app.services.turismo_catalogo_service import (
    AVISO_TARIFAS_PROVISIONALES,
    obtener_destino_publicado,
)

TIPOS_COMPRA = {
    "individual": {
        "id": "individual",
        "nombre": "Individual",
        "descripcion": "Cupos sueltos para una persona o un grupo pequeño.",
        "capacidad_sugerida": 2,
        "capacidad_bus": 40,
    },
    "medio_bus": {
        "id": "medio_bus",
        "nombre": "Medio bus",
        "descripcion": "Capacidad referencial de medio bus turístico.",
        "capacidad_sugerida": 20,
        "capacidad_bus": 40,
    },
    "bus_completo": {
        "id": "bus_completo",
        "nombre": "Bus completo",
        "descripcion": "Un bus turístico de 40 puestos.",
        "capacidad_sugerida": 40,
        "capacidad_bus": 40,
    },
    "grupo_grande": {
        "id": "grupo_grande",
        "nombre": "Grupo grande",
        "descripcion": "Más de un bus. La capacidad es referencial y editable.",
        "capacidad_sugerida": 60,
        "capacidad_bus": 40,
    },
}

ETIQUETAS_CATEGORIA = {
    "A": "Categoría A",
    "B": "Categoría B",
    "C": "Categoría C",
    "E": "Categoría E (Particulares)",
}


def tipos_compra() -> List[Dict[str, Any]]:
    return list(TIPOS_COMPRA.values())


def buses_ocupados(total_personas: int, capacidad_bus: int) -> int:
    capacidad = max(1, int(capacidad_bus or 40))
    personas = max(0, int(total_personas or 0))
    if personas <= 0:
        return 0
    return (personas + capacidad - 1) // capacidad


def _siguiente_numero(db: Session) -> str:
    anio = date.today().year
    prefijo = f"CTU-{anio}-"
    ultimo = (
        db.query(func.max(CotizacionTurismo.numero))
        .filter(CotizacionTurismo.numero.like(f"{prefijo}%"))
        .scalar()
    )
    correlativo = 1
    if ultimo:
        try:
            correlativo = int(str(ultimo).split("-")[-1]) + 1
        except ValueError:
            correlativo = 1
    return f"{prefijo}{correlativo:04d}"


def _json_list(valor) -> List[Any]:
    if not valor:
        return []
    if isinstance(valor, list):
        return valor
    try:
        data = json.loads(valor)
        return data if isinstance(data, list) else []
    except (TypeError, ValueError):
        return []


def _lineas(cot: CotizacionTurismo) -> List[Dict[str, Any]]:
    pares = [
        ("A", cot.tarifa_a, cot.pax_a, cot.subtotal_a),
        ("B", cot.tarifa_b, cot.pax_b, cot.subtotal_b),
        ("C", cot.tarifa_c, cot.pax_c, cot.subtotal_c),
        ("E", cot.tarifa_e, cot.pax_e, cot.subtotal_e),
    ]
    lineas = [
        {
            "categoria": cat,
            "etiqueta": ETIQUETAS_CATEGORIA[cat],
            "tarifa": float(tarifa or 0),
            "cantidad": int(cantidad or 0),
            "subtotal": float(subtotal or 0),
        }
        for cat, tarifa, cantidad, subtotal in pares
    ]
    if cot.ninos_menores_4:
        lineas.append({
            "categoria": "seguro",
            "etiqueta": "Niños menores de 4 años (solo seguro)",
            "tarifa": float(cot.tarifa_seguro_nino or 0),
            "cantidad": int(cot.ninos_menores_4 or 0),
            "subtotal": float(cot.subtotal_seguro or 0),
        })
    return lineas


def enrich(cot: CotizacionTurismo) -> Dict[str, Any]:
    tipo = TIPOS_COMPRA.get(cot.tipo_compra) or {}
    return {
        "id": cot.id,
        "numero": cot.numero,
        "destino_id": cot.destino_id,
        "destino_slug": cot.destino.slug if cot.destino else None,
        "destino_nombre": cot.destino_nombre,
        "destino_tipo": cot.destino_tipo,
        "destino_descripcion": cot.destino_descripcion,
        "destino_itinerario": _json_list(cot.destino_itinerario),
        "destino_incluye": cot.destino_incluye,
        "destino_duracion": cot.destino_duracion,
        "tipo_compra": cot.tipo_compra,
        "tipo_compra_nombre": tipo.get("nombre") or cot.tipo_compra,
        "capacidad_bus": cot.capacidad_bus,
        "buses_ocupados": buses_ocupados(cot.total_personas, cot.capacidad_bus),
        "total_personas": cot.total_personas,
        "pax_a": cot.pax_a,
        "pax_b": cot.pax_b,
        "pax_c": cot.pax_c,
        "pax_e": cot.pax_e,
        "ninos_menores_4": cot.ninos_menores_4 or 0,
        "tarifa_a": cot.tarifa_a,
        "tarifa_b": cot.tarifa_b,
        "tarifa_c": cot.tarifa_c,
        "tarifa_e": cot.tarifa_e,
        "tarifa_seguro_nino": cot.tarifa_seguro_nino,
        "tarifas_provisionales": bool(cot.tarifas_provisionales),
        "aviso_tarifas": AVISO_TARIFAS_PROVISIONALES if cot.tarifas_provisionales else None,
        "lineas": _lineas(cot),
        "subtotal_a": cot.subtotal_a,
        "subtotal_b": cot.subtotal_b,
        "subtotal_c": cot.subtotal_c,
        "subtotal_e": cot.subtotal_e,
        "subtotal_seguro": cot.subtotal_seguro,
        "total": cot.total,
        "cliente": cot.cliente,
        "nombre_destinatario": cot.nombre_destinatario,
        "correo_destino": cot.correo_destino,
        "envios": _json_list(cot.envios),
        "estado": cot.estado,
        "observaciones": cot.observaciones,
        "creado_por_id": cot.creado_por_id,
        "creado_por_nombre": (cot.creado_por.full_name or cot.creado_por.username) if cot.creado_por else None,
        "created_at": cot.created_at,
        "updated_at": cot.updated_at,
    }


def _validar_reparto(data) -> None:
    suma = int(data.pax_a) + int(data.pax_b) + int(data.pax_c) + int(data.pax_e)
    if suma != int(data.total_personas):
        faltan = int(data.total_personas) - suma
        if faltan > 0:
            raise ValueError(
                f"La suma de categorías A+B+C+E debe coincidir con el total de personas. Faltan {faltan}."
            )
        raise ValueError(
            f"La suma de categorías A+B+C+E debe coincidir con el total de personas. Sobran {abs(faltan)}."
        )


def crear_cotizacion(db: Session, data, user_id: int) -> Dict[str, Any]:
    destino = obtener_destino_publicado(db, data.destino_id)
    if not destino:
        raise ValueError("El destino turístico no está publicado")
    _validar_reparto(data)

    tarifas = destino["tarifas"]
    sub_a = round(float(tarifas["A"]) * int(data.pax_a), 2)
    sub_b = round(float(tarifas["B"]) * int(data.pax_b), 2)
    sub_c = round(float(tarifas["C"]) * int(data.pax_c), 2)
    sub_e = round(float(tarifas["E"]) * int(data.pax_e), 2)
    sub_seg = round(float(tarifas["seguro_nino"]) * int(data.ninos_menores_4 or 0), 2)
    total = round(sub_a + sub_b + sub_c + sub_e + sub_seg, 2)

    cot = CotizacionTurismo(
        numero=_siguiente_numero(db),
        destino_id=destino["id"],
        destino_nombre=destino["nombre"],
        destino_tipo=destino.get("tipo"),
        destino_descripcion=destino.get("descripcion"),
        destino_itinerario=json.dumps(destino.get("itinerario") or [], ensure_ascii=False),
        destino_incluye=destino.get("incluye"),
        destino_duracion=destino.get("duracion"),
        tipo_compra=data.tipo_compra,
        capacidad_bus=int(data.capacidad_bus or 40),
        total_personas=int(data.total_personas),
        pax_a=int(data.pax_a),
        pax_b=int(data.pax_b),
        pax_c=int(data.pax_c),
        pax_e=int(data.pax_e),
        ninos_menores_4=int(data.ninos_menores_4 or 0),
        tarifa_a=float(tarifas["A"]),
        tarifa_b=float(tarifas["B"]),
        tarifa_c=float(tarifas["C"]),
        tarifa_e=float(tarifas["E"]),
        tarifa_seguro_nino=float(tarifas["seguro_nino"]),
        tarifas_provisionales=bool(destino.get("tarifas_provisionales", True)),
        subtotal_a=sub_a,
        subtotal_b=sub_b,
        subtotal_c=sub_c,
        subtotal_e=sub_e,
        subtotal_seguro=sub_seg,
        total=total,
        cliente=data.cliente,
        observaciones=data.observaciones,
        estado="generada",
        creado_por_id=user_id,
        envios="[]",
    )
    db.add(cot)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        cot.numero = _siguiente_numero(db)
        db.add(cot)
        db.commit()
    db.refresh(cot)
    return enrich(cot)


def obtener(db: Session, cotizacion_id: int) -> Optional[CotizacionTurismo]:
    return db.query(CotizacionTurismo).filter(CotizacionTurismo.id == cotizacion_id).first()


def puede_ver(cot: CotizacionTurismo, user: User) -> bool:
    from app.core.roles import puede_operar_cotizaciones_internas
    if puede_operar_cotizaciones_internas(user):
        return True
    return cot.creado_por_id == user.id


def listar(db: Session, user: User) -> List[Dict[str, Any]]:
    q = db.query(CotizacionTurismo)
    from app.core.roles import puede_operar_cotizaciones_internas
    if not puede_operar_cotizaciones_internas(user):
        q = q.filter(CotizacionTurismo.creado_por_id == user.id)
    filas = q.order_by(CotizacionTurismo.id.desc()).all()
    return [enrich(c) for c in filas]


def _mailto(correo: str, numero: str, nombre: str, destino: str) -> str:
    asunto = f"Cotización {numero} · Turismo Comfenalco Tolima"
    cuerpo = (
        f"Hola {nombre},\n\n"
        f"Adjuntamos la cotización {numero} del plan {destino} de Turismo Comfenalco Tolima.\n"
        "Por favor descarga el PDF desde el sistema y adjúntalo a este correo.\n\n"
        "Quedamos atentos para realizar la reserva.\n"
    )
    return f"mailto:{correo}?subject={quote(asunto)}&body={quote(cuerpo)}"


def registrar_envio(
    db: Session,
    cot: CotizacionTurismo,
    nombre_destinatario: str,
    correo_destino: str,
    pdf_bytes: bytes,
) -> Dict[str, Any]:
    from app.services.email_service import _hay_smtp, enviar_correo

    nombre = (nombre_destinatario or "").strip()
    correo = str(correo_destino).strip()
    datos = enrich(cot)
    modo = "sin_smtp"
    detalle = (
        "El correo SMTP aún no está configurado. Se registró el destinatario y "
        "puedes enviar el PDF con tu cliente de correo."
    )
    mailto = _mailto(correo, cot.numero, nombre, cot.destino_nombre)

    if _hay_smtp():
        total_fmt = f"{int(cot.total or 0):,}".replace(",", ".")
        html = f"""
        <html><body style="font-family:Arial,Helvetica,sans-serif;color:#0F172A;">
          <div style="background:#1A6B3A;padding:18px 22px;color:#fff;">
            <h1 style="margin:0;font-size:18px;">Turismo Comfenalco Tolima</h1>
            <p style="margin:6px 0 0 0;">Cotización {cot.numero}</p>
          </div>
          <div style="padding:20px;">
            <p>Hola <b>{nombre}</b>,</p>
            <p>Adjuntamos la cotización del plan <b>{cot.destino_nombre}</b>
            por un total de <b>$ {total_fmt}</b>.</p>
            <p>Quedamos atentos para realizar la reserva.</p>
          </div>
        </body></html>
        """
        try:
            enviado = enviar_correo(
                destinatario=correo,
                asunto=f"Cotización {cot.numero} · Turismo Comfenalco Tolima",
                html=html,
                adjuntos=[(f"{cot.numero}.pdf", pdf_bytes, "application/pdf")],
            )
            if enviado:
                modo = "smtp"
                detalle = f"Cotización enviada con el PDF adjunto a {correo}"
                mailto = None
        except Exception:
            modo = "sin_smtp"
            detalle = (
                "No se pudo completar el envío SMTP. Se registró el destinatario "
                "y puedes enviar el PDF con tu cliente de correo."
            )

    envios = _json_list(cot.envios)
    envios.append({
        "nombre_destinatario": nombre,
        "correo_destino": correo,
        "modo": modo,
        "fecha": datetime.now(timezone.utc).isoformat(),
    })
    cot.nombre_destinatario = nombre
    cot.correo_destino = correo
    cot.envios = json.dumps(envios, ensure_ascii=False)
    if cot.estado == "generada":
        cot.estado = "enviada"
    db.commit()
    db.refresh(cot)
    return {
        "ok": True,
        "modo": modo,
        "destinatario": correo,
        "nombre_destinatario": nombre,
        "numero": cot.numero,
        "mailto": mailto,
        "detalle": detalle,
        "cotizacion": enrich(cot),
    }
