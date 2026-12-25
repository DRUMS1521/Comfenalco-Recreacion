"""Catálogo de planes turísticos y cotizaciones de planes publicados.

Tablas independientes de las cotizaciones de eventos (`cotizaciones_eventos`) y
del portafolio de proveedores (`cotizaciones`). Las tarifas del destino se
copian al emitir la cotización para que un cambio posterior del catálogo no
altere un documento ya generado.
"""
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    false,
    true,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base


class DestinoTuristico(Base):
    __tablename__ = "destinos_turisticos"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String, unique=True, nullable=False, index=True)
    nombre = Column(String, nullable=False, index=True)
    alias = Column(Text, nullable=True)  # JSON list
    tipo = Column(String, nullable=False, default="Pasadía")
    duracion = Column(String, nullable=True)
    ciudad_salida = Column(String, nullable=True)
    descripcion = Column(Text, nullable=True)
    itinerario = Column(Text, nullable=True)  # JSON list
    incluye = Column(Text, nullable=True)
    tarifa_a = Column(Float, nullable=False, default=0)
    tarifa_b = Column(Float, nullable=False, default=0)
    tarifa_c = Column(Float, nullable=False, default=0)
    tarifa_e = Column(Float, nullable=False, default=0)
    tarifa_seguro_nino = Column(Float, nullable=False, default=3700)
    tarifas_provisionales = Column(Boolean, default=True, server_default=true())
    fuente_tarifas = Column(String, nullable=False, default="web_referencia")
    publicado = Column(Boolean, default=True, server_default=true())
    activo = Column(Boolean, default=True, server_default=true())
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class CotizacionTurismo(Base):
    __tablename__ = "cotizaciones_turismo"

    id = Column(Integer, primary_key=True, index=True)
    numero = Column(String, unique=True, index=True)  # CTU-2026-0001
    destino_id = Column(Integer, ForeignKey("destinos_turisticos.id"), nullable=False, index=True)

    destino_nombre = Column(String, nullable=False)
    destino_tipo = Column(String, nullable=True)
    destino_descripcion = Column(Text, nullable=True)
    destino_itinerario = Column(Text, nullable=True)
    destino_incluye = Column(Text, nullable=True)
    destino_duracion = Column(String, nullable=True)

    tipo_compra = Column(String, nullable=False)  # individual|medio_bus|bus_completo|grupo_grande
    capacidad_bus = Column(Integer, nullable=False, default=40)
    total_personas = Column(Integer, nullable=False)
    pax_a = Column(Integer, nullable=False, default=0)
    pax_b = Column(Integer, nullable=False, default=0)
    pax_c = Column(Integer, nullable=False, default=0)
    pax_e = Column(Integer, nullable=False, default=0)
    ninos_menores_4 = Column(Integer, nullable=False, default=0)

    tarifa_a = Column(Float, nullable=False, default=0)
    tarifa_b = Column(Float, nullable=False, default=0)
    tarifa_c = Column(Float, nullable=False, default=0)
    tarifa_e = Column(Float, nullable=False, default=0)
    tarifa_seguro_nino = Column(Float, nullable=False, default=3700)
    tarifas_provisionales = Column(Boolean, default=True, server_default=true())

    subtotal_a = Column(Float, default=0)
    subtotal_b = Column(Float, default=0)
    subtotal_c = Column(Float, default=0)
    subtotal_e = Column(Float, default=0)
    subtotal_seguro = Column(Float, default=0)
    total = Column(Float, default=0)

    cliente = Column(String, nullable=False)
    nombre_destinatario = Column(String, nullable=True)
    correo_destino = Column(String, nullable=True)
    envios = Column(Text, nullable=True)  # JSON list of send records
    estado = Column(String, default="generada")
    observaciones = Column(Text, nullable=True)

    creado_por_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    destino = relationship("DestinoTuristico", lazy="selectin")
    creado_por = relationship("User", foreign_keys=[creado_por_id], lazy="selectin")
