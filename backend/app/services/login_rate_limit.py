"""Protección anti fuerza bruta en memoria para POST /auth/login.

El contador es por (username normalizado, IP del cliente). Tras 5 fallos en
una ventana de 5 minutos se responde 429. Un login correcto limpia el
contador. `reset_rate_limit()` deja el almacén vacío para las pruebas.
"""
from __future__ import annotations

import threading
import time
from collections import defaultdict
from typing import Dict, List, Optional, Tuple

from fastapi import Request

MAX_INTENTOS = 5
VENTANA_SEGUNDOS = 5 * 60

_lock = threading.Lock()
_intentos: Dict[Tuple[str, str], List[float]] = defaultdict(list)


def normalizar_username(username: Optional[str]) -> str:
    return (username or "").strip().lower()


def ip_cliente(request: Optional[Request]) -> str:
    """IP del cliente. Toma el primer hop de X-Forwarded-For si es usable."""
    if request is None:
        return "unknown"
    forwarded = (request.headers.get("x-forwarded-for") or "").strip()
    if forwarded:
        primero = forwarded.split(",")[0].strip()
        if primero and primero.lower() not in {"unknown", "null"}:
            return primero
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def _clave(username: str, ip: str) -> Tuple[str, str]:
    return (normalizar_username(username), (ip or "unknown").strip() or "unknown")


def _vigentes(marcas: List[float], ahora: float) -> List[float]:
    limite = ahora - VENTANA_SEGUNDOS
    return [t for t in marcas if t > limite]


def retry_after_segundos(username: str, ip: str, ahora: Optional[float] = None) -> int:
    ahora = time.time() if ahora is None else ahora
    with _lock:
        marcas = _vigentes(_intentos.get(_clave(username, ip), []), ahora)
        if len(marcas) < MAX_INTENTOS:
            return 0
        restante = int(VENTANA_SEGUNDOS - (ahora - marcas[0]))
        return max(1, restante)


def esta_bloqueado(username: str, ip: str) -> Tuple[bool, int]:
    espera = retry_after_segundos(username, ip)
    return espera > 0, espera


def registrar_fallo(username: str, ip: str, ahora: Optional[float] = None) -> None:
    ahora = time.time() if ahora is None else ahora
    clave = _clave(username, ip)
    with _lock:
        marcas = _vigentes(_intentos.get(clave, []), ahora)
        marcas.append(ahora)
        _intentos[clave] = marcas


def limpiar(username: str, ip: str) -> None:
    with _lock:
        _intentos.pop(_clave(username, ip), None)


def reset_rate_limit() -> None:
    """Vacía el almacén. Usar en tests para no contaminar otros casos."""
    with _lock:
        _intentos.clear()
