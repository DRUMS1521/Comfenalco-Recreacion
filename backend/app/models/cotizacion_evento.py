"""Módulo de Cotizaciones Eventos & Servicios + Turismo & Pasadías.

Tablas nuevas e independientes del catálogo de proveedores (`cotizaciones`).
`create_all` las crea sin alterar las tablas existentes.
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
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base


class CatalogoRubroEvento(Base):
    __tablename__ = "catalogo_rubros_eventos"

    id = Column(Integer, primary_key=True, index=True)
    codigo = Column(String, unique=True, nullable=False, index=True)
    nombre = Column(String, nullable=False)
    categoria = Column(String, nullable=False, index=True)
    linea = Column(String, nullable=False, default="ambas")  # eventos|turismo|ambas
    unidad = Column(String, nullable=False, default="UNIDAD")
    proveedor_sugerido = Column(String, nullable=True)
    valor_unitario = Column(Float, nullable=False, default=0)
    regimen_iva = Column(String, nullable=False, default="19")  # 19|5|exento|incluido
    politica_pct = Column(Float, nullable=False, default=10)
    activo = Column(Boolean, default=True, server_default=false())
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class ParametroLaboralEvento(Base):
    __tablename__ = "parametros_laborales_eventos"

    id = Column(Integer, primary_key=True, index=True)
    clave = Column(String, unique=True, nullable=False, index=True)
    nombre = Column(String, nullable=False)
    valor = Column(Float, nullable=False)
    unidad = Column(String, nullable=True)
    vigencia_anio = Column(Integer, nullable=False, default=2026)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class CotizacionEvento(Base):
    __tablename__ = "cotizaciones_eventos"

    id = Column(Integer, primary_key=True, index=True)
    radicado = Column(String, unique=True, nullable=False, index=True)
    consecutivo = Column(Integer, nullable=False, index=True)
    linea = Column(String, nullable=False, index=True)  # eventos|turismo
    estado = Column(String, nullable=False, default="por_cotizar", index=True)
    version = Column(Integer, nullable=False, default=1)

    empresa = Column(String, nullable=False, index=True)
    nit_empresa = Column(String, nullable=True)
    tipo_evento = Column(String, nullable=True)
    fecha_tentativa = Column(String, nullable=True)
    lugar = Column(String, nullable=True)
    ciudad = Column(String, nullable=True)
    pax = Column(Integer, nullable=False, default=1)
    requerimientos = Column(Text, nullable=True)
    solicitud_id = Column(Integer, ForeignKey("solicitudes.id"), nullable=True, index=True)

    politica_global = Column(Float, nullable=False, default=10)
    pax_a = Column(Integer, nullable=False, default=0)
    pax_b = Column(Integer, nullable=False, default=0)
    pax_c = Column(Integer, nullable=False, default=0)
    pax_d = Column(Integer, nullable=False, default=0)
    ingreso_a = Column(Float, nullable=False, default=0)
    ingreso_b = Column(Float, nullable=False, default=0)
    ingreso_c = Column(Float, nullable=False, default=0)
    ingreso_d = Column(Float, nullable=False, default=0)
    incluye = Column(Text, nullable=True)

    total_pagar = Column(Float, nullable=False, default=0)
    valor_pax = Column(Float, nullable=False, default=0)
    base_gravada = Column(Float, nullable=False, default=0)
    base_exenta = Column(Float, nullable=False, default=0)
    iva_total = Column(Float, nullable=False, default=0)
    politica_total = Column(Float, nullable=False, default=0)
    costos_totales = Column(Float, nullable=False, default=0)
    ventas_totales = Column(Float, nullable=False, default=0)
    subsidio = Column(Float, nullable=False, default=0)
    subsidio_pct = Column(Float, nullable=False, default=0)

    motivo_correccion = Column(Text, nullable=True)
    promotor_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    cotizador_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    aprobado_por_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    fecha_aprobacion = Column(DateTime(timezone=True), nullable=True)
    fecha_solicitud = Column(DateTime(timezone=True), server_default=func.now())
    fecha_cotizando = Column(DateTime(timezone=True), nullable=True)
    fecha_vobo = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    items = relationship(
        "CotizacionEventoItem",
        back_populates="cotizacion",
        cascade="all, delete-orphan",
        lazy="selectin",
        order_by="CotizacionEventoItem.orden",
    )
    historial = relationship(
        "CotizacionEventoHistorial",
        back_populates="cotizacion",
        cascade="all, delete-orphan",
        lazy="selectin",
        order_by="CotizacionEventoHistorial.id",
    )
    promotor = relationship("User", foreign_keys=[promotor_id], lazy="selectin")
    cotizador = relationship("User", foreign_keys=[cotizador_id], lazy="selectin")
    aprobado_por = relationship("User", foreign_keys=[aprobado_por_id], lazy="selectin")


class CotizacionEventoItem(Base):
    __tablename__ = "cotizacion_evento_items"

    id = Column(Integer, primary_key=True, index=True)
    cotizacion_id = Column(
        Integer, ForeignKey("cotizaciones_eventos.id", ondelete="CASCADE"), nullable=False, index=True
    )
    rubro_id = Column(Integer, ForeignKey("catalogo_rubros_eventos.id"), nullable=True)
    concepto = Column(String, nullable=False)
    proveedor = Column(String, nullable=True)
    cantidad = Column(Float, nullable=False, default=1)
    valor_unitario = Column(Float, nullable=False, default=0)
    politica_pct = Column(Float, nullable=False, default=10)
    regimen_iva = Column(String, nullable=False, default="19")
    subtotal = Column(Float, nullable=False, default=0)
    politica_valor = Column(Float, nullable=False, default=0)
    costo_antes_iva = Column(Float, nullable=False, default=0)
    iva_valor = Column(Float, nullable=False, default=0)
    total_neto = Column(Float, nullable=False, default=0)
    es_recreador = Column(Boolean, default=False, server_default=false())
    orden = Column(Integer, default=0)

    cotizacion = relationship("CotizacionEvento", back_populates="items")


class CotizacionEventoHistorial(Base):
    __tablename__ = "cotizacion_evento_historial"

    id = Column(Integer, primary_key=True, index=True)
    cotizacion_id = Column(
        Integer, ForeignKey("cotizaciones_eventos.id", ondelete="CASCADE"), nullable=False, index=True
    )
    actor_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    accion = Column(String, nullable=False)
    estado_anterior = Column(String, nullable=True)
    estado_nuevo = Column(String, nullable=True)
    motivo = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    cotizacion = relationship("CotizacionEvento", back_populates="historial")
    actor = relationship("User", foreign_keys=[actor_id], lazy="selectin")
