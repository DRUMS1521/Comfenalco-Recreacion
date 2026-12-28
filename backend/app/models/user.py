from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey
from sqlalchemy.sql import func
from app.core.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True, nullable=False)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    full_name = Column(String, nullable=True)
    empresa = Column(String, nullable=True)
    is_active = Column(Boolean, default=True)
    is_admin = Column(Boolean, default=False)
    is_recreador = Column(Boolean, default=False)
    is_promotor = Column(Boolean, default=False)
    # Rol dedicado a cotizaciones de proveedores (departamento de alimentos)
    is_cotizador = Column(Boolean, default=False)
    is_super_admin = Column(Boolean, default=False)
    # Roles comerciales: se distinguen de Recreación/Admin sin reutilizar is_admin.
    is_gestor = Column(Boolean, default=False)
    is_jefe_mercadeo = Column(Boolean, default=False)
    # Capacidad genérica de Solicitante de Área. El cargo distingue el área;
    # no se crea una columna por cada cargo nuevo.
    is_solicitante_area = Column(Boolean, default=False)
    # Promotor → Gestor Comercial que lo coordina. NULL en el resto de cargos.
    gestor_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    cargo = Column(String, nullable=True)
    # Se incrementa al cambiar contraseña o cerrar sesión: invalida JWT previos.
    token_version = Column(Integer, nullable=False, default=1, server_default="1")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
