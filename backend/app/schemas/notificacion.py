from typing import List, Optional

from pydantic import BaseModel


class NotificacionItem(BaseModel):
    id: int
    user_id: int
    tipo: str
    titulo: str
    mensaje: str
    solicitud_id: Optional[int] = None
    url_destino: Optional[str] = None
    leida: bool
    created_at: str


class NotificacionesResponse(BaseModel):
    items: List[NotificacionItem]
    unread_count: int
    latest_id: Optional[int] = None
