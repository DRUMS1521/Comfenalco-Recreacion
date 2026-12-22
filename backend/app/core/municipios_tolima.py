"""Catálogo oficial (DANE) de los 47 municipios del departamento del Tolima.

Incluye Ibagué, capital del departamento. Los nombres llevan las tildes
oficiales y se usan tanto en la validación del backend como en el selector
del frontend (expuesto en GET /empresas/municipios).
"""
from __future__ import annotations

import unicodedata
from typing import Optional

# Orden alfabético, con Ibagué primero por ser la capital.
MUNICIPIOS_TOLIMA: tuple[str, ...] = (
    "Ibagué",
    "Alpujarra",
    "Alvarado",
    "Ambalema",
    "Anzoátegui",
    "Armero Guayabal",
    "Ataco",
    "Cajamarca",
    "Carmen de Apicalá",
    "Casabianca",
    "Chaparral",
    "Coello",
    "Coyaima",
    "Cunday",
    "Dolores",
    "Espinal",
    "Falan",
    "Flandes",
    "Fresno",
    "Guamo",
    "Herveo",
    "Honda",
    "Icononzo",
    "Lérida",
    "Líbano",
    "Mariquita",
    "Melgar",
    "Murillo",
    "Natagaima",
    "Ortega",
    "Palocabildo",
    "Piedras",
    "Planadas",
    "Prado",
    "Purificación",
    "Rioblanco",
    "Roncesvalles",
    "Rovira",
    "Saldaña",
    "San Antonio",
    "San Luis",
    "Santa Isabel",
    "Suárez",
    "Valle de San Juan",
    "Venadillo",
    "Villahermosa",
    "Villarrica",
)

assert len(MUNICIPIOS_TOLIMA) == 47, "El catálogo del Tolima debe tener 47 municipios"
assert len(set(MUNICIPIOS_TOLIMA)) == 47, "El catálogo del Tolima no puede tener duplicados"
assert "Ibagué" in MUNICIPIOS_TOLIMA


def _normalizar(valor: str) -> str:
    texto = unicodedata.normalize("NFD", (valor or "").strip().lower())
    return "".join(ch for ch in texto if unicodedata.category(ch) != "Mn")


_POR_CLAVE = {_normalizar(nombre): nombre for nombre in MUNICIPIOS_TOLIMA}


def municipio_oficial(valor: Optional[str]) -> Optional[str]:
    """Devuelve el nombre oficial si `valor` coincide (sin importar tildes/mayúsculas)."""
    if valor is None:
        return None
    clave = _normalizar(str(valor))
    if not clave:
        return None
    return _POR_CLAVE.get(clave)


def es_municipio_tolima(valor: Optional[str]) -> bool:
    return municipio_oficial(valor) is not None
