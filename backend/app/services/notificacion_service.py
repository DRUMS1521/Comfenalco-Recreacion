"""Centro de notificaciones in-app por rol.

`crear_notificacion` / `notificar_usuarios` son el único punto de escritura.
Los despachadores externos (correo, WhatsApp) se registran con
`registrar_despachador` en Fase 2; hoy la lista está vacía y no altera el
flujo.
"""
from __future__ import annotations

import logging
from contextvars import ContextVar
from datetime import date, datetime, timedelta
from functools import wraps
from typing import Callable, Iterable, List, Optional, Sequence
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.core.roles import (
    CARGO_JEFE_RECREACION,
    es_gestor_comercial,
    es_jefe_mercadeo,
    es_promotor_comercial,
    es_solicitante_area,
)
from app.models.notificacion import TIPOS_NOTIFICACION, Notificacion
from app.models.solicitud import Solicitud
from app.models.user import User

logger = logging.getLogger("comfenalco.notificaciones")

BOGOTA = ZoneInfo("America/Bogota")

# Fase 2: cada despachador recibe la fila ya persistida.
Despachador = Callable[[Notificacion, User], None]
_DESPACHADORES: List[Despachador] = []


def registrar_despachador(fn: Despachador) -> None:
    """Engancha un canal externo sin cambiar la estructura de `notificaciones`."""
    if fn not in _DESPACHADORES:
        _DESPACHADORES.append(fn)


def ahora_colombia() -> datetime:
    return datetime.now(BOGOTA)


def iso_colombia(valor: Optional[datetime]) -> str:
    if valor is None:
        return ahora_colombia().isoformat()
    if valor.tzinfo is None:
        valor = valor.replace(tzinfo=BOGOTA)
    return valor.astimezone(BOGOTA).isoformat()


def _cargo(user: Optional[User]) -> str:
    return ((user.cargo if user else None) or "").strip().lower()


def es_secretaria_recreacion(user: Optional[User]) -> bool:
    if not user or not user.is_active:
        return False
    cargo = _cargo(user)
    if ("secretaria" in cargo or "secretario" in cargo) and "recrea" in cargo:
        return True
    # Admin operativo que no es Jefe ni Super Admin (p. ej. coordinación).
    if user.is_admin and not user.is_super_admin and CARGO_JEFE_RECREACION.lower() not in cargo:
        return True
    return False


def es_jefe_recreacion(user: Optional[User]) -> bool:
    if not user or not user.is_active:
        return False
    return CARGO_JEFE_RECREACION.lower() in _cargo(user)


def es_super_admin(user: Optional[User]) -> bool:
    return bool(user and user.is_active and user.is_super_admin)


def _usuarios_activos(db: Session) -> List[User]:
    return db.query(User).filter(User.is_active == True).all()  # noqa: E712


def usuarios_por_rol(db: Session, predicado) -> List[User]:
    return [u for u in _usuarios_activos(db) if predicado(u)]


def secretarias(db: Session) -> List[User]:
    return usuarios_por_rol(db, es_secretaria_recreacion)


def secretarios_recreacion(db: Session) -> List[User]:
    """Secretario de Recreación: is_admin o is_super_admin activos."""
    return [
        u for u in _usuarios_activos(db)
        if u.is_admin or u.is_super_admin
    ]


def jefes_recreacion(db: Session) -> List[User]:
    return usuarios_por_rol(db, es_jefe_recreacion)


def super_admins(db: Session) -> List[User]:
    return usuarios_por_rol(db, es_super_admin)


def gestores_de(db: Session, sol: Solicitud) -> List[User]:
    ids = set()
    if sol.gestor_id:
        ids.add(sol.gestor_id)
    creador = db.query(User).filter(User.id == sol.user_id).first()
    if creador and creador.gestor_id:
        ids.add(creador.gestor_id)
    if not ids:
        return []
    return (
        db.query(User)
        .filter(User.id.in_(list(ids)), User.is_active == True)  # noqa: E712
        .all()
    )


def jefes_mercadeo(db: Session) -> List[User]:
    return usuarios_por_rol(db, es_jefe_mercadeo)


def jefes_supervision(db: Session) -> List[User]:
    """Jefes de Recreación, Jefes de Mercadeo y Super Admins, sin duplicados."""
    vistos = set()
    resultado: List[User] = []
    for user in jefes_recreacion(db) + jefes_mercadeo(db) + super_admins(db):
        if not user or user.id in vistos:
            continue
        vistos.add(user.id)
        resultado.append(user)
    return resultado


def cotizadores_y_admin(db: Session) -> List[User]:
    return [
        u for u in _usuarios_activos(db)
        if u.is_cotizador or u.is_admin or u.is_super_admin
    ]


def ids_recreadores(sol: Solicitud) -> List[int]:
    ids = []
    if sol.recreador_id:
        ids.append(sol.recreador_id)
    for rec in sol.recreadores or []:
        if rec.id not in ids:
            ids.append(rec.id)
    return ids


def recreadores_de(db: Session, ids: Iterable[int]) -> List[User]:
    lista = [i for i in ids if i]
    if not lista:
        return []
    return (
        db.query(User)
        .filter(User.id.in_(lista), User.is_active == True)  # noqa: E712
        .all()
    )


def url_destino_para(
    user: User,
    solicitud_id: Optional[int] = None,
    cotizacion: bool = False,
    tipo: Optional[str] = None,
) -> str:
    if cotizacion:
        return "/dashboard?vista=cotizaciones"
    sid = f"&solicitud={int(solicitud_id)}" if solicitud_id else ""
    if user.is_admin or user.is_super_admin:
        extra_tipo = f"&tipo={tipo}" if tipo else ""
        return f"/dashboard?vista=lista{extra_tipo}{sid}"
    if user.is_recreador:
        return f"/dashboard?vista=lista{sid}"
    if es_gestor_comercial(user):
        return f"/dashboard?vista=validacion{sid}"
    if es_promotor_comercial(user):
        return f"/dashboard?vista=inicio{sid}"
    if es_jefe_mercadeo(user):
        return f"/dashboard?vista=home{sid}"
    if es_solicitante_area(user):
        return f"/dashboard?vista=lista{sid}"
    if user.is_cotizador:
        return "/dashboard?vista=cotizaciones"
    if solicitud_id:
        return f"/dashboard?solicitud={int(solicitud_id)}"
    return "/dashboard"


def _horario(sol: Solicitud) -> str:
    inicio = sol.hora_inicio_recreador or sol.hora_inicio
    fin = sol.hora_fin_recreador or sol.hora_fin
    return f"{sol.fecha_evento} · {inicio}–{fin}"


def resumen_solicitud(sol: Solicitud) -> str:
    return f"#{sol.id} · {sol.empresa} · {_horario(sol)}"


def _origen_deportes(sol: Solicitud) -> str:
    area = (getattr(sol, "area_solicitante", None) or "").strip()
    if area != "Deportes":
        return ""
    if getattr(sol, "es_entre_areas", False):
        return " de Deportes · Entre áreas"
    return " de Deportes"


def es_urgente(sol: Solicitud) -> bool:
    try:
        fecha = date.fromisoformat(str(sol.fecha_evento))
    except ValueError:
        return False
    hoy = ahora_colombia().date()
    sin_recreador = not ids_recreadores(sol)
    return sin_recreador and fecha in (hoy, hoy + timedelta(days=1))


def crear_notificacion(
    db: Session,
    *,
    user_id: int,
    tipo: str,
    titulo: str,
    mensaje: str,
    solicitud_id: Optional[int] = None,
    url_destino: Optional[str] = None,
    actor_id: Optional[int] = None,
) -> Optional[Notificacion]:
    """Crea una notificación para un usuario. Nunca notifica al actor."""
    if actor_id is not None and user_id == actor_id:
        return None
    if tipo not in TIPOS_NOTIFICACION:
        raise ValueError(f"Tipo de notificación inválido: {tipo}")
    destinatario = db.query(User).filter(User.id == user_id, User.is_active == True).first()  # noqa: E712
    if not destinatario:
        return None
    fila = Notificacion(
        user_id=user_id,
        tipo=tipo,
        titulo=(titulo or "").strip()[:200] or "Notificación",
        mensaje=(mensaje or "").strip() or titulo,
        solicitud_id=solicitud_id,
        url_destino=url_destino or url_destino_para(destinatario, solicitud_id),

        leida=False,
        created_at=ahora_colombia(),
    )
    db.add(fila)
    db.flush()
    for despachar in _DESPACHADORES:
        try:
            despachar(fila, destinatario)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Despachador de notificaciones falló: %s", exc)
    return fila


class _EventoNotificacion:
    """Acumula destinatarios de un mismo evento para copiar a jefes una sola vez."""

    def __init__(self) -> None:
        self.notificados: set[int] = set()
        self.actor_id: Optional[int] = None
        self.solicitud_id: Optional[int] = None
        self.tipo: Optional[str] = None
        self.titulo: Optional[str] = None
        self.mensaje: Optional[str] = None
        self.cotizacion: bool = False
        self.tipo_vista: Optional[str] = None
        self.url_destino: Optional[str] = None


_EVENTO_ACTUAL: ContextVar[Optional[_EventoNotificacion]] = ContextVar(
    "evento_notificacion", default=None,
)


def preparar_evento(
    *,
    tipo: str,
    titulo: str,
    mensaje: str,
    solicitud_id: Optional[int] = None,
    actor_id: Optional[int] = None,
    cotizacion: bool = False,
    tipo_vista: Optional[str] = None,
    url_destino: Optional[str] = None,
) -> None:
    evento = _EVENTO_ACTUAL.get()
    if not evento:
        return
    evento.tipo = tipo
    evento.titulo = titulo
    evento.mensaje = mensaje
    evento.solicitud_id = solicitud_id
    evento.actor_id = actor_id
    evento.cotizacion = cotizacion
    evento.tipo_vista = tipo_vista
    evento.url_destino = url_destino


def _despachar_copia_jefes(db: Session, evento: _EventoNotificacion) -> None:
    if not evento.tipo or not evento.titulo:
        return
    destinos = []
    for jefe in jefes_supervision(db):
        if evento.actor_id is not None and jefe.id == evento.actor_id:
            continue
        if jefe.id in evento.notificados:
            continue
        destinos.append(jefe)
    if not destinos:
        return
    notificar_usuarios(
        db,
        destinos,
        tipo=evento.tipo,
        titulo=evento.titulo,
        mensaje=evento.mensaje or evento.titulo,
        solicitud_id=evento.solicitud_id,
        url_destino=evento.url_destino,
        actor_id=evento.actor_id,
        tipo_vista=evento.tipo_vista,
        cotizacion=evento.cotizacion,
    )


def con_copia_jefes(fn):
    """Al terminar un evento, copia una sola notificación a cada jefe de supervisión."""

    @wraps(fn)
    def wrapper(db: Session, *args, **kwargs):
        if _EVENTO_ACTUAL.get() is not None:
            return fn(db, *args, **kwargs)
        evento = _EventoNotificacion()
        token = _EVENTO_ACTUAL.set(evento)
        try:
            resultado = fn(db, *args, **kwargs)
            _despachar_copia_jefes(db, evento)
            return resultado
        finally:
            _EVENTO_ACTUAL.reset(token)

    return wrapper


def notificar_usuarios(
    db: Session,
    usuarios: Sequence[User] | Iterable[User],
    *,
    tipo: str,
    titulo: str,
    mensaje: str,
    solicitud_id: Optional[int] = None,
    url_destino: Optional[str] = None,
    actor_id: Optional[int] = None,
    tipo_vista: Optional[str] = None,
    cotizacion: bool = False,
) -> List[Notificacion]:
    """Notifica a varios usuarios, omitiendo al actor y duplicados."""
    creadas: List[Notificacion] = []
    vistos = set()
    evento = _EVENTO_ACTUAL.get()
    if evento and evento.tipo is None:
        preparar_evento(
            tipo=tipo,
            titulo=titulo,
            mensaje=mensaje,
            solicitud_id=solicitud_id,
            actor_id=actor_id,
            cotizacion=cotizacion,
            tipo_vista=tipo_vista,
            url_destino=url_destino,
        )
    for user in usuarios:
        if not user or user.id in vistos:
            continue
        vistos.add(user.id)
        if evento and user.id in evento.notificados:
            continue
        destino = url_destino or url_destino_para(
            user, solicitud_id, cotizacion=cotizacion, tipo=tipo_vista,
        )
        fila = crear_notificacion(
            db,
            user_id=user.id,
            tipo=tipo,
            titulo=titulo,
            mensaje=mensaje,
            solicitud_id=solicitud_id,
            url_destino=destino,
            actor_id=actor_id,
        )
        if fila:
            creadas.append(fila)
            if evento:
                evento.notificados.add(user.id)
        elif evento and actor_id is not None and user.id == actor_id:
            evento.notificados.add(user.id)
    return creadas


def _actor_id(actor: Optional[User]) -> Optional[int]:
    return actor.id if actor else None


def _creador(db: Session, sol: Solicitud) -> Optional[User]:
    return db.query(User).filter(User.id == sol.user_id).first()


@con_copia_jefes
def notificar_solicitud_enlace_publico(db: Session, sol: Solicitud) -> None:
    """Avisa a Secretaria y a los Jefes de una radicación por enlace temporal."""
    resumen = resumen_solicitud(sol)
    nombre = (getattr(sol, "solicitante_externo_nombre", None) or sol.nombre_cliente or "").strip()
    area = (getattr(sol, "solicitante_externo_area", None) or sol.empresa or "").strip()
    origen = f"{nombre} ({area})" if nombre and area else (nombre or area or "un enlace temporal")
    titulo = f"Solicitud #{sol.id} por enlace externo"
    mensaje = f"{resumen}. Radicada vía enlace temporal por {origen}."
    preparar_evento(
        tipo="nueva_solicitud",
        titulo=titulo,
        mensaje=mensaje,
        solicitud_id=sol.id,
        actor_id=None,
    )
    notificar_usuarios(
        db, secretarias(db) + jefes_recreacion(db) + super_admins(db),
        tipo="nueva_solicitud",
        titulo=titulo,
        mensaje=mensaje,
        solicitud_id=sol.id,
        actor_id=None,
    )


@con_copia_jefes
def notificar_solicitud_creada(db: Session, sol: Solicitud, actor: Optional[User]) -> None:
    actor_id = _actor_id(actor)
    resumen = resumen_solicitud(sol)
    preparar_evento(
        tipo="nueva_solicitud",
        titulo=f"Nueva solicitud #{sol.id}",
        mensaje=f"{resumen}. Se radicó una solicitud en el sistema.",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )
    if sol.estado == "en validacion comercial":
        destinatarios = gestores_de(db, sol) + jefes_mercadeo(db)
        notificar_usuarios(
            db, destinatarios,
            tipo="nueva_solicitud",
            titulo=f"Nueva solicitud #{sol.id} pendiente de validación",
            mensaje=f"{resumen}. Un promotor radicó una solicitud para validación comercial.",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
    elif sol.estado == "pendiente":
        origen = _origen_deportes(sol)
        titulo = (
            f"Solicitud #{sol.id} de Deportes lista para programar"
            if origen
            else f"Solicitud #{sol.id} lista para programar"
        )
        if getattr(sol, "es_entre_areas", False) and origen:
            titulo = f"Solicitud #{sol.id} de Deportes · Entre áreas lista para programar"
        mensaje = (
            f"{resumen}. Quedó lista para asignar recreador{origen}."
            if origen
            else f"{resumen}. Quedó lista para asignar recreador."
        )
        notificar_usuarios(
            db, secretarias(db),
            tipo="nueva_solicitud",
            titulo=titulo,
            mensaje=mensaje,
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
    if es_urgente(sol):
        notificar_usuarios(
            db, jefes_recreacion(db),
            tipo="nueva_solicitud",
            titulo=f"Solicitud urgente #{sol.id} sin recreador",
            mensaje=f"{resumen}. El evento es hoy o mañana y aún no tiene recreador.",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )


@con_copia_jefes
def notificar_validacion_comercial(db: Session, sol: Solicitud, actor: Optional[User]) -> None:
    actor_id = _actor_id(actor)
    resumen = resumen_solicitud(sol)
    preparar_evento(
        tipo="nueva_solicitud",
        titulo=f"Solicitud #{sol.id} validada por Comercial",
        mensaje=f"{resumen}. Comercial validó la solicitud.",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )
    notificar_usuarios(
        db, secretarias(db),
        tipo="nueva_solicitud",
        titulo=f"Solicitud #{sol.id} lista para programar",
        mensaje=f"{resumen}. Comercial validó la solicitud.",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )
    creador = _creador(db, sol)
    if creador:
        notificar_usuarios(
            db, [creador],
            tipo="nueva_solicitud",
            titulo=f"Tu solicitud #{sol.id} fue aprobada por Comercial",
            mensaje=f"{resumen}. Recreación la programará y asignará recreador.",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
    if es_urgente(sol):
        notificar_usuarios(
            db, jefes_recreacion(db),
            tipo="nueva_solicitud",
            titulo=f"Solicitud urgente #{sol.id} sin recreador",
            mensaje=f"{resumen}. El evento es hoy o mañana y aún no tiene recreador.",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )


@con_copia_jefes
def notificar_devolucion_promotor(
    db: Session, sol: Solicitud, actor: Optional[User], motivo: str,
) -> None:
    actor_id = _actor_id(actor)
    creador = _creador(db, sol)
    motivo = (motivo or "").strip()
    preparar_evento(
        tipo="devuelta",
        titulo=f"Solicitud #{sol.id} devuelta para corregir",
        mensaje=f"{resumen_solicitud(sol)}. Motivo: {motivo}",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )
    if creador:
        notificar_usuarios(
            db, [creador],
            tipo="devuelta",
            titulo=f"Solicitud #{sol.id} devuelta para corregir",
            mensaje=f"{resumen_solicitud(sol)}. Motivo: {motivo}",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )


@con_copia_jefes
def notificar_devolucion_recreacion(
    db: Session, sol: Solicitud, actor: Optional[User], motivo: str,
) -> None:
    actor_id = _actor_id(actor)
    resumen = resumen_solicitud(sol)
    motivo = (motivo or "").strip()
    preparar_evento(
        tipo="devuelta",
        titulo=f"Solicitud #{sol.id} devuelta por Recreación",
        mensaje=f"{resumen}. Motivo: {motivo}",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )
    comercial = gestores_de(db, sol) + jefes_mercadeo(db)
    notificar_usuarios(
        db, comercial,
        tipo="devuelta",
        titulo=f"Solicitud #{sol.id} devuelta por Recreación",
        mensaje=f"{resumen}. Motivo: {motivo}",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )
    criticos = jefes_recreacion(db) + super_admins(db)
    notificar_usuarios(
        db, criticos,
        tipo="devuelta",
        titulo=f"Devolución de solicitud #{sol.id}",
        mensaje=f"{resumen}. Recreación devolvió la solicitud. Motivo: {motivo}",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )


@con_copia_jefes
def notificar_correccion_promotor(db: Session, sol: Solicitud, actor: Optional[User]) -> None:
    actor_id = _actor_id(actor)
    resumen = resumen_solicitud(sol)
    preparar_evento(
        tipo="corregida",
        titulo=f"Solicitud #{sol.id} corregida por el promotor",
        mensaje=f"{resumen}. El promotor corrigió y reenvió la solicitud.",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )
    comercial = gestores_de(db, sol) + jefes_mercadeo(db)
    notificar_usuarios(
        db, comercial,
        tipo="corregida",
        titulo=f"Solicitud #{sol.id} corregida por el promotor",
        mensaje=f"{resumen}. El promotor corrigió y reenvió la solicitud.",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )
    notificar_usuarios(
        db, secretarias(db),
        tipo="corregida",
        titulo=f"Solicitud #{sol.id} corregida y reenviada",
        mensaje=f"{resumen}. El promotor reenvió la solicitud corregida.",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )


@con_copia_jefes
def notificar_solucion_gestor(db: Session, sol: Solicitud, actor: Optional[User]) -> None:
    actor_id = _actor_id(actor)
    preparar_evento(
        tipo="corregida",
        titulo=f"Solicitud #{sol.id} lista para programar",
        mensaje=f"{resumen_solicitud(sol)}. Comercial resolvió la devolución de Recreación.",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )
    notificar_usuarios(
        db, secretarias(db),
        tipo="corregida",
        titulo=f"Solicitud #{sol.id} lista para programar",
        mensaje=f"{resumen_solicitud(sol)}. Comercial resolvió la devolución de Recreación.",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )


@con_copia_jefes
def notificar_asignacion(
    db: Session,
    sol: Solicitud,
    actor: Optional[User],
    ids_antes: Sequence[int],
    ids_despues: Sequence[int],
    jornada_cambio: bool = False,
    horas_extra: bool = False,
    estado_anterior: Optional[str] = None,
) -> None:
    actor_id = _actor_id(actor)
    resumen = resumen_solicitud(sol)
    antes = set(ids_antes or [])
    despues = set(ids_despues or [])
    nuevos = despues - antes
    retirados = antes - despues
    permanecen = despues & antes
    nombres = ", ".join(
        (u.full_name or u.username) for u in recreadores_de(db, despues)
    ) if despues else ""
    detalle_rec = f" Recreador asignado: {nombres}." if nombres else ""
    preparar_evento(
        tipo="asignacion",
        titulo=f"Solicitud #{sol.id} programada",
        mensaje=f"{resumen}.{detalle_rec}",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )

    if nuevos:
        notificar_usuarios(
            db, recreadores_de(db, nuevos),
            tipo="asignacion",
            titulo=f"Te asignaron la actividad #{sol.id}",
            mensaje=f"{resumen}. Revisa fecha, sede y horario.",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
    if retirados:
        notificar_usuarios(
            db, recreadores_de(db, retirados),
            tipo="reasignacion",
            titulo=f"Te retiraron de la actividad #{sol.id}",
            mensaje=f"{resumen}. La actividad fue reasignada a otro recreador.",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
    if jornada_cambio and permanecen:
        notificar_usuarios(
            db, recreadores_de(db, permanecen),
            tipo="cambio_horario",
            titulo=f"Cambio de jornada en #{sol.id}",
            mensaje=f"{resumen}. Se ajustó el horario operativo de tu actividad.",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
    if horas_extra and despues:
        notificar_usuarios(
            db, recreadores_de(db, despues),
            tipo="horas_extra",
            titulo=f"Horas extras en la actividad #{sol.id}",
            mensaje=f"{resumen}. Se clasificaron horas extras o recargos en tu asignación.",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
        notificar_usuarios(
            db, secretarias(db),
            tipo="horas_extra",
            titulo=f"Horas extras clasificadas en #{sol.id}",
            mensaje=f"{resumen}. Quedaron horas extras registradas en la asignación.",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )

    creador = _creador(db, sol)
    asignacion_cambio = bool(nuevos or retirados or (despues and not antes))
    paso_a_programado = bool(estado_anterior and estado_anterior != "programado")
    if creador and (paso_a_programado or (despues and asignacion_cambio)):
        nombres_promo = nombres or "recreador asignado"
        notificar_usuarios(
            db, [creador],
            tipo="asignacion",
            titulo=f"Solicitud #{sol.id} programada",
            mensaje=f"{resumen}. Recreador asignado: {nombres_promo}.",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )

def notificar_desasignacion(
    db: Session,
    sol: Solicitud,
    actor: Optional[User],
    recreador: Optional[User],
    motivo: str,
    alerta_urgente: bool = False,
) -> None:
    """Avisa al recreador desasignado y a jefatura. Nunca al promotor."""
    from app.services.desasignacion_service import destinatarios_jefes_desasignacion

    actor_id = _actor_id(actor)
    resumen = resumen_solicitud(sol)
    motivo_txt = (motivo or "").strip() or "—"
    if recreador:
        notificar_usuarios(
            db, [recreador],
            tipo="desasignacion",
            titulo=f"Te desasignaron de la actividad #{sol.id}",
            mensaje=f"{resumen}. Fuiste desasignado de este evento. Motivo: {motivo_txt}.",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
    if alerta_urgente:
        titulo = f"Alerta urgente: #{sol.id} quedó sin recreador"
        mensaje = (
            f"{resumen}. El evento volvió a Por programar sin recreador. "
            f"Motivo: {motivo_txt}."
        )
    else:
        titulo = f"Recreador desasignado en #{sol.id}"
        mensaje = f"{resumen}. Se desasignó un recreador. Motivo: {motivo_txt}."
    destinos = destinatarios_jefes_desasignacion(db, actor) if actor else []
    if destinos:
        notificar_usuarios(
            db, destinos,
            tipo="desasignacion",
            titulo=titulo,
            mensaje=mensaje,
            solicitud_id=sol.id,
            actor_id=actor_id,
        )


@con_copia_jefes
def notificar_finalizacion(
    db: Session, sol: Solicitud, actor: Optional[User], observacion: str,
) -> None:
    actor_id = _actor_id(actor)
    resumen = resumen_solicitud(sol)
    obs = (observacion or "").strip()
    extra = f" Observaciones: {obs}" if obs else ""
    preparar_evento(
        tipo="finalizada",
        titulo=f"Actividad #{sol.id} finalizada",
        mensaje=f"{resumen}.{extra}",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )
    notificar_usuarios(
        db, secretarias(db),
        tipo="finalizada",
        titulo=f"Actividad #{sol.id} finalizada",
        mensaje=f"{resumen}.{extra}",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )
    creador = _creador(db, sol)
    if creador:
        notificar_usuarios(
            db, [creador],
            tipo="finalizada",
            titulo=f"Tu solicitud #{sol.id} fue finalizada",
            mensaje=f"{resumen}.{extra}",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
    if obs:
        notificar_usuarios(
            db, jefes_recreacion(db),
            tipo="finalizada",
            titulo=f"Finalización con novedad #{sol.id}",
            mensaje=f"{resumen}. Observaciones: {obs}",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )


@con_copia_jefes
def notificar_reprogramacion_solicitada(
    db: Session,
    sol: Solicitud,
    actor: Optional[User],
    ids_recreadores_previos: Sequence[int],
    hacia_recreacion: bool,
) -> None:
    actor_id = _actor_id(actor)
    resumen = resumen_solicitud(sol)
    preparar_evento(
        tipo="reprogramacion",
        titulo=f"Reprogramación #{sol.id}",
        mensaje=f"{resumen}. Se registró un cambio de programación.",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )
    if ids_recreadores_previos:
        notificar_usuarios(
            db, recreadores_de(db, ids_recreadores_previos),
            tipo="reprogramacion",
            titulo=f"Reprogramación de la actividad #{sol.id}",
            mensaje=f"{resumen}. Cambió la fecha, sede u horario. Motivo: {sol.motivo_reprogramacion or '—'}",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
    if hacia_recreacion:
        notificar_usuarios(
            db, secretarias(db) + jefes_recreacion(db),
            tipo="reprogramacion",
            titulo=f"Reprogramación pendiente #{sol.id}",
            mensaje=f"{resumen}. Hay una reprogramación por revisar.",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
    else:
        notificar_usuarios(
            db, gestores_de(db, sol) + jefes_mercadeo(db),
            tipo="reprogramacion",
            titulo=f"Reprogramación comercial pendiente #{sol.id}",
            mensaje=f"{resumen}. El promotor pidió reprogramar la actividad.",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
    notificar_usuarios(
        db, super_admins(db),
        tipo="reprogramacion",
        titulo=f"Reprogramación #{sol.id}",
        mensaje=f"{resumen}. Se registró un cambio crítico de programación.",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )
    creador = _creador(db, sol)
    if creador:
        notificar_usuarios(
            db, [creador],
            tipo="reprogramacion",
            titulo=f"Tu solicitud #{sol.id} fue reprogramada",
            mensaje=f"{resumen}. Nueva fecha y horario en revisión.",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )


@con_copia_jefes
def notificar_reprogramacion_aprobada_gestor(
    db: Session, sol: Solicitud, actor: Optional[User],
) -> None:
    actor_id = _actor_id(actor)
    preparar_evento(
        tipo="reprogramacion",
        titulo=f"Reprogramación pendiente #{sol.id}",
        mensaje=f"{resumen_solicitud(sol)}. Comercial aprobó la reprogramación; falta reasignar.",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )
    notificar_usuarios(
        db, secretarias(db) + jefes_recreacion(db),
        tipo="reprogramacion",
        titulo=f"Reprogramación pendiente #{sol.id}",
        mensaje=f"{resumen_solicitud(sol)}. Comercial aprobó la reprogramación; falta reasignar.",
        solicitud_id=sol.id,
        actor_id=actor_id,
    )


@con_copia_jefes
def notificar_reprogramacion_decidida(
    db: Session,
    sol: Solicitud,
    actor: Optional[User],
    aprobada: bool,
    ids_recreadores_aviso: Sequence[int],
    motivo: Optional[str] = None,
) -> None:
    actor_id = _actor_id(actor)
    resumen = resumen_solicitud(sol)
    if aprobada:
        titulo_rec = f"Reprogramación aprobada #{sol.id}"
        mensaje_rec = f"{resumen}. Recreación aprobó la nueva programación."
        tipo = "reprogramacion"
    else:
        titulo_rec = f"Reprogramación rechazada #{sol.id}"
        mensaje_rec = (
            f"{resumen}. Motivo: {(motivo or '').strip() or '—'}. "
            "Se restauró la programación original."
        )
        tipo = "reprogramacion"
    preparar_evento(
        tipo=tipo,
        titulo=titulo_rec,
        mensaje=mensaje_rec,
        solicitud_id=sol.id,
        actor_id=actor_id,
    )
    if ids_recreadores_aviso:
        notificar_usuarios(
            db, recreadores_de(db, ids_recreadores_aviso),
            tipo=tipo,
            titulo=titulo_rec,
            mensaje=mensaje_rec,
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
    creador = _creador(db, sol)
    if creador:
        notificar_usuarios(
            db, [creador],
            tipo=tipo,
            titulo=titulo_rec.replace("Reprogramación", "Tu solicitud"),
            mensaje=mensaje_rec,
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
    if not aprobada:
        notificar_usuarios(
            db, gestores_de(db, sol) + jefes_mercadeo(db) + jefes_recreacion(db) + super_admins(db),
            tipo="devuelta",
            titulo=f"Reprogramación rechazada #{sol.id}",
            mensaje=mensaje_rec,
            solicitud_id=sol.id,
            actor_id=actor_id,
        )


@con_copia_jefes
def notificar_cancelacion_solicitada(
    db: Session,
    sol: Solicitud,
    actor: Optional[User],
) -> None:
    actor_id = _actor_id(actor)
    resumen = resumen_solicitud(sol)
    motivo = (sol.motivo_cancelacion or "").strip() or "—"
    preparar_evento(
        tipo="cancelacion",
        titulo=f"Cancelación por aprobar #{sol.id}",
        mensaje=f"{resumen}. Se pidió cancelar la actividad. Motivo: {motivo}",
        solicitud_id=sol.id,
        actor_id=actor_id,
        tipo_vista="por_cancelar",
    )
    notificar_usuarios(
        db, secretarios_recreacion(db),
        tipo="cancelacion",
        titulo=f"Cancelación por aprobar #{sol.id}",
        mensaje=f"{resumen}. Se pidió cancelar la actividad. Motivo: {motivo}",
        solicitud_id=sol.id,
        actor_id=actor_id,
        tipo_vista="por_cancelar",
    )
    if actor and es_promotor_comercial(actor):
        notificar_usuarios(
            db, gestores_de(db, sol),
            tipo="cancelacion",
            titulo=f"Tu promotor pidió cancelar #{sol.id}",
            mensaje=f"{resumen}. El Promotor solicitó cancelar la actividad. Motivo: {motivo}",
            solicitud_id=sol.id,
            actor_id=actor_id,
        )


@con_copia_jefes
def notificar_cancelacion_decidida(
    db: Session,
    sol: Solicitud,
    actor: Optional[User],
    aprobada: bool,
    ids_recreadores_aviso: Sequence[int],
    motivo: Optional[str] = None,
) -> None:
    actor_id = _actor_id(actor)
    resumen = resumen_solicitud(sol)
    motivo_cancel = (sol.motivo_cancelacion or motivo or "").strip() or "—"
    if aprobada:
        titulo = f"Cancelación aprobada #{sol.id}"
        mensaje = (
            f"{resumen}. Recreación aprobó la cancelación. "
            f"La actividad quedó cancelada y la agenda se liberó. Motivo: {motivo_cancel}"
        )
        mensaje_rec = f"{resumen}. La actividad fue cancelada y tu agenda quedó libre. Motivo: {motivo_cancel}"
    else:
        motivo_txt = (motivo or "").strip() or "—"
        titulo = f"Cancelación rechazada #{sol.id}"
        mensaje = f"{resumen}. Recreación rechazó la cancelación. Motivo: {motivo_txt}"
        mensaje_rec = mensaje
    preparar_evento(
        tipo="cancelacion",
        titulo=titulo,
        mensaje=mensaje,
        solicitud_id=sol.id,
        actor_id=actor_id,
    )

    solicitante = None
    if sol.cancelacion_solicitada_por_id:
        solicitante = db.query(User).filter(User.id == sol.cancelacion_solicitada_por_id).first()
    if solicitante:
        notificar_usuarios(
            db, [solicitante],
            tipo="cancelacion",
            titulo=titulo,
            mensaje=mensaje,
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
    creador = _creador(db, sol)
    if creador and (not solicitante or creador.id != solicitante.id):
        notificar_usuarios(
            db, [creador],
            tipo="cancelacion",
            titulo=titulo,
            mensaje=mensaje,
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
    gestores = gestores_de(db, sol)
    if solicitante:
        gestores = [g for g in gestores if g.id != solicitante.id]
    if gestores:
        notificar_usuarios(
            db, gestores,
            tipo="cancelacion",
            titulo=titulo,
            mensaje=mensaje,
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
    if ids_recreadores_aviso:
        notificar_usuarios(
            db, recreadores_de(db, ids_recreadores_aviso),
            tipo="cancelacion",
            titulo=titulo,
            mensaje=mensaje_rec,
            solicitud_id=sol.id,
            actor_id=actor_id,
        )


@con_copia_jefes
def notificar_cancelacion_directa(
    db: Session,
    sol: Solicitud,
    actor: Optional[User],
    ids_recreadores_aviso: Sequence[int],
    motivo: Optional[str] = None,
) -> None:
    """Cancelación inmediata (Recreación o lote) sin flujo de aprobación."""
    actor_id = _actor_id(actor)
    resumen = resumen_solicitud(sol)
    motivo_txt = (motivo or sol.motivo_cancelacion or "").strip() or "—"
    titulo = f"Solicitud #{sol.id} cancelada"
    mensaje = f"{resumen}. La actividad quedó cancelada. Motivo: {motivo_txt}"
    mensaje_rec = f"{resumen}. La actividad fue cancelada y tu agenda quedó libre. Motivo: {motivo_txt}"
    preparar_evento(
        tipo="cancelacion",
        titulo=titulo,
        mensaje=mensaje,
        solicitud_id=sol.id,
        actor_id=actor_id,
    )
    creador = _creador(db, sol)
    if creador:
        notificar_usuarios(
            db, [creador],
            tipo="cancelacion",
            titulo=titulo,
            mensaje=mensaje,
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
    gestores = gestores_de(db, sol)
    if gestores:
        notificar_usuarios(
            db, gestores,
            tipo="cancelacion",
            titulo=titulo,
            mensaje=mensaje,
            solicitud_id=sol.id,
            actor_id=actor_id,
        )
    if ids_recreadores_aviso:
        notificar_usuarios(
            db, recreadores_de(db, ids_recreadores_aviso),
            tipo="cancelacion",
            titulo=titulo,
            mensaje=mensaje_rec,
            solicitud_id=sol.id,
            actor_id=actor_id,
        )


@con_copia_jefes
def notificar_hora_extra_manual(
    db: Session, recreador: User, actor: Optional[User], fecha: str, empresa: str,
) -> None:
    preparar_evento(
        tipo="horas_extra",
        titulo="Horas extras registradas",
        mensaje=f"{recreador.full_name or recreador.username} · {empresa} · {fecha}.",
        actor_id=_actor_id(actor),
        url_destino="/dashboard?vista=horas-extra",
    )
    notificar_usuarios(
        db, [recreador],
        tipo="horas_extra",
        titulo="Horas extras registradas",
        mensaje=f"{empresa} · {fecha}. Recreación registró horas extras en tu jornada.",
        actor_id=_actor_id(actor),
        url_destino="/dashboard?vista=horas-extra",
    )
    notificar_usuarios(
        db, secretarias(db),
        tipo="horas_extra",
        titulo="Horas extras registradas",
        mensaje=f"{recreador.full_name or recreador.username} · {empresa} · {fecha}.",
        actor_id=_actor_id(actor),
        url_destino="/dashboard?vista=horas-extra",
    )


@con_copia_jefes
def notificar_cotizacion(
    db: Session,
    *,
    actor: Optional[User],
    titulo: str,
    mensaje: str,
    destinatarios: Sequence[User],
    solicitud_id: Optional[int] = None,
) -> None:
    preparar_evento(
        tipo="cotizacion",
        titulo=titulo,
        mensaje=mensaje,
        solicitud_id=solicitud_id,
        actor_id=_actor_id(actor),
        cotizacion=True,
        url_destino="/dashboard?vista=cotizaciones",
    )
    notificar_usuarios(
        db, destinatarios,
        tipo="cotizacion",
        titulo=titulo,
        mensaje=mensaje,
        solicitud_id=solicitud_id,
        actor_id=_actor_id(actor),
        url_destino="/dashboard?vista=cotizaciones",
        cotizacion=True,
    )


def serializar(fila: Notificacion) -> dict:
    return {
        "id": fila.id,
        "user_id": fila.user_id,
        "tipo": fila.tipo,
        "titulo": fila.titulo,
        "mensaje": fila.mensaje,
        "solicitud_id": fila.solicitud_id,
        "url_destino": fila.url_destino,
        "leida": bool(fila.leida),
        "created_at": iso_colombia(fila.created_at),
    }


def listar_notificaciones(
    db: Session,
    user: User,
    *,
    solo_no_leidas: bool = False,
    limit: int = 30,
    since_id: Optional[int] = None,
) -> dict:
    query = db.query(Notificacion).filter(Notificacion.user_id == user.id)
    unread_count = (
        db.query(Notificacion)
        .filter(Notificacion.user_id == user.id, Notificacion.leida == False)  # noqa: E712
        .count()
    )
    latest = (
        db.query(Notificacion.id)
        .filter(Notificacion.user_id == user.id)
        .order_by(Notificacion.id.desc())
        .first()
    )
    latest_id = latest[0] if latest else None
    if since_id is not None:
        query = query.filter(Notificacion.id > since_id)
    if solo_no_leidas:
        query = query.filter(Notificacion.leida == False)  # noqa: E712
    limite = max(1, min(int(limit or 30), 100))
    items = query.order_by(Notificacion.id.desc()).limit(limite).all()
    return {
        "items": [serializar(f) for f in items],
        "unread_count": unread_count,
        "latest_id": latest_id,
    }


def marcar_leida(db: Session, user: User, notificacion_id: int) -> Optional[Notificacion]:
    fila = (
        db.query(Notificacion)
        .filter(Notificacion.id == notificacion_id, Notificacion.user_id == user.id)
        .first()
    )
    if not fila:
        return None
    fila.leida = True
    db.commit()
    db.refresh(fila)
    return fila


def marcar_todas_leidas(db: Session, user: User) -> int:
    filas = (
        db.query(Notificacion)
        .filter(Notificacion.user_id == user.id, Notificacion.leida == False)  # noqa: E712
        .all()
    )
    for fila in filas:
        fila.leida = True
    db.commit()
    return len(filas)
