"""Enlaces temporales y radicación pública de solicitudes."""
from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.tipos_actividad import TIPOS_ACTIVIDAD
from app.models.enlace_publico import EnlacePublico
from app.models.solicitud import Solicitud
from app.models.user import User
from app.schemas.enlace_publico import PRESETS_CADUCIDAD, EnlacePublicoCreate, SolicitudPublicaCreate

BOGOTA = ZoneInfo("America/Bogota")

DEFAULT_CANTIDAD_RECREADORES = 1
DEFAULT_CANTIDAD_PERSONAS = 1
DEFAULT_TIPO_PUBLICO = "Por definir"

MENSAJE_ENLACE_INACTIVO = (
    "Este enlace ya no está activo. Solicita uno nuevo a Recreación."
)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def generar_token() -> str:
    return secrets.token_urlsafe(32)


def ahora_utc() -> datetime:
    return datetime.now(timezone.utc)


def _aware(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def estado_enlace(enlace: EnlacePublico, ahora: Optional[datetime] = None) -> str:
    ahora = ahora or ahora_utc()
    if enlace.revoked_at:
        return "Revocado"
    expira = _aware(enlace.expires_at)
    if expira is not None and expira <= ahora:
        return "Vencido"
    return "Activo"


def enlace_esta_activo(enlace: Optional[EnlacePublico], ahora: Optional[datetime] = None) -> bool:
    if enlace is None:
        return False
    return estado_enlace(enlace, ahora) == "Activo"


def _parse_expira_en(valor: str) -> datetime:
    texto = valor.strip().replace("Z", "+00:00")
    parsed = None
    for candidato in (texto, texto.replace(" ", "T")):
        try:
            parsed = datetime.fromisoformat(candidato)
            break
        except ValueError:
            continue
    if parsed is None:
        raise ValueError("La fecha y hora de caducidad no es válida")
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=BOGOTA)
    return parsed.astimezone(timezone.utc)


def resolver_caducidad(data: EnlacePublicoCreate, ahora: Optional[datetime] = None) -> datetime:
    ahora = ahora or ahora_utc()
    if data.preset:
        horas = PRESETS_CADUCIDAD[data.preset]
        return ahora + timedelta(hours=horas)
    expira = _parse_expira_en(data.expira_en or "")
    if expira <= ahora:
        raise ValueError("La caducidad debe ser posterior a ahora")
    return expira


def url_publica(token: str) -> str:
    base = (settings.FRONTEND_URL or "").rstrip("/")
    return f"{base}/solicitud/{token}"


def _creador_nombre(db: Session, user_id: int) -> str:
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        return "—"
    return user.full_name or user.username


def enlace_a_dict(db: Session, enlace: EnlacePublico, incluir_token: bool = True) -> Dict[str, Any]:
    data = {
        "id": enlace.id,
        "etiqueta": enlace.etiqueta,
        "creado_por_id": enlace.creado_por_id,
        "creado_por_nombre": _creador_nombre(db, enlace.creado_por_id),
        "expires_at": _aware(enlace.expires_at).isoformat() if enlace.expires_at else None,
        "revoked_at": _aware(enlace.revoked_at).isoformat() if enlace.revoked_at else None,
        "solicitudes_count": enlace.solicitudes_count or 0,
        "estado": estado_enlace(enlace),
        "created_at": _aware(enlace.created_at).isoformat() if enlace.created_at else None,
        "url": url_publica(enlace.token) if incluir_token else None,
    }
    if incluir_token:
        data["token"] = enlace.token
    return data


def crear_enlace(db: Session, data: EnlacePublicoCreate, creador: User) -> Dict[str, Any]:
    token = generar_token()
    enlace = EnlacePublico(
        token=token,
        token_hash=hash_token(token),
        etiqueta=data.etiqueta,
        creado_por_id=creador.id,
        expires_at=resolver_caducidad(data),
        solicitudes_count=0,
        activo=True,
    )
    db.add(enlace)
    db.commit()
    db.refresh(enlace)
    return enlace_a_dict(db, enlace)


def listar_enlaces(db: Session) -> List[Dict[str, Any]]:
    filas = (
        db.query(EnlacePublico)
        .order_by(EnlacePublico.id.desc())
        .all()
    )
    return [enlace_a_dict(db, fila) for fila in filas]


def revocar_enlace(db: Session, enlace_id: int) -> Dict[str, Any]:
    enlace = db.query(EnlacePublico).filter(EnlacePublico.id == enlace_id).first()
    if not enlace:
        raise LookupError("Enlace no encontrado")
    if not enlace.revoked_at:
        enlace.revoked_at = ahora_utc()
        enlace.activo = False
        db.commit()
        db.refresh(enlace)
    return enlace_a_dict(db, enlace)


def buscar_por_token(db: Session, token: str) -> Optional[EnlacePublico]:
    plano = (token or "").strip()
    if not plano:
        return None
    digest = hash_token(plano)
    enlace = db.query(EnlacePublico).filter(EnlacePublico.token_hash == digest).first()
    if enlace is None:
        return None
    if not hmac.compare_digest(enlace.token_hash, digest):
        return None
    return enlace


def consultar_enlace_publico(db: Session, token: str) -> Dict[str, Any]:
    enlace = buscar_por_token(db, token)
    if not enlace_esta_activo(enlace):
        return {"activo": False, "mensaje": MENSAJE_ENLACE_INACTIVO}
    return {
        "activo": True,
        "expira_en": _aware(enlace.expires_at).isoformat(),
        "tipos_actividad": list(TIPOS_ACTIVIDAD),
    }


def _honeypot_lleno(data: SolicitudPublicaCreate) -> bool:
    return bool((data.sitio_web or "").strip())


def radicar_solicitud_publica(
    db: Session,
    token: str,
    data: SolicitudPublicaCreate,
) -> Dict[str, Any]:
    if _honeypot_lleno(data):
        return {"ok": True}

    enlace = buscar_por_token(db, token)
    if not enlace_esta_activo(enlace):
        raise PermissionError(MENSAJE_ENLACE_INACTIVO)

    if data.tipo_servicio not in TIPOS_ACTIVIDAD:
        raise ValueError("El tipo de actividad no está en el catálogo oficial")

    creador = db.query(User).filter(User.id == enlace.creado_por_id).first()
    if not creador:
        raise PermissionError(MENSAJE_ENLACE_INACTIVO)

    solicitud = Solicitud(
        empresa=data.area,
        fecha_evento=data.fecha_evento,
        hora_inicio=data.hora_inicio,
        hora_fin=data.hora_fin,
        ciudad=data.ciudad,
        direccion=data.direccion,
        cantidad_recreadores=DEFAULT_CANTIDAD_RECREADORES,
        cantidad_personas=DEFAULT_CANTIDAD_PERSONAS,
        tipo_publico=DEFAULT_TIPO_PUBLICO,
        tipo_servicio=data.tipo_servicio,
        contacto=data.contacto,
        telefono_email=data.telefono_email,
        observaciones=data.observaciones,
        estado="pendiente",
        user_id=enlace.creado_por_id,
        tipo_cliente="particular",
        nombre_cliente=data.nombre,
        origen_publico=True,
        enlace_publico_id=enlace.id,
        solicitante_externo_nombre=data.nombre,
        solicitante_externo_area=data.area,
        categoria_origen="real",
    )
    db.add(solicitud)
    db.flush()

    from app.services.historial_service import registrar_historial
    registrar_historial(
        db,
        solicitud,
        creador,
        "radicada",
        estado_anterior=None,
        estado_nuevo="pendiente",
        resumen=f"Radicada vía enlace temporal por {data.nombre} ({data.area})",
    )

    enlace.solicitudes_count = (enlace.solicitudes_count or 0) + 1
    db.commit()
    db.refresh(solicitud)

    try:
        from app.services.notificacion_service import notificar_solicitud_enlace_publico
        notificar_solicitud_enlace_publico(db, solicitud)
        db.commit()
    except Exception as e:  # noqa: BLE001
        db.rollback()
        print(f"[NOTIF ERROR] No se pudo notificar la solicitud pública: {e}")

    return {
        "ok": True,
        "radicado": solicitud.id,
        "estado": solicitud.estado,
        "resumen": {
            "nombre": data.nombre,
            "area": data.area,
            "fecha_evento": data.fecha_evento,
            "hora_inicio": data.hora_inicio,
            "hora_fin": data.hora_fin,
            "ciudad": data.ciudad,
            "direccion": data.direccion,
            "tipo_servicio": data.tipo_servicio,
            "contacto": data.contacto,
            "telefono_email": data.telefono_email,
            "observaciones": data.observaciones,
        },
    }
