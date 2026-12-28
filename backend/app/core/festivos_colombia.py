"""Festivos oficiales de Colombia (fijos, Ley Emiliani y Semana Santa).

La misma regla se replica en el frontend para previsualizar el calendario
de solicitudes masivas. No incluye festivos locales ni el de Chiquinquirá.
"""
from __future__ import annotations

from datetime import date, timedelta
from functools import lru_cache
from typing import Dict, List, Tuple


def domingo_pascua(year: int) -> date:
    """Domingo de Pascua (algoritmo gregoriano anónimo / Meeus)."""
    a = year % 19
    b = year // 100
    c = year % 100
    d = b // 4
    e = b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i = c // 4
    k = c % 4
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    month = (h + l - 7 * m + 114) // 31
    day = ((h + l - 7 * m + 114) % 31) + 1
    return date(year, month, day)


def siguiente_lunes(fecha: date) -> date:
    """Ley Emiliani: si no cae lunes, se traslada al lunes siguiente."""
    if fecha.weekday() == 0:
        return fecha
    return fecha + timedelta(days=(7 - fecha.weekday()) % 7)


def _agregar(destino: Dict[date, str], fecha: date, nombre: str) -> None:
    destino[fecha] = nombre


@lru_cache(maxsize=64)
def festivos_colombia(year: int) -> Tuple[Tuple[str, str], ...]:
    """Devuelve tuplas (YYYY-MM-DD, nombre) ordenadas para un año."""
    if year < 1583 or year > 4099:
        raise ValueError("El año debe estar entre 1583 y 4099")

    pascua = domingo_pascua(year)
    items: Dict[date, str] = {}

    _agregar(items, date(year, 1, 1), "Año Nuevo")
    _agregar(items, siguiente_lunes(date(year, 1, 6)), "Día de los Reyes Magos")
    _agregar(items, siguiente_lunes(date(year, 3, 19)), "Día de San José")
    _agregar(items, pascua - timedelta(days=3), "Jueves Santo")
    _agregar(items, pascua - timedelta(days=2), "Viernes Santo")
    _agregar(items, date(year, 5, 1), "Día del Trabajo")
    _agregar(items, siguiente_lunes(pascua + timedelta(days=39)), "Ascensión del Señor")
    _agregar(items, siguiente_lunes(pascua + timedelta(days=60)), "Corpus Christi")
    _agregar(items, siguiente_lunes(pascua + timedelta(days=68)), "Sagrado Corazón de Jesús")
    _agregar(items, siguiente_lunes(date(year, 6, 29)), "San Pedro y San Pablo")
    _agregar(items, date(year, 7, 20), "Día de la Independencia")
    _agregar(items, date(year, 8, 7), "Batalla de Boyacá")
    _agregar(items, siguiente_lunes(date(year, 8, 15)), "Asunción de la Virgen")
    _agregar(items, siguiente_lunes(date(year, 10, 12)), "Día de la Raza")
    _agregar(items, siguiente_lunes(date(year, 11, 1)), "Día de Todos los Santos")
    _agregar(items, siguiente_lunes(date(year, 11, 11)), "Independencia de Cartagena")
    _agregar(items, date(year, 12, 8), "Inmaculada Concepción")
    _agregar(items, date(year, 12, 25), "Navidad")

    return tuple((fecha.isoformat(), nombre) for fecha, nombre in sorted(items.items()))


def mapa_festivos(year: int) -> Dict[str, str]:
    return {fecha: nombre for fecha, nombre in festivos_colombia(year)}


def es_festivo_colombia(fecha: date | str) -> bool:
    if isinstance(fecha, str):
        fecha = date.fromisoformat(fecha[:10])
    return fecha.isoformat() in mapa_festivos(fecha.year)


def nombre_festivo(fecha: date | str) -> str | None:
    if isinstance(fecha, str):
        fecha = date.fromisoformat(fecha[:10])
    return mapa_festivos(fecha.year).get(fecha.isoformat())


def festivos_en_rango(desde: date | str, hasta: date | str) -> List[Dict[str, str]]:
    if isinstance(desde, str):
        desde = date.fromisoformat(desde[:10])
    if isinstance(hasta, str):
        hasta = date.fromisoformat(hasta[:10])
    if hasta < desde:
        desde, hasta = hasta, desde
    out: List[Dict[str, str]] = []
    for year in range(desde.year, hasta.year + 1):
        for fecha, nombre in festivos_colombia(year):
            actual = date.fromisoformat(fecha)
            if desde <= actual <= hasta:
                out.append({"fecha": fecha, "nombre": nombre})
    return out
