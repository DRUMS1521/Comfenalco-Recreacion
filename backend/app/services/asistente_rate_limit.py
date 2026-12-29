"""Rate-limit ligero en memoria para POST /asistente/consultar.

El contador es por `user.id`. Tras 30 consultas en una ventana de 60 segundos
se responde 429. `reset_rate_limit()` deja el almacén vacío para las pruebas.
Se puede desactivar con ASISTENTE_RATE_LIMIT=0.
"""
from __future__ import annotations

import os
import threading
import time
from collections import defaultdict
from typing import Dict, List, Optional, Tuple

MAX_CONSULTAS = 30
VENTANA_SEGUNDOS = 60

_lock = threading.Lock()
_consultas: Dict[int, List[float]] = defaultdict(list)


def _habilitado() -> bool:
    valor = (os.environ.get("ASISTENTE_RATE_LIMIT") or "1").strip().lower()
    return valor not in {"0", "false", "off", "no"}


def _vigentes(marcas: List[float], ahora: float) -> List[float]:
    limite = ahora - VENTANA_SEGUNDOS
    return [t for t in marcas if t > limite]


def retry_after_segundos(user_id: int, ahora: Optional[float] = None) -> int:
    ahora = time.time() if ahora is None else ahora
    with _lock:
        marcas = _vigentes(_consultas.get(user_id, []), ahora)
        if len(marcas) < MAX_CONSULTAS:
            return 0
        restante = int(VENTANA_SEGUNDOS - (ahora - marcas[0]))
        return max(1, restante)


def registrar_consulta(user_id: int, ahora: Optional[float] = None) -> Tuple[bool, int]:
    """Registra la consulta. Devuelve (permitida, retry_after)."""
    if not _habilitado():
        return True, 0
    ahora = time.time() if ahora is None else ahora
    with _lock:
        marcas = _vigentes(_consultas.get(user_id, []), ahora)
        if len(marcas) >= MAX_CONSULTAS:
            restante = int(VENTANA_SEGUNDOS - (ahora - marcas[0]))
            _consultas[user_id] = marcas
            return False, max(1, restante)
        marcas.append(ahora)
        _consultas[user_id] = marcas
        return True, 0


def reset_rate_limit() -> None:
    """Vacía el almacén. Usar en tests para no contaminar otros casos."""
    with _lock:
        _consultas.clear()
