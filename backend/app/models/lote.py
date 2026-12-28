from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base


class LoteSolicitud(Base):
    """Cabecera de una solicitud masiva: misma empresa/actividad, varias fechas."""

    __tablename__ = "lotes_solicitud"

    id = Column(Integer, primary_key=True, index=True)
    codigo = Column(String, nullable=False, unique=True, index=True)
    empresa_id = Column(Integer, ForeignKey("empresas.id"), nullable=True, index=True)
    sucursal_id = Column(Integer, ForeignKey("empresa_sucursales.id"), nullable=True, index=True)
    empresa_manual = Column(String, nullable=True)
    tipo_cliente = Column(String, nullable=False, default="empresarial", server_default="empresarial")
    tipo_servicio = Column(String, nullable=False)
    actividad = Column(String, nullable=True)
    municipio = Column(String, nullable=True)
    direccion = Column(String, nullable=True)
    hora_inicio_base = Column(String, nullable=True)
    hora_fin_base = Column(String, nullable=True)
    patron_recurrencia = Column(Text, nullable=True)
    total_fechas = Column(Integer, nullable=False, default=0)
    estado = Column(String, nullable=False, default="pendiente", server_default="pendiente")
    observaciones = Column(Text, nullable=True)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    gestor_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    solicitudes = relationship(
        "Solicitud",
        primaryjoin="LoteSolicitud.id == Solicitud.lote_id",
        foreign_keys="Solicitud.lote_id",
        lazy="selectin",
        order_by="Solicitud.fecha_evento",
    )
