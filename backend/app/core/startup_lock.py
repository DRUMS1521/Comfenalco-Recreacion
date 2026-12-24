"""Lock exclusivo entre procesos para el arranque (migraciones y seeds).

Con `uvicorn --workers N` cada worker ejecuta el lifespan. Sin un lock, dos
procesos pueden correr `create_all`, las migraciones y los seeds a la vez y
chocar con UNIQUE (catálogo de rubros, usuarios, etc.).
"""
from __future__ import annotations

import logging
import os
import tempfile
from contextlib import contextmanager
from typing import Iterator
from urllib.parse import unquote

logger = logging.getLogger("comfenalco.arranque")

try:
    import fcntl
except ImportError:  # Windows u otros entornos sin fcntl
    fcntl = None  # type: ignore[assignment]


def ruta_lock_arranque(database_url: str) -> str:
    """Archivo de lock junto a la BD SQLite, o `/tmp` en Linux como respaldo."""
    if database_url.startswith("sqlite"):
        path = database_url.split("sqlite:///")[-1]
        path = unquote(path.split("?", 1)[0])
        if path and path != ":memory:":
            directorio = os.path.dirname(os.path.abspath(path)) or "."
            try:
                os.makedirs(directorio, exist_ok=True)
            except OSError:
                directorio = ""
            if directorio and os.path.isdir(directorio):
                return os.path.join(directorio, "comfenalco_startup.lock")
    if os.name == "posix":
        return "/tmp/comfenalco_startup.lock"
    return os.path.join(tempfile.gettempdir(), "comfenalco_startup.lock")


def _bloquear_windows(fh) -> None:
    import msvcrt

    fh.seek(0)
    if fh.read(1) == "":
        fh.write("0")
        fh.flush()
    fh.seek(0)
    msvcrt.locking(fh.fileno(), msvcrt.LK_LOCK, 1)


def _desbloquear_windows(fh) -> None:
    import msvcrt

    fh.seek(0)
    msvcrt.locking(fh.fileno(), msvcrt.LK_UNLCK, 1)


@contextmanager
def lock_arranque(database_url: str) -> Iterator[str]:
    """Adquiere un lock exclusivo; el segundo worker espera a que el primero termine."""
    ruta = ruta_lock_arranque(database_url)
    directorio = os.path.dirname(ruta)
    if directorio:
        os.makedirs(directorio, exist_ok=True)
    fh = open(ruta, "a+")
    adquirido = False
    try:
        logger.info("Esperando lock de arranque: %s", ruta)
        if fcntl is not None:
            fcntl.flock(fh.fileno(), fcntl.LOCK_EX)
        else:
            try:
                _bloquear_windows(fh)
            except Exception as e:  # noqa: BLE001
                logger.warning("Lock de arranque sin fcntl no disponible (%s); se continúa", e)
        adquirido = True
        logger.info("Lock de arranque adquirido")
        yield ruta
    finally:
        if adquirido:
            try:
                if fcntl is not None:
                    fcntl.flock(fh.fileno(), fcntl.LOCK_UN)
                else:
                    try:
                        _desbloquear_windows(fh)
                    except Exception:  # noqa: BLE001
                        pass
            except Exception as e:  # noqa: BLE001
                logger.warning("No se pudo liberar el lock de arranque: %s", e)
        fh.close()
