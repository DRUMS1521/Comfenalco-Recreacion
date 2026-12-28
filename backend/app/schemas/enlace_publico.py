from datetime import date, datetime
from typing import Optional
from zoneinfo import ZoneInfo

from pydantic import BaseModel, root_validator, validator

PRESETS_CADUCIDAD = {
    "2h": 2,
    "24h": 24,
    "48h": 48,
    "7d": 24 * 7,
}

BOGOTA = ZoneInfo("America/Bogota")


class EnlacePublicoCreate(BaseModel):
    preset: Optional[str] = None
    expira_en: Optional[str] = None
    etiqueta: Optional[str] = None

    @validator("preset", pre=True)
    def preset_limpio(cls, v):
        if v is None or str(v).strip() == "":
            return None
        valor = str(v).strip().lower()
        if valor not in PRESETS_CADUCIDAD:
            raise ValueError("Preset de caducidad inválido")
        return valor

    @validator("expira_en", pre=True)
    def expira_limpio(cls, v):
        if v is None or str(v).strip() == "":
            return None
        return str(v).strip()

    @validator("etiqueta", pre=True)
    def etiqueta_limpia(cls, v):
        if v is None:
            return None
        texto = str(v).strip()
        return texto[:120] if texto else None

    @root_validator(skip_on_failure=True)
    def caducidad_obligatoria(cls, values):
        if not values.get("preset") and not values.get("expira_en"):
            raise ValueError("Indica un preset o una fecha y hora de caducidad")
        return values


class SolicitudPublicaCreate(BaseModel):
    nombre: str
    area: str
    fecha_evento: str
    hora_inicio: str
    hora_fin: str
    ciudad: str
    direccion: str
    tipo_servicio: str
    contacto: str
    telefono_email: str
    observaciones: Optional[str] = None
    sitio_web: Optional[str] = None  # honeypot

    @validator(
        "nombre", "area", "fecha_evento", "hora_inicio", "hora_fin",
        "ciudad", "direccion", "tipo_servicio", "contacto", "telefono_email",
        pre=True,
    )
    def obligatorio(cls, v):
        if v is None or not str(v).strip():
            raise ValueError("Campo obligatorio")
        return str(v).strip()

    @validator("observaciones", "sitio_web", pre=True)
    def opcional(cls, v):
        if v is None:
            return None
        texto = str(v).strip()
        return texto or None

    @validator("fecha_evento")
    def fecha_valida(cls, v):
        try:
            fecha = date.fromisoformat(v)
        except ValueError as exc:
            raise ValueError("La fecha del evento no es válida") from exc
        hoy = datetime.now(BOGOTA).date()
        if fecha < hoy:
            raise ValueError("La fecha del evento no puede ser anterior a hoy")
        return v

    @validator("hora_inicio", "hora_fin")
    def hora_valida(cls, v):
        try:
            datetime.strptime(v, "%H:%M")
        except ValueError as exc:
            raise ValueError("La hora debe tener formato HH:MM") from exc
        return v

    @root_validator(skip_on_failure=True)
    def hora_fin_mayor(cls, values):
        inicio = values.get("hora_inicio")
        fin = values.get("hora_fin")
        if inicio and fin and fin <= inicio:
            raise ValueError("La hora de fin debe ser mayor a la de inicio")
        return values
