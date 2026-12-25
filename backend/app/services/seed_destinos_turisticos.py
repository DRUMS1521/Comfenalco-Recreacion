"""Siembra idempotente del catálogo de planes turísticos publicados.

Toma el roster de tures 2026 para confirmar qué planes están publicados y
completa descripción, itinerario y tarifas provisionales desde
`data/destinos_turisticos.json`. No pisa tarifas si el destino ya existe, para
poder conectar después la base oficial sin perder ajustes locales.
"""
from __future__ import annotations

import json
import logging
import os
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.cotizacion_turismo import DestinoTuristico

logger = logging.getLogger("comfenalco.destinos_turisticos")

_DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "data")


def _cargar_json(nombre: str) -> Any:
    ruta = os.path.join(_DATA_DIR, nombre)
    with open(ruta, encoding="utf-8") as fh:
        return json.load(fh)


def _catalogo_base() -> List[Dict[str, Any]]:
    return list(_cargar_json("destinos_turisticos.json"))


def _actividades_tures() -> List[str]:
    try:
        records = _cargar_json("tures_2026.json")
    except OSError:
        return []
    return [str(r.get("actividad") or "") for r in records]


def _publicado_en_roster(destino: Dict[str, Any], actividades: List[str]) -> bool:
    if destino.get("slug") == "pasadia-bogota":
        return True
    alias = [destino.get("nombre") or ""] + list(destino.get("alias") or [])
    textos = [a.upper() for a in actividades]
    for clave in alias:
        token = (clave or "").upper().strip()
        if not token:
            continue
        if any(token in act or act in token for act in textos):
            return True
    # Si el roster no está disponible, se publica el catálogo curado.
    return not actividades


def asegurar_destinos_turisticos(db: Session | None = None) -> int:
    propio = db is None
    sesion = db or SessionLocal()
    creados = 0
    try:
        actividades = _actividades_tures()
        existentes = {d.slug: d for d in sesion.query(DestinoTuristico).all()}
        for item in _catalogo_base():
            slug = item["slug"]
            publicado = bool(item.get("publicado", True)) and _publicado_en_roster(item, actividades)
            actual = existentes.get(slug)
            if actual:
                # Completa textos vacíos; no pisa tarifas ya guardadas.
                if not actual.descripcion:
                    actual.descripcion = item.get("descripcion")
                if not actual.itinerario:
                    actual.itinerario = json.dumps(item.get("itinerario") or [], ensure_ascii=False)
                if not actual.incluye:
                    actual.incluye = item.get("incluye")
                actual.publicado = publicado
                actual.activo = True
                continue
            sesion.add(DestinoTuristico(
                slug=slug,
                nombre=item["nombre"],
                alias=json.dumps(item.get("alias") or [], ensure_ascii=False),
                tipo=item.get("tipo") or "Pasadía",
                duracion=item.get("duracion"),
                ciudad_salida=item.get("ciudad_salida"),
                descripcion=item.get("descripcion"),
                itinerario=json.dumps(item.get("itinerario") or [], ensure_ascii=False),
                incluye=item.get("incluye"),
                tarifa_a=float(item.get("tarifa_a") or 0),
                tarifa_b=float(item.get("tarifa_b") or 0),
                tarifa_c=float(item.get("tarifa_c") or 0),
                tarifa_e=float(item.get("tarifa_e") or 0),
                tarifa_seguro_nino=float(item.get("tarifa_seguro_nino") or 3700),
                tarifas_provisionales=True,
                fuente_tarifas="web_referencia",
                publicado=publicado,
                activo=True,
            ))
            creados += 1
        sesion.commit()
        if creados:
            logger.info("Sembrados %s destinos turísticos publicados", creados)
        return creados
    except Exception:
        sesion.rollback()
        raise
    finally:
        if propio:
            sesion.close()
