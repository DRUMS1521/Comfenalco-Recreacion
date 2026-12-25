"""Usuarios de directorio con cargo y sede, para Gestión de Usuarios.

Los cargos de producción suelen venir con sufijo de ciudad
(`PROMOTOR COMERCIAL - IBAGUE`). Este sembrado es idempotente: crea el
usuario si no existe y no pisa contraseñas ya guardadas.
"""
from __future__ import annotations

import logging

from sqlalchemy.exc import IntegrityError

from app.core.database import SessionLocal
from app.core.security import get_password_hash
from app.models.user import User
from app.services.seed_comercial import _password

logger = logging.getLogger("comfenalco.directorio")

PROMOTORES = [
    ("promotor.ibague.1", "Valentina Rojas", "PROMOTOR COMERCIAL - IBAGUE", "carolina.vargas", True),
    ("promotor.ibague.2", "Julián Castaño", "PROMOTOR COMERCIAL - IBAGUÉ", "carolina.vargas", True),
    ("promotor.ibague.3", "Natalia Quintero", "Promotor Comercial - Ibagué", "andres.morales", True),
    ("promotor.ibague.4", "Felipe Arias", "PROMOTOR COMERCIAL - IBAGUE", "andres.morales", True),
    ("promotor.espinal.1", "Camila Herrera", "PROMOTOR COMERCIAL - ESPINAL", "carolina.vargas", True),
    ("promotor.espinal.2", "Diego Lozano", "PROMOTOR COMERCIAL - ESPINAL", "carolina.vargas", True),
    ("promotor.bogota.1", "Andrea Molina", "PROMOTOR COMERCIAL - BOGOTA", "andres.morales", True),
    ("promotor.bogota.2", "Santiago Peña", "PROMOTOR COMERCIAL - BOGOTÁ", "andres.morales", True),
    ("promotor.melgar.1", "Laura Cárdenas", "PROMOTOR COMERCIAL - MELGAR", "carolina.vargas", True),
    ("promotor.cajamarca.1", "Óscar Ramírez", "PROMOTOR COMERCIAL - CAJAMARCA", "carolina.vargas", True),
    ("promotor.honda.1", "Mariana Suárez", "PROMOTOR COMERCIAL - HONDA", "andres.morales", True),
    ("promotor.chaparral.1", "Héctor Salgado", "PROMOTOR COMERCIAL - CHAPARRAL", "andres.morales", True),
    ("promotor.libano.1", "Paula Méndez", "PROMOTOR COMERCIAL - LIBANO", "carolina.vargas", True),
    ("promotor.guamo.1", "Ricardo Niño", "PROMOTOR COMERCIAL - GUAMO", "carolina.vargas", True),
    ("promotor.flandes.1", "Diana Pineda", "PROMOTOR COMERCIAL - FLANDES", "andres.morales", True),
    ("promotor.mariquita.1", "Camilo Duarte", "PROMOTOR COMERCIAL - MARIQUITA", "andres.morales", True),
    ("promotor.inactivo.1", "Gloria Benítez", "PROMOTOR COMERCIAL - IBAGUE", "carolina.vargas", False),
    ("promotor.inactivo.2", "Iván Cortés", "PROMOTOR COMERCIAL - ESPINAL", "andres.morales", False),
]

INACTIVOS_EXTRA = [
    {
        "username": "recreador.inactivo",
        "email": "recreador.inactivo@comfenalcotolima.com",
        "full_name": "Patricia Gómez",
        "cargo": "Recreador",
        "is_recreador": True,
        "is_promotor": False,
        "is_active": False,
    },
]


def _gestor_id(db, username: str):
    gestor = db.query(User).filter(User.username == username).first()
    return gestor.id if gestor else None


def asegurar_directorio_usuarios() -> None:
    db = SessionLocal()
    try:
        password = _password()
        if not password:
            logger.warning(
                "SEED_PASSWORD_DEFAULT vacía: se omite la creación de usuarios demo del directorio."
            )
        password_hash = get_password_hash(password) if password else None
        creados = 0

        for username, full_name, cargo, gestor_username, activo in PROMOTORES:
            email = f"{username}@comfenalcotolima.com"
            user = db.query(User).filter(User.username == username).first()
            if not user:
                user = db.query(User).filter(User.email == email).first()
            if not user and not password_hash:
                continue
            if not user:
                user = User(
                    username=username,
                    email=email,
                    hashed_password=password_hash,
                    full_name=full_name,
                    empresa="Comfenalco Tolima",
                    cargo=cargo,
                    is_active=activo,
                    is_admin=False,
                    is_recreador=False,
                    is_promotor=True,
                    is_gestor=False,
                    is_jefe_mercadeo=False,
                    is_super_admin=False,
                    gestor_id=_gestor_id(db, gestor_username),
                )
                db.add(user)
                creados += 1
            else:
                user.cargo = cargo
                user.full_name = user.full_name or full_name
                user.is_promotor = True
                user.is_gestor = False
                user.is_recreador = False
                user.is_active = activo
                if not user.gestor_id:
                    user.gestor_id = _gestor_id(db, gestor_username)

        for data in INACTIVOS_EXTRA:
            user = db.query(User).filter(User.username == data["username"]).first()
            if not user:
                user = db.query(User).filter(User.email == data["email"]).first()
            if not user and not password_hash:
                continue
            if not user:
                db.add(User(
                    username=data["username"],
                    email=data["email"],
                    hashed_password=password_hash,
                    full_name=data["full_name"],
                    empresa="Comfenalco Tolima",
                    cargo=data["cargo"],
                    is_active=data["is_active"],
                    is_admin=False,
                    is_recreador=data["is_recreador"],
                    is_promotor=data["is_promotor"],
                    is_super_admin=False,
                ))
                creados += 1
            else:
                user.is_active = data["is_active"]
                user.cargo = data["cargo"]

        db.commit()
        if creados:
            logger.info("Directorio de usuarios: %d cuentas nuevas", creados)
    except IntegrityError:
        db.rollback()
        logger.info("Directorio de usuarios: se omitieron duplicados ya existentes")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
