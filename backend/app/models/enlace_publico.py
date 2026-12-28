from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String
from sqlalchemy.sql import func

from app.core.database import Base


class EnlacePublico(Base):
    """Enlace temporal para radicar solicitudes sin login.

    El token opaco se guarda hasheado. El valor en claro solo se devuelve al
    crearlo y en el listado autenticado, para poder copiarlo de nuevo.
    """

    __tablename__ = "enlaces_publicos"

    id = Column(Integer, primary_key=True, index=True)
    token = Column(String, nullable=False, unique=True, index=True)
    token_hash = Column(String, nullable=False, unique=True, index=True)
    etiqueta = Column(String, nullable=True)
    creado_por_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    solicitudes_count = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    activo = Column(Boolean, default=True, server_default="1")
