"""Catálogo de roles MCP, herramientas permitidas y alcance de datos."""
from __future__ import annotations

from typing import Any, Dict, List, Optional, Set

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.roles import (
    es_gestor_comercial,
    es_jefe_mercadeo,
    es_promotor_comercial,
)
from app.models.mcp_token import McpRoleConfig
from app.models.user import User

ROLES_MCP = (
    "super_admin",
    "admin",
    "recreador",
    "promotor",
    "gestor",
    "jefe_mercadeo",
    "cotizador",
)

ETIQUETAS_ROL = {
    "super_admin": "Super Admin",
    "admin": "Secretaría / Coordinación Recreación",
    "recreador": "Recreador",
    "promotor": "Promotor Comercial",
    "gestor": "Gestor Comercial",
    "jefe_mercadeo": "Jefe de Mercadeo",
    "cotizador": "Persona de Cotizaciones",
}

DESCRIPCIONES_ROL = {
    "super_admin": "Acceso completo al sistema: usuarios, backups, auditoría y todas las operaciones.",
    "admin": "Gestión operativa de Recreación: solicitudes, empresas, reprogramaciones y estadísticas del área.",
    "recreador": "Solo sus actividades asignadas, su agenda y sus estadísticas.",
    "promotor": "Solo sus propias solicitudes, las empresas donde participa y sus estadísticas.",
    "gestor": "Solicitudes, empresas y estadísticas de su equipo comercial.",
    "jefe_mercadeo": "Consulta de solicitudes, empresas, reprogramaciones y estadísticas comerciales.",
    "cotizador": "Consulta de cotizaciones y del catálogo de proveedores.",
}

ALCANCE_ROL = {
    "super_admin": "Todo el sistema",
    "admin": "Área de Recreación",
    "recreador": "Solo lo asignado a ti",
    "promotor": "Solo tus solicitudes",
    "gestor": "Tu equipo comercial",
    "jefe_mercadeo": "Vista comercial completa",
    "cotizador": "Cotizaciones y catálogo",
}

HERRAMIENTAS_V1 = (
    "system_health",
    "list_users",
    "list_solicitudes",
    "list_reprogramaciones",
    "list_empresas",
    "get_empresa_detail",
    "get_estadisticas",
    "list_mcp_audit_logs",
    "create_user",
    "set_user_active",
    "update_user_roles",
    "create_empresa",
    "create_sucursal",
    "create_db_backup",
)

HERRAMIENTAS_EXTRA = (
    "list_cotizaciones",
    "list_proveedores",
)

HERRAMIENTAS_POR_ROL: Dict[str, tuple] = {
    "super_admin": HERRAMIENTAS_V1 + HERRAMIENTAS_EXTRA,
    "admin": (
        "list_solicitudes",
        "list_reprogramaciones",
        "list_empresas",
        "get_empresa_detail",
        "get_estadisticas",
        "create_empresa",
        "create_sucursal",
        "list_cotizaciones",
    ),
    "gestor": (
        "list_solicitudes",
        "list_reprogramaciones",
        "list_empresas",
        "get_empresa_detail",
        "get_estadisticas",
        "list_cotizaciones",
    ),
    "promotor": (
        "list_solicitudes",
        "list_empresas",
        "get_empresa_detail",
        "get_estadisticas",
        "list_cotizaciones",
    ),
    "recreador": (
        "list_solicitudes",
        "get_estadisticas",
    ),
    "jefe_mercadeo": (
        "list_solicitudes",
        "list_reprogramaciones",
        "list_empresas",
        "get_empresa_detail",
        "get_estadisticas",
    ),
    "cotizador": (
        "list_cotizaciones",
        "list_proveedores",
    ),
}

DESCRIPCIONES_HERRAMIENTA = {
    "system_health": "Estado de la base de datos, usuarios, empresas y solicitudes por estado.",
    "list_users": "Lista o busca usuarios del sistema. Nunca muestra contraseñas.",
    "list_solicitudes": "Consulta solicitudes o actividades según el alcance de tu rol.",
    "list_reprogramaciones": "Consulta reprogramaciones pendientes o el historial, según tu alcance.",
    "list_empresas": "Busca empresas por nombre, NIT o municipio, dentro de tu alcance.",
    "get_empresa_detail": "Detalle de una empresa: sede, sucursales y resumen de actividades.",
    "get_estadisticas": "Totales por estado, tasa de cumplimiento y desglose por tipo de servicio.",
    "list_mcp_audit_logs": "Consulta la bitácora de llamadas MCP.",
    "create_user": "Crea un usuario con roles explícitos.",
    "set_user_active": "Activa o desactiva un usuario.",
    "update_user_roles": "Actualiza roles, cargo o gestor de un usuario.",
    "create_empresa": "Crea una empresa con NIT, dirección y contacto.",
    "create_sucursal": "Agrega una sucursal a una empresa existente.",
    "create_db_backup": "Genera un backup de la base SQLite.",
    "list_cotizaciones": "Consulta cotizaciones según el alcance de tu rol.",
    "list_proveedores": "Consulta el catálogo de proveedores de cotizaciones.",
}


def rol_mcp_de_usuario(user: Optional[User]) -> Optional[str]:
    if not user:
        return None
    if user.is_super_admin:
        return "super_admin"
    if user.is_admin:
        return "admin"
    if es_jefe_mercadeo(user):
        return "jefe_mercadeo"
    if es_gestor_comercial(user):
        return "gestor"
    if es_promotor_comercial(user):
        return "promotor"
    if user.is_recreador:
        return "recreador"
    if user.is_cotizador:
        return "cotizador"
    return None


def herramientas_de_rol(role: Optional[str]) -> List[str]:
    if not role:
        return []
    return list(HERRAMIENTAS_POR_ROL.get(role, ()))


def herramienta_permitida(role: Optional[str], nombre: str) -> bool:
    return nombre in set(herramientas_de_rol(role))


def catalogo_herramientas(role: Optional[str]) -> List[Dict[str, str]]:
    return [
        {
            "name": nombre,
            "description": DESCRIPCIONES_HERRAMIENTA.get(nombre, nombre),
        }
        for nombre in herramientas_de_rol(role)
    ]


def rol_habilitado_por_defecto(role: str) -> bool:
    return role == "super_admin"


def asegurar_configs_roles(db: Session) -> None:
    existentes = {fila.role for fila in db.query(McpRoleConfig).all()}
    creado = False
    for role in ROLES_MCP:
        if role in existentes:
            continue
        db.add(McpRoleConfig(
            role=role,
            enabled=rol_habilitado_por_defecto(role),
            description=DESCRIPCIONES_ROL[role],
        ))
        creado = True
    if creado:
        try:
            db.commit()
        except IntegrityError:
            db.rollback()


def config_de_rol(db: Session, role: str) -> Optional[McpRoleConfig]:
    return db.query(McpRoleConfig).filter(McpRoleConfig.role == role).first()


def rol_mcp_habilitado(db: Session, role: str) -> bool:
    cfg = config_de_rol(db, role)
    if cfg is None:
        return rol_habilitado_por_defecto(role)
    return bool(cfg.enabled)


def resumen_roles(db: Session) -> List[Dict[str, Any]]:
    asegurar_configs_roles(db)
    configs = {c.role: c for c in db.query(McpRoleConfig).all()}
    items = []
    for role in ROLES_MCP:
        cfg = configs.get(role)
        items.append({
            "role": role,
            "label": ETIQUETAS_ROL[role],
            "description": (cfg.description if cfg and cfg.description else DESCRIPCIONES_ROL[role]),
            "alcance": ALCANCE_ROL[role],
            "enabled": bool(cfg.enabled) if cfg else rol_habilitado_por_defecto(role),
            "herramientas": len(herramientas_de_rol(role)),
            "updated_at": cfg.updated_at.isoformat() if cfg and cfg.updated_at else None,
        })
    return items


def nombres_herramientas_set(role: Optional[str]) -> Set[str]:
    return set(herramientas_de_rol(role))
