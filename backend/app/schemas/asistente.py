from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ContextoConversacion(BaseModel):
    """Memoria acotada del turno anterior. Claves extra se ignoran."""

    model_config = ConfigDict(extra="ignore")

    tema: Optional[str] = Field(None, max_length=40)
    recreador_id: Optional[int] = Field(None, ge=1)
    recreador_nombre: Optional[str] = Field(None, max_length=120)
    empresa: Optional[str] = Field(None, max_length=160)
    fecha: Optional[str] = Field(None, max_length=32)
    fecha_inicio: Optional[str] = Field(None, max_length=32)
    fecha_fin: Optional[str] = Field(None, max_length=32)
    fecha_etiqueta: Optional[str] = Field(None, max_length=80)
    estado: Optional[str] = Field(None, max_length=40)
    ciudad: Optional[str] = Field(None, max_length=80)
    concepto: Optional[str] = Field(None, max_length=80)
    solicitud_id: Optional[int] = Field(None, ge=1)

    @field_validator("fecha", "fecha_inicio", "fecha_fin", mode="before")
    @classmethod
    def _fecha_iso(cls, valor):
        if valor is None or valor == "":
            return None
        texto = str(valor).strip()[:10]
        if len(texto) != 10 or texto[4] != "-" or texto[7] != "-":
            return None
        try:
            from datetime import date
            date.fromisoformat(texto)
        except ValueError:
            return None
        return texto


class ConsultaAsistenteRequest(BaseModel):
    pregunta: str = Field(..., min_length=1, max_length=300)
    # Contexto del turno anterior (recreador, fecha, tema) para poder seguir la
    # conversación: "¿y mañana?", "¿y cuántas horas?"
    contexto: Optional[ContextoConversacion] = None


class BloqueAsistente(BaseModel):
    """Tarjeta de resultado (una actividad, una persona, una cotización)."""
    titulo: str
    subtitulo: Optional[str] = None
    meta: Optional[str] = None
    estado: Optional[str] = None
    horas: Optional[float] = None
    id: Optional[int] = None
    tipo: Optional[Literal["solicitud", "cotizacion", "persona", "grupo"]] = None


class ConteoAsistente(BaseModel):
    etiqueta: str
    valor: float


class AccionAsistente(BaseModel):
    tab: str
    etiqueta: str


class FiltroAsistente(BaseModel):
    campo: str
    valor: str


class RespuestaAsistente(BaseModel):
    respuesta: str
    tipo: str = "texto"                 # texto | actividades | personas | conteos | cotizaciones
    items: List[BloqueAsistente] = []
    conteos: List[ConteoAsistente] = []
    extra: Optional[str] = None
    sugerencias: List[str] = []
    contexto: Optional[str] = None      # p. ej. "hoy, jueves 17 de septiembre de 2026"
    acciones: List[AccionAsistente] = []
    filtros: List[FiltroAsistente] = []
    contexto_conversacion: Dict[str, Any] = {}
