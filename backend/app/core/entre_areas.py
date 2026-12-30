"""Solicitudes internas entre áreas de Comfenalco.

Por ahora solo el Coordinador de Deportes puede elegir la modalidad
`Entre áreas (Comfenalco)`. El resto de roles conserva el flujo actual.
"""
from __future__ import annotations

from typing import Optional

from app.core.roles import CARGO_COORDINADOR_DEPORTES, es_solicitante_area
from app.models.user import User

AREA_DEPORTES = "Deportes"
NOMBRE_ENTRE_AREAS_DEPORTES = "Comfenalco · Entre áreas (Deportes)"
TIPOS_PUBLICO_ENTRE_AREAS = (
    "Infantil",
    "Juvenil",
    "Adultos",
    "Adulto mayor",
    "Familiar / Mixto",
)


def es_coordinador_deportes(user: Optional[User]) -> bool:
    if not user or not es_solicitante_area(user):
        return False
    return (user.cargo or "").strip() == CARGO_COORDINADOR_DEPORTES


def nombre_visible_entre_areas(area: Optional[str] = None, lugar: Optional[str] = None) -> str:
    etiqueta = f"Comfenalco · Entre áreas ({(area or AREA_DEPORTES).strip() or AREA_DEPORTES})"
    sitio = (lugar or "").strip()
    if sitio:
        return f"{etiqueta} · {sitio}"
    return etiqueta
