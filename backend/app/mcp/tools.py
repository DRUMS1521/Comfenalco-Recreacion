"""Herramientas MCP v1: lectura, diagnóstico y gestión administrativa controlada.

Ninguna herramienta acepta SQL arbitrario ni borra filas. Las bajas de usuarios
son siempre soft-disable (`is_active = False`).
"""
from __future__ import annotations

import os
import sqlite3
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, Optional

from sqlalchemy import func, or_, text
from sqlalchemy.engine.url import make_url
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.core.estados import (
    ESTADO_FINALIZADO,
    ESTADO_PENDIENTE,
    ESTADO_POR_CORREGIR,
    ESTADO_PROGRAMADO,
    ESTADO_REPROG_COMERCIAL,
    ESTADO_REPROG_RECREACION,
)
from app.core.roles import CARGO_PROMOTOR, es_gestor_comercial
from app.core.security import get_password_hash
from app.mcp.audit import redactar
from app.mcp.scope import (
    aplicar_alcance_cotizaciones,
    aplicar_alcance_empresas,
    aplicar_alcance_solicitudes,
    empresa_en_alcance,
)
from app.models.cotizacion import Cotizacion, Proveedor
from app.models.empresa import Empresa, EmpresaSucursal
from app.models.mcp_audit import McpAuditLog
from app.models.solicitud import Solicitud, SolicitudReprogramacion
from app.models.user import User
from app.schemas.empresa import EmpresaCreate, SucursalCreate
from app.services.empresa_analitica_service import resumen_empresa
from app.services.empresa_service import empresa_to_response, nit_duplicado
from app.services.horas_utils import calc_hours_recreador
from app.services.solicitud_service import excluir_administrativas

BACKEND_DIR = Path(__file__).resolve().parents[2]
BACKUPS_DIR = BACKEND_DIR / "backups"

ALIAS_ESTADO = {
    "pendiente": ESTADO_PENDIENTE,
    "programada": ESTADO_PROGRAMADO,
    "programado": ESTADO_PROGRAMADO,
    "por_corregir": ESTADO_POR_CORREGIR,
    "por corregir": ESTADO_POR_CORREGIR,
    "finalizada": ESTADO_FINALIZADO,
    "finalizado": ESTADO_FINALIZADO,
}

FILTRO_ROL = {
    "super_admin": User.is_super_admin,
    "admin": User.is_admin,
    "recreador": User.is_recreador,
    "promotor": User.is_promotor,
    "gestor": User.is_gestor,
    "jefe_mercadeo": User.is_jefe_mercadeo,
    "cotizador": User.is_cotizador,
}

class ToolError(ValueError):
    """Error de negocio de una herramienta MCP."""


def _clamp_limit(valor: Any, default: int = 50, maximo: int = 100) -> int:
    try:
        numero = int(valor if valor is not None else default)
    except (TypeError, ValueError) as exc:
        raise ToolError("limit debe ser un entero") from exc
    if numero < 1:
        raise ToolError("limit debe ser mayor o igual a 1")
    return min(numero, maximo)


def _offset(valor: Any) -> int:
    try:
        numero = int(valor if valor is not None else 0)
    except (TypeError, ValueError) as exc:
        raise ToolError("offset debe ser un entero") from exc
    if numero < 0:
        raise ToolError("offset no puede ser negativo")
    return numero


def _bool_opcional(valor: Any) -> Optional[bool]:
    if valor is None or valor == "":
        return None
    if isinstance(valor, bool):
        return valor
    if isinstance(valor, str):
        texto = valor.strip().lower()
        if texto in ("true", "1", "si", "sí"):
            return True
        if texto in ("false", "0", "no"):
            return False
    raise ToolError("El valor booleano no es válido")


def _int_opcional(valor: Any, campo: str) -> Optional[int]:
    if valor is None or valor == "":
        return None
    try:
        return int(valor)
    except (TypeError, ValueError) as exc:
        raise ToolError(f"{campo} debe ser un entero") from exc


def _normalizar_estado(estado: Optional[str]) -> Optional[str]:
    if not estado:
        return None
    clave = str(estado).strip().lower()
    if not clave or clave in ("todas", "todos", "all"):
        return None
    return ALIAS_ESTADO.get(clave, str(estado).strip())


def _user_publico(user: User) -> Dict[str, Any]:
    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "full_name": user.full_name,
        "empresa": user.empresa,
        "cargo": user.cargo,
        "is_active": bool(user.is_active),
        "is_admin": bool(user.is_admin),
        "is_recreador": bool(user.is_recreador),
        "is_promotor": bool(user.is_promotor),
        "is_super_admin": bool(user.is_super_admin),
        "is_cotizador": bool(user.is_cotizador),
        "is_gestor": bool(user.is_gestor),
        "is_jefe_mercadeo": bool(user.is_jefe_mercadeo),
        "is_solicitante_area": bool(getattr(user, "is_solicitante_area", False)),
        "gestor_id": user.gestor_id,
        "created_at": user.created_at.isoformat() if user.created_at else None,
    }


def _sqlite_path() -> Optional[Path]:
    url = make_url(settings.DATABASE_URL)
    if url.get_backend_name() != "sqlite":
        return None
    database = url.database
    if not database or database == ":memory:":
        return None
    path = Path(database)
    if not path.is_absolute():
        path = Path.cwd() / path
    return path


def _conteo_super_admins_activos(db: Session) -> int:
    return (
        db.query(func.count(User.id))
        .filter(User.is_super_admin.is_(True), User.is_active.is_(True))
        .scalar()
        or 0
    )


def _gestor_id_valido(db: Session, cargo: Optional[str], gestor_id: Optional[int]) -> Optional[int]:
    if cargo != CARGO_PROMOTOR:
        return None
    if not gestor_id:
        return None
    gestor = db.query(User).filter(User.id == gestor_id).first()
    if not gestor or not es_gestor_comercial(gestor):
        raise ToolError("El gestor_id debe corresponder a un Gestor Comercial")
    return gestor.id


def system_health(db: Session, **_: Any) -> Dict[str, Any]:
    db_ok = True
    db_error = None
    try:
        db.execute(text("SELECT 1"))
    except Exception as exc:  # noqa: BLE001
        db_ok = False
        db_error = str(exc)

    sqlite_path = _sqlite_path()
    sqlite_size = None
    if sqlite_path and sqlite_path.exists():
        sqlite_size = sqlite_path.stat().st_size

    usuarios_activos = db.query(func.count(User.id)).filter(User.is_active.is_(True)).scalar() or 0
    usuarios_inactivos = db.query(func.count(User.id)).filter(User.is_active.is_(False)).scalar() or 0
    empresas = db.query(func.count(Empresa.id)).scalar() or 0
    sucursales = db.query(func.count(EmpresaSucursal.id)).scalar() or 0

    por_estado = {
        "pendiente": 0,
        "programado": 0,
        "por_corregir": 0,
        "finalizado": 0,
    }
    filas = (
        db.query(Solicitud.estado, func.count(Solicitud.id))
        .group_by(Solicitud.estado)
        .all()
    )
    extras: Dict[str, int] = {}
    for estado, total in filas:
        clave = estado or "sin_estado"
        if clave == ESTADO_PENDIENTE:
            por_estado["pendiente"] = total
        elif clave == ESTADO_PROGRAMADO:
            por_estado["programado"] = total
        elif clave == ESTADO_POR_CORREGIR:
            por_estado["por_corregir"] = total
        elif clave == ESTADO_FINALIZADO:
            por_estado["finalizado"] = total
        else:
            extras[clave] = total

    return {
        "status": "ok" if db_ok else "error",
        "database": {
            "ok": db_ok,
            "dialect": make_url(settings.DATABASE_URL).get_backend_name(),
            "error": db_error,
            "sqlite_path": str(sqlite_path) if sqlite_path else None,
            "sqlite_size_bytes": sqlite_size,
        },
        "usuarios": {
            "activos": usuarios_activos,
            "inactivos": usuarios_inactivos,
            "total": usuarios_activos + usuarios_inactivos,
        },
        "empresas": empresas,
        "sucursales": sucursales,
        "solicitudes_por_estado": por_estado,
        "solicitudes_otros_estados": extras,
    }


def list_users(
    db: Session,
    rol: Optional[str] = None,
    is_active: Any = None,
    q: Optional[str] = None,
    limit: Any = 50,
    offset: Any = 0,
    **_: Any,
) -> Dict[str, Any]:
    query = db.query(User)
    if rol:
        clave = str(rol).strip().lower()
        columna = FILTRO_ROL.get(clave)
        if columna is None:
            raise ToolError(
                "rol debe ser super_admin, admin, recreador, promotor, gestor, "
                "jefe_mercadeo o cotizador"
            )
        query = query.filter(columna.is_(True))
    activo = _bool_opcional(is_active)
    if activo is not None:
        query = query.filter(User.is_active.is_(activo))
    termino = (q or "").strip()
    if termino:
        like = f"%{termino}%"
        query = query.filter(
            or_(
                User.username.ilike(like),
                User.email.ilike(like),
                User.full_name.ilike(like),
                User.cargo.ilike(like),
            )
        )
    total = query.with_entities(func.count(User.id)).scalar() or 0
    usuarios = (
        query.order_by(User.cargo.asc(), User.full_name.asc(), User.id.asc())
        .offset(_offset(offset))
        .limit(_clamp_limit(limit))
        .all()
    )
    items = [_user_publico(u) for u in usuarios]
    for item in items:
        if "hashed_password" in item:
            raise ToolError("Fuga interna: hashed_password no debe serializarse")
    return {"total": total, "items": items}


def list_solicitudes(
    db: Session,
    estado: Optional[str] = None,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    empresa_id: Any = None,
    recreador_id: Any = None,
    promotor_id: Any = None,
    limit: Any = 50,
    offset: Any = 0,
    **kwargs: Any,
) -> Dict[str, Any]:
    query = db.query(Solicitud)
    query = aplicar_alcance_solicitudes(query, db, kwargs.get("_mcp_ctx"))
    estado_norm = _normalizar_estado(estado)
    if estado_norm:
        query = query.filter(Solicitud.estado == estado_norm)
    if fecha_desde:
        query = query.filter(Solicitud.fecha_evento >= str(fecha_desde).strip())
    if fecha_hasta:
        query = query.filter(Solicitud.fecha_evento <= str(fecha_hasta).strip())
    emp_id = _int_opcional(empresa_id, "empresa_id")
    if emp_id is not None:
        query = query.filter(Solicitud.empresa_id == emp_id)
    rec_id = _int_opcional(recreador_id, "recreador_id")
    if rec_id is not None:
        query = query.filter(
            or_(
                Solicitud.recreador_id == rec_id,
                Solicitud.recreadores.any(User.id == rec_id),
            )
        )
    promo_id = _int_opcional(promotor_id, "promotor_id")
    if promo_id is not None:
        query = query.filter(Solicitud.user_id == promo_id)

    total = query.with_entities(func.count(Solicitud.id)).scalar() or 0
    filas = (
        query.order_by(Solicitud.fecha_evento.desc(), Solicitud.id.desc())
        .offset(_offset(offset))
        .limit(_clamp_limit(limit))
        .all()
    )
    items = []
    for sol in filas:
        items.append({
            "id": sol.id,
            "empresa": sol.empresa,
            "empresa_id": sol.empresa_id,
            "sucursal_id": sol.sucursal_id,
            "fecha_evento": sol.fecha_evento,
            "hora_inicio": sol.hora_inicio,
            "hora_fin": sol.hora_fin,
            "hora_inicio_recreador": getattr(sol, "hora_inicio_recreador", None),
            "hora_fin_recreador": getattr(sol, "hora_fin_recreador", None),
            "ciudad": sol.ciudad,
            "tipo_servicio": sol.tipo_servicio,
            "estado": sol.estado,
            "user_id": sol.user_id,
            "recreador_id": sol.recreador_id,
            "recreadores": [
                {"id": r.id, "username": r.username, "full_name": r.full_name}
                for r in (sol.recreadores or [])
            ],
            "cantidad_personas": sol.cantidad_personas,
            "created_at": sol.created_at.isoformat() if sol.created_at else None,
        })
    return {"total": total, "items": items}


def _reprogramacion_dict(item: SolicitudReprogramacion) -> Dict[str, Any]:
    return {
        "id": item.id,
        "version": item.version,
        "fecha_evento_anterior": item.fecha_evento_anterior,
        "hora_inicio_anterior": item.hora_inicio_anterior,
        "hora_fin_anterior": item.hora_fin_anterior,
        "tipo_servicio_anterior": item.tipo_servicio_anterior,
        "fecha_evento_nueva": item.fecha_evento_nueva,
        "hora_inicio_nueva": item.hora_inicio_nueva,
        "hora_fin_nueva": item.hora_fin_nueva,
        "tipo_servicio_nueva": item.tipo_servicio_nueva,
        "estado_anterior": item.estado_anterior,
        "estado_circuito": item.estado_circuito,
        "motivo": item.motivo,
        "motivo_rechazo": item.motivo_rechazo,
        "solicitado_por_id": item.solicitado_por_id,
        "created_at": item.created_at.isoformat() if item.created_at else None,
        "decidido_at": item.decidido_at.isoformat() if item.decidido_at else None,
    }


def list_reprogramaciones(
    db: Session,
    pendientes_only: Any = False,
    limit: Any = 50,
    offset: Any = 0,
    **kwargs: Any,
) -> Dict[str, Any]:
    solo_pendientes = bool(_bool_opcional(pendientes_only) or False)
    query = db.query(Solicitud).options(selectinload(Solicitud.reprogramaciones))
    query = aplicar_alcance_solicitudes(query, db, kwargs.get("_mcp_ctx"))
    if solo_pendientes:
        query = query.filter(
            Solicitud.estado.in_([ESTADO_REPROG_COMERCIAL, ESTADO_REPROG_RECREACION])
        )
    else:
        query = query.filter(
            or_(
                Solicitud.estado.in_([ESTADO_REPROG_COMERCIAL, ESTADO_REPROG_RECREACION]),
                Solicitud.reprogramaciones.any(),
            )
        )
    total = query.with_entities(func.count(Solicitud.id)).scalar() or 0
    filas = (
        query.order_by(Solicitud.fecha_evento.desc(), Solicitud.id.desc())
        .offset(_offset(offset))
        .limit(_clamp_limit(limit))
        .all()
    )
    items = []
    for sol in filas:
        items.append({
            "id": sol.id,
            "empresa": sol.empresa,
            "fecha_evento": sol.fecha_evento,
            "hora_inicio": sol.hora_inicio,
            "hora_fin": sol.hora_fin,
            "tipo_servicio": sol.tipo_servicio,
            "estado": sol.estado,
            "motivo_reprogramacion": sol.motivo_reprogramacion,
            "pendiente": sol.estado in (ESTADO_REPROG_COMERCIAL, ESTADO_REPROG_RECREACION),
            "reprogramaciones": [_reprogramacion_dict(r) for r in (sol.reprogramaciones or [])],
        })
    return {"total": total, "items": items}


def list_empresas(
    db: Session,
    q: Optional[str] = None,
    municipio: Optional[str] = None,
    limit: Any = 50,
    offset: Any = 0,
    **kwargs: Any,
) -> Dict[str, Any]:
    query = db.query(Empresa).options(selectinload(Empresa.sucursales))
    query = aplicar_alcance_empresas(query, db, kwargs.get("_mcp_ctx"))
    termino = (q or "").strip()
    if termino:
        like = f"%{termino}%"
        filtros = [Empresa.nombre.ilike(like), Empresa.nit.ilike(like), Empresa.municipio.ilike(like)]
        query = query.filter(or_(*filtros))
    if municipio:
        query = query.filter(Empresa.municipio.ilike(f"%{str(municipio).strip()}%"))
    total = query.with_entities(func.count(Empresa.id)).scalar() or 0
    filas = (
        query.order_by(Empresa.nombre.asc())
        .offset(_offset(offset))
        .limit(_clamp_limit(limit))
        .all()
    )
    items = []
    for emp in filas:
        sucursales = list(emp.sucursales or [])
        items.append({
            "id": emp.id,
            "nombre": emp.nombre,
            "nit": emp.nit,
            "direccion": emp.direccion,
            "municipio": emp.municipio,
            "persona_contacto": emp.persona_contacto,
            "celular": emp.celular,
            "sucursales_count": len(sucursales),
            "sucursales_activas_count": sum(1 for s in sucursales if s.activa),
        })
    return {"total": total, "items": items}


def get_empresa_detail(db: Session, empresa_id: Any, **kwargs: Any) -> Dict[str, Any]:
    emp_id = _int_opcional(empresa_id, "empresa_id")
    if emp_id is None:
        raise ToolError("empresa_id es obligatorio")
    if not empresa_en_alcance(db, kwargs.get("_mcp_ctx"), emp_id):
        raise ToolError("Empresa no encontrada")
    empresa = (
        db.query(Empresa)
        .options(selectinload(Empresa.sucursales))
        .filter(Empresa.id == emp_id)
        .first()
    )
    if not empresa:
        raise ToolError("Empresa no encontrada")
    detalle = empresa_to_response(empresa).model_dump()
    resumen = resumen_empresa(db, empresa)
    detalle["resumen_actividades"] = resumen
    return detalle


def get_estadisticas(
    db: Session,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    area: Optional[str] = None,
    tipo_servicio: Optional[str] = None,
    incluir_administrativo: Any = False,
    **kwargs: Any,
) -> Dict[str, Any]:
    incluir_admin = bool(_bool_opcional(incluir_administrativo) or False)
    query = db.query(Solicitud).filter(Solicitud.estado != "eliminado")
    query = aplicar_alcance_solicitudes(query, db, kwargs.get("_mcp_ctx"))
    query = excluir_administrativas(query, incluir_admin)
    if fecha_desde:
        query = query.filter(Solicitud.fecha_evento >= str(fecha_desde).strip())
    if fecha_hasta:
        query = query.filter(Solicitud.fecha_evento <= str(fecha_hasta).strip())
    servicio = (tipo_servicio or area or "").strip() or None
    if servicio:
        query = query.filter(Solicitud.tipo_servicio == servicio)

    solicitudes = query.all()
    por_estado = {
        "pendiente": 0,
        "programado": 0,
        "por_corregir": 0,
        "finalizado": 0,
        "cancelado": 0,
        "cancelacion por aprobar": 0,
    }
    extras: Dict[str, int] = {}
    tipo_count: Dict[str, int] = {}
    horas_finalizadas = 0.0
    for sol in solicitudes:
        if sol.estado == ESTADO_PENDIENTE:
            por_estado["pendiente"] += 1
        elif sol.estado == ESTADO_PROGRAMADO:
            por_estado["programado"] += 1
        elif sol.estado == ESTADO_POR_CORREGIR:
            por_estado["por_corregir"] += 1
        elif sol.estado == ESTADO_FINALIZADO:
            por_estado["finalizado"] += 1
            horas_finalizadas += calc_hours_recreador(sol)
        elif sol.estado == "cancelado":
            por_estado["cancelado"] += 1
        elif sol.estado == "cancelacion por aprobar":
            por_estado["cancelacion por aprobar"] += 1
        else:
            extras[sol.estado or "sin_estado"] = extras.get(sol.estado or "sin_estado", 0) + 1
        tipo_count[sol.tipo_servicio] = tipo_count.get(sol.tipo_servicio, 0) + 1

    total = len(solicitudes)
    tasa = round((por_estado["finalizado"] / total) * 100, 1) if total else 0.0
    por_tipo = sorted(
        [{"tipo": k, "count": v} for k, v in tipo_count.items()],
        key=lambda x: x["count"],
        reverse=True,
    )
    return {
        "total": total,
        "por_estado": por_estado,
        "otros_estados": extras,
        "tasa_cumplimiento": tasa,
        "horas_finalizadas": round(horas_finalizadas, 1),
        "por_tipo_servicio": por_tipo,
        "filtros": {
            "fecha_desde": fecha_desde,
            "fecha_hasta": fecha_hasta,
            "area": area,
            "tipo_servicio": servicio,
        },
    }


def list_mcp_audit_logs(
    db: Session,
    limit: Any = 50,
    offset: Any = 0,
    tool_name: Optional[str] = None,
    status: Optional[str] = None,
    **_: Any,
) -> Dict[str, Any]:
    query = db.query(McpAuditLog)
    if tool_name:
        query = query.filter(McpAuditLog.tool_name == str(tool_name).strip())
    if status:
        query = query.filter(McpAuditLog.status == str(status).strip())
    total = query.with_entities(func.count(McpAuditLog.id)).scalar() or 0
    filas = (
        query.order_by(McpAuditLog.id.desc())
        .offset(_offset(offset))
        .limit(_clamp_limit(limit))
        .all()
    )
    items = []
    for fila in filas:
        items.append({
            "id": fila.id,
            "tool_name": fila.tool_name,
            "arguments_json": fila.arguments_json,
            "status": fila.status,
            "result_summary": fila.result_summary,
            "actor_email": fila.actor_email,
            "client_ip": fila.client_ip,
            "token_id": fila.token_id,
            "role": fila.role,
            "user_id": fila.user_id,
            "created_at": fila.created_at.isoformat() if fila.created_at else None,
        })
    return {"total": total, "items": items}


def create_user(
    db: Session,
    username: str,
    email: str,
    password: str,
    full_name: Optional[str] = None,
    cargo: Optional[str] = None,
    is_admin: Any = False,
    is_recreador: Any = False,
    is_promotor: Any = False,
    is_gestor: Any = False,
    is_jefe_mercadeo: Any = False,
    is_cotizador: Any = False,
    is_super_admin: Any = False,
    allow_super_admin: Any = False,
    gestor_id: Any = None,
    empresa: Optional[str] = None,
    **_: Any,
) -> Dict[str, Any]:
    username = (username or "").strip()
    email = (email or "").strip()
    if not username:
        raise ToolError("username es obligatorio")
    if not email or "@" not in email:
        raise ToolError("email es obligatorio y debe ser válido")
    if not password:
        raise ToolError("password es obligatorio")
    if len(password) < 6:
        raise ToolError("La contraseña debe tener mínimo 6 caracteres")
    if db.query(User).filter(User.username == username).first():
        raise ToolError("El usuario ya existe")
    if db.query(User).filter(User.email == email).first():
        raise ToolError("El email ya está registrado")

    quiere_super = bool(_bool_opcional(is_super_admin) or False)
    permitido_super = bool(_bool_opcional(allow_super_admin) or False)
    if quiere_super and not permitido_super:
        raise ToolError(
            "No se puede crear otro is_super_admin por MCP sin allow_super_admin=True"
        )

    cargo_final = (cargo or "").strip() or None
    gestor_final = _gestor_id_valido(db, cargo_final, _int_opcional(gestor_id, "gestor_id"))

    from app.core.roles import CARGOS_SOLICITANTES_AREA
    from app.routes.users import CARGO_ROLES
    roles_cargo = CARGO_ROLES.get(cargo_final or "", {})
    solicitante = bool(
        roles_cargo.get("is_solicitante_area")
        or (cargo_final in CARGOS_SOLICITANTES_AREA)
    )

    user = User(
        username=username,
        email=email,
        hashed_password=get_password_hash(password),
        full_name=(full_name or "").strip() or None,
        empresa=(empresa or "Comfenalco Tolima").strip(),
        cargo=cargo_final,
        gestor_id=gestor_final,
        is_active=True,
        is_admin=bool(_bool_opcional(is_admin) or False) and not solicitante,
        is_recreador=bool(_bool_opcional(is_recreador) or False) and not solicitante,
        is_promotor=bool(_bool_opcional(is_promotor) or False) and not solicitante,
        is_gestor=bool(_bool_opcional(is_gestor) or False) and not solicitante,
        is_jefe_mercadeo=bool(_bool_opcional(is_jefe_mercadeo) or False) and not solicitante,
        is_cotizador=bool(_bool_opcional(is_cotizador) or False) and not solicitante,
        is_solicitante_area=solicitante,
        is_super_admin=quiere_super and not solicitante,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return _user_publico(user)


def set_user_active(db: Session, user_id: Any, is_active: Any, **_: Any) -> Dict[str, Any]:
    uid = _int_opcional(user_id, "user_id")
    if uid is None:
        raise ToolError("user_id es obligatorio")
    activo = _bool_opcional(is_active)
    if activo is None:
        raise ToolError("is_active es obligatorio")
    user = db.query(User).filter(User.id == uid).first()
    if not user:
        raise ToolError("Usuario no encontrado")
    if (
        not activo
        and user.is_super_admin
        and user.is_active
        and _conteo_super_admins_activos(db) <= 1
    ):
        raise ToolError("No se puede desactivar al último Super Admin activo")
    user.is_active = activo
    db.commit()
    db.refresh(user)
    return _user_publico(user)


def update_user_roles(
    db: Session,
    user_id: Any,
    cargo: Optional[str] = None,
    gestor_id: Any = None,
    is_admin: Any = None,
    is_recreador: Any = None,
    is_promotor: Any = None,
    is_gestor: Any = None,
    is_jefe_mercadeo: Any = None,
    is_cotizador: Any = None,
    is_super_admin: Any = None,
    allow_super_admin: Any = False,
    **_: Any,
) -> Dict[str, Any]:
    uid = _int_opcional(user_id, "user_id")
    if uid is None:
        raise ToolError("user_id es obligatorio")
    user = db.query(User).filter(User.id == uid).first()
    if not user:
        raise ToolError("Usuario no encontrado")

    if cargo is not None:
        user.cargo = str(cargo).strip() or None

    flags = {
        "is_admin": is_admin,
        "is_recreador": is_recreador,
        "is_promotor": is_promotor,
        "is_gestor": is_gestor,
        "is_jefe_mercadeo": is_jefe_mercadeo,
        "is_cotizador": is_cotizador,
        "is_super_admin": is_super_admin,
    }
    for campo, valor in flags.items():
        parsed = _bool_opcional(valor) if valor is not None else None
        if parsed is None:
            continue
        if campo == "is_super_admin":
            if parsed and not user.is_super_admin and not bool(_bool_opcional(allow_super_admin) or False):
                raise ToolError(
                    "No se puede otorgar is_super_admin por MCP sin allow_super_admin=True"
                )
            if (
                not parsed
                and user.is_super_admin
                and user.is_active
                and _conteo_super_admins_activos(db) <= 1
            ):
                raise ToolError("No se puede quitar el rol al último Super Admin activo")
        setattr(user, campo, parsed)

    if gestor_id is not None or user.cargo == CARGO_PROMOTOR:
        user.gestor_id = _gestor_id_valido(
            db,
            user.cargo,
            _int_opcional(gestor_id, "gestor_id") if gestor_id is not None else user.gestor_id,
        )
    elif cargo is not None and user.cargo != CARGO_PROMOTOR:
        user.gestor_id = None

    db.commit()
    db.refresh(user)
    return _user_publico(user)


def create_empresa(db: Session, **kwargs: Any) -> Dict[str, Any]:
    try:
        data = EmpresaCreate(**{k: v for k, v in kwargs.items() if k != "sucursales" or v is not None})
    except Exception as exc:
        raise ToolError(str(exc)) from exc
    if nit_duplicado(db, data.nit):
        raise ToolError("Ya existe una empresa con ese NIT")
    empresa = Empresa(
        nombre=data.nombre,
        nit=data.nit,
        direccion=data.direccion,
        municipio=data.municipio,
        persona_contacto=data.persona_contacto,
        celular=data.celular,
        observacion=data.observacion,
        latitud=data.latitud,
        longitud=data.longitud,
    )
    db.add(empresa)
    db.flush()
    for item in data.sucursales or []:
        db.add(EmpresaSucursal(
            empresa_id=empresa.id,
            direccion=item.direccion,
            municipio=item.municipio,
            persona_contacto=item.persona_contacto,
            celular=item.celular,
            latitud=item.latitud,
            longitud=item.longitud,
            activa=True,
        ))
    db.commit()
    empresa = (
        db.query(Empresa)
        .options(selectinload(Empresa.sucursales))
        .filter(Empresa.id == empresa.id)
        .first()
    )
    return empresa_to_response(empresa).model_dump()


def create_sucursal(db: Session, empresa_id: Any, **kwargs: Any) -> Dict[str, Any]:
    emp_id = _int_opcional(empresa_id, "empresa_id")
    if emp_id is None:
        raise ToolError("empresa_id es obligatorio")
    empresa = db.query(Empresa).filter(Empresa.id == emp_id).first()
    if not empresa:
        raise ToolError("Empresa no encontrada")
    try:
        data = SucursalCreate(**kwargs)
    except Exception as exc:
        raise ToolError(str(exc)) from exc
    sucursal = EmpresaSucursal(
        empresa_id=emp_id,
        direccion=data.direccion,
        municipio=data.municipio,
        persona_contacto=data.persona_contacto,
        celular=data.celular,
        latitud=data.latitud,
        longitud=data.longitud,
        activa=True,
    )
    db.add(sucursal)
    db.commit()
    db.refresh(sucursal)
    return {
        "id": sucursal.id,
        "empresa_id": sucursal.empresa_id,
        "direccion": sucursal.direccion,
        "municipio": sucursal.municipio,
        "persona_contacto": sucursal.persona_contacto,
        "celular": sucursal.celular,
        "activa": bool(sucursal.activa),
        "latitud": sucursal.latitud,
        "longitud": sucursal.longitud,
        "created_at": sucursal.created_at.isoformat() if sucursal.created_at else None,
    }


def list_cotizaciones(
    db: Session,
    estado: Optional[str] = None,
    q: Optional[str] = None,
    limit: Any = 50,
    offset: Any = 0,
    **kwargs: Any,
) -> Dict[str, Any]:
    query = db.query(Cotizacion)
    query = aplicar_alcance_cotizaciones(query, db, kwargs.get("_mcp_ctx"))
    if estado:
        query = query.filter(Cotizacion.estado == str(estado).strip())
    termino = (q or "").strip()
    if termino:
        like = f"%{termino}%"
        query = query.filter(
            or_(
                Cotizacion.cliente.ilike(like),
                Cotizacion.numero.ilike(like),
                Cotizacion.contacto.ilike(like),
            )
        )
    total = query.with_entities(func.count(Cotizacion.id)).scalar() or 0
    filas = (
        query.order_by(Cotizacion.id.desc())
        .offset(_offset(offset))
        .limit(_clamp_limit(limit))
        .all()
    )
    items = []
    for cot in filas:
        items.append({
            "id": cot.id,
            "numero": cot.numero,
            "cliente": cot.cliente,
            "estado": cot.estado,
            "ciudad": cot.ciudad,
            "fecha_evento": cot.fecha_evento,
            "total": cot.total,
            "proveedor_id": cot.proveedor_id,
            "creado_por_id": cot.creado_por_id,
            "created_at": cot.created_at.isoformat() if cot.created_at else None,
        })
    return {"total": total, "items": items}


def list_proveedores(
    db: Session,
    q: Optional[str] = None,
    solo_activos: Any = True,
    limit: Any = 50,
    offset: Any = 0,
    **_: Any,
) -> Dict[str, Any]:
    query = db.query(Proveedor)
    activos = _bool_opcional(solo_activos)
    if activos is None:
        activos = True
    if activos:
        query = query.filter(Proveedor.activo.is_(True))
    termino = (q or "").strip()
    if termino:
        like = f"%{termino}%"
        query = query.filter(or_(Proveedor.nombre.ilike(like), Proveedor.nit.ilike(like)))
    total = query.with_entities(func.count(Proveedor.id)).scalar() or 0
    filas = (
        query.order_by(Proveedor.nombre.asc())
        .offset(_offset(offset))
        .limit(_clamp_limit(limit))
        .all()
    )
    items = [
        {
            "id": p.id,
            "nombre": p.nombre,
            "nit": p.nit,
            "contacto": p.contacto,
            "activo": bool(p.activo),
        }
        for p in filas
    ]
    return {"total": total, "items": items}


def create_db_backup(db: Session, **_: Any) -> Dict[str, Any]:
    sqlite_path = _sqlite_path()
    if sqlite_path is None:
        raise ToolError("create_db_backup solo está disponible cuando DATABASE_URL es SQLite")
    if not sqlite_path.exists():
        raise ToolError(f"No se encontró el archivo SQLite: {sqlite_path}")

    BACKUPS_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    destino = BACKUPS_DIR / f"comfenalco_backup_{stamp}.db"
    # Evita colisión si se piden dos backups en el mismo segundo.
    if destino.exists():
        destino = BACKUPS_DIR / f"comfenalco_backup_{stamp}_{os.getpid()}.db"

    origen = sqlite3.connect(str(sqlite_path))
    try:
        copia = sqlite3.connect(str(destino))
        try:
            origen.backup(copia)
        finally:
            copia.close()
    finally:
        origen.close()

    return {
        "path": str(destino),
        "size_bytes": destino.stat().st_size,
        "source": str(sqlite_path),
    }


HANDLERS: Dict[str, Callable[..., Dict[str, Any]]] = {
    "system_health": system_health,
    "list_users": list_users,
    "list_solicitudes": list_solicitudes,
    "list_reprogramaciones": list_reprogramaciones,
    "list_empresas": list_empresas,
    "get_empresa_detail": get_empresa_detail,
    "get_estadisticas": get_estadisticas,
    "list_mcp_audit_logs": list_mcp_audit_logs,
    "create_user": create_user,
    "set_user_active": set_user_active,
    "update_user_roles": update_user_roles,
    "create_empresa": create_empresa,
    "create_sucursal": create_sucursal,
    "create_db_backup": create_db_backup,
    "list_cotizaciones": list_cotizaciones,
    "list_proveedores": list_proveedores,
}


def _schema(properties: Dict[str, Any], required: Optional[list] = None) -> Dict[str, Any]:
    schema: Dict[str, Any] = {"type": "object", "properties": properties, "additionalProperties": False}
    if required:
        schema["required"] = required
    return schema


TOOL_DEFINITIONS = [
    {
        "name": "system_health",
        "description": "Estado de la base de datos, tamaño SQLite si aplica, usuarios, empresas, sucursales y solicitudes por estado.",
        "inputSchema": _schema({}),
    },
    {
        "name": "list_users",
        "description": "Lista o busca usuarios. Nunca devuelve hashed_password.",
        "inputSchema": _schema({
            "rol": {"type": "string", "description": "super_admin, admin, recreador, promotor, gestor, jefe_mercadeo o cotizador"},
            "is_active": {"type": "boolean"},
            "q": {"type": "string", "description": "Texto en username, email, nombre o cargo"},
            "limit": {"type": "integer", "maximum": 100},
            "offset": {"type": "integer"},
        }),
    },
    {
        "name": "list_solicitudes",
        "description": "Lista solicitudes con filtros de estado, fechas, empresa, recreador y promotor.",
        "inputSchema": _schema({
            "estado": {"type": "string"},
            "fecha_desde": {"type": "string"},
            "fecha_hasta": {"type": "string"},
            "empresa_id": {"type": "integer"},
            "recreador_id": {"type": "integer"},
            "promotor_id": {"type": "integer"},
            "limit": {"type": "integer", "maximum": 100},
            "offset": {"type": "integer"},
        }),
    },
    {
        "name": "list_reprogramaciones",
        "description": "Lista solicitudes con reprogramaciones pendientes o historial versionado.",
        "inputSchema": _schema({
            "pendientes_only": {"type": "boolean"},
            "limit": {"type": "integer", "maximum": 100},
            "offset": {"type": "integer"},
        }),
    },
    {
        "name": "list_empresas",
        "description": "Busca empresas por nombre, NIT o municipio e incluye conteo de sucursales.",
        "inputSchema": _schema({
            "q": {"type": "string"},
            "municipio": {"type": "string"},
            "limit": {"type": "integer", "maximum": 100},
            "offset": {"type": "integer"},
        }),
    },
    {
        "name": "get_empresa_detail",
        "description": "Detalle de una empresa: sede principal, sucursales y resumen de actividades.",
        "inputSchema": _schema({"empresa_id": {"type": "integer"}}, required=["empresa_id"]),
    },
    {
        "name": "get_estadisticas",
        "description": "Resumen de estadísticas: 4 estados reales, tasa de cumplimiento, horas finalizadas y desglose por tipo de servicio.",
        "inputSchema": _schema({
            "fecha_desde": {"type": "string"},
            "fecha_hasta": {"type": "string"},
            "area": {"type": "string", "description": "Alias de tipo_servicio"},
            "tipo_servicio": {"type": "string"},
            "incluir_administrativo": {"type": "boolean"},
        }),
    },
    {
        "name": "list_mcp_audit_logs",
        "description": "Consulta las últimas entradas de la bitácora mcp_audit_logs.",
        "inputSchema": _schema({
            "limit": {"type": "integer", "maximum": 100},
            "offset": {"type": "integer"},
            "tool_name": {"type": "string"},
            "status": {"type": "string"},
        }),
    },
    {
        "name": "create_user",
        "description": (
            "Crea un usuario con roles explícitos. La contraseña se hashea con bcrypt y no se guarda en la bitácora. "
            "Crear is_super_admin requiere allow_super_admin=True."
        ),
        "inputSchema": _schema({
            "username": {"type": "string"},
            "email": {"type": "string"},
            "password": {"type": "string"},
            "full_name": {"type": "string"},
            "cargo": {"type": "string"},
            "empresa": {"type": "string"},
            "is_admin": {"type": "boolean"},
            "is_recreador": {"type": "boolean"},
            "is_promotor": {"type": "boolean"},
            "is_gestor": {"type": "boolean"},
            "is_jefe_mercadeo": {"type": "boolean"},
            "is_cotizador": {"type": "boolean"},
            "is_super_admin": {"type": "boolean"},
            "allow_super_admin": {
                "type": "boolean",
                "description": "Flag explícito y documentado para crear otro Super Admin.",
            },
            "gestor_id": {"type": "integer"},
        }, required=["username", "email", "password"]),
    },
    {
        "name": "set_user_active",
        "description": "Activa o desactiva un usuario (soft-disable). Impide desactivar al último Super Admin activo.",
        "inputSchema": _schema({
            "user_id": {"type": "integer"},
            "is_active": {"type": "boolean"},
        }, required=["user_id", "is_active"]),
    },
    {
        "name": "update_user_roles",
        "description": "Actualiza flags de rol, cargo y/o gestor_id de un usuario existente.",
        "inputSchema": _schema({
            "user_id": {"type": "integer"},
            "cargo": {"type": "string"},
            "gestor_id": {"type": "integer"},
            "is_admin": {"type": "boolean"},
            "is_recreador": {"type": "boolean"},
            "is_promotor": {"type": "boolean"},
            "is_gestor": {"type": "boolean"},
            "is_jefe_mercadeo": {"type": "boolean"},
            "is_cotizador": {"type": "boolean"},
            "is_super_admin": {"type": "boolean"},
            "allow_super_admin": {"type": "boolean"},
        }, required=["user_id"]),
    },
    {
        "name": "create_empresa",
        "description": "Crea una empresa con nombre, NIT, dirección, municipio, contacto, celular y observación.",
        "inputSchema": _schema({
            "nombre": {"type": "string"},
            "nit": {"type": "string"},
            "direccion": {"type": "string"},
            "municipio": {"type": "string"},
            "persona_contacto": {"type": "string"},
            "celular": {"type": "string"},
            "observacion": {"type": "string"},
        }, required=["nombre", "nit"]),
    },
    {
        "name": "create_sucursal",
        "description": "Agrega una sucursal a una empresa existente.",
        "inputSchema": _schema({
            "empresa_id": {"type": "integer"},
            "direccion": {"type": "string"},
            "municipio": {"type": "string"},
            "persona_contacto": {"type": "string"},
            "celular": {"type": "string"},
        }, required=["empresa_id", "direccion", "municipio", "persona_contacto", "celular"]),
    },
    {
        "name": "create_db_backup",
        "description": "Genera un backup consistente de SQLite con sqlite3.Connection.backup() en backend/backups/.",
        "inputSchema": _schema({}),
    },
    {
        "name": "list_cotizaciones",
        "description": "Consulta cotizaciones según el alcance del rol autenticado.",
        "inputSchema": _schema({
            "estado": {"type": "string"},
            "q": {"type": "string"},
            "limit": {"type": "integer", "maximum": 100},
            "offset": {"type": "integer"},
        }),
    },
    {
        "name": "list_proveedores",
        "description": "Consulta el catálogo de proveedores de cotizaciones.",
        "inputSchema": _schema({
            "q": {"type": "string"},
            "solo_activos": {"type": "boolean"},
            "limit": {"type": "integer", "maximum": 100},
            "offset": {"type": "integer"},
        }),
    },
]


def ejecutar_herramienta(
    db: Session,
    name: str,
    arguments: Optional[Dict[str, Any]],
    mcp_ctx: Any = None,
) -> Dict[str, Any]:
    handler = HANDLERS.get(name)
    if not handler:
        raise ToolError(f"Herramienta desconocida: {name}")
    args = dict(arguments or {})
    if not isinstance(arguments or {}, dict):
        raise ToolError("arguments debe ser un objeto")
    # Defensa extra: ningún argumento puede ser SQL libre.
    for clave in list(args):
        if str(clave).lower() in {"sql", "query_sql", "raw_sql", "statement"}:
            raise ToolError("No se acepta SQL arbitrario")
        if str(clave).startswith("_"):
            args.pop(clave, None)
    if mcp_ctx is not None:
        args["_mcp_ctx"] = mcp_ctx
    resultado = handler(db, **args)
    return redactar(resultado)
