"""Rate limiting en memoria para endpoints públicos de enlaces temporales.

Se limita por IP y por token. `reset_rate_limit()` vacía el almacén en tests.
"""
from __future__ import annotations

import threading
import time
from collections import defaultdict
from typing import Dict, List, Optional, Tuple

MAX_CONSULTAS_IP = 60
MAX_CONSULTAS_TOKEN = 40
MAX_ENVIOS_IP = 12
MAX_ENVIOS_TOKEN = 20
VENTANA_SEGUNDOS = 10 * 60

_lock = threading.Lock()
_marcas: Dict[Tuple[str, str], List[float]] = defaultdict(list)


def _vigentes(marcas: List[float], ahora: float) -> List[float]:
    limite = ahora - VENTANA_SEGUNDOS
    return [t for t in marcas if t > limite]


def _clave(ambito: str, valor: str) -> Tuple[str, str]:
    return (ambito, (valor or "unknown").strip() or "unknown")


def _excede(ambito: str, valor: str, maximo: int, ahora: float) -> Tuple[bool, int]:
    clave = _clave(ambito, valor)
    marcas = _vigentes(_marcas.get(clave, []), ahora)
    _marcas[clave] = marcas
    if len(marcas) < maximo:
        return False, 0
    restante = int(VENTANA_SEGUNDOS - (ahora - marcas[0]))
    return True, max(1, restante)


def registrar(ambito: str, valor: str, ahora: Optional[float] = None) -> None:
    ahora = time.time() if ahora is None else ahora
    clave = _clave(ambito, valor)
    with _lock:
        marcas = _vigentes(_marcas.get(clave, []), ahora)
        marcas.append(ahora)
        _marcas[clave] = marcas


def comprobar_consulta(ip: str, token: str, ahora: Optional[float] = None) -> Tuple[bool, int]:
    ahora = time.time() if ahora is None else ahora
    with _lock:
        bloqueado_ip, espera_ip = _excede("consulta-ip", ip, MAX_CONSULTAS_IP, ahora)
        bloqueado_token, espera_token = _excede("consulta-token", token, MAX_CONSULTAS_TOKEN, ahora)
    if bloqueado_ip or bloqueado_token:
        return True, max(espera_ip, espera_token)
    registrar("consulta-ip", ip, ahora)
    registrar("consulta-token", token, ahora)
    return False, 0


def comprobar_envio(ip: str, token: str, ahora: Optional[float] = None) -> Tuple[bool, int]:
    ahora = time.time() if ahora is None else ahora
    with _lock:
        bloqueado_ip, espera_ip = _excede("envio-ip", ip, MAX_ENVIOS_IP, ahora)
        bloqueado_token, espera_token = _excede("envio-token", token, MAX_ENVIOS_TOKEN, ahora)
    if bloqueado_ip or bloqueado_token:
        return True, max(espera_ip, espera_token)
    registrar("envio-ip", ip, ahora)
    registrar("envio-token", token, ahora)
    return False, 0


def reset_rate_limit() -> None:
    with _lock:
        _marcas.clear()
