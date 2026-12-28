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


def etiqueta_rol_usuario(user: Optional[User]) -> Optional[str]:
    """Cargo visible para bitácoras. Prioriza `cargo` y cae al flag de rol."""
    if not user:
        return None
    cargo = (user.cargo or "").strip()
    if cargo:
        return cargo
    if user.is_super_admin:
        return "Super Admin"
    if user.is_admin:
        return CARGO_JEFE_RECREACION
    if es_jefe_mercadeo(user):
        return CARGO_JEFE_MERCADEO
    if es_gestor_comercial(user):
        return CARGO_GESTOR
    if bool(getattr(user, "is_cotizador", False)):
        return CARGO_COTIZADOR
    if es_promotor_comercial(user):
        return CARGO_PROMOTOR
    if user.is_recreador:
        return CARGO_RECREADOR
    return "Usuario"


def puede_ver_historial_solicitudes(user: Optional[User]) -> bool:
    """Historial de auditoría: Super Admin, Jefe y Secretaria de Recreación.

    En este sistema esos tres cargos operan con `is_admin=True`. El resto de
    roles (recreador, promotor, gestor, jefe de mercadeo, cotizaciones) queda
    fuera.
    """
    if not user:
        return False
    return bool(user.is_admin or user.is_super_admin)


def puede_gestionar_enlaces_publicos(user: Optional[User]) -> bool:
    """Enlaces temporales: Secretaria, Jefe de Recreación y Super Admin."""
    return puede_ver_historial_solicitudes(user)


def es_secretaria_recreacion(user: Optional[User]) -> bool:
    """Solo el cargo exacto Secretaria de Recreación (alias con tilde incluido)."""
    if not user:
        return False
    cargo = (user.cargo or "").strip()
    return cargo in {CARGO_SECRETARIA, "Secretaría de Recreación"}


def es_recreador(user: Optional[User]) -> bool:
    if not user:
        return False
    if user.is_admin or user.is_super_admin:
        return False
    return bool(user.is_recreador) or user.cargo == CARGO_RECREADOR


def puede_ver_empresas_sensibles(user: Optional[User]) -> bool:
    """Panel 360° de empresas: Recreación, Jefe de Mercadeo y Gestor Comercial.

    El Gestor consulta el catálogo y el detalle de las empresas con las que
    trabaja su equipo. El Promotor y Cotizaciones siguen en el catálogo mínimo.
    """
    if not user:
        return False
    return bool(
        user.is_admin
        or user.is_super_admin
        or es_jefe_mercadeo(user)
        or es_gestor_comercial(user)
    )


def puede_gestionar_empresas(user: Optional[User]) -> bool:
    """Alta y edición de empresas y sucursales. Eliminar sigue siendo de Recreación."""
    if not user:
        return False
    return bool(user.is_admin or es_jefe_mercadeo(user) or es_gestor_comercial(user))


def puede_ver_catalogo_empresas(user: Optional[User]) -> bool:
    """Selector mínimo (id, nombre) para roles comerciales y cotizaciones.

    El recreador no accede a ningún endpoint de /empresas.
    """
    if not user or es_recreador(user):
        return False
    if puede_ver_empresas_sensibles(user):
        return True
    return bool(
        user.is_promotor
        or user.is_cotizador
        or es_gestor_comercial(user)
        or es_promotor_comercial(user)
        or es_rol_comercial(user)
    )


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
