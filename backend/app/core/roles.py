"""Identificación de roles comerciales y de Recreación.

Los cargos existentes se conservan. Gestor Comercial históricamente compartía
`is_promotor=True` con Promotor Comercial; ahora se distingue con `is_gestor`
y el cargo, sin romper cotizaciones ni el resto de Recreación.
"""
from typing import Optional

from app.models.user import User

CARGO_JEFE_RECREACION = "Jefe de Recreación"
CARGO_SECRETARIA = "Secretaria de Recreación"
CARGO_RECREADOR = "Recreador"
CARGO_PROMOTOR = "Promotor Comercial"
CARGO_GESTOR = "Gestor Comercial"
CARGO_JEFE_MERCADEO = "Jefe de Mercadeo"
CARGO_COTIZADOR = "Persona de Cotizaciones"

CARGOS_COMERCIALES = {CARGO_JEFE_MERCADEO, CARGO_GESTOR, CARGO_PROMOTOR}


def es_jefe_mercadeo(user: Optional[User]) -> bool:
    if not user:
        return False
    return bool(getattr(user, "is_jefe_mercadeo", False)) or user.cargo == CARGO_JEFE_MERCADEO


def es_gestor_comercial(user: Optional[User]) -> bool:
    if not user:
        return False
    return bool(getattr(user, "is_gestor", False)) or user.cargo == CARGO_GESTOR


def es_promotor_comercial(user: Optional[User]) -> bool:
    if not user:
        return False
    if es_gestor_comercial(user) or es_jefe_mercadeo(user):
        return False
    return bool(user.is_promotor) or user.cargo == CARGO_PROMOTOR


def es_rol_comercial(user: Optional[User]) -> bool:
    return es_jefe_mercadeo(user) or es_gestor_comercial(user) or es_promotor_comercial(user)


def puede_cotizar_usuario(user: Optional[User]) -> bool:
    if not user:
        return False
    return bool(
        user.is_admin
        or user.is_promotor
        or user.is_cotizador
        or es_gestor_comercial(user)
        or es_jefe_mercadeo(user)
    )
