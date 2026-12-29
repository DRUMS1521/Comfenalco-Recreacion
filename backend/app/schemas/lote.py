from datetime import date, datetime
from typing import List, Optional
from zoneinfo import ZoneInfo

from pydantic import BaseModel, root_validator, validator

from app.schemas.solicitud import RecreadorInfo, SolicitudCampos, _hora_opcional


MAX_FECHAS_LOTE = 100
MIN_FECHAS_LOTE = 2


class FechaLoteIn(BaseModel):
    fecha: str
    hora_inicio: Optional[str] = None
    hora_fin: Optional[str] = None

    @validator("fecha")
    def fecha_valida(cls, v):
        texto = str(v or "").strip()
        try:
            date.fromisoformat(texto[:10])
        except ValueError as exc:
            raise ValueError("La fecha del evento no es válida") from exc
        return texto[:10]

    @validator("hora_inicio", "hora_fin")
    def hora_opcional(cls, v):
        return _hora_opcional(v)


class SolicitudMasivaCreate(SolicitudCampos):
    fecha_evento: Optional[str] = None
    fechas: List[FechaLoteIn]
    patron_recurrencia: Optional[str] = None
    actualizar_datos_empresa: bool = False

    @root_validator(pre=True)
    def fecha_desde_lista(cls, values):
        if not isinstance(values, dict):
            return values
        if values.get("fecha_evento"):
            return values
        fechas = values.get("fechas") or []
        if not fechas:
            return values
        primera = fechas[0]
        if isinstance(primera, dict):
            fecha = primera.get("fecha")
        else:
            fecha = getattr(primera, "fecha", None)
        if fecha:
            values["fecha_evento"] = str(fecha)[:10]
        return values

    @validator("fechas")
    def fechas_validas(cls, v):
        if not v or len(v) < MIN_FECHAS_LOTE:
            raise ValueError("Una solicitud masiva requiere al menos 2 fechas")
        if len(v) > MAX_FECHAS_LOTE:
            raise ValueError("Una solicitud masiva admite máximo 100 fechas")
        vistas = set()
        hoy = datetime.now(ZoneInfo("America/Bogota")).date()
        for item in v:
            if item.fecha in vistas:
                raise ValueError("Hay fechas duplicadas en el lote")
            vistas.add(item.fecha)
            if date.fromisoformat(item.fecha) < hoy:
                raise ValueError("La fecha del evento no puede ser anterior a hoy")
        return v

    @root_validator(skip_on_failure=True)
    def completar_fecha_base(cls, values):
        fechas = values.get("fechas") or []
        if fechas and not values.get("fecha_evento"):
            values["fecha_evento"] = sorted(item.fecha for item in fechas)[0]
        hora_inicio = values.get("hora_inicio")
        hora_fin = values.get("hora_fin")
        for item in fechas:
            inicio = item.hora_inicio or hora_inicio
            fin = item.hora_fin or hora_fin
            if inicio and fin and fin <= inicio:
                raise ValueError("La hora de fin debe ser mayor a la de inicio")
        return values


class RevisarLoteRequest(BaseModel):
    accion: str
    excluir_solicitud_ids: Optional[List[int]] = None
    motivo: Optional[str] = None

    @validator("accion")
    def accion_valida(cls, v):
        valor = str(v or "").strip().lower()
        if valor not in {"aprobar", "devolver", "rechazar"}:
            raise ValueError("La acción debe ser aprobar o devolver")
        return "devolver" if valor == "rechazar" else valor


class MotivoLoteRequest(BaseModel):
    motivo: str

    @validator("motivo")
    def motivo_obligatorio(cls, v):
        if not v or not str(v).strip():
            raise ValueError("El motivo es obligatorio")
        return str(v).strip()


class CancelarLoteRequest(BaseModel):
    motivo: Optional[str] = None


class ProgramarMesLoteRequest(BaseModel):
    solicitud_ids: List[int]
    recreador_ids: List[int]

    @validator("solicitud_ids", "recreador_ids")
    def al_menos_uno(cls, v):
        if not v:
            raise ValueError("Debes indicar fechas y recreadores")
        return list(dict.fromkeys(v))


class ProgramarFechaLoteRequest(BaseModel):
    recreador_ids: List[int]
    hora_inicio: Optional[str] = None
    hora_fin: Optional[str] = None
    hora_inicio_recreador: Optional[str] = None
    hora_fin_recreador: Optional[str] = None
    observaciones: Optional[str] = None
    tipo_hora_extra: Optional[str] = None
    motivo_cambio_horario: Optional[str] = None

    @validator("recreador_ids")
    def al_menos_uno(cls, v):
        if not v:
            raise ValueError("Debes asignar al menos un recreador")
        return v

    @validator("hora_inicio", "hora_fin", "hora_inicio_recreador", "hora_fin_recreador")
    def hora_opcional_valida(cls, v):
        return _hora_opcional(v)


class FechaLoteOut(BaseModel):
    id: int
    fecha: str
    hora_inicio: str
    hora_fin: str
    estado: str
    recreadores_asignados: List[RecreadorInfo] = []


class LoteResponse(BaseModel):
    id: int
    codigo: str
    empresa_id: Optional[int] = None
    sucursal_id: Optional[int] = None
    empresa_manual: Optional[str] = None
    empresa: Optional[str] = None
    tipo_cliente: str = "empresarial"
    tipo_servicio: str
    actividad: Optional[str] = None
    municipio: Optional[str] = None
    direccion: Optional[str] = None
    hora_inicio_base: Optional[str] = None
    hora_fin_base: Optional[str] = None
    patron_recurrencia: Optional[str] = None
    total_fechas: int = 0
    estado: str
    observaciones: Optional[str] = None
    created_by: int
    gestor_id: Optional[int] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    programadas: int = 0
    pendientes: int = 0
    pendientes_gestor: int = 0
    rechazadas: int = 0
    canceladas: int = 0
    finalizadas: int = 0
    contacto: Optional[str] = None
    telefono_email: Optional[str] = None
    fechas: List[FechaLoteOut] = []
    primera_fecha: Optional[str] = None
    ultima_fecha: Optional[str] = None
