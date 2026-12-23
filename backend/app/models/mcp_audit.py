from sqlalchemy import Column, DateTime, Integer, String, Text
from sqlalchemy.sql import func

from app.core.database import Base


class McpAuditLog(Base):
    """Bitácora de cada invocación de herramienta del servidor MCP Super Admin."""

    __tablename__ = "mcp_audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    tool_name = Column(String, nullable=False, index=True)
    arguments_json = Column(Text, nullable=True)
    status = Column(String, nullable=False, index=True)
    result_summary = Column(Text, nullable=True)
    actor_email = Column(String, nullable=True)
    client_ip = Column(String, nullable=True)
    token_id = Column(Integer, nullable=True, index=True)
    role = Column(String, nullable=True, index=True)
    user_id = Column(Integer, nullable=True, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)
