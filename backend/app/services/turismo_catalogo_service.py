"""Catálogo de planes turísticos publicados.

La UI y el PDF consumen siempre el mismo contrato (`destino_a_dict`). La fuente
de tarifas se resuelve detrás de un proveedor: hoy es la base local sembrada
con tarifas provisionales de referencia web; mañana se puede enchufar la base
oficial de Turismo cambiando `TURISMO_CATALOGO_FUENTE` sin tocar pantallas ni
el generador de PDF.
"""
from __future__ import annotations

import json
import os
from typing import Any, Dict, List, Optional, Protocol

from sqlalchemy.orm import Session

from app.models.cotizacion_turismo import DestinoTuristico

AVISO_TARIFAS_PROVISIONALES = (
    "Tarifas provisionales de referencia web. No sustituyen la base oficial de Turismo."
)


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


def destino_a_dict(destino: DestinoTuristico) -> Dict[str, Any]:
    return {
        "id": destino.id,
        "slug": destino.slug,
        "nombre": destino.nombre,
        "alias": _json_list(destino.alias),
        "tipo": destino.tipo,
        "duracion": destino.duracion,
        "ciudad_salida": destino.ciudad_salida,
        "descripcion": destino.descripcion,
        "itinerario": _json_list(destino.itinerario),
        "incluye": destino.incluye,
        "tarifas": {
            "A": float(destino.tarifa_a or 0),
            "B": float(destino.tarifa_b or 0),
            "C": float(destino.tarifa_c or 0),
            "E": float(destino.tarifa_e or 0),
            "seguro_nino": float(destino.tarifa_seguro_nino or 0),
        },
        "tarifas_provisionales": bool(destino.tarifas_provisionales),
        "fuente_tarifas": destino.fuente_tarifas or "web_referencia",
        "aviso_tarifas": AVISO_TARIFAS_PROVISIONALES if destino.tarifas_provisionales else None,
        "publicado": bool(destino.publicado),
        "imagen": f"/turismo/{destino.slug}.jpg",
    }


class CatalogoTurismoProvider(Protocol):
    def listar_publicados(self, db: Session) -> List[Dict[str, Any]]:
        ...

    def obtener(self, db: Session, destino_id: int) -> Optional[Dict[str, Any]]:
        ...


class CatalogoLocalProvider:
    """Lee destinos publicados de la BD local (seed tures 2026 + tarifas web)."""

    def listar_publicados(self, db: Session) -> List[Dict[str, Any]]:
        from app.services.seed_destinos_turisticos import asegurar_destinos_turisticos

        asegurar_destinos_turisticos(db)
        filas = (
            db.query(DestinoTuristico)
            .filter(DestinoTuristico.publicado == True, DestinoTuristico.activo == True)  # noqa: E712
            .order_by(DestinoTuristico.tipo, DestinoTuristico.nombre)
            .all()
        )
        return [destino_a_dict(d) for d in filas]

    def obtener(self, db: Session, destino_id: int) -> Optional[Dict[str, Any]]:
        from app.services.seed_destinos_turisticos import asegurar_destinos_turisticos

        asegurar_destinos_turisticos(db)
        destino = db.query(DestinoTuristico).filter(DestinoTuristico.id == destino_id).first()
        if not destino or not destino.publicado or not destino.activo:
            return None
        return destino_a_dict(destino)


class CatalogoOficialTurismoProvider:
    """Punto de extensión para la base oficial de Turismo.

    Mientras esa fuente no esté conectada, delega en el catálogo local para no
    romper cotizaciones. Cuando exista el conector, este proveedor devolverá
    las tarifas oficiales con el mismo contrato `destino_a_dict`.
    """

    def __init__(self) -> None:
        self._local = CatalogoLocalProvider()

    def listar_publicados(self, db: Session) -> List[Dict[str, Any]]:
        return self._local.listar_publicados(db)

    def obtener(self, db: Session, destino_id: int) -> Optional[Dict[str, Any]]:
        return self._local.obtener(db, destino_id)


def get_catalogo_provider() -> CatalogoTurismoProvider:
    fuente = (os.environ.get("TURISMO_CATALOGO_FUENTE") or "local").strip().lower()
    if fuente in {"oficial", "turismo_oficial"}:
        return CatalogoOficialTurismoProvider()
    return CatalogoLocalProvider()


def listar_destinos_publicados(db: Session) -> List[Dict[str, Any]]:
    return get_catalogo_provider().listar_publicados(db)


def obtener_destino_publicado(db: Session, destino_id: int) -> Optional[Dict[str, Any]]:
    return get_catalogo_provider().obtener(db, destino_id)
