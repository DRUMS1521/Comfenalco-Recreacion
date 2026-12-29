from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlalchemy.orm import Session
from typing import List, Optional
from app.core.database import get_db
from app.schemas.lote import LoteResponse, SolicitudMasivaCreate
from app.schemas.solicitud import (
    SolicitudCreate,
    SolicitudResponse,
    SolicitudUpdate,
    FinalizarRequest,
    PaginaSolicitudes,
    ResumenSolicitudes,
    KpisSolicitudes,
    ValidacionAsignacion,
    MotivoRequest,
    ReprogramacionAprobarRecreacion,
    DesasignarRecreadorRequest,
)
from app.services.auth_service import get_current_user
from app.services.solicitud_service import (
    create_solicitud,
    get_solicitudes,
    get_solicitudes_paginadas,
    get_resumen_solicitudes,
    get_kpis_solicitudes,
    get_solicitud_orm,
    solicitud_to_response,
    update_solicitud_estado,
    validar_asignacion,
    resolver_horario_asignacion,
    finalizar_solicitud,
    usuario_puede_ver_solicitud,
    ConflictoHorarioError,
)
from app.models.user import User
from app.core.config import settings
from app.core.estados import (
    ESTADO_CANCELACION_POR_APROBAR,
    ESTADO_CANCELADO,
    ESTADO_POR_CORREGIR,
    ESTADO_PROGRAMADO,
    ESTADO_REPROG_RECREACION,
    ESTADOS_OCULTOS_RECREACION,
)
from app.services.reprogramacion_service import (
    aprobar_reprogramacion_recreacion,
    listar_reprogramaciones_recreacion,
    rechazar_reprogramacion_recreacion,
    rechazo_reprogramacion_pendiente,
)
from app.services.cancelacion_service import (
    aprobar_cancelacion,
    cancelar_directo,
    listar_cancelaciones_recreacion,
    rechazar_cancelacion,
)
from app.core.roles import es_rol_comercial
from app.services.comercial_service import (
    aplicar_alcance_comercial,
    ocultar_de_recreacion,
    recreacion_devuelve,
    solicitud_es_comercial,
)
from app.services.solicitud_service import get_solicitud_orm as _get_sol
from app.services.lote_service import crear_lote

router = APIRouter(prefix="/solicitudes", tags=["solicitudes"])

# Por defecto se ocultan las solicitudes administrativas (ruido de la migración
# del cronograma). Se puede invertir el criterio con EXCLUIR_ADMINISTRATIVAS_POR_DEFECTO=false
# o pedirlas explícitamente con ?incluir_administrativo=true.
ADMIN_POR_DEFECTO = not settings.EXCLUIR_ADMINISTRATIVAS_POR_DEFECTO


def _alcance(current_user: User):
    """Argumentos de alcance por rol para las consultas de listado."""
    if current_user.is_admin:
        return {}
    if current_user.is_recreador:
        return {"recreador_id": current_user.id}
    return {"user_id": current_user.id}


def _incluir_admin(
    incluir_administrativo: Optional[bool],
    incluir_administrativas: Optional[bool],
) -> bool:
    if incluir_administrativas is not None:
        return incluir_administrativas
    if incluir_administrativo is not None:
        return incluir_administrativo
    return ADMIN_POR_DEFECTO


def _sort_dir(sort_dir: Optional[str], orden: Optional[str]) -> str:
    if sort_dir:
        valor = sort_dir.strip().lower()
        if valor in ("asc", "desc"):
            return valor
        raise HTTPException(status_code=400, detail="sort_dir debe ser asc o desc")
    if orden:
        valor = orden.strip().lower()
        if valor in ("fecha_desc", "desc"):
            return "desc"
        if valor in ("fecha_asc", "asc"):
            return "asc"
        raise HTTPException(status_code=400, detail="orden debe ser fecha_asc o fecha_desc")
    return "asc"


@router.post("/masiva", response_model=LoteResponse, status_code=status.HTTP_201_CREATED)
def crear_solicitud_masiva(
    payload: SolicitudMasivaCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return crear_lote(db, payload, current_user)
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/", response_model=SolicitudResponse, status_code=status.HTTP_201_CREATED)
def crear_solicitud(
    solicitud: SolicitudCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
):
    try:
        return create_solicitud(db, solicitud, current_user.id, idempotency_key)
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


# ── Rutas estáticas ANTES de /{solicitud_id} para que FastAPI no intente
#    interpretarlas como un id numérico. ─────────────────────────────────────

@router.get("/paginadas", response_model=PaginaSolicitudes)
def listar_solicitudes_paginadas(
    page: int = Query(1, ge=1),
    page_size: int = Query(20),
    estado: Optional[str] = None,
    tipo_solicitud: str = Query("todas"),
    q: Optional[str] = None,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    sort_dir: Optional[str] = Query(None, pattern="^(asc|desc)$"),
    orden: Optional[str] = None,
    incluir_administrativo: Optional[bool] = Query(None),
    incluir_administrativas: Optional[bool] = Query(None),
    alerta_sin_recreador: Optional[bool] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Listado paginado en servidor. Sustituye al listado completo para la vista
    de lista del admin: filtra, cuenta y ordena en la base de datos."""
    try:
        return get_solicitudes_paginadas(
            db,
            page=page,
            page_size=page_size,
            estado=estado,
            tipo_solicitud=tipo_solicitud,
            search=q,
            fecha_desde=fecha_desde,
            fecha_hasta=fecha_hasta,
            sort_dir=_sort_dir(sort_dir, orden),
            incluir_administrativo=_incluir_admin(incluir_administrativo, incluir_administrativas),
            current_user=current_user,
            alerta_sin_recreador=alerta_sin_recreador,
            **_alcance(current_user),
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/kpis", response_model=KpisSolicitudes)
def kpis_solicitudes(
    incluir_administrativo: Optional[bool] = Query(None),
    incluir_administrativas: Optional[bool] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Conteos de las tarjetas, calculados con COUNT/GROUP BY."""
    return get_kpis_solicitudes(
        db,
        incluir_administrativo=_incluir_admin(incluir_administrativo, incluir_administrativas),
        current_user=current_user,
        **_alcance(current_user),
    )


@router.get("/reprogramaciones")
def bandeja_reprogramaciones(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Solo Recreación ve esta bandeja")
    return listar_reprogramaciones_recreacion(db, viewer=current_user)


@router.get("/cancelaciones")
def bandeja_cancelaciones(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Solo Recreación ve esta bandeja")
    return listar_cancelaciones_recreacion(db, viewer=current_user)


@router.get("/resumen", response_model=ResumenSolicitudes)
def resumen_solicitudes(
    incluir_administrativo: Optional[bool] = Query(None),
    incluir_administrativas: Optional[bool] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Conteos por estado y finalizadas de la semana, calculados con GROUP BY."""
    return get_resumen_solicitudes(
        db,
        incluir_administrativo=_incluir_admin(incluir_administrativo, incluir_administrativas),
        current_user=current_user,
        **_alcance(current_user),
    )


@router.get("/", response_model=List[SolicitudResponse])
def listar_solicitudes(
    estado: Optional[str] = None,
    q: Optional[str] = None,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    sort_dir: str = Query("asc", pattern="^(asc|desc)$"),
    incluir_administrativo: Optional[bool] = Query(None),
    incluir_administrativas: Optional[bool] = Query(None),
    limit: int = Query(500, ge=1, le=2000),
    offset: int = Query(0, ge=0),
    alerta_sin_recreador: Optional[bool] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Listado completo con filtros opcionales. Se mantiene por compatibilidad
    (calendarios y validación de asignaciones lo usan con rango de fechas)."""
    try:
        return get_solicitudes(
            db,
            estado=estado,
            search=q,
            fecha_desde=fecha_desde,
            fecha_hasta=fecha_hasta,
            sort_dir=sort_dir,
            incluir_administrativo=_incluir_admin(incluir_administrativo, incluir_administrativas),
            current_user=current_user,
            alerta_sin_recreador=alerta_sin_recreador,
            limit=limit,
            offset=offset,
            **_alcance(current_user),
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/{solicitud_id}", response_model=SolicitudResponse)
def obtener_solicitud(
    solicitud_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        raise HTTPException(status_code=404, detail="Solicitud no encontrada")
    # Comprueba también la asignación many-to-many (no solo el recreador primario).
    if not usuario_puede_ver_solicitud(sol, current_user, db):
        raise HTTPException(status_code=403, detail="No autorizado")
    return solicitud_to_response(sol, db, viewer=current_user)


@router.get("/{solicitud_id}/validacion", response_model=ValidacionAsignacion)
def validar_asignacion_solicitud(
    solicitud_id: int,
    recreador_ids: str = Query("", description="Ids de recreador separados por coma, ej: 3,7"),
    hora_inicio_recreador: Optional[str] = Query(None, description="Hora de inicio operativa propuesta (HH:MM)"),
    hora_fin_recreador: Optional[str] = Query(None, description="Hora de fin operativa propuesta (HH:MM)"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Horas semanales y conflictos de horario de los recreadores candidatos.

    Lo usa el modal de cambio de estado para avisar antes de programar, sin
    necesidad de descargar todas las solicitudes en el navegador."""
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="No autorizado")

    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        raise HTTPException(status_code=404, detail="Solicitud no encontrada")

    ids = []
    for token in recreador_ids.split(","):
        token = token.strip()
        if not token:
            continue
        if not token.isdigit():
            raise HTTPException(status_code=400, detail=f"Id de recreador inválido: {token}")
        ids.append(int(token))

    try:
        if hora_inicio_recreador or hora_fin_recreador:
            resolver_horario_asignacion(sol, hora_inicio_recreador, hora_fin_recreador)
        return validar_asignacion(
            db, sol, ids,
            hora_inicio_recreador=hora_inicio_recreador,
            hora_fin_recreador=hora_fin_recreador,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.patch("/{solicitud_id}/finalizar", response_model=SolicitudResponse)
def finalizar(
    solicitud_id: int,
    data: FinalizarRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not current_user.is_recreador and not current_user.is_admin:
        raise HTTPException(status_code=403, detail="No autorizado")
    try:
        result = finalizar_solicitud(
            db, solicitud_id,
            recreador_id=current_user.id,
            observacion=data.observacion or "",
            skip_auth=current_user.is_admin,
        )
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    if not result:
        raise HTTPException(status_code=404, detail="Solicitud no encontrada")
    return result


@router.patch("/{solicitud_id}/estado", response_model=SolicitudResponse)
def cambiar_estado(
    solicitud_id: int,
    data: SolicitudUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if data.hora_inicio_recreador or data.hora_fin_recreador:
        if not current_user.is_admin:
            raise HTTPException(status_code=403, detail="No autorizado")
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="No autorizado")
    actual = get_solicitud_orm(db, solicitud_id)
    if not actual:
        raise HTTPException(status_code=404, detail="Solicitud no encontrada")
    if actual.estado in ESTADOS_OCULTOS_RECREACION:
        raise HTTPException(
            status_code=400,
            detail="Esta solicitud aún está en el circuito comercial",
        )
    if rechazo_reprogramacion_pendiente(actual):
        raise HTTPException(
            status_code=400,
            detail="Esta solicitud está por corregir tras un rechazo de reprogramación; define una nueva fecha",
        )
    if actual.estado in {ESTADO_CANCELACION_POR_APROBAR, ESTADO_CANCELADO}:
        raise HTTPException(
            status_code=400,
            detail="Esta solicitud está en el circuito de cancelación; usa aprobar o rechazar cancelación",
        )
    if actual.estado == ESTADO_REPROG_RECREACION and data.estado == ESTADO_PROGRAMADO:
        try:
            return aprobar_reprogramacion_recreacion(
                db,
                solicitud_id,
                current_user,
                ReprogramacionAprobarRecreacion(
                    recreador_ids=data.recreador_ids or [],
                    tipo_hora_extra=data.tipo_hora_extra,
                    horas_extra=data.horas_extra,
                    hora_inicio_recreador=data.hora_inicio_recreador,
                    hora_fin_recreador=data.hora_fin_recreador,
                    motivo_cambio_horario=data.motivo_cambio_horario,
                ),
            )
        except PermissionError as e:
            raise HTTPException(status_code=403, detail=str(e))
        except ConflictoHorarioError as e:
            raise HTTPException(status_code=409, detail=str(e))
        except (LookupError, ValueError) as e:
            raise HTTPException(status_code=400, detail=str(e))
    if actual.estado == ESTADO_REPROG_RECREACION and data.estado != ESTADO_PROGRAMADO:
        raise HTTPException(
            status_code=400,
            detail="Una reprogramación se aprueba reasignando recreadores o se rechaza con motivo",
        )
    # Recreación devuelve una solicitud comercial al Gestor, no al Promotor.
    if data.estado == ESTADO_POR_CORREGIR and solicitud_es_comercial(db, actual):
        try:
            recreacion_devuelve(db, actual, current_user, data.motivo)
            db.commit()
            db.refresh(actual)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))
        return solicitud_to_response(actual, db, viewer=current_user)
    try:
        sol = update_solicitud_estado(
            db,
            solicitud_id,
            data.estado,
            data.recreador_ids,
            data.tipo_hora_extra,
            data.horas_extra,
            creado_por_id=current_user.id,
            hora_inicio_recreador=data.hora_inicio_recreador,
            hora_fin_recreador=data.hora_fin_recreador,
            motivo_cambio_horario=data.motivo_cambio_horario,
            actor=current_user,
            motivo=data.motivo,
        )
    except ConflictoHorarioError as e:
        raise HTTPException(status_code=409, detail=str(e))
    except ValueError as e:
        # Asignación inválida (sin recreadores, ids inexistentes o inactivos).
        raise HTTPException(status_code=400, detail=str(e))
    if not sol:
        raise HTTPException(status_code=404, detail="Solicitud no encontrada")
    return sol


@router.post("/{solicitud_id}/desasignar-recreador", response_model=SolicitudResponse)
def desasignar_recreador_solicitud(
    solicitud_id: int,
    data: DesasignarRecreadorRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.desasignacion_service import desasignar_recreador

    try:
        return desasignar_recreador(
            db,
            solicitud_id,
            current_user,
            data.recreador_id,
            data.motivo,
            data.detalle_motivo,
        )
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{solicitud_id}/cancelacion/directa", response_model=SolicitudResponse)
def recreacion_cancela_directo(
    solicitud_id: int,
    data: MotivoRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return cancelar_directo(db, solicitud_id, current_user, data.motivo)
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{solicitud_id}/cancelacion/aprobar", response_model=SolicitudResponse)
def recreacion_aprueba_cancelacion(
    solicitud_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return aprobar_cancelacion(db, solicitud_id, current_user)
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{solicitud_id}/cancelacion/rechazar", response_model=SolicitudResponse)
def recreacion_rechaza_cancelacion(
    solicitud_id: int,
    data: MotivoRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return rechazar_cancelacion(db, solicitud_id, current_user, data.motivo)
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{solicitud_id}/reprogramacion/aprobar", response_model=SolicitudResponse)
def recreacion_aprueba_reprogramacion(
    solicitud_id: int,
    data: ReprogramacionAprobarRecreacion,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return aprobar_reprogramacion_recreacion(db, solicitud_id, current_user, data)
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ConflictoHorarioError as e:
        raise HTTPException(status_code=409, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/{solicitud_id}/reprogramacion/rechazar", response_model=SolicitudResponse)
def recreacion_rechaza_reprogramacion(
    solicitud_id: int,
    data: MotivoRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return rechazar_reprogramacion_recreacion(db, solicitud_id, current_user, data.motivo)
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except LookupError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ConflictoHorarioError as e:
        raise HTTPException(status_code=409, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
