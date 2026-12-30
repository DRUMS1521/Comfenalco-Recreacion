from sqlalchemy.orm import Session, selectinload
from sqlalchemy import or_, and_, func as sqlfunc
from sqlalchemy.sql import func
from typing import Optional, List, Dict, Any, Tuple
from datetime import date, datetime, timedelta, timezone
from sqlalchemy.exc import IntegrityError
from app.models.solicitud import (
    Solicitud,
    SolicitudIdempotencia,
    SolicitudEvento,
)
from app.models.user import User
from app.models.hora_extra import HorasExtraClasificada
from app.schemas.solicitud import (
    SolicitudCampos,
    SolicitudCreate,
    SolicitudResponse,
    RecreadorInfo,
    ReprogramacionOut,
)
from app.core.estados import (
    ESTADO_CANCELACION_POR_APROBAR,
    ESTADO_CANCELADO,
    ESTADO_POR_CORREGIR,
    ESTADO_REPROG_COMERCIAL,
    ESTADO_REPROG_RECREACION,
    ESTADOS_HORAS_RECREADOR,
    PREFIJO_RECHAZO_REPROGRAMACION,
    ACCION_REPROGRAMACION_SOLICITADA,
    ACCION_REPROGRAMACION_APROBADA_GESTOR,
    ACCION_REPROGRAMACION_RECHAZADA_GESTOR,
    ACCION_REPROGRAMACION_APROBADA_RECREACION,
    ACCION_REPROGRAMACION_RECHAZADA_RECREACION,
    ACCION_HORARIO_RECREADOR_AJUSTADO,
)
from app.core.origen_calendario import origen_calendario
from app.services.email_service import send_solicitud_email
from app.services.horas_utils import (
    LIMITE_HORAS_SEMANALES,
    calc_hours,
    calc_hours_recreador,
    horario_efectivo_de,
    horario_efectivo_recreador,
    rango_semana,
    turnos_se_solapan,
)

class ConflictoHorarioError(Exception):
    """Un recreador quedaría con dos actividades activas solapadas."""


def puede_ver_alerta_sin_recreador(user: Optional[User]) -> bool:
    from app.core.roles import puede_desasignar_recreador
    return puede_desasignar_recreador(user)


# Tamaño de página por defecto y valores aceptados en el listado paginado.
PAGE_SIZE_DEFAULT = 20
PAGE_SIZE_MAX = 100
PAGE_SIZES_PERMITIDOS = (10, 20, 50, 100)
TIPOS_SOLICITUD = (
    "todas", "nuevas", "reprogramaciones", "por_programar", "por_reprogramar",
    "por_cancelar", "cancelaciones",
)
ALIAS_TIPO_SOLICITUD = {
    "nuevas": "por_programar",
    "reprogramaciones": "por_reprogramar",
    "cancelaciones": "por_cancelar",
}
ACCIONES_REPROGRAMACION = (
    ACCION_REPROGRAMACION_SOLICITADA,
    ACCION_REPROGRAMACION_APROBADA_GESTOR,
    ACCION_REPROGRAMACION_RECHAZADA_GESTOR,
    ACCION_REPROGRAMACION_APROBADA_RECREACION,
    ACCION_REPROGRAMACION_RECHAZADA_RECREACION,
)


def _users_map(db: Session, solicitudes: List[Solicitud]) -> Dict[int, User]:
    """Carga en UNA consulta todos los usuarios referenciados por las solicitudes
    (creador + recreador primario). Antes se hacían 2 consultas por solicitud."""
    ids = {s.user_id for s in solicitudes}
    ids |= {s.recreador_id for s in solicitudes if s.recreador_id}
    for sol in solicitudes:
        for item in (sol.reprogramaciones or []):
            if item.solicitado_por_id:
                ids.add(item.solicitado_por_id)
        if getattr(sol, "cancelacion_solicitada_por_id", None):
            ids.add(sol.cancelacion_solicitada_por_id)
    if not ids:
        return {}
    return {u.id: u for u in db.query(User).filter(User.id.in_(ids)).all()}


def _enrich(
    sol: Solicitud,
    users: Optional[Dict[int, User]] = None,
    db: Optional[Session] = None,
    viewer: Optional[User] = None,
) -> SolicitudResponse:
    """Convierte Solicitud ORM a SolicitudResponse con info de usuarios.

    `users` es un mapa id→User precalculado (ruta rápida, sin N+1). Si no se
    entrega, se resuelve contra `db` para una única solicitud.
    """
    data = SolicitudResponse.model_validate(sol)
    if users is None:
        users = _users_map(db, [sol])

    creator = users.get(sol.user_id)
    if creator:
        data.user_username = creator.username
        data.user_full_name = creator.full_name
        data.user_empresa = creator.empresa
        data.user_email = creator.email
        data.user_cargo = creator.cargo
    data.origen_calendario = origen_calendario(sol, creator)
    data.lote_id = getattr(sol, "lote_id", None)
    data.origen_publico = bool(getattr(sol, "origen_publico", False))
    data.enlace_publico_id = getattr(sol, "enlace_publico_id", None)
    data.solicitante_externo_nombre = getattr(sol, "solicitante_externo_nombre", None)
    data.solicitante_externo_area = getattr(sol, "solicitante_externo_area", None)
    data.es_entre_areas = bool(getattr(sol, "es_entre_areas", False))
    data.area_solicitante = getattr(sol, "area_solicitante", None)
    data.asistentes_aprox = getattr(sol, "asistentes_aprox", None)
    if data.lote_id and db is not None:
        from app.models.lote import LoteSolicitud
        lote = db.query(LoteSolicitud).filter(LoteSolicitud.id == data.lote_id).first()
        data.lote_codigo = lote.codigo if lote else None
    elif data.lote_id:
        data.lote_codigo = getattr(sol, "lote_codigo", None)

    # Recreador primario (backwards compat)
    if sol.recreador_id:
        recreador = users.get(sol.recreador_id)
        if recreador:
            data.recreador_username = recreador.username
            data.recreador_full_name = recreador.full_name

    # Todos los recreadores asignados (many-to-many)
    data.recreadores_asignados = [
        RecreadorInfo(id=r.id, username=r.username, full_name=r.full_name)
        for r in sol.recreadores
    ]
    data.recreadores_asignados_count = len(data.recreadores_asignados)
    necesarios = int(sol.cantidad_recreadores or 0)
    data.recreadores_faltantes = max(0, necesarios - data.recreadores_asignados_count)
    if puede_ver_alerta_sin_recreador(viewer):
        data.alerta_sin_recreador = bool(getattr(sol, "alerta_sin_recreador", False))
        data.alerta_sin_recreador_motivo = getattr(sol, "alerta_sin_recreador_motivo", None)
        data.alerta_sin_recreador_en = getattr(sol, "alerta_sin_recreador_en", None)
    else:
        # El motivo interno (p. ej. Incapacidad) no sale de Recreación.
        data.alerta_sin_recreador = False
        data.alerta_sin_recreador_motivo = None
        data.alerta_sin_recreador_en = None

    reprogramaciones = []
    for item in (sol.reprogramaciones or []):
        out = ReprogramacionOut.model_validate(item)
        if item.solicitado_por_id:
            actor = None
            if users:
                actor = users.get(item.solicitado_por_id)
            if actor is None and db is not None:
                actor = db.query(User).filter(User.id == item.solicitado_por_id).first()
            if actor:
                out.solicitado_por_nombre = actor.full_name or actor.username
        reprogramaciones.append(out)
    data.reprogramaciones = reprogramaciones

    solicitante_id = getattr(sol, "cancelacion_solicitada_por_id", None)
    if solicitante_id:
        actor = users.get(solicitante_id) if users else None
        if actor is None and db is not None:
            actor = db.query(User).filter(User.id == solicitante_id).first()
        if actor:
            data.cancelacion_solicitada_por_nombre = actor.full_name or actor.username

    return data


def _enrich_many(
    solicitudes: List[Solicitud],
    db: Session,
    viewer: Optional[User] = None,
) -> List[SolicitudResponse]:
    users = _users_map(db, solicitudes)
    from app.services.lote_service import mapa_codigos_lote
    codigos = mapa_codigos_lote(db, [getattr(s, "lote_id", None) for s in solicitudes])
    out = []
    for sol in solicitudes:
        data = _enrich(sol, users, db=None, viewer=viewer)
        lote_id = getattr(sol, "lote_id", None)
        data.lote_id = lote_id
        data.lote_codigo = codigos.get(lote_id) if lote_id else None
        out.append(data)
    return out


IDEMPOTENCIA_VENTANA_SEGUNDOS = 20
IDEMPOTENCIA_CLAVE_HORAS = 24


def _ahora_utc() -> datetime:
    return datetime.now(timezone.utc)


def _aware(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def huella_radicacion(user_id: int, data: SolicitudCreate) -> str:
    return (
        f"fp:{user_id}:{data.empresa}:{data.fecha_evento}:"
        f"{data.hora_inicio}:{data.hora_fin}:{data.tipo_servicio}"
    )


def _solicitud_por_clave(db: Session, user_id: int, clave: str, horas: float) -> Optional[Solicitud]:
    fila = (
        db.query(SolicitudIdempotencia)
        .filter(SolicitudIdempotencia.user_id == user_id, SolicitudIdempotencia.clave == clave)
        .first()
    )
    if not fila or not fila.solicitud_id:
        return None
    creado = _aware(fila.created_at) or _ahora_utc()
    if (_ahora_utc() - creado).total_seconds() > horas * 3600:
        db.delete(fila)
        db.flush()
        return None
    return db.query(Solicitud).filter(Solicitud.id == fila.solicitud_id).first()


def _texto_contacto(valor: Optional[str]) -> str:
    return (valor or "").strip()


def _coord_solicitud(valor: Optional[float]) -> Optional[float]:
    if valor is None or valor == "":
        return None
    try:
        return float(valor)
    except (TypeError, ValueError):
        return None


def _resolver_texto_sede(actual: str, sucursal, empresa, attr_sucursal: str, attr_empresa: str) -> str:
    if actual:
        return actual
    if sucursal:
        valor_sucursal = _texto_contacto(getattr(sucursal, attr_sucursal, None))
        if valor_sucursal:
            return valor_sucursal
    if empresa:
        return _texto_contacto(getattr(empresa, attr_empresa, None))
    return ""


def _resolver_coord_sede(actual: Optional[float], sucursal, empresa, attr: str) -> Optional[float]:
    if actual is not None:
        return actual
    if sucursal:
        valor_sucursal = _coord_solicitud(getattr(sucursal, attr, None))
        if valor_sucursal is not None:
            return valor_sucursal
    if empresa:
        return _coord_solicitud(getattr(empresa, attr, None))
    return None


def completar_datos_solicitud(db: Session, data: SolicitudCampos) -> SolicitudCampos:
    """Completa ubicación y contacto vacíos: sucursal seleccionada, luego empresa padre."""
    from app.models.empresa import Empresa, EmpresaSucursal

    tipo_cliente = (data.tipo_cliente or "empresarial").strip().lower()
    ciudad = _texto_contacto(data.ciudad)
    direccion = _texto_contacto(data.direccion)
    contacto = _texto_contacto(data.contacto)
    telefono = _texto_contacto(data.telefono_email)
    latitud = _coord_solicitud(data.latitud)
    longitud = _coord_solicitud(data.longitud)

    if tipo_cliente == "empresarial" and data.empresa_id:
        empresa = db.query(Empresa).filter(Empresa.id == data.empresa_id).first()
        sucursal = None
        if data.sucursal_id:
            sucursal = (
                db.query(EmpresaSucursal)
                .filter(
                    EmpresaSucursal.id == data.sucursal_id,
                    EmpresaSucursal.empresa_id == data.empresa_id,
                )
                .first()
            )
        ciudad = _resolver_texto_sede(ciudad, sucursal, empresa, "municipio", "municipio")
        direccion = _resolver_texto_sede(direccion, sucursal, empresa, "direccion", "direccion")
        contacto = _resolver_texto_sede(contacto, sucursal, empresa, "persona_contacto", "persona_contacto")
        telefono = _resolver_texto_sede(telefono, sucursal, empresa, "celular", "celular")
        latitud = _resolver_coord_sede(latitud, sucursal, empresa, "latitud")
        longitud = _resolver_coord_sede(longitud, sucursal, empresa, "longitud")

    if not ciudad:
        raise ValueError("Falta el municipio")
    if not direccion:
        raise ValueError("Falta la dirección")
    if not contacto:
        raise ValueError("Falta la persona de contacto")
    if not telefono:
        raise ValueError("Falta el teléfono o email")

    return data.model_copy(update={
        "ciudad": ciudad,
        "direccion": direccion,
        "contacto": contacto,
        "telefono_email": telefono,
        "latitud": latitud,
        "longitud": longitud,
    })


def completar_contacto_solicitud(db: Session, data: SolicitudCampos) -> SolicitudCampos:
    """Alias histórico: ahora también completa municipio, dirección y coordenadas."""
    return completar_datos_solicitud(db, data)


def create_solicitud(
    db: Session,
    data: SolicitudCreate,
    user_id: int,
    idempotency_key: Optional[str] = None,
) -> SolicitudResponse:
    from app.core.roles import (
        es_gestor_comercial,
        es_jefe_mercadeo,
        es_promotor_comercial,
        es_solicitante_area,
    )
    from app.services.comercial_service import iniciar_flujo_comercial

    creador = db.query(User).filter(User.id == user_id).first()

    from app.core.entre_areas import AREA_DEPORTES, nombre_visible_entre_areas
    from app.core.roles import es_coordinador_deportes, puede_elegir_tipo_cliente
    from app.schemas.solicitud import TIPOS_CLIENTE_PERSONA

    if data.es_entre_areas and not es_coordinador_deportes(creador):
        raise PermissionError(
            "Solo el Coordinador de Deportes puede radicar solicitudes entre áreas"
        )
    if es_coordinador_deportes(creador):
        data.area_solicitante = AREA_DEPORTES
        if data.es_entre_areas:
            data.empresa_id = None
            data.sucursal_id = None
            data.empresa = nombre_visible_entre_areas(AREA_DEPORTES, data.direccion)
            if not (data.ciudad or "").strip():
                data.ciudad = "Ibagué"
            if data.asistentes_aprox:
                data.cantidad_personas = data.asistentes_aprox
            elif data.cantidad_personas is None:
                data.cantidad_personas = 0
        else:
            data.es_entre_areas = False
            data.asistentes_aprox = None
    else:
        data.es_entre_areas = False
        data.area_solicitante = None
        data.asistentes_aprox = None

    tipo_cliente = (data.tipo_cliente or "empresarial").strip().lower()
    if tipo_cliente in TIPOS_CLIENTE_PERSONA and not puede_elegir_tipo_cliente(creador):
        raise PermissionError(
            "Solo el equipo administrador de Recreación puede radicar solicitudes de afiliado o particular"
        )

    clave_header = (idempotency_key or "").strip() or None
    clave_huella = huella_radicacion(user_id, data)
    if clave_header:
        previa = _solicitud_por_clave(db, user_id, clave_header, IDEMPOTENCIA_CLAVE_HORAS)
        if previa:
            return _enrich(previa, db=db, viewer=creador)
    previa_huella = _solicitud_por_clave(
        db, user_id, clave_huella, IDEMPOTENCIA_VENTANA_SEGUNDOS / 3600
    )
    if previa_huella:
        return _enrich(previa_huella, db=db, viewer=creador)

    from app.services.empresa_service import (
        actualizar_sede_desde_solicitud,
        datos_orm_solicitud,
        validar_sede_solicitud,
    )
    validar_sede_solicitud(db, data.empresa_id, data.sucursal_id, exigir_activa=True)
    data = completar_datos_solicitud(db, data)

    solicitud = Solicitud(**datos_orm_solicitud(data), user_id=user_id)
    db.add(solicitud)
    db.flush()
    from app.services.historial_service import ACCION_CREADA, registrar_historial
    registrar_historial(
        db,
        solicitud,
        creador,
        ACCION_CREADA,
        estado_anterior=None,
        estado_nuevo=solicitud.estado or "pendiente",
        resumen="Solicitud creada",
    )
    if creador and es_promotor_comercial(creador):
        try:
            iniciar_flujo_comercial(db, solicitud, creador)
        except ValueError:
            db.rollback()
            raise
    elif creador and es_gestor_comercial(creador):
        # El gestor ya validó al radicar: pasa directo a Recreación.
        solicitud.estado = "pendiente"
        solicitud.gestor_id = creador.id
        db.flush()
    elif creador and es_jefe_mercadeo(creador):
        # El jefe de mercadeo radica directo para Recreación.
        solicitud.estado = "pendiente"
        db.flush()
    elif creador and es_solicitante_area(creador):
        # El solicitante de área entra directo a la bandeja de Recreación.
        solicitud.estado = "pendiente"
        solicitud.gestor_id = None
        db.flush()
    actualizar_sede_desde_solicitud(db, data)
    try:
        if clave_header:
            db.add(SolicitudIdempotencia(user_id=user_id, clave=clave_header, solicitud_id=solicitud.id))
        db.add(SolicitudIdempotencia(user_id=user_id, clave=clave_huella, solicitud_id=solicitud.id))
        db.commit()
    except IntegrityError:
        db.rollback()
        previa = None
        if clave_header:
            previa = _solicitud_por_clave(db, user_id, clave_header, IDEMPOTENCIA_CLAVE_HORAS)
        if previa is None:
            previa = _solicitud_por_clave(
                db, user_id, clave_huella, IDEMPOTENCIA_VENTANA_SEGUNDOS / 3600
            )
        if previa:
            return _enrich(previa, db=db, viewer=creador)
        raise
    db.refresh(solicitud)
    try:
        from app.services.notificacion_service import notificar_solicitud_creada
        notificar_solicitud_creada(db, solicitud, creador)
        db.commit()
    except Exception as e:  # noqa: BLE001
        db.rollback()
        print(f"[NOTIF ERROR] No se pudo notificar la solicitud creada: {e}")
    try:
        send_solicitud_email(solicitud)
    except Exception as e:
        print(f"[EMAIL ERROR] No se pudo enviar el correo: {e}")
    return _enrich(solicitud, db=db, viewer=creador)


def _scope_query(
    db: Session,
    user_id: Optional[int] = None,
    recreador_id: Optional[int] = None,
    current_user: Optional[User] = None,
):
    """Aplica el alcance por rol: el recreador ve lo asignado (campo primario y
    M2M), la empresa/promotor ve lo que creó, el admin ve todo."""
    query = db.query(Solicitud)
    if current_user is not None:
        from app.core.roles import es_rol_comercial
        from app.core.estados import ESTADOS_OCULTOS_RECREACION
        from app.services.comercial_service import aplicar_alcance_comercial
        if current_user.is_admin:
            # Recreación no opera solicitudes que siguen en el circuito comercial.
            return query.filter(~Solicitud.estado.in_(list(ESTADOS_OCULTOS_RECREACION)))
        if es_rol_comercial(current_user):
            return aplicar_alcance_comercial(query, db, current_user)
        if current_user.is_recreador:
            recreador_id = current_user.id
        else:
            user_id = current_user.id
    if recreador_id:
        from app.core.estados import ESTADOS_LISTA_RECREADOR
        query = query.filter(
            or_(
                Solicitud.recreador_id == recreador_id,
                Solicitud.recreadores.any(User.id == recreador_id),
            ),
            Solicitud.estado.in_(list(ESTADOS_LISTA_RECREADOR)),
        )
    elif user_id:
        query = query.filter(Solicitud.user_id == user_id)
    return query


def excluir_administrativas(query, incluir_administrativo: bool = False):
    """Deja fuera las solicitudes clasificadas como administrativas.

    La migración del cronograma desde Excel insertó tareas internas (novedades
    de personal, exámenes médicos, bodega, papelería, programas internos) que hoy
    ensucian calendarios y estadísticas. Las filas sin clasificar (NULL) siguen
    visibles para no esconder datos por omisión.
    """
    if incluir_administrativo:
        return query
    # Los permisos del cronograma quedan clasificados como administrativos,
    # pero el calendario debe poder pintarlos de amarillo.
    permiso = or_(
        Solicitud.tipo_servicio.ilike("permiso%"),
        Solicitud.empresa.ilike("permiso%"),
        Solicitud.observaciones.ilike("permiso%"),
        Solicitud.observaciones.ilike("%] permiso%"),
        Solicitud.observaciones.ilike("%]PERMISO%"),
    )
    return query.filter(
        or_(
            Solicitud.categoria_origen.is_(None),
            Solicitud.categoria_origen != "administrativo",
            permiso,
        )
    )


def _clause_rechazo_reprogramacion_por_corregir():
    """Reprogramación rechazada: queda en por corregir esperando nueva fecha."""
    return and_(
        Solicitud.estado == ESTADO_POR_CORREGIR,
        or_(
            and_(
                Solicitud.motivo_congelacion.isnot(None),
                Solicitud.motivo_congelacion != "",
            ),
            Solicitud.motivo_devolucion.ilike(f"{PREFIJO_RECHAZO_REPROGRAMACION}%"),
        ),
    )


def _clause_flujo_reprogramacion_pendiente():
    """Hay una reprogramación en curso o un rechazo que aún pide nueva fecha."""
    return or_(
        Solicitud.estado.in_([ESTADO_REPROG_RECREACION, ESTADO_REPROG_COMERCIAL]),
        _clause_rechazo_reprogramacion_por_corregir(),
    )


def _clause_por_reprogramar():
    """Cola de acción: por aprobar/reasignar, o rechazada esperando nueva fecha."""
    return or_(
        Solicitud.estado == ESTADO_REPROG_RECREACION,
        _clause_rechazo_reprogramacion_por_corregir(),
    )


def _clause_por_cancelar():
    """Cola de Recreación: cancelaciones pendientes de aprobar o rechazar."""
    return Solicitud.estado == ESTADO_CANCELACION_POR_APROBAR


def _clause_es_reprogramacion():
    """Solicitud ligada a una reprogramación: pendiente de aprobar, ya
    reprogramada (hay snapshot o evento) o rechazada (queda por corregir)."""
    return or_(
        Solicitud.estado.in_([ESTADO_REPROG_RECREACION, ESTADO_REPROG_COMERCIAL]),
        Solicitud.reprogramaciones.any(),
        Solicitud.eventos.any(SolicitudEvento.accion.in_(list(ACCIONES_REPROGRAMACION))),
        and_(
            Solicitud.motivo_reprogramacion.isnot(None),
            Solicitud.motivo_reprogramacion != "",
        ),
        _clause_rechazo_reprogramacion_por_corregir(),
    )


def _normalizar_estado(estado: Optional[str]) -> Optional[str]:
    if not estado:
        return None
    valor = estado.strip()
    if not valor or valor.lower() in ("todas", "todos", "all"):
        return None
    return valor


def _normalizar_tipo_solicitud(tipo_solicitud: Optional[str]) -> str:
    valor = (tipo_solicitud or "todas").strip().lower() or "todas"
    if valor not in TIPOS_SOLICITUD:
        raise ValueError(
            "tipo_solicitud debe ser todas, por_programar, por_reprogramar o por_cancelar"
        )
    return ALIAS_TIPO_SOLICITUD.get(valor, valor)


def _validar_fecha(valor: Optional[str], campo: str) -> Optional[str]:
    if not valor:
        return None
    texto = valor.strip()
    if not texto:
        return None
    try:
        date.fromisoformat(texto)
    except ValueError as exc:
        raise ValueError(f"{campo} debe tener formato YYYY-MM-DD") from exc
    return texto


def _estado_explicito_todas(estado: Optional[str]) -> bool:
    if not estado:
        return False
    return estado.strip().lower() in ("todas", "todos", "all")


def _ocultar_canceladas_agenda_recreador(query, current_user: Optional[User], estado: Optional[str]):
    """La agenda y el listado por defecto del recreador no mezclan canceladas.

    `?estado=cancelado` y `?estado=todas` sí las incluyen, siempre recortadas
    a las solicitudes en las que ese recreador estaba asignado.
    """
    if not current_user or current_user.is_admin or not current_user.is_recreador:
        return query
    estado_norm = _normalizar_estado(estado)
    if estado_norm == ESTADO_CANCELADO or _estado_explicito_todas(estado):
        return query
    if estado_norm:
        return query
    return query.filter(Solicitud.estado != ESTADO_CANCELADO)


def _apply_filters(
    query,
    estado: Optional[str] = None,
    search: Optional[str] = None,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    incluir_administrativo: bool = False,
    tipo_solicitud: Optional[str] = None,
    current_user: Optional[User] = None,
    alerta_sin_recreador: Optional[bool] = None,
):
    query = excluir_administrativas(query, incluir_administrativo)
    tipo = _normalizar_tipo_solicitud(tipo_solicitud)
    estado_original = estado
    estado = _normalizar_estado(estado)
    # Las colas de trabajo definen su propio estado: un KPI incompatible
    # (p. ej. Finalizadas + Por programar) no debe vaciar el listado.
    if tipo == "por_programar":
        query = query.filter(
            Solicitud.estado == "pendiente",
            ~_clause_flujo_reprogramacion_pendiente(),
        )
    elif tipo == "por_reprogramar":
        query = query.filter(_clause_por_reprogramar())
    elif tipo == "por_cancelar":
        query = query.filter(_clause_por_cancelar())
    elif estado:
        query = query.filter(Solicitud.estado == estado)
    query = _ocultar_canceladas_agenda_recreador(query, current_user, estado_original)
    fecha_desde = _validar_fecha(fecha_desde, "fecha_desde")
    fecha_hasta = _validar_fecha(fecha_hasta, "fecha_hasta")
    if fecha_desde:
        query = query.filter(Solicitud.fecha_evento >= fecha_desde)
    if fecha_hasta:
        query = query.filter(Solicitud.fecha_evento <= fecha_hasta)
    if search and search.strip():
        like = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Solicitud.empresa.ilike(like),
                Solicitud.nombre_cliente.ilike(like),
                Solicitud.cedula_cliente.ilike(like),
                Solicitud.ciudad.ilike(like),
                Solicitud.tipo_servicio.ilike(like),
                Solicitud.direccion.ilike(like),
                Solicitud.contacto.ilike(like),
            )
        )
    if alerta_sin_recreador and puede_ver_alerta_sin_recreador(current_user):
        query = query.filter(Solicitud.alerta_sin_recreador == True)  # noqa: E712
    return query


def _fijar_alertas(
    estado: Optional[str],
    tipo_solicitud: Optional[str],
    current_user: Optional[User] = None,
) -> bool:
    """En Por programar / Todas las alertas urgentes van arriba del listado."""
    if not puede_ver_alerta_sin_recreador(current_user):
        return False
    tipo = _normalizar_tipo_solicitud(tipo_solicitud)
    if tipo == "por_programar":
        return True
    estado_norm = _normalizar_estado(estado)
    if not estado_norm or estado_norm == "pendiente" or _estado_explicito_todas(estado):
        return True
    return False


def _ordenar(query, sort_dir: str = "asc", fijar_alertas: bool = False):
    ordenes = []
    if fijar_alertas:
        ordenes.append(Solicitud.alerta_sin_recreador.desc())
    if sort_dir == "desc":
        ordenes.extend([Solicitud.fecha_evento.desc(), Solicitud.hora_inicio.desc()])
    else:
        ordenes.extend([Solicitud.fecha_evento.asc(), Solicitud.hora_inicio.asc()])
    return query.order_by(*ordenes)


def _cargar_relaciones_pagina(query):
    """Precarga relaciones solo de la página pedida (evita N+1)."""
    return query.options(
        selectinload(Solicitud.recreadores),
        selectinload(Solicitud.reprogramaciones),
        selectinload(Solicitud.horas_extra_clasificadas),
        selectinload(Solicitud.eventos),
    )


def _normalizar_paginacion(page: int, page_size: int) -> Tuple[int, int]:
    page = max(1, int(page))
    page_size = int(page_size)
    if page_size not in PAGE_SIZES_PERMITIDOS:
        raise ValueError(f"page_size debe ser uno de {list(PAGE_SIZES_PERMITIDOS)}")
    return page, page_size


def get_solicitudes(
    db: Session,
    user_id: Optional[int] = None,
    recreador_id: Optional[int] = None,
    estado: Optional[str] = None,
    search: Optional[str] = None,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    sort_dir: str = "asc",
    incluir_administrativo: bool = False,
    current_user: Optional[User] = None,
    tipo_solicitud: Optional[str] = None,
    alerta_sin_recreador: Optional[bool] = None,
    limit: Optional[int] = None,
    offset: int = 0,
) -> List[SolicitudResponse]:
    query = _scope_query(db, user_id, recreador_id, current_user)
    query = _apply_filters(
        query, estado, search, fecha_desde, fecha_hasta, incluir_administrativo, tipo_solicitud,
        current_user=current_user,
        alerta_sin_recreador=alerta_sin_recreador,
    )
    query = _ordenar(
        query, sort_dir, fijar_alertas=_fijar_alertas(estado, tipo_solicitud, current_user),
    )
    if offset:
        query = query.offset(max(0, int(offset)))
    if limit is not None:
        query = query.limit(max(1, int(limit)))
    solicitudes = query.all()
    return _enrich_many(solicitudes, db, viewer=current_user)


def get_solicitudes_paginadas(
    db: Session,
    page: int = 1,
    page_size: int = PAGE_SIZE_DEFAULT,
    user_id: Optional[int] = None,
    recreador_id: Optional[int] = None,
    estado: Optional[str] = None,
    search: Optional[str] = None,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    sort_dir: str = "asc",
    incluir_administrativo: bool = False,
    current_user: Optional[User] = None,
    tipo_solicitud: Optional[str] = None,
    alerta_sin_recreador: Optional[bool] = None,
    incluir_kpis: bool = True,
) -> Dict[str, Any]:
    """Listado paginado en servidor: filtra, ordena y cuenta en SQL y solo
    materializa la página pedida (evita transferir y resolver miles de filas)."""
    page, page_size = _normalizar_paginacion(page, page_size)

    query = _scope_query(db, user_id, recreador_id, current_user)
    query = _apply_filters(
        query, estado, search, fecha_desde, fecha_hasta, incluir_administrativo, tipo_solicitud,
        current_user=current_user,
        alerta_sin_recreador=alerta_sin_recreador,
    )

    total = query.order_by(None).with_entities(sqlfunc.count(Solicitud.id)).scalar() or 0
    total_pages = 0 if total == 0 else -(-total // page_size)

    solicitudes = (
        _cargar_relaciones_pagina(
            _ordenar(
                query, sort_dir, fijar_alertas=_fijar_alertas(estado, tipo_solicitud, current_user),
            )
        )
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    payload = {
        "items": _enrich_many(solicitudes, db, viewer=current_user),
        "total": total,
        "page": page,
        "page_size": page_size,
        "pages": total_pages,
        "total_pages": total_pages,
    }
    if incluir_kpis:
        payload["kpis"] = get_kpis_solicitudes(
            db,
            user_id=user_id,
            recreador_id=recreador_id,
            incluir_administrativo=incluir_administrativo,
            current_user=current_user,
        )
    return payload


def _semana_actual() -> Tuple[str, str]:
    hoy = date.today()
    lunes = hoy - timedelta(days=hoy.weekday())
    return lunes.isoformat(), (lunes + timedelta(days=6)).isoformat()


def get_resumen_solicitudes(
    db: Session,
    user_id: Optional[int] = None,
    recreador_id: Optional[int] = None,
    incluir_administrativo: bool = False,
    current_user: Optional[User] = None,
) -> Dict[str, Any]:
    """Conteos por estado para los contadores del dashboard, resueltos con
    GROUP BY en la base de datos (antes el frontend contaba sobre la lista completa)."""
    base = excluir_administrativas(_scope_query(db, user_id, recreador_id, current_user), incluir_administrativo)

    filas = (
        base.with_entities(Solicitud.estado, sqlfunc.count(Solicitud.id))
        .group_by(Solicitud.estado)
        .all()
    )
    por_estado = {estado or "sin_estado": total for estado, total in filas}

    desde, hasta = _semana_actual()
    finalizadas_semana = (
        base.filter(
            Solicitud.estado == "finalizado",
            Solicitud.fecha_evento >= desde,
            Solicitud.fecha_evento <= hasta,
        )
        .with_entities(sqlfunc.count(Solicitud.id))
        .scalar()
        or 0
    )

    administrativas = (
        _scope_query(db, user_id, recreador_id, current_user)
        .filter(Solicitud.categoria_origen == "administrativo")
        .with_entities(sqlfunc.count(Solicitud.id))
        .scalar()
        or 0
    )

    por_corregir = por_estado.get("por corregir", 0) + por_estado.get("devuelta por recreacion", 0)
    return {
        "total": sum(por_estado.values()),
        "por_estado": por_estado,
        "finalizadas_semana": finalizadas_semana,
        "semana_desde": desde,
        "semana_hasta": hasta,
        "administrativas": administrativas,
        "pendientes": por_estado.get("pendiente", 0),
        "programadas": por_estado.get("programado", 0),
        "por_corregir": por_corregir,
        "finalizadas_total": por_estado.get("finalizado", 0),
        "reprogramaciones_por_aprobar": por_estado.get("reprogramacion por aprobar", 0),
        "cancelaciones_por_aprobar": por_estado.get("cancelacion por aprobar", 0),
        "canceladas": por_estado.get("cancelado", 0),
        "alertas_sin_recreador": (
            (
                base.filter(Solicitud.alerta_sin_recreador == True)  # noqa: E712
                .with_entities(sqlfunc.count(Solicitud.id))
                .scalar()
                or 0
            )
            if puede_ver_alerta_sin_recreador(current_user)
            else 0
        ),
    }


def get_kpis_solicitudes(
    db: Session,
    user_id: Optional[int] = None,
    recreador_id: Optional[int] = None,
    incluir_administrativo: bool = False,
    current_user: Optional[User] = None,
) -> Dict[str, Any]:
    """KPIs de las tarjetas, independientes del tamaño de página."""
    resumen = get_resumen_solicitudes(
        db,
        user_id=user_id,
        recreador_id=recreador_id,
        incluir_administrativo=incluir_administrativo,
        current_user=current_user,
    )
    return {
        "pendientes": resumen["pendientes"],
        "programadas": resumen["programadas"],
        "por_corregir": resumen["por_corregir"],
        "finalizadas_semana": resumen["finalizadas_semana"],
        "finalizadas_total": resumen["finalizadas_total"],
        "administrativas": resumen["administrativas"],
        "reprogramaciones_por_aprobar": resumen["reprogramaciones_por_aprobar"],
        "cancelaciones_por_aprobar": resumen["cancelaciones_por_aprobar"],
        "canceladas": resumen["canceladas"],
        "alertas_sin_recreador": resumen.get("alertas_sin_recreador", 0),
        "semana_desde": resumen["semana_desde"],
        "semana_hasta": resumen["semana_hasta"],
    }


def reservar_estado(db: Session, solicitud_id: int, estado_esperado, estado_nuevo: str) -> bool:
    """Compare-and-swap del estado: solo una transición concurrente gana."""
    query = db.query(Solicitud).filter(Solicitud.id == solicitud_id)
    if isinstance(estado_esperado, (list, tuple, set)):
        query = query.filter(Solicitud.estado.in_(list(estado_esperado)))
    else:
        query = query.filter(Solicitud.estado == estado_esperado)
    filas = query.update({"estado": estado_nuevo}, synchronize_session=False)
    return filas == 1


def get_solicitud_orm(db: Session, solicitud_id: int) -> Optional[Solicitud]:
    """Devuelve la entidad ORM (para comprobar permisos antes de serializar)."""
    return db.query(Solicitud).filter(Solicitud.id == solicitud_id).first()


def solicitud_to_response(
    sol: Solicitud,
    db: Session,
    viewer: Optional[User] = None,
) -> SolicitudResponse:
    """Serializa una entidad ORM ya cargada."""
    return _enrich(sol, db=db, viewer=viewer)


def get_solicitud_by_id(
    db: Session,
    solicitud_id: int,
    viewer: Optional[User] = None,
) -> Optional[SolicitudResponse]:
    sol = get_solicitud_orm(db, solicitud_id)
    if not sol:
        return None
    return _enrich(sol, db=db, viewer=viewer)


def usuario_puede_ver_solicitud(sol: Solicitud, user: User, db: Optional[Session] = None) -> bool:
    """Un recreador puede ver la solicitud si está en la asignación M2M o es el
    recreador primario; el creador la ve; el admin ve todo. Antes solo se
    comprobaba `recreador_id` (primario), así que del 2.º recreador asignado en
    adelante recibía 403 al abrir el detalle."""
    if user.is_admin or user.is_super_admin:
        return True
    from app.core.roles import es_rol_comercial
    from app.services.comercial_service import usuario_puede_ver_comercial
    if es_rol_comercial(user) and db is not None:
        return usuario_puede_ver_comercial(db, sol, user)
    if sol.user_id == user.id or sol.recreador_id == user.id:
        return True
    return any(r.id == user.id for r in sol.recreadores)


def finalizar_solicitud(
    db: Session,
    solicitud_id: int,
    recreador_id: int,
    observacion: str,
    skip_auth: bool = False,
) -> Optional[SolicitudResponse]:
    sol = db.query(Solicitud).filter(Solicitud.id == solicitud_id).first()
    if not sol:
        return None
    if not skip_auth:
        assigned_ids = {r.id for r in sol.recreadores} | ({sol.recreador_id} if sol.recreador_id else set())
        if recreador_id not in assigned_ids:
            raise PermissionError("No estás asignado a esta solicitud")
    if sol.fecha_evento > str(date.today()):
        raise ValueError("El evento aún no ha ocurrido")
    estado_anterior = sol.estado
    sol.estado = "finalizado"
    sol.observacion_final = observacion
    sol.fecha_finalizacion = func.now()
    actor = db.query(User).filter(User.id == recreador_id).first()
    from app.services.historial_service import ACCION_FINALIZADA, registrar_historial
    registrar_historial(
        db,
        sol,
        actor,
        ACCION_FINALIZADA,
        estado_anterior=estado_anterior,
        estado_nuevo="finalizado",
        motivo=observacion or None,
        resumen="Solicitud finalizada",
    )
    from app.services.notificacion_service import notificar_finalizacion
    notificar_finalizacion(db, sol, actor, observacion or "")
    db.commit()
    db.refresh(sol)
    return _enrich(sol, db=db, viewer=actor)


def normalizar_hora(valor: str) -> str:
    """Acepta HH:MM o HH:MM:SS y devuelve HH:MM."""
    texto = "" if valor is None else str(valor).strip()
    parsed = None
    for fmt in ("%H:%M", "%H:%M:%S"):
        try:
            parsed = datetime.strptime(texto, fmt)
            break
        except ValueError:
            continue
    if parsed is None:
        raise ValueError("La hora debe tener formato HH:MM")
    return parsed.strftime("%H:%M")


def resolver_horario_asignacion(
    sol: Solicitud,
    hora_inicio_recreador: Optional[str] = None,
    hora_fin_recreador: Optional[str] = None,
) -> tuple:
    """Horario operativo propuesto al asignar, con fallback al del evento."""
    if hora_inicio_recreador is None and hora_fin_recreador is None:
        return horario_efectivo_de(sol)
    if not hora_inicio_recreador or not hora_fin_recreador:
        raise ValueError("Indica hora de inicio y hora de fin para ajustar el horario")
    inicio = normalizar_hora(hora_inicio_recreador)
    fin = normalizar_hora(hora_fin_recreador)
    if fin <= inicio:
        raise ValueError("La hora de fin debe ser mayor a la de inicio")
    return inicio, fin


def aplicar_ajuste_horario_recreador(
    db: Session,
    sol: Solicitud,
    hora_inicio_recreador: Optional[str],
    hora_fin_recreador: Optional[str],
    actor: Optional[User] = None,
    motivo_cambio_horario: Optional[str] = None,
    estado_anterior: Optional[str] = None,
) -> bool:
    """Guarda la jornada del recreador sin tocar el horario pactado del evento.

    Si el valor enviado coincide con el horario del evento, se limpia a NULL
    para volver a heredar. Devuelve True si la jornada efectiva cambió.
    """
    from app.services.comercial_service import registrar_evento

    if hora_inicio_recreador is None and hora_fin_recreador is None:
        return False

    nuevo_inicio, nuevo_fin = resolver_horario_asignacion(
        sol, hora_inicio_recreador, hora_fin_recreador
    )
    anterior_inicio, anterior_fin = horario_efectivo_de(sol)

    if nuevo_inicio == sol.hora_inicio and nuevo_fin == sol.hora_fin:
        destino_inicio = None
        destino_fin = None
    else:
        destino_inicio = nuevo_inicio
        destino_fin = nuevo_fin

    if (
        (sol.hora_inicio_recreador or None) == destino_inicio
        and (sol.hora_fin_recreador or None) == destino_fin
        and anterior_inicio == nuevo_inicio
        and anterior_fin == nuevo_fin
    ):
        return False

    sol.hora_inicio_recreador = destino_inicio
    sol.hora_fin_recreador = destino_fin

    if anterior_inicio == nuevo_inicio and anterior_fin == nuevo_fin:
        return False

    motivo = (motivo_cambio_horario or "").strip()
    detalle = (
        f"Jornada recreador {anterior_inicio}–{anterior_fin} → {nuevo_inicio}–{nuevo_fin}"
        f" (evento {sol.hora_inicio}–{sol.hora_fin})"
    )
    if motivo:
        detalle = f"{detalle}. Motivo: {motivo}"
    registrar_evento(
        db,
        sol,
        actor,
        ACCION_HORARIO_RECREADOR_AJUSTADO,
        estado_anterior if estado_anterior is not None else sol.estado,
        sol.estado,
        detalle,
        cambios=[{
            "campo": "jornada_recreador",
            "etiqueta": "Jornada operativa del recreador",
            "antes": f"{anterior_inicio}–{anterior_fin}",
            "despues": f"{nuevo_inicio}–{nuevo_fin}",
        }],
        resumen=detalle,
    )
    return True


def _ids_recreadores_solicitud(sol: Solicitud) -> List[int]:
    ids: List[int] = []
    if sol.recreador_id:
        ids.append(sol.recreador_id)
    for rec in sol.recreadores or []:
        if rec.id not in ids:
            ids.append(rec.id)
    return ids


def conflictos_horario_recreadores(
    db: Session,
    sol: Solicitud,
    recreador_ids: List[int],
    hora_inicio: Optional[str] = None,
    hora_fin: Optional[str] = None,
    fecha_evento: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Choques de horario de recreadores contra actividades activas del mismo día.

    Cubre `programado` y `cancelacion por aprobar` (incluye permiso, turismo y
    municipio). Ignora la propia solicitud y las canceladas. Los bloques
    adyacentes (fin = inicio) no se consideran solape.
    """
    ids = list(dict.fromkeys(recreador_ids or []))
    if not ids:
        return []
    fecha = fecha_evento or sol.fecha_evento
    if hora_inicio and hora_fin:
        inicio_efectivo, fin_efectivo = hora_inicio, hora_fin
    else:
        inicio_efectivo, fin_efectivo = horario_efectivo_de(sol)

    otras = (
        db.query(Solicitud)
        .filter(
            Solicitud.estado.in_(list(ESTADOS_HORAS_RECREADOR)),
            Solicitud.id != sol.id,
            Solicitud.fecha_evento == fecha,
            or_(
                Solicitud.recreador_id.in_(ids),
                Solicitud.recreadores.any(User.id.in_(ids)),
            ),
        )
        .all()
    )
    usuarios = {u.id: u for u in db.query(User).filter(User.id.in_(ids)).all()}
    conflictos: List[Dict[str, Any]] = []
    for rid in ids:
        user = usuarios.get(rid)
        nombre = (user.full_name or user.username) if user else f"#{rid}"
        for otra in otras:
            if rid not in _ids_recreadores_solicitud(otra):
                continue
            otro_inicio, otro_fin = horario_efectivo_de(otra)
            if turnos_se_solapan(inicio_efectivo, fin_efectivo, otro_inicio, otro_fin):
                conflictos.append({
                    "recreador_id": rid,
                    "nombre": nombre,
                    "solicitud_id": otra.id,
                    "empresa": otra.empresa,
                    "fecha_evento": otra.fecha_evento,
                    "hora_inicio": otro_inicio,
                    "hora_fin": otro_fin,
                    "hora_inicio_propuesta": inicio_efectivo,
                    "hora_fin_propuesta": fin_efectivo,
                })
    return conflictos


def exigir_sin_conflicto_horario(
    db: Session,
    sol: Solicitud,
    recreador_ids: List[int],
    hora_inicio: Optional[str] = None,
    hora_fin: Optional[str] = None,
    fecha_evento: Optional[str] = None,
) -> None:
    """Bloquea con error de conflicto cualquier solape activo de recreadores."""
    conflictos = conflictos_horario_recreadores(
        db, sol, recreador_ids,
        hora_inicio=hora_inicio,
        hora_fin=hora_fin,
        fecha_evento=fecha_evento,
    )
    if not conflictos:
        return
    partes = []
    vistos = set()
    for item in conflictos:
        clave = (item["recreador_id"], item["solicitud_id"])
        if clave in vistos:
            continue
        vistos.add(clave)
        partes.append(
            f"{item['nombre']} ya tiene la solicitud #{item['solicitud_id']} "
            f"({item['empresa']}) de {item['hora_inicio']} a {item['hora_fin']} "
            f"el {item['fecha_evento']}"
        )
    propuesto_inicio = conflictos[0]["hora_inicio_propuesta"]
    propuesto_fin = conflictos[0]["hora_fin_propuesta"]
    raise ConflictoHorarioError(
        "No se puede asignar: hay un choque de horario. "
        + "; ".join(partes)
        + f". El horario propuesto es {propuesto_inicio}–{propuesto_fin}."
    )


def validar_asignacion(
    db: Session,
    sol: Solicitud,
    recreador_ids: List[int],
    hora_inicio_recreador: Optional[str] = None,
    hora_fin_recreador: Optional[str] = None,
) -> Dict[str, Any]:
    """Horas semanales ya asignadas y conflictos de horario de cada candidato.

    Es la fuente de verdad que antes vivía solo en el navegador
    (`EstadoModal.jsx`), donde el frontend necesitaba la lista COMPLETA de
    solicitudes para poder calcularla. Aquí se resuelve con una sola consulta
    acotada a la semana del evento.

    `hora_inicio_recreador` / `hora_fin_recreador` opcionales permiten
    recalcular contra la jornada que Recreación está ajustando en el modal.
    """
    ids = list(dict.fromkeys(recreador_ids or []))
    desde, hasta = rango_semana(sol.fecha_evento)
    inicio_efectivo, fin_efectivo = resolver_horario_asignacion(
        sol, hora_inicio_recreador, hora_fin_recreador
    )
    horas_nuevas = calc_hours(inicio_efectivo, fin_efectivo)

    usuarios = {u.id: u for u in db.query(User).filter(User.id.in_(ids)).all()} if ids else {}

    otras: List[Solicitud] = []
    if ids:
        otras = (
            db.query(Solicitud)
            .filter(
                Solicitud.estado.in_(list(ESTADOS_HORAS_RECREADOR)),
                Solicitud.id != sol.id,
                Solicitud.fecha_evento >= desde,
                Solicitud.fecha_evento <= hasta,
                or_(
                    Solicitud.recreador_id.in_(ids),
                    Solicitud.recreadores.any(User.id.in_(ids)),
                ),
            )
            .all()
        )

    resultado = []
    for rid in ids:
        user = usuarios.get(rid)
        asignadas = [
            s for s in otras
            if s.recreador_id == rid or any(r.id == rid for r in s.recreadores)
        ]
        horas_semana = sum(calc_hours_recreador(s) for s in asignadas)
        total = horas_semana + horas_nuevas
        conflictos = []
        for s in asignadas:
            if s.fecha_evento != sol.fecha_evento:
                continue
            otro_inicio, otro_fin = horario_efectivo_de(s)
            if turnos_se_solapan(inicio_efectivo, fin_efectivo, otro_inicio, otro_fin):
                conflictos.append({
                    "solicitud_id": s.id,
                    "empresa": s.empresa,
                    "hora_inicio": otro_inicio,
                    "hora_fin": otro_fin,
                })
        resultado.append({
            "id": rid,
            "nombre": (user.full_name or user.username) if user else f"#{rid}",
            "horas_semana": round(horas_semana, 2),
            "horas_nuevas": round(horas_nuevas, 2),
            "total": round(total, 2),
            "excede_limite": total > LIMITE_HORAS_SEMANALES,
            # Cuántas horas sobran: es el valor por defecto que el modal pide
            # clasificar como extras diurnas, dominicales o festivas.
            "exceso_horas": round(max(0.0, total - LIMITE_HORAS_SEMANALES), 2),
            "conflictos": conflictos,
        })

    return {
        "solicitud_id": sol.id,
        "semana_desde": desde,
        "semana_hasta": hasta,
        "limite_horas": LIMITE_HORAS_SEMANALES,
        "recreadores": resultado,
        "hay_exceso": any(r["excede_limite"] for r in resultado),
        "hay_conflicto": any(r["conflictos"] for r in resultado),
    }


def update_solicitud_estado(
    db: Session,
    solicitud_id: int,
    estado: str,
    recreador_ids: Optional[List[int]] = None,
    tipo_hora_extra: Optional[str] = None,
    horas_extra: Optional[List] = None,
    creado_por_id: Optional[int] = None,
    hora_inicio_recreador: Optional[str] = None,
    hora_fin_recreador: Optional[str] = None,
    motivo_cambio_horario: Optional[str] = None,
    actor: Optional[User] = None,
    motivo: Optional[str] = None,
) -> Optional[SolicitudResponse]:
    sol = db.query(Solicitud).filter(Solicitud.id == solicitud_id).first()
    if not sol:
        return None

    if (hora_inicio_recreador or hora_fin_recreador) and estado != "programado":
        raise ValueError("El horario del recreador solo se puede ajustar al asignar")

    if sol.estado in {ESTADO_CANCELACION_POR_APROBAR, ESTADO_CANCELADO}:
        raise ValueError(
            "Esta solicitud está en el circuito de cancelación; "
            "usa aprobar o rechazar cancelación"
        )
    if estado in {ESTADO_CANCELACION_POR_APROBAR, ESTADO_CANCELADO}:
        raise ValueError(
            "La cancelación se solicita y se decide con el flujo de cancelación, "
            "no con el cambio de estado"
        )

    estado_anterior = sol.estado
    recreadores_antes = [r.full_name or r.username for r in (sol.recreadores or [])]
    ids_antes = [r.id for r in (sol.recreadores or [])]
    if sol.recreador_id and sol.recreador_id not in ids_antes:
        ids_antes.append(sol.recreador_id)
    from app.services.horas_utils import horario_efectivo_de
    jornada_antes = horario_efectivo_de(sol)
    sol.estado = estado
    if estado == "por corregir" and motivo:
        sol.motivo_devolucion = motivo.strip()

    if estado == "programado":
        aplicar_ajuste_horario_recreador(
            db,
            sol,
            hora_inicio_recreador,
            hora_fin_recreador,
            actor=actor,
            motivo_cambio_horario=motivo_cambio_horario,
            estado_anterior=estado_anterior,
        )
        # Validación estricta: antes se aceptaba cualquier id y la solicitud
        # quedaba "programada" con un recreador_id inexistente y la lista M2M
        # vacía, es decir, una tarea que nadie veía.
        ids_unicos = list(dict.fromkeys(recreador_ids or []))
        if not ids_unicos:
            raise ValueError("Debes asignar al menos un recreador para programar la solicitud")

        recreadores = (
            db.query(User)
            .filter(
                User.id.in_(ids_unicos),
                User.is_recreador == True,  # noqa: E712
                User.is_active == True,  # noqa: E712
            )
            .all()
        )
        por_id = {r.id: r for r in recreadores}
        invalidos = [i for i in ids_unicos if i not in por_id]
        if invalidos:
            raise ValueError(f"Recreador(es) inexistente(s) o inactivo(s): {invalidos}")

        # Primario = primer recreador de la lista, conservando el orden recibido
        sol.recreador_id = ids_unicos[0]
        sol.tipo_hora_extra = tipo_hora_extra
        sol.recreadores = [por_id[i] for i in ids_unicos]
        from app.services.desasignacion_service import limpiar_alerta_sin_recreador
        limpiar_alerta_sin_recreador(sol)

        if horas_extra is not None:
            # Reemplaza la clasificación anterior de esta solicitud.
            sol.horas_extra_clasificadas = []
            db.flush()
            for item in horas_extra:
                if item.recreador_id not in por_id:
                    raise ValueError(
                        f"El recreador {item.recreador_id} no está en la asignación"
                    )
                sol.horas_extra_clasificadas.append(HorasExtraClasificada(
                    recreador_id=item.recreador_id,
                    tipo=item.tipo,
                    horas=round(float(item.horas), 2),
                    creado_por_id=creado_por_id or sol.user_id,
                ))
        else:
            # Sin clasificación nueva: se conserva la existente, pero se descarta
            # la de recreadores que ya no están asignados.
            sol.horas_extra_clasificadas = [
                h for h in sol.horas_extra_clasificadas if h.recreador_id in por_id
            ]

        inicio_efectivo, fin_efectivo = horario_efectivo_de(sol)
        try:
            exigir_sin_conflicto_horario(
                db, sol, ids_unicos, inicio_efectivo, fin_efectivo, sol.fecha_evento,
            )
        except ConflictoHorarioError:
            db.rollback()
            raise
    elif estado not in ("programado", "finalizado"):
        sol.recreador_id = None
        sol.tipo_hora_extra = None
        sol.recreadores = []
        sol.horas_extra_clasificadas = []

    from app.services.historial_service import (
        ACCION_APROBADA,
        ACCION_ASIGNADA,
        ACCION_DEVUELTA,
        ACCION_ESTADO,
        ACCION_FINALIZADA,
        ACCION_RECREADORES,
        registrar_historial,
    )
    recreadores_despues = [r.full_name or r.username for r in (sol.recreadores or [])]
    if estado == "programado":
        accion = ACCION_RECREADORES if estado_anterior == "programado" else ACCION_ASIGNADA
        cambios = {
            "recreadores_antes": recreadores_antes,
            "recreadores_despues": recreadores_despues,
        }
        resumen = (
            f"Recreadores: {', '.join(recreadores_antes) or '—'} → "
            f"{', '.join(recreadores_despues) or '—'}"
        )
    elif estado == "por corregir":
        accion = ACCION_DEVUELTA
        cambios = None
        resumen = None
    elif estado == "finalizado":
        accion = ACCION_FINALIZADA
        cambios = None
        resumen = None
    elif estado == "pendiente" and estado_anterior != "pendiente":
        accion = ACCION_APROBADA
        cambios = None
        resumen = None
    else:
        accion = ACCION_ESTADO
        cambios = None
        resumen = None
    registrar_historial(
        db,
        sol,
        actor,
        accion,
        estado_anterior=estado_anterior,
        estado_nuevo=estado,
        motivo=motivo,
        cambios=cambios,
        resumen=resumen,
    )

    from app.services.notificacion_service import (
        notificar_asignacion,
        notificar_devolucion_promotor,
    )
    if estado == "programado":
        ids_despues = [r.id for r in (sol.recreadores or [])]
        jornada_despues = horario_efectivo_de(sol)
        hay_extras = bool(sol.horas_extra_clasificadas) or bool(tipo_hora_extra)
        notificar_asignacion(
            db,
            sol,
            actor,
            ids_antes,
            ids_despues,
            jornada_cambio=jornada_antes != jornada_despues,
            horas_extra=hay_extras,
            estado_anterior=estado_anterior,
        )
    elif estado == "por corregir":
        notificar_devolucion_promotor(db, sol, actor, motivo or sol.motivo_devolucion or "")

    db.commit()
    db.refresh(sol)
    return _enrich(sol, db=db, viewer=actor)
