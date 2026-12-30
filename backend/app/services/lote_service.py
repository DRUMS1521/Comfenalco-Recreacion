"""Solicitudes masivas: misma empresa y actividad, varias fechas."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.core.estados import (
    ESTADO_CANCELADO,
    ESTADO_FINALIZADO,
    ESTADO_PENDIENTE,
    ESTADO_POR_CORREGIR,
    ESTADO_PROGRAMADO,
    ESTADO_VALIDACION,
    ESTADOS_HORAS_RECREADOR,
)
from app.core.roles import (
    es_gestor_comercial,
    es_jefe_mercadeo,
    es_promotor_comercial,
)
from app.models.lote import LoteSolicitud
from app.models.solicitud import Solicitud
from app.models.user import User
from app.schemas.lote import (
    FechaLoteOut,
    LoteResponse,
    ProgramarFechaLoteRequest,
    SolicitudMasivaCreate,
)
from app.schemas.solicitud import RecreadorInfo, SolicitudCreate, TIPOS_CLIENTE_PERSONA
from app.services.comercial_service import (
    confirmar_validacion,
    devolver_al_promotor,
    ids_promotores_de_gestor,
    iniciar_flujo_comercial,
)
from app.services.horas_utils import calc_hours_recreador, rango_semana
from app.services.solicitud_service import (
    ConflictoHorarioError,
    completar_datos_solicitud,
    conflictos_horario_recreadores,
    update_solicitud_estado,
)
ESTADOS_PENDIENTES_LOTE = {ESTADO_PENDIENTE, ESTADO_VALIDACION}
ESTADOS_PROGRAMADOS_LOTE = {ESTADO_PROGRAMADO, ESTADO_FINALIZADO}
ESTADOS_RECHAZADOS_LOTE = {ESTADO_POR_CORREGIR, "devuelta por recreacion"}


def _ahora() -> datetime:
    return datetime.now(timezone.utc)


def _siguiente_codigo(db: Session) -> str:
    year = datetime.now().year
    prefijo = f"LOTE-{year}-"
    ultimo = (
        db.query(LoteSolicitud)
        .filter(LoteSolicitud.codigo.like(f"{prefijo}%"))
        .order_by(LoteSolicitud.id.desc())
        .first()
    )
    secuencia = 1
    if ultimo and ultimo.codigo:
        try:
            secuencia = int(str(ultimo.codigo).split("-")[-1]) + 1
        except ValueError:
            secuencia = (db.query(LoteSolicitud).count() or 0) + 1
    return f"{prefijo}{secuencia:04d}"


def _puede_crear_masiva(user: User) -> bool:
    if not user:
        return False
    if user.is_admin or user.is_super_admin:
        return True
    return es_promotor_comercial(user) or es_gestor_comercial(user) or es_jefe_mercadeo(user)


def usuario_puede_ver_lote(db: Session, lote: LoteSolicitud, user: User) -> bool:
    if user.is_admin or user.is_super_admin or es_jefe_mercadeo(user):
        return True
    if es_promotor_comercial(user):
        return lote.created_by == user.id
    if es_gestor_comercial(user):
        if lote.created_by == user.id or lote.gestor_id == user.id:
            return True
        ids = set(ids_promotores_de_gestor(db, user.id))
        return lote.created_by in ids
    return lote.created_by == user.id


def _hijas(db: Session, lote_id: int) -> List[Solicitud]:
    return (
        db.query(Solicitud)
        .filter(Solicitud.lote_id == lote_id)
        .order_by(Solicitud.fecha_evento.asc(), Solicitud.id.asc())
        .all()
    )


def _conteos(hijas: List[Solicitud]) -> Dict[str, int]:
    return {
        "total_fechas": len(hijas),
        "programadas": sum(1 for s in hijas if s.estado == ESTADO_PROGRAMADO),
        "pendientes": sum(1 for s in hijas if s.estado == ESTADO_PENDIENTE),
        "pendientes_gestor": sum(1 for s in hijas if s.estado == ESTADO_VALIDACION),
        "rechazadas": sum(1 for s in hijas if s.estado in ESTADOS_RECHAZADOS_LOTE),
        "canceladas": sum(1 for s in hijas if s.estado == ESTADO_CANCELADO),
        "finalizadas": sum(1 for s in hijas if s.estado == ESTADO_FINALIZADO),
    }


def sincronizar_estado_lote(db: Session, lote: LoteSolicitud) -> LoteSolicitud:
    hijas = _hijas(db, lote.id)
    conteos = _conteos(hijas)
    lote.total_fechas = conteos["total_fechas"]
    pendientes = conteos["pendientes"] + conteos["pendientes_gestor"]
    hechas = conteos["programadas"] + conteos["finalizadas"]
    if not hijas:
        lote.estado = "cancelado"
    elif pendientes == 0 and hechas == 0 and conteos["canceladas"] == len(hijas):
        lote.estado = "cancelado"
    elif pendientes == 0 and conteos["rechazadas"] == len(hijas):
        lote.estado = "rechazado"
    elif pendientes == 0 and hechas > 0:
        lote.estado = "completado"
    elif hechas > 0 and pendientes > 0:
        lote.estado = "parcial"
    elif conteos["pendientes_gestor"] > 0 and conteos["pendientes"] == 0 and hechas == 0:
        lote.estado = "pendiente_gestor"
    elif conteos["rechazadas"] > 0 and pendientes == 0 and hechas == 0:
        lote.estado = "rechazado"
    else:
        lote.estado = "pendiente"
    lote.updated_at = _ahora()
    db.flush()
    return lote


def _serializar_fecha(sol: Solicitud) -> FechaLoteOut:
    recreadores = [
        RecreadorInfo(id=r.id, username=r.username, full_name=r.full_name)
        for r in (sol.recreadores or [])
    ]
    return FechaLoteOut(
        id=sol.id,
        fecha=sol.fecha_evento,
        hora_inicio=sol.hora_inicio,
        hora_fin=sol.hora_fin,
        estado=sol.estado,
        recreadores_asignados=recreadores,
    )


def serializar_lote(
    db: Session,
    lote: LoteSolicitud,
    *,
    incluir_fechas: bool = True,
    user: Optional[User] = None,
) -> LoteResponse:
    hijas = _hijas(db, lote.id)
    sincronizar_estado_lote(db, lote)
    conteos = _conteos(hijas)
    primera = hijas[0] if hijas else None
    empresa = (primera.empresa if primera else None) or lote.empresa_manual
    contacto = primera.contacto if primera else None
    telefono = primera.telefono_email if primera else None
    # El Promotor no recibe PII de contacto autocompletado en el detalle del lote
    # cuando consulta el catálogo; el detalle de sus propias solicitudes ya lo
    # trae porque él las radicó. Aquí se omite para roles sin detalle de empresas
    # solo si no es el creador. El creador sí ve el contacto de su radicación.
    if user and es_promotor_comercial(user) and lote.created_by != user.id:
        contacto = None
        telefono = None
    fechas = [_serializar_fecha(s) for s in hijas] if incluir_fechas else []
    return LoteResponse(
        id=lote.id,
        codigo=lote.codigo,
        empresa_id=lote.empresa_id,
        sucursal_id=lote.sucursal_id,
        empresa_manual=lote.empresa_manual,
        empresa=empresa,
        tipo_cliente=lote.tipo_cliente or "empresarial",
        tipo_servicio=lote.tipo_servicio,
        actividad=lote.actividad or lote.tipo_servicio,
        municipio=lote.municipio,
        direccion=lote.direccion,
        hora_inicio_base=lote.hora_inicio_base,
        hora_fin_base=lote.hora_fin_base,
        patron_recurrencia=lote.patron_recurrencia,
        total_fechas=conteos["total_fechas"],
        estado=lote.estado,
        observaciones=lote.observaciones,
        created_by=lote.created_by,
        gestor_id=lote.gestor_id,
        created_at=lote.created_at,
        updated_at=lote.updated_at,
        programadas=conteos["programadas"] + conteos["finalizadas"],
        pendientes=conteos["pendientes"],
        pendientes_gestor=conteos["pendientes_gestor"],
        rechazadas=conteos["rechazadas"],
        canceladas=conteos["canceladas"],
        finalizadas=conteos["finalizadas"],
        contacto=contacto,
        telefono_email=telefono,
        fechas=fechas,
        primera_fecha=hijas[0].fecha_evento if hijas else None,
        ultima_fecha=hijas[-1].fecha_evento if hijas else None,
    )


def crear_lote(db: Session, data: SolicitudMasivaCreate, user: User) -> LoteResponse:
    if not _puede_crear_masiva(user):
        raise PermissionError("No autorizado para crear solicitudes masivas")
    data.es_entre_areas = False
    data.area_solicitante = None
    data.asistentes_aprox = None

    tipo_cliente = (data.tipo_cliente or "empresarial").strip().lower()
    if tipo_cliente in TIPOS_CLIENTE_PERSONA:
        raise ValueError(
            "Las solicitudes de varias fechas solo están permitidas para clientes empresariales."
        )

    from app.services.empresa_service import (
        actualizar_sede_desde_solicitud,
        validar_sede_solicitud,
    )

    validar_sede_solicitud(db, data.empresa_id, data.sucursal_id, exigir_activa=True)
    data = completar_datos_solicitud(db, data)

    fechas_ordenadas = sorted(data.fechas, key=lambda item: item.fecha)
    lote = LoteSolicitud(
        codigo=_siguiente_codigo(db),
        empresa_id=data.empresa_id,
        sucursal_id=data.sucursal_id,
        empresa_manual=None if data.empresa_id else data.empresa,
        tipo_cliente=tipo_cliente,
        tipo_servicio=data.tipo_servicio,
        actividad=data.tipo_servicio,
        municipio=data.ciudad,
        direccion=data.direccion,
        hora_inicio_base=data.hora_inicio,
        hora_fin_base=data.hora_fin,
        patron_recurrencia=(data.patron_recurrencia or "").strip() or None,
        total_fechas=len(fechas_ordenadas),
        estado="pendiente_gestor" if es_promotor_comercial(user) else "pendiente",
        observaciones=data.observaciones,
        created_by=user.id,
        gestor_id=user.gestor_id if es_promotor_comercial(user) else (user.id if es_gestor_comercial(user) else None),
    )
    db.add(lote)
    db.flush()

    from app.services.historial_service import ACCION_CREADA, registrar_historial

    from app.services.empresa_service import datos_orm_solicitud

    payload_base = datos_orm_solicitud(data)

    primera_hija = None
    for item in fechas_ordenadas:
        campos = dict(payload_base)
        campos["fecha_evento"] = item.fecha
        campos["hora_inicio"] = item.hora_inicio or data.hora_inicio
        campos["hora_fin"] = item.hora_fin or data.hora_fin
        solicitud = Solicitud(**datos_orm_solicitud(SolicitudCreate(**campos)), user_id=user.id)
        solicitud.lote_id = lote.id
        db.add(solicitud)
        db.flush()
        registrar_historial(
            db,
            solicitud,
            user,
            ACCION_CREADA,
            estado_anterior=None,
            estado_nuevo=solicitud.estado or "pendiente",
            resumen=f"Solicitud creada en lote {lote.codigo}",
        )
        if es_promotor_comercial(user):
            iniciar_flujo_comercial(db, solicitud, user)
        elif es_gestor_comercial(user):
            solicitud.estado = ESTADO_PENDIENTE
            solicitud.gestor_id = user.id
            db.flush()
        elif es_jefe_mercadeo(user) or user.is_admin:
            solicitud.estado = ESTADO_PENDIENTE
            db.flush()
        if primera_hija is None:
            primera_hija = solicitud

    sincronizar_estado_lote(db, lote)
    actualizar_sede_desde_solicitud(db, data)
    db.commit()
    db.refresh(lote)

    if primera_hija is not None:
        try:
            from app.services.notificacion_service import notificar_solicitud_creada
            notificar_solicitud_creada(db, primera_hija, user)
            db.commit()
        except Exception as e:  # noqa: BLE001
            db.rollback()
            print(f"[NOTIF ERROR] No se pudo notificar el lote creado: {e}")
        try:
            from app.services.email_service import send_solicitud_email
            send_solicitud_email(primera_hija)
        except Exception as e:
            print(f"[EMAIL ERROR] No se pudo enviar el correo del lote: {e}")

    return serializar_lote(db, lote, user=user)


def listar_lotes(db: Session, user: User) -> List[LoteResponse]:
    query = db.query(LoteSolicitud).order_by(LoteSolicitud.id.desc())
    lotes = query.all()
    visibles = [lote for lote in lotes if usuario_puede_ver_lote(db, lote, user)]
    return [serializar_lote(db, lote, incluir_fechas=False, user=user) for lote in visibles]


def obtener_lote(db: Session, lote_id: int, user: User) -> LoteResponse:
    lote = db.query(LoteSolicitud).filter(LoteSolicitud.id == lote_id).first()
    if not lote:
        raise LookupError("Lote no encontrado")
    if not usuario_puede_ver_lote(db, lote, user):
        raise PermissionError("No autorizado")
    return serializar_lote(db, lote, user=user)


def _lote_o_404(db: Session, lote_id: int) -> LoteSolicitud:
    lote = db.query(LoteSolicitud).filter(LoteSolicitud.id == lote_id).first()
    if not lote:
        raise LookupError("Lote no encontrado")
    return lote


def revisar_lote_gestor(
    db: Session,
    lote_id: int,
    gestor: User,
    accion: str,
    excluir_solicitud_ids: Optional[List[int]] = None,
    motivo: Optional[str] = None,
) -> LoteResponse:
    if not es_gestor_comercial(gestor):
        raise PermissionError("Solo el Gestor Comercial puede validar lotes")
    lote = _lote_o_404(db, lote_id)
    if not usuario_puede_ver_lote(db, lote, gestor):
        raise PermissionError("Este lote no pertenece a tus promotores")

    hijas = _hijas(db, lote.id)
    pendientes = [s for s in hijas if s.estado == ESTADO_VALIDACION]
    if not pendientes:
        raise ValueError("Este lote no tiene fechas pendientes de validación")

    if accion == "devolver":
        motivo = (motivo or "").strip()
        if not motivo:
            raise ValueError("El motivo es obligatorio")
        for sol in pendientes:
            devolver_al_promotor(db, sol.id, gestor, motivo)
        lote = _lote_o_404(db, lote_id)
        sincronizar_estado_lote(db, lote)
        db.commit()
        db.refresh(lote)
        return serializar_lote(db, lote, user=gestor)

    excluir = set(excluir_solicitud_ids or [])
    ids_pendientes = {s.id for s in pendientes}
    invalidos = excluir - ids_pendientes
    if invalidos:
        raise ValueError("Solo se pueden excluir fechas pendientes de validación de este lote")

    for sol in pendientes:
        if sol.id in excluir:
            ids_previos = [r.id for r in (sol.recreadores or [])]
            if sol.recreador_id and sol.recreador_id not in ids_previos:
                ids_previos.append(sol.recreador_id)
            sol.estado = ESTADO_CANCELADO
            sol.motivo_cancelacion = "Excluida por el Gestor Comercial al aprobar el lote"
            db.flush()
            from app.services.notificacion_service import notificar_cancelacion_directa
            notificar_cancelacion_directa(
                db, sol, gestor, ids_previos, sol.motivo_cancelacion,
            )
        else:
            confirmar_validacion(db, sol.id, gestor)

    lote = _lote_o_404(db, lote_id)
    sincronizar_estado_lote(db, lote)
    db.commit()
    db.refresh(lote)
    return serializar_lote(db, lote, user=gestor)


def programar_fecha_lote(
    db: Session,
    lote_id: int,
    solicitud_id: int,
    admin: User,
    data: ProgramarFechaLoteRequest,
) -> Dict[str, Any]:
    if not (admin.is_admin or admin.is_super_admin):
        raise PermissionError("Solo Recreación puede programar fechas del lote")
    lote = _lote_o_404(db, lote_id)
    sol = db.query(Solicitud).filter(Solicitud.id == solicitud_id).first()
    if not sol or sol.lote_id != lote.id:
        raise LookupError("La fecha no pertenece a este lote")
    if sol.estado != ESTADO_PENDIENTE:
        raise ValueError("Solo se programan fechas pendientes del lote")

    if data.hora_inicio:
        sol.hora_inicio = data.hora_inicio
    if data.hora_fin:
        sol.hora_fin = data.hora_fin
    if data.hora_inicio and data.hora_fin and data.hora_fin <= data.hora_inicio:
        raise ValueError("La hora de fin debe ser mayor a la de inicio")
    if data.observaciones is not None:
        texto = str(data.observaciones).strip()
        sol.observaciones = texto or sol.observaciones
    db.flush()

    actualizada = update_solicitud_estado(
        db,
        sol.id,
        ESTADO_PROGRAMADO,
        data.recreador_ids,
        data.tipo_hora_extra,
        None,
        creado_por_id=admin.id,
        hora_inicio_recreador=data.hora_inicio_recreador,
        hora_fin_recreador=data.hora_fin_recreador,
        motivo_cambio_horario=data.motivo_cambio_horario,
        actor=admin,
    )
    lote = _lote_o_404(db, lote_id)
    sincronizar_estado_lote(db, lote)
    db.commit()
    db.refresh(lote)
    return {
        "lote": serializar_lote(db, lote, user=admin),
        "solicitud": actualizada,
    }


def devolver_lote(db: Session, lote_id: int, actor: User, motivo: str) -> LoteResponse:
    motivo = (motivo or "").strip()
    if not motivo:
        raise ValueError("El motivo es obligatorio")
    lote = _lote_o_404(db, lote_id)
    if not (actor.is_admin or actor.is_super_admin or es_gestor_comercial(actor)):
        raise PermissionError("No autorizado para devolver el lote")
    if es_gestor_comercial(actor) and not usuario_puede_ver_lote(db, lote, actor):
        raise PermissionError("Este lote no pertenece a tus promotores")

    hijas = _hijas(db, lote.id)
    afectadas = [s for s in hijas if s.estado in ESTADOS_PENDIENTES_LOTE]
    if not afectadas:
        raise ValueError("No hay fechas pendientes para devolver")

    from app.services.historial_service import ACCION_DEVUELTA, registrar_historial

    for sol in afectadas:
        anterior = sol.estado
        if actor.is_admin and anterior == ESTADO_PENDIENTE:
            from app.services.comercial_service import solicitud_es_comercial, recreacion_devuelve
            if solicitud_es_comercial(db, sol):
                recreacion_devuelve(db, sol, actor, motivo)
                continue
        sol.estado = ESTADO_POR_CORREGIR
        sol.motivo_devolucion = motivo
        sol.recreador_id = None
        sol.recreadores = []
        registrar_historial(
            db,
            sol,
            actor,
            ACCION_DEVUELTA,
            estado_anterior=anterior,
            estado_nuevo=ESTADO_POR_CORREGIR,
            motivo=motivo,
            resumen=f"Fecha del lote {lote.codigo} devuelta a Por corregir",
        )
    sincronizar_estado_lote(db, lote)
    db.commit()
    db.refresh(lote)
    return serializar_lote(db, lote, user=actor)


def cancelar_lote(db: Session, lote_id: int, actor: User, motivo: Optional[str] = None) -> LoteResponse:
    lote = _lote_o_404(db, lote_id)
    if not (
        actor.is_admin
        or actor.is_super_admin
        or es_gestor_comercial(actor)
        or lote.created_by == actor.id
    ):
        raise PermissionError("No autorizado para cancelar el lote")
    if es_gestor_comercial(actor) and not usuario_puede_ver_lote(db, lote, actor):
        raise PermissionError("Este lote no pertenece a tus promotores")

    hijas = _hijas(db, lote.id)
    afectadas = [s for s in hijas if s.estado in ESTADOS_PENDIENTES_LOTE]
    if not afectadas:
        raise ValueError("No hay fechas pendientes para cancelar")

    from app.services.historial_service import registrar_historial

    motivo_limpio = (motivo or "").strip() or "Cancelación de fechas pendientes del lote"
    for sol in afectadas:
        anterior = sol.estado
        ids_previos = [r.id for r in (sol.recreadores or [])]
        if sol.recreador_id and sol.recreador_id not in ids_previos:
            ids_previos.append(sol.recreador_id)
        sol.estado = ESTADO_CANCELADO
        sol.motivo_cancelacion = motivo_limpio
        sol.recreador_id = None
        sol.recreadores = []
        registrar_historial(
            db,
            sol,
            actor,
            "cancelada",
            estado_anterior=anterior,
            estado_nuevo=ESTADO_CANCELADO,
            motivo=motivo_limpio,
            resumen=f"Fecha pendiente del lote {lote.codigo} cancelada",
        )
        from app.services.notificacion_service import notificar_cancelacion_directa
        notificar_cancelacion_directa(db, sol, actor, ids_previos, motivo_limpio)
    sincronizar_estado_lote(db, lote)
    db.commit()
    db.refresh(lote)
    return serializar_lote(db, lote, user=actor)


def _exigir_admin_recreacion(user: User) -> None:
    if not (user.is_admin or user.is_super_admin):
        raise PermissionError("Solo Recreación puede consultar o programar disponibilidad del lote")


def _solicitud_del_lote(db: Session, lote: LoteSolicitud, solicitud_id: int) -> Solicitud:
    sol = db.query(Solicitud).filter(Solicitud.id == solicitud_id).first()
    if not sol or sol.lote_id != lote.id:
        raise LookupError("La fecha no pertenece a este lote")
    return sol


def _horas_semana_recreador(db: Session, recreador_id: int, fecha: str) -> float:
    desde, hasta = rango_semana(fecha)
    otras = (
        db.query(Solicitud)
        .filter(
            Solicitud.estado.in_(list(ESTADOS_HORAS_RECREADOR)),
            Solicitud.fecha_evento >= desde,
            Solicitud.fecha_evento <= hasta,
        )
        .all()
    )
    total = 0.0
    for sol in otras:
        ids = []
        if sol.recreador_id:
            ids.append(sol.recreador_id)
        ids.extend(r.id for r in (sol.recreadores or []))
        if recreador_id in ids:
            total += calc_hours_recreador(sol)
    return round(total, 2)


def disponibilidad_recreadores(
    db: Session,
    lote_id: int,
    user: User,
    solicitud_id: int,
    hora_inicio: Optional[str] = None,
    hora_fin: Optional[str] = None,
) -> Dict[str, Any]:
    _exigir_admin_recreacion(user)
    lote = _lote_o_404(db, lote_id)
    sol = _solicitud_del_lote(db, lote, solicitud_id)
    inicio = hora_inicio or sol.hora_inicio
    fin = hora_fin or sol.hora_fin
    if inicio and fin and fin <= inicio:
        raise ValueError("La hora de fin debe ser mayor a la de inicio")

    recreadores = (
        db.query(User)
        .filter(User.is_recreador == True, User.is_active == True)  # noqa: E712
        .all()
    )
    ids = [r.id for r in recreadores]
    conflictos = conflictos_horario_recreadores(
        db, sol, ids, hora_inicio=inicio, hora_fin=fin, fecha_evento=sol.fecha_evento
    )
    por_recreador: Dict[int, Dict[str, Any]] = {}
    for item in conflictos:
        rid = item["recreador_id"]
        if rid in por_recreador:
            continue
        otra = db.query(Solicitud).filter(Solicitud.id == item["solicitud_id"]).first()
        por_recreador[rid] = {
            "solicitud_id": item["solicitud_id"],
            "empresa": item["empresa"],
            "actividad": (otra.tipo_servicio if otra else None),
            "hora_inicio": item["hora_inicio"],
            "hora_fin": item["hora_fin"],
        }

    filas = []
    for rec in recreadores:
        conflicto = por_recreador.get(rec.id)
        filas.append({
            "id": rec.id,
            "nombre": rec.full_name or rec.username,
            "disponible": conflicto is None,
            "horas_semana": _horas_semana_recreador(db, rec.id, sol.fecha_evento),
            "conflicto": conflicto,
        })
    filas.sort(key=lambda item: (not item["disponible"], item["horas_semana"], item["nombre"] or ""))
    return {
        "lote_id": lote.id,
        "solicitud_id": sol.id,
        "fecha": sol.fecha_evento,
        "hora_inicio": inicio,
        "hora_fin": fin,
        "recreadores": filas,
    }


def disponibilidad_mes(
    db: Session,
    lote_id: int,
    user: User,
    mes: str,
    recreador_ids: List[int],
) -> Dict[str, Any]:
    _exigir_admin_recreacion(user)
    lote = _lote_o_404(db, lote_id)
    mes = (mes or "").strip()
    if len(mes) != 7 or mes[4] != "-":
        raise ValueError("El mes debe tener formato YYYY-MM")
    ids = list(dict.fromkeys(recreador_ids or []))
    if not ids:
        raise ValueError("Debes indicar al menos un recreador")

    pendientes = [
        s for s in _hijas(db, lote.id)
        if s.estado == ESTADO_PENDIENTE and (s.fecha_evento or "").startswith(mes)
    ]
    libres = []
    con_choque = []
    for sol in pendientes:
        conflictos = conflictos_horario_recreadores(
            db, sol, ids, hora_inicio=sol.hora_inicio, hora_fin=sol.hora_fin, fecha_evento=sol.fecha_evento
        )
        base = {
            "solicitud_id": sol.id,
            "fecha": sol.fecha_evento,
            "hora_inicio": sol.hora_inicio,
            "hora_fin": sol.hora_fin,
        }
        if not conflictos:
            libres.append(base)
            continue
        detalle = []
        vistos = set()
        for item in conflictos:
            clave = (item["recreador_id"], item["solicitud_id"])
            if clave in vistos:
                continue
            vistos.add(clave)
            otra = db.query(Solicitud).filter(Solicitud.id == item["solicitud_id"]).first()
            detalle.append({
                "recreador_id": item["recreador_id"],
                "nombre": item["nombre"],
                "solicitud_id": item["solicitud_id"],
                "empresa": item["empresa"],
                "actividad": otra.tipo_servicio if otra else None,
                "hora_inicio": item["hora_inicio"],
                "hora_fin": item["hora_fin"],
            })
        con_choque.append({**base, "choques": detalle})
    return {
        "lote_id": lote.id,
        "mes": mes,
        "recreador_ids": ids,
        "libres": libres,
        "con_choque": con_choque,
    }


def programar_mes_lote(
    db: Session,
    lote_id: int,
    admin: User,
    solicitud_ids: List[int],
    recreador_ids: List[int],
) -> Dict[str, Any]:
    _exigir_admin_recreacion(admin)
    lote = _lote_o_404(db, lote_id)
    ids_fecha = list(dict.fromkeys(solicitud_ids or []))
    ids_rec = list(dict.fromkeys(recreador_ids or []))
    if not ids_fecha or not ids_rec:
        raise ValueError("Debes indicar fechas libres y recreadores")

    hijas = {s.id: s for s in _hijas(db, lote.id)}
    for sid in ids_fecha:
        sol = hijas.get(sid)
        if not sol:
            raise LookupError("La fecha no pertenece a este lote")
        if sol.estado != ESTADO_PENDIENTE:
            raise ValueError("Solo se programan fechas pendientes del lote")
        from app.services.solicitud_service import exigir_sin_conflicto_horario
        exigir_sin_conflicto_horario(db, sol, ids_rec, sol.hora_inicio, sol.hora_fin, sol.fecha_evento)

    programadas = []
    for sid in ids_fecha:
        actualizada = update_solicitud_estado(
            db,
            sid,
            ESTADO_PROGRAMADO,
            ids_rec,
            None,
            None,
            creado_por_id=admin.id,
            actor=admin,
        )
        programadas.append(actualizada)

    lote = _lote_o_404(db, lote_id)
    sincronizar_estado_lote(db, lote)
    db.commit()
    db.refresh(lote)
    return {
        "lote": serializar_lote(db, lote, user=admin),
        "programadas": programadas,
    }


def mapa_codigos_lote(db: Session, lote_ids: List[int]) -> Dict[int, str]:
    ids = [i for i in set(lote_ids) if i]
    if not ids:
        return {}
    filas = db.query(LoteSolicitud.id, LoteSolicitud.codigo).filter(LoteSolicitud.id.in_(ids)).all()
    return {fila[0]: fila[1] for fila in filas}
