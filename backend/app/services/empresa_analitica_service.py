"""Analítica 360° de una empresa: KPIs, ranking y listado paginado en SQL.

Cruza solicitudes por `empresa_id` y, solo para filas históricas sin FK,
por nombre normalizado. No materializa el historial completo en memoria.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from sqlalchemy import and_, case, exists, func, or_
from sqlalchemy.orm import Session, selectinload

from app.core.estados import (
    ESTADO_CONGELADA,
    ESTADO_DEVUELTA_RECREACION,
    ESTADO_ELIMINADO,
    ESTADO_FINALIZADO,
    ESTADO_PENDIENTE,
    ESTADO_POR_CORREGIR,
    ESTADO_PROGRAMADO,
    ESTADO_REPROG_COMERCIAL,
    ESTADO_REPROG_RECREACION,
    ESTADO_VALIDACION,
)
from app.models.empresa import Empresa, EmpresaSucursal
from app.models.solicitud import Solicitud, SolicitudReprogramacion
from app.models.user import User
from app.services.solicitud_service import excluir_administrativas

PAGE_SIZE_DEFAULT = 15
PAGE_SIZE_MAX = 100
TOP_ACTIVIDADES = 6

ESTADOS_PENDIENTES = (ESTADO_PENDIENTE, ESTADO_VALIDACION)
ESTADOS_POR_CORREGIR = (ESTADO_POR_CORREGIR, ESTADO_DEVUELTA_RECREACION, ESTADO_CONGELADA)
ESTADOS_EN_REPROGRAMACION = (ESTADO_REPROG_COMERCIAL, ESTADO_REPROG_RECREACION)


def _nombre_norm(valor: Optional[str]) -> str:
    return (valor or "").strip().lower()


def _tiene_reprogramacion():
    return exists().where(SolicitudReprogramacion.solicitud_id == Solicitud.id)


def _es_reprogramada():
    return or_(
        Solicitud.estado.in_(list(ESTADOS_EN_REPROGRAMACION)),
        _tiene_reprogramacion(),
    )


def query_solicitudes_empresa(db: Session, empresa: Empresa):
    """Solicitudes de la empresa: FK actual o nombre histórico sin FK."""
    nombre = _nombre_norm(empresa.nombre)
    query = db.query(Solicitud).filter(
        or_(
            Solicitud.empresa_id == empresa.id,
            and_(
                Solicitud.empresa_id.is_(None),
                func.lower(func.trim(Solicitud.empresa)) == nombre,
            ),
        ),
        Solicitud.estado != ESTADO_ELIMINADO,
    )
    return excluir_administrativas(query, incluir_administrativo=False)


def _conteo(query) -> int:
    return query.with_entities(func.count(Solicitud.id)).scalar() or 0


def resumen_empresa(db: Session, empresa: Empresa) -> Dict[str, Any]:
    base = query_solicitudes_empresa(db, empresa)
    sucursales = list(empresa.sucursales or [])

    total = _conteo(base)
    finalizadas = _conteo(base.filter(Solicitud.estado == ESTADO_FINALIZADO))
    programadas = _conteo(base.filter(Solicitud.estado == ESTADO_PROGRAMADO))
    pendientes = _conteo(base.filter(Solicitud.estado.in_(list(ESTADOS_PENDIENTES))))
    por_corregir = _conteo(base.filter(Solicitud.estado.in_(list(ESTADOS_POR_CORREGIR))))
    reprogramadas = _conteo(base.filter(_es_reprogramada()))
    ultima = base.with_entities(func.max(Solicitud.fecha_evento)).scalar()

    filas_top = (
        base.with_entities(Solicitud.tipo_servicio, func.count(Solicitud.id))
        .group_by(Solicitud.tipo_servicio)
        .order_by(func.count(Solicitud.id).desc(), Solicitud.tipo_servicio.asc())
        .limit(TOP_ACTIVIDADES)
        .all()
    )
    top_actividades = []
    for actividad, cantidad in filas_top:
        porcentaje = round((cantidad / total) * 100, 1) if total else 0.0
        top_actividades.append({
            "actividad": actividad or "Sin tipo",
            "cantidad": cantidad,
            "porcentaje": porcentaje,
        })

    reprog_flag = case((_es_reprogramada(), 1), else_=0)
    filas_promotores = (
        base.outerjoin(User, User.id == Solicitud.user_id)
        .with_entities(
            Solicitud.user_id,
            User.full_name,
            User.username,
            func.count(Solicitud.id),
            func.sum(case((Solicitud.estado == ESTADO_FINALIZADO, 1), else_=0)),
            func.sum(case((Solicitud.estado.in_(list(ESTADOS_PENDIENTES)), 1), else_=0)),
            func.sum(reprog_flag),
            func.max(Solicitud.fecha_evento),
        )
        .group_by(Solicitud.user_id, User.full_name, User.username)
        .order_by(func.count(Solicitud.id).desc(), User.full_name.asc())
        .all()
    )
    promotores = []
    for user_id, full_name, username, tot, fin, pend, reprog, ultima_sol in filas_promotores:
        promotores.append({
            "promotor_id": user_id,
            "promotor_nombre": (full_name or username or "Usuario").strip(),
            "total": int(tot or 0),
            "finalizadas": int(fin or 0),
            "pendientes": int(pend or 0),
            "reprogramaciones": int(reprog or 0),
            "ultima_solicitud": ultima_sol,
        })

    nombres_sucursal = {s.id: f"{s.municipio} — {s.direccion}" for s in sucursales}
    filas_sede = (
        base.with_entities(Solicitud.sucursal_id, func.count(Solicitud.id))
        .group_by(Solicitud.sucursal_id)
        .all()
    )
    por_sucursal = []
    sede_principal = 0
    for sucursal_id, cantidad in filas_sede:
        if sucursal_id is None:
            sede_principal = int(cantidad or 0)
            por_sucursal.append({
                "sucursal_id": None,
                "nombre": "Sede principal",
                "total": sede_principal,
                "es_sede_principal": True,
            })
        else:
            por_sucursal.append({
                "sucursal_id": sucursal_id,
                "nombre": nombres_sucursal.get(sucursal_id) or f"Sucursal {sucursal_id}",
                "total": int(cantidad or 0),
                "es_sede_principal": False,
            })
    if not any(item["es_sede_principal"] for item in por_sucursal):
        por_sucursal.insert(0, {
            "sucursal_id": None,
            "nombre": "Sede principal",
            "total": 0,
            "es_sede_principal": True,
        })
    por_sucursal.sort(key=lambda item: (not item["es_sede_principal"], -item["total"], item["nombre"]))

    mes_expr = func.substr(Solicitud.fecha_evento, 1, 7)
    filas_mes = (
        base.with_entities(
            mes_expr,
            func.count(Solicitud.id),
            func.sum(case((Solicitud.estado == ESTADO_FINALIZADO, 1), else_=0)),
        )
        .group_by(mes_expr)
        .order_by(mes_expr.desc())
        .limit(6)
        .all()
    )
    por_mes = [
        {"mes": mes, "total": int(tot or 0), "finalizadas": int(fin or 0)}
        for mes, tot, fin in reversed(filas_mes)
        if mes
    ]

    return {
        "kpis": {
            "total_actividades": total,
            "finalizadas": finalizadas,
            "programadas": programadas,
            "pendientes": pendientes,
            "por_corregir": por_corregir,
            "reprogramadas": reprogramadas,
            "ultima_actividad_fecha": ultima,
            "total_sucursales": len(sucursales),
            "sucursales_activas": sum(1 for s in sucursales if s.activa),
        },
        "top_actividades": top_actividades,
        "promotores": promotores,
        "por_sucursal": por_sucursal,
        "por_mes": por_mes,
        "sede_principal_actividades": sede_principal,
    }


def _aplicar_filtros_actividades(
    query,
    estado: Optional[str] = None,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    promotor_id: Optional[int] = None,
    search: Optional[str] = None,
):
    if estado:
        if estado == ESTADO_POR_CORREGIR:
            query = query.filter(Solicitud.estado.in_(list(ESTADOS_POR_CORREGIR)))
        else:
            query = query.filter(Solicitud.estado == estado)
    if fecha_desde:
        query = query.filter(Solicitud.fecha_evento >= fecha_desde)
    if fecha_hasta:
        query = query.filter(Solicitud.fecha_evento <= fecha_hasta)
    if promotor_id:
        query = query.filter(Solicitud.user_id == promotor_id)
    termino = (search or "").strip()
    if termino:
        like = f"%{termino}%"
        query = query.outerjoin(User, User.id == Solicitud.user_id).filter(
            or_(
                Solicitud.tipo_servicio.ilike(like),
                Solicitud.ciudad.ilike(like),
                Solicitud.direccion.ilike(like),
                Solicitud.estado.ilike(like),
                User.full_name.ilike(like),
                User.username.ilike(like),
            )
        )
    return query


def _nombre_sucursal(sol: Solicitud, sucursales: Dict[int, EmpresaSucursal]) -> str:
    if not sol.sucursal_id:
        return "Sede principal"
    suc = sucursales.get(sol.sucursal_id)
    if not suc:
        return "Sede principal"
    return f"{suc.municipio} — {suc.direccion}"


def listar_actividades_empresa(
    db: Session,
    empresa: Empresa,
    page: int = 1,
    page_size: int = PAGE_SIZE_DEFAULT,
    estado: Optional[str] = None,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    promotor_id: Optional[int] = None,
    search: Optional[str] = None,
) -> Dict[str, Any]:
    page = max(1, int(page))
    page_size = min(max(1, int(page_size)), PAGE_SIZE_MAX)

    query = _aplicar_filtros_actividades(
        query_solicitudes_empresa(db, empresa),
        estado=estado,
        fecha_desde=fecha_desde,
        fecha_hasta=fecha_hasta,
        promotor_id=promotor_id,
        search=search,
    )
    total = query.with_entities(func.count(func.distinct(Solicitud.id))).scalar() or 0
    total_pages = max(1, -(-total // page_size)) if total else 0
    if total_pages:
        page = min(page, total_pages)

    solicitudes = (
        query.options(
            selectinload(Solicitud.recreadores),
            selectinload(Solicitud.reprogramaciones),
        )
        .order_by(Solicitud.fecha_evento.desc(), Solicitud.hora_inicio.desc(), Solicitud.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    user_ids = {s.user_id for s in solicitudes}
    users = {}
    if user_ids:
        users = {u.id: u for u in db.query(User).filter(User.id.in_(user_ids)).all()}
    sucursales = {s.id: s for s in (empresa.sucursales or [])}

    items: List[Dict[str, Any]] = []
    for sol in solicitudes:
        creador = users.get(sol.user_id)
        recreadores = [
            (r.full_name or r.username)
            for r in (sol.recreadores or [])
            if r
        ]
        if not recreadores and sol.recreador_id:
            rec = db.query(User).filter(User.id == sol.recreador_id).first()
            if rec:
                recreadores = [rec.full_name or rec.username]
        tiene_reprog = bool(sol.reprogramaciones) or sol.estado in ESTADOS_EN_REPROGRAMACION
        items.append({
            "id": sol.id,
            "fecha": sol.fecha_evento,
            "hora_inicio": sol.hora_inicio,
            "hora_fin": sol.hora_fin,
            "actividad": sol.tipo_servicio,
            "estado": sol.estado,
            "sucursal_nombre": _nombre_sucursal(sol, sucursales),
            "municipio": sol.ciudad,
            "ciudad": sol.ciudad,
            "promotor_nombre": (creador.full_name or creador.username) if creador else "—",
            "promotor_id": sol.user_id,
            "recreadores": recreadores,
            "tiene_reprogramacion": tiene_reprog,
        })

    return {
        "items": items,
        "total": total,
        "page": page if total else 1,
        "page_size": page_size,
        "total_pages": total_pages,
    }
