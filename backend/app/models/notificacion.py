from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Index, Integer, String, Text, false
from sqlalchemy.sql import func

from app.core.database import Base


TIPOS_NOTIFICACION = (
    "nueva_solicitud",
    "asignacion",
    "reasignacion",
    "cambio_horario",
    "reprogramacion",
    "cancelacion",
    "devuelta",
    "corregida",
    "finalizada",
    "horas_extra",
    "cotizacion",
    "desasignacion",
)


class Notificacion(Base):
    """Aviso in-app dirigido a un usuario concreto.

    El helper `notificar_usuarios` escribe estas filas. En Fase 2 los
    despachadores externos (correo / WhatsApp) se enganchan ahí sin cambiar
    esta estructura.
    """

    __tablename__ = "notificaciones"
    __table_args__ = (
        Index("ix_notificaciones_user_id_id", "user_id", "id"),
        Index("ix_notificaciones_user_leida", "user_id", "leida"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    tipo = Column(String(40), nullable=False)
    titulo = Column(String(200), nullable=False)
    mensaje = Column(Text, nullable=False)
    solicitud_id = Column(Integer, ForeignKey("solicitudes.id"), nullable=True, index=True)
    url_destino = Column(String(400), nullable=True)
    leida = Column(Boolean, default=False, server_default=false(), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
