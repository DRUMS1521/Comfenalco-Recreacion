from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base


class Empresa(Base):
    __tablename__ = "empresas"

    id = Column(Integer, primary_key=True, index=True)
    nombre = Column(String, nullable=False)
    nit = Column(String, nullable=False, unique=True)
    # Datos de la sede principal. Nullable en BD para no romper registros
    # históricos; la UI los exige al crear o editar.
    direccion = Column(String, nullable=True)
    municipio = Column(String, nullable=True)
    persona_contacto = Column(String, nullable=True)
    celular = Column(String, nullable=True)
    observacion = Column(Text, nullable=True)
    latitud = Column(Float, nullable=True)
    longitud = Column(Float, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    sucursales = relationship(
        "EmpresaSucursal",
        back_populates="empresa",
        cascade="all, delete-orphan",
        lazy="selectin",
        order_by="EmpresaSucursal.id",
    )


class EmpresaSucursal(Base):
    __tablename__ = "empresa_sucursales"

    id = Column(Integer, primary_key=True, index=True)
    empresa_id = Column(
        Integer,
        ForeignKey("empresas.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    direccion = Column(String, nullable=False)
    municipio = Column(String, nullable=False)
    persona_contacto = Column(String, nullable=False)
    celular = Column(String, nullable=False)
    activa = Column(Boolean, nullable=False, default=True, server_default="1")
    latitud = Column(Float, nullable=True)
    longitud = Column(Float, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    empresa = relationship("Empresa", back_populates="sucursales")
