#!/usr/bin/env python3
"""Backup consistente de SQLite con la API backup() (seguro con WAL)."""
from __future__ import annotations

import argparse
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path


def backup_sqlite(origen: Path, destino_dir: Path) -> Path:
    if not origen.is_file():
        raise FileNotFoundError(f"No existe la base SQLite: {origen}")

    destino_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    destino = destino_dir / f"comfenalco_backup_{stamp}.db"
    if destino.exists():
        destino = destino_dir / f"comfenalco_backup_{stamp}_{origen.stat().st_ino}.db"

    src = sqlite3.connect(str(origen))
    try:
        dst = sqlite3.connect(str(destino))
        try:
            src.backup(dst)
        finally:
            dst.close()
    finally:
        src.close()

    if destino.stat().st_size <= 0:
        raise RuntimeError(f"El backup quedó vacío: {destino}")
    return destino


def main() -> int:
    parser = argparse.ArgumentParser(description="Backup consistente de SQLite")
    parser.add_argument("origen", type=Path, help="Ruta del archivo .db")
    parser.add_argument(
        "destino_dir",
        type=Path,
        nargs="?",
        default=None,
        help="Directorio de backups (default: <origen>/../backups)",
    )
    args = parser.parse_args()
    destino_dir = args.destino_dir or (args.origen.resolve().parent / "backups")
    try:
        ruta = backup_sqlite(args.origen, destino_dir)
    except Exception as exc:  # noqa: BLE001
        print(f"ERROR backup SQLite: {exc}", file=sys.stderr)
        return 1
    print(ruta)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
