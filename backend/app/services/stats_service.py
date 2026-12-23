from datetime import date, datetime
from sqlalchemy.orm import Session
from sqlalchemy import and_, func, or_
from typing import Optional, List, Dict, Any, Tuple
from app.models.solicitud import Solicitud
from app.models.user import User
from app.models.empresa import Empresa
# Cálculo de horas centralizado (antes duplicado en este módulo y en horas_extra_service).
from app.services.horas_utils import calc_hours as _calc_hours  # noqa: F401
from app.services.solicitud_service import excluir_administrativas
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
    ESTADOS_OCULTOS_RECREACION,
)
from app.core.roles import (
    CARGO_COTIZADOR,
    CARGO_GESTOR,
    CARGO_JEFE_MERCADEO,
    CARGO_PROMOTOR,
    CARGO_RECREADOR,
    CARGO_SECRETARIA,
    es_gestor_comercial,
    es_jefe_mercadeo,
    es_promotor_comercial,
)
from app.services.comercial_service import aplicar_alcance_comercial, ids_promotores_de_gestor


def _apply_filters(query, fecha_desde: Optional[str], fecha_hasta: Optional[str], tipo_servicio: Optional[str]):
    if fecha_desde:
        query = query.filter(Solicitud.fecha_evento >= fecha_desde)
    if fecha_hasta:
        query = query.filter(Solicitud.fecha_evento <= fecha_hasta)
    if tipo_servicio:
        query = query.filter(Solicitud.tipo_servicio == tipo_servicio)
    return query


def get_stats_recreador(
    db: Session,
    recreador_id: int,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    tipo_servicio: Optional[str] = None,
    incluir_administrativo: bool = False,
) -> Dict[str, Any]:
    base_q = db.query(Solicitud).filter(
        or_(
            Solicitud.recreador_id == recreador_id,
            Solicitud.recreadores.any(User.id == recreador_id),
        )
    ).filter(Solicitud.estado != "eliminado")
    base_q = excluir_administrativas(base_q, incluir_administrativo)

    filtered_q = _apply_filters(base_q, fecha_desde, fecha_hasta, tipo_servicio)
    solicitudes = filtered_q.order_by(Solicitud.fecha_evento.desc()).all()

    finalizadas = [s for s in solicitudes if s.estado == "finalizado"]
    programadas = [s for s in solicitudes if s.estado == "programado"]

    horas_finalizadas = sum(_calc_hours(s.hora_inicio, s.hora_fin) for s in finalizadas)

    tipo_count: Dict[str, int] = {}
    for s in solicitudes:
        tipo_count[s.tipo_servicio] = tipo_count.get(s.tipo_servicio, 0) + 1

    por_tipo = sorted(
        [{"tipo": k, "count": v} for k, v in tipo_count.items()],
        key=lambda x: x["count"], reverse=True
    )

    return {
        "total": len(solicitudes),
        "finalizadas": len(finalizadas),
        "programadas": len(programadas),
        "horas_finalizadas": round(horas_finalizadas, 1),
        "por_tipo_servicio": por_tipo,
        "solicitudes_finalizadas": [
            {
                "id": s.id,
                "empresa": s.empresa,
                "fecha_evento": s.fecha_evento,
                "hora_inicio": s.hora_inicio,
                "hora_fin": s.hora_fin,
                "tipo_servicio": s.tipo_servicio,
                "ciudad": s.ciudad,
                "observacion_final": s.observacion_final,
                "fecha_finalizacion": s.fecha_finalizacion.isoformat() if s.fecha_finalizacion else None,
                "horas": _calc_hours(s.hora_inicio, s.hora_fin),
            }
            for s in finalizadas
        ],
    }


def get_stats_admin(
    db: Session,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    tipo_servicio: Optional[str] = None,
    recreador_id: Optional[int] = None,
    incluir_administrativo: bool = False,
) -> Dict[str, Any]:
    base_q = db.query(Solicitud).filter(Solicitud.estado != "eliminado")
    base_q = excluir_administrativas(base_q, incluir_administrativo)

    if recreador_id:
        base_q = base_q.filter(
            or_(
                Solicitud.recreador_id == recreador_id,
                Solicitud.recreadores.any(User.id == recreador_id),
            )
        )

    filtered_q = _apply_filters(base_q, fecha_desde, fecha_hasta, tipo_servicio)
    solicitudes = filtered_q.order_by(Solicitud.fecha_evento.desc()).all()

    por_estado: Dict[str, int] = {}
    for s in solicitudes:
        por_estado[s.estado] = por_estado.get(s.estado, 0) + 1

    tipo_count: Dict[str, int] = {}
    for s in solicitudes:
        tipo_count[s.tipo_servicio] = tipo_count.get(s.tipo_servicio, 0) + 1

    por_tipo = sorted(
        [{"tipo": k, "count": v} for k, v in tipo_count.items()],
        key=lambda x: x["count"], reverse=True
    )

    # Estadísticas por recreador
    recreadores_map: Dict[int, Dict] = {}
    for s in solicitudes:
        ids_asignados = {r.id for r in s.recreadores}
        if s.recreador_id:
            ids_asignados.add(s.recreador_id)
        for rid in ids_asignados:
            if rid not in recreadores_map:
                user = db.query(User).filter(User.id == rid).first()
                recreadores_map[rid] = {
                    "id": rid,
                    "nombre": user.full_name if user else str(rid),
                    "finalizadas": 0,
                    "programadas": 0,
                    "horas": 0.0,
                }
            if s.estado == "finalizado":
                recreadores_map[rid]["finalizadas"] += 1
                recreadores_map[rid]["horas"] += _calc_hours(s.hora_inicio, s.hora_fin)
            elif s.estado == "programado":
                recreadores_map[rid]["programadas"] += 1

    por_recreador = sorted(
        list(recreadores_map.values()),
        key=lambda x: x["finalizadas"], reverse=True
    )
    for r in por_recreador:
        r["horas"] = round(r["horas"], 1)

    # Si hay filtro por recreador, mostrar solo ese en la tabla
    if recreador_id:
        por_recreador = [r for r in por_recreador if r["id"] == recreador_id]

    finalizadas_list = [s for s in solicitudes if s.estado == "finalizado"]
    horas_totales = sum(_calc_hours(s.hora_inicio, s.hora_fin) for s in finalizadas_list)

    return {
        "total": len(solicitudes),
        "por_estado": por_estado,
        "horas_totales": round(horas_totales, 1),
        "por_tipo_servicio": por_tipo,
        "por_recreador": por_recreador,
        "solicitudes": [
            {
                "id": s.id,
                "empresa": s.empresa,
                "fecha_evento": s.fecha_evento,
                "hora_inicio": s.hora_inicio,
                "hora_fin": s.hora_fin,
                "tipo_servicio": s.tipo_servicio,
                "ciudad": s.ciudad,
                "estado": s.estado,
                "observacion_final": s.observacion_final,
                "horas": _calc_hours(s.hora_inicio, s.hora_fin),
                "recreadores": [
                    {"id": r.id, "nombre": r.full_name or r.username}
                    for r in s.recreadores
                ],
            }
            for s in solicitudes
        ],
    }


def get_stats_empresarial(
    db: Session,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    tipo_servicio: Optional[str] = None,
    empresa_nombre: Optional[str] = None,
    incluir_administrativo: bool = False,
) -> Dict[str, Any]:
    base_q = db.query(Solicitud).filter(Solicitud.estado != "eliminado")
    base_q = excluir_administrativas(base_q, incluir_administrativo)

    if empresa_nombre:
        base_q = base_q.filter(Solicitud.empresa == empresa_nombre)

    filtered_q = _apply_filters(base_q, fecha_desde, fecha_hasta, tipo_servicio)
    solicitudes = filtered_q.order_by(Solicitud.fecha_evento.desc()).all()

    por_estado: Dict[str, int] = {}
    for s in solicitudes:
        por_estado[s.estado] = por_estado.get(s.estado, 0) + 1

    tipo_count: Dict[str, int] = {}
    for s in solicitudes:
        tipo_count[s.tipo_servicio] = tipo_count.get(s.tipo_servicio, 0) + 1

    por_tipo = sorted(
        [{"tipo": k, "count": v} for k, v in tipo_count.items()],
        key=lambda x: x["count"], reverse=True
    )

    # Estadísticas agrupadas por empresa
    empresas_map: Dict[str, Dict] = {}
    for s in solicitudes:
        nombre = s.empresa or "Sin empresa"
        if nombre not in empresas_map:
            empresas_map[nombre] = {
                "nombre": nombre,
                "total": 0,
                "finalizadas": 0,
                "programadas": 0,
                "horas": 0.0,
            }
        empresas_map[nombre]["total"] += 1
        if s.estado == "finalizado":
            empresas_map[nombre]["finalizadas"] += 1
            empresas_map[nombre]["horas"] += _calc_hours(s.hora_inicio, s.hora_fin)
        elif s.estado == "programado":
            empresas_map[nombre]["programadas"] += 1

    por_empresa = sorted(
        list(empresas_map.values()),
        key=lambda x: x["total"], reverse=True
    )
    for e in por_empresa:
        e["horas"] = round(e["horas"], 1)

    finalizadas_list = [s for s in solicitudes if s.estado == "finalizado"]
    horas_totales = sum(_calc_hours(s.hora_inicio, s.hora_fin) for s in finalizadas_list)

    return {
        "total": len(solicitudes),
        "por_estado": por_estado,
        "horas_totales": round(horas_totales, 1),
        "por_tipo_servicio": por_tipo,
        "por_empresa": por_empresa,
        "solicitudes": [
            {
                "id": s.id,
                "empresa": s.empresa,
                "fecha_evento": s.fecha_evento,
                "hora_inicio": s.hora_inicio,
                "hora_fin": s.hora_fin,
                "tipo_servicio": s.tipo_servicio,
                "ciudad": s.ciudad,
                "estado": s.estado,
                "observacion_final": s.observacion_final,
                "horas": _calc_hours(s.hora_inicio, s.hora_fin),
                "recreadores": [
                    {"id": r.id, "nombre": r.full_name or r.username}
                    for r in s.recreadores
                ],
            }
            for s in solicitudes
        ],
    }


MESES_CORTOS = (
    "Ene", "Feb", "Mar", "Abr", "May", "Jun",
    "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
)

ESTADOS_FINALIZADAS = {ESTADO_FINALIZADO}
ESTADOS_PROGRAMADAS = {ESTADO_PROGRAMADO, ESTADO_REPROG_RECREACION, ESTADO_REPROG_COMERCIAL}
ESTADOS_POR_CORREGIR = {ESTADO_POR_CORREGIR, ESTADO_DEVUELTA_RECREACION, ESTADO_CONGELADA}
ESTADOS_PENDIENTES = {ESTADO_PENDIENTE, ESTADO_VALIDACION}

TOP_TIPOS_SERVICIO = 7


def _parse_fecha(valor: Optional[str]) -> Optional[date]:
    if not valor:
        return None
    try:
        return datetime.strptime(valor[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def _mes_label(anio: int, mes: int) -> str:
    return f"{MESES_CORTOS[mes - 1]} {anio}"


def _rango_meses(fecha_desde: Optional[str], fecha_hasta: Optional[str], fechas: List[str]) -> List[Tuple[int, int]]:
    inicio = _parse_fecha(fecha_desde)
    fin = _parse_fecha(fecha_hasta)
    parsed = [_parse_fecha(f) for f in fechas]
    parsed = [f for f in parsed if f]
    if inicio is None and parsed:
        inicio = min(parsed)
    if fin is None and parsed:
        fin = max(parsed)
    if inicio is None or fin is None:
        return []
    if inicio > fin:
        inicio, fin = fin, inicio
    meses: List[Tuple[int, int]] = []
    anio, mes = inicio.year, inicio.month
    while (anio, mes) <= (fin.year, fin.month):
        meses.append((anio, mes))
        mes += 1
        if mes > 12:
            mes = 1
            anio += 1
    return meses


def _agrupar_tipos(conteo: Dict[str, int]) -> List[Dict[str, Any]]:
    ranking = sorted(
        [{"nombre": nombre or "Sin tipo", "cantidad": cantidad} for nombre, cantidad in conteo.items()],
        key=lambda item: (-item["cantidad"], item["nombre"]),
    )
    if len(ranking) <= TOP_TIPOS_SERVICIO:
        return ranking
    top = ranking[:TOP_TIPOS_SERVICIO]
    resto = sum(item["cantidad"] for item in ranking[TOP_TIPOS_SERVICIO:])
    if resto:
        top.append({"nombre": "Otros", "cantidad": resto})
    return top


def resolver_alcance_stats(user: User) -> Dict[str, Any]:
    """Matriz de alcance de estadísticas, alineada con los listados por rol."""
    if user.is_admin or user.is_super_admin:
        cargo = user.cargo or (CARGO_SECRETARIA if not user.is_super_admin else "Jefe de Recreación")
        return {
            "rol": "admin",
            "alcance_rol": "consolidado_area",
            "alcance_label": "Consolidado del área",
            "alcance_badge": "Consolidado · Recreación",
            "cargo_label": cargo,
            "puede_filtrar_recreador": True,
            "puede_filtrar_promotor": True,
            "puede_filtrar_empresa": True,
            "puede_alternar_area": True,
            "areas_disponibles": ["recreacion", "empresarial"],
            "area_default": "recreacion",
        }
    if es_jefe_mercadeo(user):
        return {
            "rol": "jefe_mercadeo",
            "alcance_rol": "area_comercial",
            "alcance_label": "Área comercial",
            "alcance_badge": "Área comercial · Jefe de Mercadeo",
            "cargo_label": user.cargo or CARGO_JEFE_MERCADEO,
            "puede_filtrar_recreador": False,
            "puede_filtrar_promotor": True,
            "puede_filtrar_empresa": True,
            "puede_alternar_area": False,
            "areas_disponibles": ["empresarial"],
            "area_default": "empresarial",
        }
    if es_gestor_comercial(user):
        return {
            "rol": "gestor",
            "alcance_rol": "equipo_comercial",
            "alcance_label": "Mi equipo comercial",
            "alcance_badge": "Mi equipo · Gestor",
            "cargo_label": user.cargo or CARGO_GESTOR,
            "puede_filtrar_recreador": False,
            "puede_filtrar_promotor": True,
            "puede_filtrar_empresa": True,
            "puede_alternar_area": False,
            "areas_disponibles": ["empresarial"],
            "area_default": "empresarial",
        }
    if es_promotor_comercial(user):
        return {
            "rol": "promotor",
            "alcance_rol": "mis_solicitudes",
            "alcance_label": "Mis solicitudes",
            "alcance_badge": "Mis solicitudes · Promotor",
            "cargo_label": user.cargo or CARGO_PROMOTOR,
            "puede_filtrar_recreador": False,
            "puede_filtrar_promotor": False,
            "puede_filtrar_empresa": True,
            "puede_alternar_area": False,
            "areas_disponibles": ["empresarial"],
            "area_default": "empresarial",
        }
    if user.is_recreador:
        return {
            "rol": "recreador",
            "alcance_rol": "mis_actividades",
            "alcance_label": "Mis actividades",
            "alcance_badge": "Mis actividades · Recreador",
            "cargo_label": user.cargo or CARGO_RECREADOR,
            "puede_filtrar_recreador": False,
            "puede_filtrar_promotor": True,
            "puede_filtrar_empresa": True,
            "puede_alternar_area": False,
            "areas_disponibles": ["recreacion"],
            "area_default": "recreacion",
        }
    if user.is_cotizador:
        return {
            "rol": "cotizador",
            "alcance_rol": "mis_solicitudes",
            "alcance_label": "Mis solicitudes",
            "alcance_badge": "Mis solicitudes · Cotizador",
            "cargo_label": user.cargo or CARGO_COTIZADOR,
            "puede_filtrar_recreador": False,
            "puede_filtrar_promotor": False,
            "puede_filtrar_empresa": False,
            "puede_alternar_area": False,
            "areas_disponibles": ["recreacion"],
            "area_default": "recreacion",
        }
    return {
        "rol": "usuario",
        "alcance_rol": "mis_solicitudes",
        "alcance_label": "Mis solicitudes",
        "alcance_badge": "Mis solicitudes",
        "cargo_label": user.cargo or "Usuario",
        "puede_filtrar_recreador": False,
        "puede_filtrar_promotor": False,
        "puede_filtrar_empresa": False,
        "puede_alternar_area": False,
        "areas_disponibles": ["recreacion"],
        "area_default": "recreacion",
    }


def _query_alcance_stats(db: Session, user: User, area: str = "recreacion"):
    """Replica el alcance de los listados: admin, recreador, comercial y resto."""
    query = db.query(Solicitud).filter(Solicitud.estado != ESTADO_ELIMINADO)
    if user.is_admin or user.is_super_admin:
        # Recreación no opera el circuito comercial; Empresarial sí lo incluye.
        if area != "empresarial":
            return query.filter(~Solicitud.estado.in_(list(ESTADOS_OCULTOS_RECREACION)))
        return query
    if es_jefe_mercadeo(user) or es_gestor_comercial(user) or es_promotor_comercial(user):
        return aplicar_alcance_comercial(query, db, user)
    if user.is_recreador:
        return query.filter(
            or_(
                Solicitud.recreador_id == user.id,
                Solicitud.recreadores.any(User.id == user.id),
            )
        )
    return query.filter(Solicitud.user_id == user.id)


def _nombre_norm(valor: Optional[str]) -> str:
    return (valor or "").strip().lower()


def _ids_promotores_comerciales(db: Session) -> List[int]:
    return [u.id for u in db.query(User).all() if es_promotor_comercial(u)]


def _catalogo_empresas(db: Session) -> Tuple[Dict[int, Empresa], Dict[str, Empresa]]:
    empresas = db.query(Empresa).order_by(Empresa.nombre.asc()).all()
    por_id = {e.id: e for e in empresas}
    por_nombre = {_nombre_norm(e.nombre): e for e in empresas if e.nombre}
    return por_id, por_nombre


def _filtro_solicitudes_empresariales(db: Session):
    """Solicitudes corporativas: FK de empresa, nombre registrado, promotor o gestor."""
    _, por_nombre = _catalogo_empresas(db)
    nombres = list(por_nombre.keys())
    promotor_ids = _ids_promotores_comerciales(db)
    condiciones = [
        Solicitud.empresa_id.isnot(None),
        Solicitud.gestor_id.isnot(None),
        Solicitud.estado.in_([
            ESTADO_VALIDACION,
            ESTADO_DEVUELTA_RECREACION,
            ESTADO_REPROG_COMERCIAL,
        ]),
    ]
    if nombres:
        condiciones.append(
            and_(
                Solicitud.empresa_id.is_(None),
                func.lower(func.trim(Solicitud.empresa)).in_(nombres),
            )
        )
    if promotor_ids:
        condiciones.append(Solicitud.user_id.in_(promotor_ids))
    return or_(*condiciones)


def _filtro_empresa(empresa: Empresa):
    nombre = _nombre_norm(empresa.nombre)
    return or_(
        Solicitud.empresa_id == empresa.id,
        and_(
            Solicitud.empresa_id.is_(None),
            func.lower(func.trim(Solicitud.empresa)) == nombre,
        ),
    )


def _resolver_area(alcance: Dict[str, Any], area: Optional[str]) -> str:
    pedido = (area or "").strip().lower()
    disponibles = alcance.get("areas_disponibles") or [alcance.get("area_default") or "recreacion"]
    default = alcance.get("area_default") or disponibles[0]
    if pedido not in ("recreacion", "empresarial"):
        return default
    if pedido not in disponibles:
        return default
    return pedido


def _promotores_visibles(db: Session, user: User, alcance: Dict[str, Any]) -> List[Dict[str, Any]]:
    if not alcance.get("puede_filtrar_promotor"):
        return []
    query = db.query(User).filter(User.is_active == True)  # noqa: E712
    if alcance["rol"] == "gestor":
        ids = ids_promotores_de_gestor(db, user.id)
        if not ids:
            return []
        query = query.filter(User.id.in_(ids))
    users = query.order_by(User.full_name).all()
    return [
        {"id": u.id, "nombre": u.full_name or u.username}
        for u in users
        if es_promotor_comercial(u)
    ]


def _promotor_en_alcance(db: Session, user: User, alcance: Dict[str, Any], promotor_id: int) -> bool:
    if not alcance.get("puede_filtrar_promotor"):
        return False
    visibles = {p["id"] for p in _promotores_visibles(db, user, alcance)}
    return promotor_id in visibles


def _metricas_comunes(solicitudes: List[Solicitud], fecha_desde: Optional[str], fecha_hasta: Optional[str]) -> Dict[str, Any]:
    total = len(solicitudes)
    finalizadas_list = [s for s in solicitudes if s.estado in ESTADOS_FINALIZADAS]
    programadas_list = [s for s in solicitudes if s.estado in ESTADOS_PROGRAMADAS]
    por_corregir_list = [s for s in solicitudes if s.estado in ESTADOS_POR_CORREGIR]
    pendientes_list = [s for s in solicitudes if s.estado in ESTADOS_PENDIENTES]

    finalizadas = len(finalizadas_list)
    programadas = len(programadas_list)
    por_corregir = len(por_corregir_list)
    pendientes = len(pendientes_list)
    total_verificadas = finalizadas + programadas + por_corregir + pendientes

    horas_finalizadas = sum(_calc_hours(s.hora_inicio, s.hora_fin) for s in finalizadas_list)
    tasa = round((finalizadas / total) * 100, 1) if total else 0.0
    promedio = round(horas_finalizadas / finalizadas, 1) if finalizadas else 0.0
    asistentes = sum(int(s.cantidad_personas or 0) for s in solicitudes)

    por_mes: Dict[str, Dict[str, int]] = {}
    for s in solicitudes:
        clave = (s.fecha_evento or "")[:7]
        if len(clave) != 7:
            continue
        bucket = por_mes.setdefault(clave, {"total": 0, "finalizadas": 0})
        bucket["total"] += 1
        if s.estado in ESTADOS_FINALIZADAS:
            bucket["finalizadas"] += 1

    tendencia = []
    for anio, mes in _rango_meses(fecha_desde, fecha_hasta, [s.fecha_evento for s in solicitudes]):
        clave = f"{anio:04d}-{mes:02d}"
        datos = por_mes.get(clave, {"total": 0, "finalizadas": 0})
        tendencia.append({
            "mes": clave,
            "label": _mes_label(anio, mes),
            "total": datos["total"],
            "finalizadas": datos["finalizadas"],
        })

    tipo_count: Dict[str, int] = {}
    for s in solicitudes:
        tipo_count[s.tipo_servicio] = tipo_count.get(s.tipo_servicio, 0) + 1

    return {
        "total": total,
        "finalizadas": finalizadas,
        "programadas": programadas,
        "por_corregir": por_corregir,
        "pendientes": pendientes,
        "total_verificadas": total_verificadas,
        "horas_finalizadas": round(horas_finalizadas, 1),
        "tasa_cumplimiento": tasa,
        "promedio_horas_actividad": promedio,
        "asistentes": asistentes,
        "tendencia_mensual": tendencia,
        "tipo_count": tipo_count,
        "finalizadas_list": finalizadas_list,
    }


def _ranking_recreadores(db: Session, solicitudes: List[Solicitud], recreador_id: Optional[int]) -> List[Dict[str, Any]]:
    recreadores_map: Dict[int, Dict[str, Any]] = {}
    for s in solicitudes:
        ids_asignados = {r.id for r in s.recreadores}
        if s.recreador_id:
            ids_asignados.add(s.recreador_id)
        for rid in ids_asignados:
            if rid not in recreadores_map:
                user = db.query(User).filter(User.id == rid).first()
                recreadores_map[rid] = {
                    "id": rid,
                    "nombre": (user.full_name or user.username) if user else str(rid),
                    "total": 0,
                    "finalizadas": 0,
                    "programadas": 0,
                    "horas": 0.0,
                }
            recreadores_map[rid]["total"] += 1
            if s.estado in ESTADOS_FINALIZADAS:
                recreadores_map[rid]["finalizadas"] += 1
                recreadores_map[rid]["horas"] += _calc_hours(s.hora_inicio, s.hora_fin)
            elif s.estado in ESTADOS_PROGRAMADAS:
                recreadores_map[rid]["programadas"] += 1

    ranking = sorted(
        list(recreadores_map.values()),
        key=lambda item: (-item["finalizadas"], -item["total"], item["nombre"]),
    )
    for item in ranking:
        item["horas"] = round(item["horas"], 1)
        item["tasa_cumplimiento"] = round((item["finalizadas"] / item["total"]) * 100, 1) if item["total"] else 0.0
    if recreador_id:
        ranking = [r for r in ranking if r["id"] == recreador_id]
    return ranking


def _clave_empresa(sol: Solicitud, por_id: Dict[int, Empresa], por_nombre: Dict[str, Empresa]) -> Tuple[Optional[int], str]:
    if sol.empresa_id and sol.empresa_id in por_id:
        emp = por_id[sol.empresa_id]
        return emp.id, emp.nombre
    nombre = (sol.empresa or "").strip() or "Sin empresa"
    emp = por_nombre.get(_nombre_norm(nombre))
    if emp:
        return emp.id, emp.nombre
    return None, nombre


def _ranking_empresas(
    solicitudes: List[Solicitud],
    por_id: Dict[int, Empresa],
    por_nombre: Dict[str, Empresa],
) -> List[Dict[str, Any]]:
    empresas_map: Dict[str, Dict[str, Any]] = {}
    for s in solicitudes:
        emp_id, nombre = _clave_empresa(s, por_id, por_nombre)
        clave = f"id:{emp_id}" if emp_id else f"nombre:{_nombre_norm(nombre)}"
        if clave not in empresas_map:
            empresas_map[clave] = {
                "id": emp_id,
                "nombre": nombre,
                "total": 0,
                "finalizadas": 0,
                "programadas": 0,
                "horas": 0.0,
                "asistentes": 0,
            }
        empresas_map[clave]["total"] += 1
        empresas_map[clave]["asistentes"] += int(s.cantidad_personas or 0)
        if s.estado in ESTADOS_FINALIZADAS:
            empresas_map[clave]["finalizadas"] += 1
            empresas_map[clave]["horas"] += _calc_hours(s.hora_inicio, s.hora_fin)
        elif s.estado in ESTADOS_PROGRAMADAS:
            empresas_map[clave]["programadas"] += 1

    ranking = sorted(
        list(empresas_map.values()),
        key=lambda item: (-item["total"], -item["horas"], item["nombre"]),
    )
    for item in ranking:
        item["horas"] = round(item["horas"], 1)
        item["tasa_cumplimiento"] = round((item["finalizadas"] / item["total"]) * 100, 1) if item["total"] else 0.0
    return ranking


def _ranking_promotores(db: Session, solicitudes: List[Solicitud]) -> List[Dict[str, Any]]:
    creadores = {s.user_id for s in solicitudes if s.user_id}
    users = {
        u.id: u
        for u in db.query(User).filter(User.id.in_(list(creadores) or [-1])).all()
    }
    ranking_map: Dict[int, Dict[str, Any]] = {}
    for s in solicitudes:
        creador = users.get(s.user_id)
        if not creador or not es_promotor_comercial(creador):
            continue
        if creador.id not in ranking_map:
            ranking_map[creador.id] = {
                "id": creador.id,
                "nombre": creador.full_name or creador.username,
                "total": 0,
                "finalizadas": 0,
                "programadas": 0,
                "horas": 0.0,
            }
        ranking_map[creador.id]["total"] += 1
        if s.estado in ESTADOS_FINALIZADAS:
            ranking_map[creador.id]["finalizadas"] += 1
            ranking_map[creador.id]["horas"] += _calc_hours(s.hora_inicio, s.hora_fin)
        elif s.estado in ESTADOS_PROGRAMADAS:
            ranking_map[creador.id]["programadas"] += 1

    ranking = sorted(
        list(ranking_map.values()),
        key=lambda item: (-item["total"], -item["finalizadas"], item["nombre"]),
    )
    for item in ranking:
        item["horas"] = round(item["horas"], 1)
        item["tasa_cumplimiento"] = round((item["finalizadas"] / item["total"]) * 100, 1) if item["total"] else 0.0
    return ranking


def get_stats_panel(
    db: Session,
    current_user: User,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    tipo_servicio: Optional[str] = None,
    recreador_id: Optional[int] = None,
    empresa_id: Optional[int] = None,
    promotor_id: Optional[int] = None,
    area: Optional[str] = None,
    incluir_administrativo: bool = False,
) -> Dict[str, Any]:
    alcance = resolver_alcance_stats(current_user)
    area_norm = _resolver_area(alcance, area)

    if alcance["rol"] == "admin":
        alcance["alcance_badge"] = (
            "Consolidado · Empresarial" if area_norm == "empresarial" else "Consolidado · Recreación"
        )
        alcance["alcance_label"] = (
            "Consolidado empresarial" if area_norm == "empresarial" else "Consolidado del área"
        )

    # Filtros que ampliarían el alcance se ignoran: nunca se confía en el query param.
    recreador_filtro = recreador_id if (area_norm == "recreacion" and alcance["puede_filtrar_recreador"]) else None
    empresa_filtro = empresa_id if alcance["puede_filtrar_empresa"] else None
    promotor_filtro = None
    if promotor_id and _promotor_en_alcance(db, current_user, alcance, promotor_id):
        promotor_filtro = promotor_id

    base_q = excluir_administrativas(
        _query_alcance_stats(db, current_user, area_norm),
        incluir_administrativo,
    )
    if area_norm == "empresarial":
        base_q = base_q.filter(_filtro_solicitudes_empresariales(db))
    if recreador_filtro:
        base_q = base_q.filter(
            or_(
                Solicitud.recreador_id == recreador_filtro,
                Solicitud.recreadores.any(User.id == recreador_filtro),
            )
        )
    if empresa_filtro:
        empresa = db.query(Empresa).filter(Empresa.id == empresa_filtro).first()
        if empresa:
            base_q = base_q.filter(_filtro_empresa(empresa))
        else:
            base_q = base_q.filter(Solicitud.id == -1)
    if promotor_filtro:
        base_q = base_q.filter(Solicitud.user_id == promotor_filtro)

    tipos_q = _apply_filters(base_q, fecha_desde, fecha_hasta, None)
    tipos_servicio = sorted({
        row[0] for row in tipos_q.with_entities(Solicitud.tipo_servicio).all() if row[0]
    })

    filtered_q = _apply_filters(base_q, fecha_desde, fecha_hasta, tipo_servicio)
    solicitudes = filtered_q.order_by(Solicitud.fecha_evento.asc()).all()
    metricas = _metricas_comunes(solicitudes, fecha_desde, fecha_hasta)

    recreadores = []
    por_recreador: List[Dict[str, Any]] = []
    empresas: List[Dict[str, Any]] = []
    promotores: List[Dict[str, Any]] = []
    por_empresa: List[Dict[str, Any]] = []
    por_promotor: List[Dict[str, Any]] = []
    empresas_atendidas = 0
    empresas_registradas = 0
    cobertura_empresas = 0.0
    promedio_horas_empresa = 0.0

    if alcance["puede_filtrar_empresa"]:
        por_id_catalogo, _ = _catalogo_empresas(db)
        empresas = [{"id": e.id, "nombre": e.nombre} for e in por_id_catalogo.values()]
        empresas.sort(key=lambda item: item["nombre"])
    if alcance["puede_filtrar_promotor"]:
        promotores = _promotores_visibles(db, current_user, alcance)

    if area_norm == "recreacion":
        if alcance["puede_filtrar_recreador"]:
            recreadores = [
                {"id": u.id, "nombre": u.full_name or u.username}
                for u in db.query(User).filter(User.is_recreador == True, User.is_active == True).order_by(User.full_name).all()  # noqa: E712
            ]
            por_recreador = _ranking_recreadores(db, solicitudes, recreador_filtro)
    else:
        por_id, por_nombre = _catalogo_empresas(db)
        empresas_registradas = len(por_id)
        por_empresa = _ranking_empresas(solicitudes, por_id, por_nombre)
        empresas_atendidas = len(por_empresa)
        cobertura_empresas = (
            round((empresas_atendidas / empresas_registradas) * 100, 1) if empresas_registradas else 0.0
        )
        promedio_horas_empresa = (
            round(metricas["horas_finalizadas"] / empresas_atendidas, 1) if empresas_atendidas else 0.0
        )
        if alcance["rol"] != "promotor":
            por_promotor = _ranking_promotores(db, solicitudes)
            if promotor_filtro:
                por_promotor = [p for p in por_promotor if p["id"] == promotor_filtro]

    puede_filtrar_recreador = bool(area_norm == "recreacion" and alcance["puede_filtrar_recreador"])
    puede_filtrar_promotor = bool(alcance["puede_filtrar_promotor"])
    puede_filtrar_empresa = bool(alcance["puede_filtrar_empresa"])

    return {
        "alcance_rol": alcance["alcance_rol"],
        "alcance_label": alcance["alcance_label"],
        "alcance_badge": alcance["alcance_badge"],
        "rol": alcance["rol"],
        "cargo_label": alcance["cargo_label"],
        "area": area_norm,
        "areas_disponibles": alcance["areas_disponibles"],
        "puede_filtrar_recreador": puede_filtrar_recreador,
        "puede_filtrar_promotor": puede_filtrar_promotor,
        "puede_filtrar_empresa": puede_filtrar_empresa,
        "puede_alternar_area": alcance["puede_alternar_area"],
        "total_solicitudes": metricas["total"],
        "finalizadas": metricas["finalizadas"],
        "programadas": metricas["programadas"],
        "por_corregir": metricas["por_corregir"],
        "pendientes": metricas["pendientes"],
        "total_verificadas": metricas["total_verificadas"],
        "tasa_cumplimiento": metricas["tasa_cumplimiento"],
        "horas_finalizadas": metricas["horas_finalizadas"],
        "promedio_horas_actividad": metricas["promedio_horas_actividad"],
        "asistentes": metricas["asistentes"],
        "empresas_atendidas": empresas_atendidas,
        "empresas_registradas": empresas_registradas,
        "cobertura_empresas": cobertura_empresas,
        "promedio_horas_empresa": promedio_horas_empresa,
        "tendencia_mensual": metricas["tendencia_mensual"],
        "por_tipo_servicio": _agrupar_tipos(metricas["tipo_count"]),
        "tipos_servicio": tipos_servicio,
        "recreadores": recreadores,
        "por_recreador": por_recreador,
        "empresas": empresas,
        "promotores": promotores,
        "por_empresa": por_empresa,
        "por_promotor": por_promotor,
        "filtros_aplicados": {
            "fecha_desde": fecha_desde,
            "fecha_hasta": fecha_hasta,
            "tipo_servicio": tipo_servicio,
            "recreador_id": recreador_filtro,
            "empresa_id": empresa_filtro,
            "promotor_id": promotor_filtro,
            "area": area_norm,
        },
    }
