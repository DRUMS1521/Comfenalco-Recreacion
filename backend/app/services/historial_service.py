"""Bitácora inmutable del ciclo de vida de las solicitudes."""
from __future__ import annotations

import json
from datetime import date, datetime
from typing import Any, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo

from sqlalchemy import or_
from sqlalchemy.orm import Session, aliased, selectinload

from app.core.estados import ETIQUETAS_ESTADO
from app.core.roles import etiqueta_rol_usuario, puede_ver_historial_solicitudes
from app.models.empresa import Empresa
from app.models.solicitud import Solicitud, SolicitudEvento, SolicitudHistorial
from app.models.user import User
from app.services.solicitud_service import (
    get_solicitud_orm,
    solicitud_to_response,
    usuario_puede_ver_solicitud,
)

BOGOTA = ZoneInfo("America/Bogota")

PAGE_SIZE_DEFAULT = 25
PAGE_SIZE_MAX = 100

ACCION_CREADA = "creada"
ACCION_DEVUELTA = "devuelta"
ACCION_CORREGIDA = "corregida"
ACCION_APROBADA = "aprobada"
ACCION_ASIGNADA = "asignada"
ACCION_RECREADORES = "recreadores_modificados"
ACCION_JORNADA = "jornada_ajustada"
ACCION_REPROGRAMADA = "reprogramada"
ACCION_FINALIZADA = "finalizada"
ACCION_ESTADO = "estado_cambiado"
ACCION_BASE = "registro_base"

ETIQUETAS_ACCION = {
    ACCION_CREADA: "Solicitud creada",
    "radicada": "Solicitud radicada",
    "radicada_enlace": "Radicada vía enlace temporal",
    "confirmada_gestor": "Validación comercial aprobada",
    "devuelta_gestor": "Devuelta por el gestor",
    "devuelta_recreacion": "Devuelta por Recreación",
    "devuelta_al_promotor": "Devuelta al promotor",
    "solucionada_gestor": "Corregida por el gestor",
    "reenviada_promotor": "Corregida y reenviada",
    ACCION_DEVUELTA: "Devuelta para corregir",
    ACCION_CORREGIDA: "Solicitud corregida",
    ACCION_APROBADA: "Solicitud aprobada",
    ACCION_ASIGNADA: "Recreadores asignados",
    ACCION_RECREADORES: "Recreadores modificados",
    "horario_recreador_ajustado": "Jornada operativa ajustada",
    ACCION_JORNADA: "Jornada operativa ajustada",
    "reprogramacion_solicitada": "Reprogramación solicitada",
    "reprogramacion_aprobada_gestor": "Reprogramación aprobada por el gestor",
    "reprogramacion_rechazada_gestor": "Reprogramación rechazada por el gestor",
    "reprogramacion_aprobada_recreacion": "Reprogramación aprobada por Recreación",
    "reprogramacion_rechazada_recreacion": "Reprogramación rechazada por Recreación",
    "cancelacion_solicitada": "Cancelación solicitada",
    "cancelacion_aprobada_recreacion": "Cancelación aprobada por Recreación",
    "cancelacion_rechazada_recreacion": "Cancelación rechazada por Recreación",
    "recreador_desasignado": "Recreador desasignado",
    ACCION_REPROGRAMADA: "Solicitud reprogramada",
    ACCION_FINALIZADA: "Solicitud finalizada",
    ACCION_ESTADO: "Estado actualizado",
    ACCION_BASE: "Registro base de la solicitud",
}

CAMPOS_DIFF = (
    ("empresa", "Empresa"),
    ("fecha_evento", "Fecha"),
    ("hora_inicio", "Hora de inicio"),
    ("hora_fin", "Hora de fin"),
    ("ciudad", "Municipio"),
    ("direccion", "Dirección"),
    ("cantidad_recreadores", "Recreadores solicitados"),
    ("cantidad_personas", "Cantidad de personas"),
    ("tipo_publico", "Tipo de público"),
    ("tipo_servicio", "Actividad"),
    ("contacto", "Contacto"),
    ("telefono_email", "Teléfono / email"),
    ("telefono_email_2", "Contacto adicional"),
    ("observaciones", "Observaciones"),
    ("hora_inicio_recreador", "Inicio jornada recreador"),
    ("hora_fin_recreador", "Fin jornada recreador"),
)


def ahora_colombia() -> datetime:
    return datetime.now(BOGOTA)


def a_hora_colombia(valor: Optional[datetime]) -> Optional[datetime]:
    if valor is None:
        return None
    if valor.tzinfo is None:
        valor = valor.replace(tzinfo=ZoneInfo("UTC"))
    return valor.astimezone(BOGOTA)


def iso_colombia(valor: Optional[datetime]) -> Optional[str]:
    local = a_hora_colombia(valor)
    return local.isoformat() if local else None


def snapshot_campos(sol: Solicitud) -> Dict[str, Any]:
    return {campo: getattr(sol, campo, None) for campo, _ in CAMPOS_DIFF}


def diff_campos(antes: Dict[str, Any], despues: Dict[str, Any]) -> List[Dict[str, Any]]:
    cambios = []
    etiquetas = dict(CAMPOS_DIFF)
    for campo, etiqueta in CAMPOS_DIFF:
        previo = antes.get(campo)
        nuevo = despues.get(campo)
        if _norm(previo) == _norm(nuevo):
            continue
        cambios.append({
            "campo": campo,
            "etiqueta": etiqueta or etiquetas.get(campo, campo),
            "antes": _texto(previo),
            "despues": _texto(nuevo),
        })
    return cambios


def _norm(valor: Any) -> str:
    if valor is None:
        return ""
    return str(valor).strip()


def _texto(valor: Any) -> str:
    if valor is None:
        return "—"
    texto = str(valor).strip()
    return texto or "—"


def _nombres_recreadores(sol: Solicitud) -> List[str]:
    nombres = []
    for rec in sol.recreadores or []:
        nombres.append(rec.full_name or rec.username or f"#{rec.id}")
    if not nombres and sol.recreador_id:
        nombres.append(f"#{sol.recreador_id}")
    return nombres


def registrar_historial(
    db: Session,
    sol: Solicitud,
    actor: Optional[User],
    accion: str,
    estado_anterior: Optional[str] = None,
    estado_nuevo: Optional[str] = None,
    motivo: Optional[str] = None,
    cambios: Optional[Any] = None,
    resumen: Optional[str] = None,
) -> SolicitudHistorial:
    payload = None
    if cambios is not None:
        payload = json.dumps(cambios, ensure_ascii=False, default=str)
    fila = SolicitudHistorial(
        solicitud_id=sol.id,
        accion=accion,
        usuario_id=actor.id if actor else None,
        usuario_nombre=(actor.full_name or actor.username) if actor else None,
        usuario_rol=etiqueta_rol_usuario(actor),
        estado_anterior=estado_anterior,
        estado_nuevo=estado_nuevo if estado_nuevo is not None else sol.estado,
        motivo=(motivo or "").strip() or None,
        cambios_json=payload,
        resumen=resumen or _resumen_por_defecto(accion, estado_anterior, estado_nuevo or sol.estado, motivo, cambios),
        created_at=ahora_colombia(),
    )
    db.add(fila)
    return fila


def _resumen_por_defecto(
    accion: str,
    estado_anterior: Optional[str],
    estado_nuevo: Optional[str],
    motivo: Optional[str],
    cambios: Optional[Any],
) -> str:
    etiqueta = ETIQUETAS_ACCION.get(accion, accion.replace("_", " "))
    partes = [etiqueta]
    if estado_anterior and estado_nuevo and estado_anterior != estado_nuevo:
        partes.append(
            f"{ETIQUETAS_ESTADO.get(estado_anterior, estado_anterior)} → "
            f"{ETIQUETAS_ESTADO.get(estado_nuevo, estado_nuevo)}"
        )
    if isinstance(cambios, list) and cambios:
        diffs = [
            f"{c.get('etiqueta') or c.get('campo')}: {c.get('antes')} → {c.get('despues')}"
            for c in cambios
            if isinstance(c, dict)
        ]
        if diffs:
            partes.append("; ".join(diffs[:6]))
    elif isinstance(cambios, dict):
        fecha_antes = cambios.get("fecha_evento_anterior")
        fecha_nueva = cambios.get("fecha_evento_nueva")
        if fecha_antes or fecha_nueva:
            hora_antes = f"{cambios.get('hora_inicio_anterior') or ''}–{cambios.get('hora_fin_anterior') or ''}".strip("–")
            hora_nueva = f"{cambios.get('hora_inicio_nueva') or ''}–{cambios.get('hora_fin_nueva') or ''}".strip("–")
            partes.append(f"{fecha_antes or '—'} {hora_antes} → {fecha_nueva or '—'} {hora_nueva}".strip())
    if motivo:
        partes.append(f"Motivo: {motivo}")
    return ". ".join(p for p in partes if p)


def _parse_cambios(raw: Optional[str]) -> Any:
    if not raw:
        return None
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        return None


def historial_a_dict(fila: SolicitudHistorial, es_historico_base: bool = False) -> Dict[str, Any]:
    return {
        "id": fila.id,
        "solicitud_id": fila.solicitud_id,
        "accion": fila.accion,
        "accion_etiqueta": ETIQUETAS_ACCION.get(fila.accion, fila.accion.replace("_", " ")),
        "usuario_id": fila.usuario_id,
        "usuario_nombre": fila.usuario_nombre,
        "usuario_rol": fila.usuario_rol,
        "estado_anterior": fila.estado_anterior,
        "estado_nuevo": fila.estado_nuevo,
        "motivo": fila.motivo,
        "cambios": _parse_cambios(fila.cambios_json),
        "resumen": fila.resumen,
        "created_at": iso_colombia(fila.created_at),
        "es_historico_base": es_historico_base,
    }


def _evento_a_historial(db: Session, evento: SolicitudEvento) -> Dict[str, Any]:
    actor = db.query(User).filter(User.id == evento.actor_id).first() if evento.actor_id else None
    return {
        "id": f"evento-{evento.id}",
        "solicitud_id": evento.solicitud_id,
        "accion": evento.accion,
        "accion_etiqueta": ETIQUETAS_ACCION.get(evento.accion, evento.accion.replace("_", " ")),
        "usuario_id": evento.actor_id,
        "usuario_nombre": (actor.full_name or actor.username) if actor else None,
        "usuario_rol": etiqueta_rol_usuario(actor),
        "estado_anterior": evento.estado_anterior,
        "estado_nuevo": evento.estado_nuevo,
        "motivo": evento.motivo,
        "cambios": None,
        "resumen": _resumen_por_defecto(
            evento.accion, evento.estado_anterior, evento.estado_nuevo, evento.motivo, None
        ),
        "created_at": iso_colombia(evento.created_at),
        "es_historico_base": False,
        "origen": "solicitud_eventos",
    }


def _registro_base(db: Session, sol: Solicitud) -> Dict[str, Any]:
    creador = db.query(User).filter(User.id == sol.user_id).first() if sol.user_id else None
    created = iso_colombia(sol.created_at)
    return {
        "id": f"base-{sol.id}",
        "solicitud_id": sol.id,
        "accion": ACCION_BASE,
        "accion_etiqueta": ETIQUETAS_ACCION[ACCION_BASE],
        "usuario_id": sol.user_id,
        "usuario_nombre": (creador.full_name or creador.username) if creador else None,
        "usuario_rol": etiqueta_rol_usuario(creador),
        "estado_anterior": None,
        "estado_nuevo": sol.estado,
        "motivo": None,
        "cambios": None,
        "resumen": (
            "Registro base tomado de la fecha de creación real de la solicitud. "
            "No hay eventos detallados anteriores en la bitácora."
        ),
        "created_at": created,
        "updated_at": iso_colombia(sol.fecha_finalizacion) if sol.fecha_finalizacion else created,
        "es_historico_base": True,
    }


ACCIONES_DESASIGNACION_INTERNAS = {
    "recreador_desasignado",
    "desasignacion_recreador",
    "desasignacion",
}


def _puede_ver_desasignacion_en_historial(viewer) -> bool:
    from app.core.roles import puede_desasignar_recreador
    return puede_desasignar_recreador(viewer)


def _filtrar_historial_por_rol(
    historial: List[Dict[str, Any]],
    viewer=None,
) -> List[Dict[str, Any]]:
    """El motivo interno y la alerta urgente no salen de Recreación.

    El registro permanece íntegro en BD. Promotores y otros roles externos
    no reciben los eventos de desasignación.
    """
    if _puede_ver_desasignacion_en_historial(viewer):
        return historial
    return [
        item for item in historial
        if str(item.get("accion") or "") not in ACCIONES_DESASIGNACION_INTERNAS
    ]


def listar_historial_solicitud(
    db: Session,
    sol: Solicitud,
    viewer=None,
) -> List[Dict[str, Any]]:
    filas = (
        db.query(SolicitudHistorial)
        .filter(SolicitudHistorial.solicitud_id == sol.id)
        .order_by(SolicitudHistorial.created_at.asc(), SolicitudHistorial.id.asc())
        .all()
    )
    if filas:
        return _filtrar_historial_por_rol([historial_a_dict(f) for f in filas], viewer)

    eventos = (
        db.query(SolicitudEvento)
        .filter(SolicitudEvento.solicitud_id == sol.id)
        .order_by(SolicitudEvento.created_at.asc(), SolicitudEvento.id.asc())
        .all()
    )
    historial = [_registro_base(db, sol)]
    historial.extend(_evento_a_historial(db, ev) for ev in eventos)
    return _filtrar_historial_por_rol(historial, viewer)


def detalle_solicitud_con_historial(
    db: Session,
    solicitud_id: int,
    viewer=None,
) -> Optional[Dict[str, Any]]:
    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        return None
    data = solicitud_to_response(sol, db, viewer=viewer).model_dump()
    empresa_nit = None
    sucursal_nombre = None
    empresa = None
    if sol.empresa_id:
        empresa = db.query(Empresa).filter(Empresa.id == sol.empresa_id).first()
    if empresa is None and sol.empresa:
        empresa = db.query(Empresa).filter(Empresa.nombre == sol.empresa).first()
        if empresa is None:
            empresa = (
                db.query(Empresa)
                .filter(Empresa.nombre.ilike(sol.empresa.strip()))
                .first()
            )
    if empresa:
        empresa_nit = empresa.nit
    if sol.sucursal_id:
        from app.models.empresa import EmpresaSucursal
        sucursal = db.query(EmpresaSucursal).filter(EmpresaSucursal.id == sol.sucursal_id).first()
        if sucursal:
            sucursal_nombre = sucursal.direccion
    data["empresa_nit"] = empresa_nit
    data["sucursal_nombre"] = sucursal_nombre
    data["historial"] = listar_historial_solicitud(db, sol, viewer=viewer)
    data["eventos_count"] = len(data["historial"])
    return data


def _conteos_historial(db: Session, ids: List[int]) -> Dict[int, int]:
    if not ids:
        return {}
    from sqlalchemy import func
    filas = (
        db.query(SolicitudHistorial.solicitud_id, func.count(SolicitudHistorial.id))
        .filter(SolicitudHistorial.solicitud_id.in_(ids))
        .group_by(SolicitudHistorial.solicitud_id)
        .all()
    )
    conteos = {sid: int(n) for sid, n in filas}
    faltan = [sid for sid in ids if sid not in conteos]
    if faltan:
        eventos = (
            db.query(SolicitudEvento.solicitud_id, func.count(SolicitudEvento.id))
            .filter(SolicitudEvento.solicitud_id.in_(faltan))
            .group_by(SolicitudEvento.solicitud_id)
            .all()
        )
        eventos_map = {sid: int(n) for sid, n in eventos}
        for sid in faltan:
            conteos[sid] = 1 + eventos_map.get(sid, 0)
    return conteos


def _filtro_busqueda(db: Session, query, q: Optional[str]):
    texto = (q or "").strip()
    if not texto:
        return query
    compacto = texto[1:] if texto.startswith("#") else texto
    if compacto.isdigit():
        return query.filter(Solicitud.id == int(compacto))

    like = f"%{texto}%"
    nit_like = f"%{compacto}%"
    creador = aliased(User)
    query = (
        query.outerjoin(creador, Solicitud.user_id == creador.id)
        .outerjoin(Empresa, Solicitud.empresa_id == Empresa.id)
    )
    condiciones = [
        Solicitud.empresa.ilike(like),
        Solicitud.contacto.ilike(like),
        Solicitud.tipo_servicio.ilike(like),
        Solicitud.ciudad.ilike(like),
        creador.full_name.ilike(like),
        creador.username.ilike(like),
        Empresa.nombre.ilike(like),
        Empresa.nit.ilike(nit_like),
        Solicitud.recreadores.any(
            or_(User.full_name.ilike(like), User.username.ilike(like))
        ),
    ]
    # Solicitudes históricas pueden no tener empresa_id: el NIT se resuelve
    # también por el nombre guardado en la solicitud.
    nombres_por_nit = [
        nombre for (nombre,) in db.query(Empresa.nombre).filter(Empresa.nit.ilike(nit_like)).all()
        if nombre
    ]
    if nombres_por_nit:
        condiciones.append(Solicitud.empresa.in_(nombres_por_nit))
        for nombre in nombres_por_nit:
            condiciones.append(Solicitud.empresa.ilike(f"%{nombre}%"))
    return query.filter(or_(*condiciones))


def _validar_fecha(valor: Optional[str], campo: str) -> Optional[str]:
    if not valor:
        return None
    texto = str(valor).strip()
    if not texto:
        return None
    try:
        return date.fromisoformat(texto[:10]).isoformat()
    except ValueError as exc:
        raise ValueError(f"{campo} debe tener formato YYYY-MM-DD") from exc


def listar_solicitudes_historial(
    db: Session,
    page: int = 1,
    page_size: int = PAGE_SIZE_DEFAULT,
    estado: Optional[str] = None,
    q: Optional[str] = None,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
) -> Dict[str, Any]:
    page = max(1, int(page or 1))
    page_size = min(PAGE_SIZE_MAX, max(1, int(page_size or PAGE_SIZE_DEFAULT)))
    fecha_desde = _validar_fecha(fecha_desde, "fecha_desde")
    fecha_hasta = _validar_fecha(fecha_hasta, "fecha_hasta")

    query = db.query(Solicitud).options(selectinload(Solicitud.recreadores))
    if estado and estado.strip() and estado.strip().lower() not in ("todas", "todos"):
        query = query.filter(Solicitud.estado == estado.strip())
    if fecha_desde:
        query = query.filter(Solicitud.fecha_evento >= fecha_desde)
    if fecha_hasta:
        query = query.filter(Solicitud.fecha_evento <= fecha_hasta)
    query = _filtro_busqueda(db, query, q)

    total = query.distinct().count()
    pages = (total + page_size - 1) // page_size if total else 0
    items_orm = (
        query.distinct()
        .order_by(Solicitud.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    ids = [s.id for s in items_orm]
    conteos = _conteos_historial(db, ids)
    creadores = {}
    user_ids = {s.user_id for s in items_orm if s.user_id}
    if user_ids:
        creadores = {u.id: u for u in db.query(User).filter(User.id.in_(user_ids)).all()}
    empresas = {}
    empresa_ids = {s.empresa_id for s in items_orm if s.empresa_id}
    if empresa_ids:
        empresas = {e.id: e for e in db.query(Empresa).filter(Empresa.id.in_(empresa_ids)).all()}

    items = []
    for sol in items_orm:
        creador = creadores.get(sol.user_id)
        empresa = empresas.get(sol.empresa_id) if sol.empresa_id else None
        items.append({
            "id": sol.id,
            "empresa": sol.empresa,
            "empresa_nit": empresa.nit if empresa else None,
            "tipo_servicio": sol.tipo_servicio,
            "fecha_evento": sol.fecha_evento,
            "hora_inicio": sol.hora_inicio,
            "hora_fin": sol.hora_fin,
            "hora_inicio_recreador": sol.hora_inicio_recreador,
            "hora_fin_recreador": sol.hora_fin_recreador,
            "ciudad": sol.ciudad,
            "estado": sol.estado,
            "contacto": sol.contacto,
            "user_full_name": (creador.full_name or creador.username) if creador else None,
            "recreadores_asignados": [
                {"id": r.id, "username": r.username, "full_name": r.full_name}
                for r in (sol.recreadores or [])
            ],
            "eventos_count": conteos.get(sol.id, 1),
            "created_at": iso_colombia(sol.created_at),
        })

    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "pages": pages,
        "total_pages": pages,
    }


def exigir_acceso_historial(user: User) -> None:
    if not puede_ver_historial_solicitudes(user):
        raise PermissionError("No autorizado")


def exigir_acceso_historial_solicitud(db: Session, user: User, solicitud_id: int) -> None:
    """La línea de tiempo de UNA solicitud la ve quien puede ver esa solicitud."""
    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        raise LookupError("Solicitud no encontrada")
    if not usuario_puede_ver_solicitud(sol, user, db):
        raise PermissionError("No autorizado")
