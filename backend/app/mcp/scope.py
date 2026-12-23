"""Aislamiento de datos MCP según el rol autenticado."""
from __future__ import annotations

from typing import Optional

from sqlalchemy import or_
from sqlalchemy.orm import Query, Session

from app.mcp.auth import McpAuthContext
from app.models.cotizacion import Cotizacion
from app.models.empresa import Empresa
from app.models.solicitud import Solicitud
from app.models.user import User
from app.services.comercial_service import aplicar_alcance_comercial, ids_promotores_de_gestor


def _sin_filas_solicitud(query: Query) -> Query:
    return query.filter(Solicitud.id == -1)


def aplicar_alcance_solicitudes(
    query: Query,
    db: Session,
    ctx: Optional[McpAuthContext],
) -> Query:
    if ctx is None or ctx.role in ("super_admin", "admin", "jefe_mercadeo"):
        return query
    user = ctx.user
    if user is None:
        return _sin_filas_solicitud(query)
    if ctx.role == "recreador":
        return query.filter(
            or_(
                Solicitud.recreador_id == user.id,
                Solicitud.recreadores.any(User.id == user.id),
            )
        )
    if ctx.role in ("gestor", "promotor"):
        return aplicar_alcance_comercial(query, db, user)
    return _sin_filas_solicitud(query)


def ids_empresas_en_alcance(
    db: Session,
    ctx: Optional[McpAuthContext],
) -> Optional[set]:
    """None = todas las empresas. Un set vacío = ninguna."""
    if ctx is None or ctx.role in ("super_admin", "admin", "jefe_mercadeo"):
        return None
    query = aplicar_alcance_solicitudes(db.query(Solicitud.empresa_id), db, ctx)
    ids = {fila[0] for fila in query.filter(Solicitud.empresa_id.isnot(None)).all()}
    return ids


def aplicar_alcance_empresas(
    query: Query,
    db: Session,
    ctx: Optional[McpAuthContext],
) -> Query:
    ids = ids_empresas_en_alcance(db, ctx)
    if ids is None:
        return query
    if not ids:
        return query.filter(Empresa.id == -1)
    return query.filter(Empresa.id.in_(ids))


def empresa_en_alcance(db: Session, ctx: Optional[McpAuthContext], empresa_id: int) -> bool:
    ids = ids_empresas_en_alcance(db, ctx)
    if ids is None:
        return True
    return empresa_id in ids


def aplicar_alcance_cotizaciones(
    query: Query,
    db: Session,
    ctx: Optional[McpAuthContext],
) -> Query:
    if ctx is None or ctx.role in ("super_admin", "admin", "cotizador"):
        return query
    user = ctx.user
    if user is None:
        return query.filter(Cotizacion.id == -1)
    if ctx.role == "promotor":
        return query.filter(Cotizacion.creado_por_id == user.id)
    if ctx.role == "gestor":
        ids = set(ids_promotores_de_gestor(db, user.id))
        ids.add(user.id)
        if not ids:
            return query.filter(Cotizacion.id == -1)
        return query.filter(Cotizacion.creado_por_id.in_(ids))
    return query.filter(Cotizacion.id == -1)
