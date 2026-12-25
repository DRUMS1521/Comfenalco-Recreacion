"""Historial unificado del Centro de Cotizaciones.

Combina cotizaciones de planes turísticos (`cotizaciones_turismo`) y de
eventos (`cotizaciones_eventos`) reutilizando el aislamiento por rol de cada
módulo. No inventa montos: si el serializador oculta el total, el ítem queda
sin valor comercial.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.models.user import User
from app.services import cotizacion_evento_service as eventos_svc
from app.services import cotizacion_turismo_service as turismo_svc
from app.services.turismo_catalogo_service import listar_destinos_publicados

BOGOTA = ZoneInfo("America/Bogota")

ESTADOS_TURISMO = {
    "generada": "PDF listo",
    "enviada": "Enviada",
    "borrador": "Borrador",
}
ESTADOS_EVENTO = {
    "por_cotizar": "Por cotizar",
    "cotizando": "Cotizando",
    "en_vobo": "En VoBo",
    "por_corregir": "Por corregir",
    "aprobada": "Aprobada",
}


def _como_datetime(valor) -> Optional[datetime]:
    if not valor:
        return None
    if isinstance(valor, datetime):
        return valor
    try:
        return datetime.fromisoformat(str(valor).replace("Z", "+00:00"))
    except ValueError:
        return None


def _iso(valor) -> Optional[str]:
    fecha = _como_datetime(valor)
    if not fecha:
        return None
    if fecha.tzinfo is None:
        fecha = fecha.replace(tzinfo=timezone.utc)
    return fecha.isoformat()


def _en_mes_actual(valor) -> bool:
    fecha = _como_datetime(valor)
    if not fecha:
        return False
    if fecha.tzinfo is None:
        fecha = fecha.replace(tzinfo=timezone.utc)
    local = fecha.astimezone(BOGOTA)
    ahora = datetime.now(BOGOTA)
    return local.year == ahora.year and local.month == ahora.month


def _item_turismo(cot: Dict[str, Any]) -> Dict[str, Any]:
    estado = cot.get("estado") or "generada"
    slug = cot.get("destino_slug")
    return {
        "id": cot["id"],
        "clave": f"turismo-{cot['id']}",
        "origen": "turismo",
        "origen_id": cot["id"],
        "tipo": "turismo",
        "consecutivo": cot.get("numero"),
        "titulo": cot.get("destino_nombre"),
        "cliente": cot.get("cliente"),
        "fecha": _iso(cot.get("created_at")),
        "personas": int(cot.get("total_personas") or 0),
        "buses": int(cot.get("buses_ocupados") or 0) or None,
        "estado": estado,
        "estado_label": ESTADOS_TURISMO.get(estado, estado.replace("_", " ").capitalize()),
        "total": cot.get("total"),
        "destino_slug": slug,
        "foto": f"/turismo/{slug}.jpg" if slug else None,
        "nombre_destinatario": cot.get("nombre_destinatario"),
        "correo_destino": cot.get("correo_destino"),
        "tipo_compra_nombre": cot.get("tipo_compra_nombre"),
        "destino_duracion": cot.get("destino_duracion"),
        "creado_por_nombre": cot.get("creado_por_nombre"),
    }


def _item_evento(cot: Dict[str, Any]) -> Dict[str, Any]:
    estado = cot.get("estado") or "por_cotizar"
    return {
        "id": cot["id"],
        "clave": f"evento-{cot['id']}",
        "origen": "evento",
        "origen_id": cot["id"],
        "tipo": "evento",
        "consecutivo": cot.get("radicado"),
        "titulo": cot.get("tipo_evento") or "Evento",
        "cliente": cot.get("empresa"),
        "fecha": _iso(cot.get("fecha_solicitud") or cot.get("created_at")),
        "personas": int(cot.get("pax") or 0),
        "buses": None,
        "estado": estado,
        "estado_label": ESTADOS_EVENTO.get(estado, estado.replace("_", " ").capitalize()),
        "total": cot.get("total"),
        "destino_slug": None,
        "foto": None,
        "linea_evento": cot.get("linea"),
        "ciudad": cot.get("ciudad"),
        "lugar": cot.get("lugar"),
        "fecha_tentativa": cot.get("fecha_tentativa"),
        "promotor_nombre": cot.get("promotor_nombre"),
    }


def _coincide(item: Dict[str, Any], q: str) -> bool:
    if not q:
        return True
    ident = item.get("id") if item.get("id") is not None else item.get("origen_id")
    texto = " ".join(
        str(valor or "")
        for valor in (
            item.get("consecutivo"),
            item.get("titulo"),
            item.get("cliente"),
            item.get("destino_slug"),
            item.get("estado_label"),
            ident,
            f"#{ident}" if ident is not None else "",
            f"id #{ident}" if ident is not None else "",
        )
    ).lower()
    return q in texto


def historial(
    db: Session,
    user: User,
    tipo: Optional[str] = None,
    q: Optional[str] = None,
) -> Dict[str, Any]:
    turismo = [_item_turismo(c) for c in turismo_svc.listar(db, user)]
    eventos = [_item_evento(c) for c in eventos_svc.listar(db, user).get("items") or []]
    todos = turismo + eventos
    todos.sort(key=lambda item: item.get("fecha") or "", reverse=True)

    destinos = listar_destinos_publicados(db)
    monto = 0.0
    cotizaciones_mes = 0
    for item in todos:
        if _en_mes_actual(item.get("fecha")):
            cotizaciones_mes += 1
        if item.get("total") is not None:
            monto += float(item["total"] or 0)

    filtro = (tipo or "todas").strip().lower()
    busqueda = (q or "").strip().lower()
    visibles = [
        item for item in todos
        if (filtro in ("", "todas") or item["tipo"] == filtro or (filtro == "eventos" and item["tipo"] == "evento"))
        and _coincide(item, busqueda)
    ]

    return {
        "items": visibles,
        "conteos": {
            "todas": len(todos),
            "turismo": len(turismo),
            "eventos": len(eventos),
        },
        "metricas": {
            "cotizaciones_mes": cotizaciones_mes,
            "planes_turisticos": len(turismo),
            "monto_cotizado": round(monto, 2),
        },
        "destinos_activos": len(destinos),
    }
