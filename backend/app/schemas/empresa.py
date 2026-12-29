from datetime import datetime
import re
from typing import List, Optional

from pydantic import BaseModel, validator

from app.core.municipios_tolima import municipio_oficial


_NIT_PERMITIDO = re.compile(r"^[\d.\-\s]+$")
_CELULAR_PERMITIDO = re.compile(r"^[\d\s+\-()]+$")


def nit_solo_digitos(valor: str) -> str:
    return "".join(ch for ch in (valor or "") if ch.isdigit())


def celular_solo_digitos(valor: str) -> str:
    return "".join(ch for ch in (valor or "") if ch.isdigit())


def validar_celular(valor: str, obligatorio: bool = True) -> Optional[str]:
    raw = str(valor or "").strip()
    if not raw:
        if obligatorio:
            raise ValueError("Indica el celular de contacto")
        return None
    if not _CELULAR_PERMITIDO.match(raw):
        raise ValueError("El celular solo puede tener números, espacios, +, guion o paréntesis")
    digitos = celular_solo_digitos(raw)
    if digitos.startswith("57") and len(digitos) == 12:
        digitos = digitos[2:]
    if len(digitos) != 10 or not digitos.startswith("3"):
        raise ValueError("El celular debe tener 10 dígitos y empezar por 3, por ejemplo 3001234567")
    return raw


def validar_municipio(valor: Optional[str], obligatorio: bool = True) -> Optional[str]:
    raw = str(valor or "").strip()
    if not raw:
        if obligatorio:
            raise ValueError("Selecciona un municipio del Tolima")
        return None
    oficial = municipio_oficial(raw)
    if not oficial:
        raise ValueError("El municipio debe ser uno de los 47 municipios oficiales del Tolima")
    return oficial


def validar_latitud(valor: Optional[float]) -> Optional[float]:
    if valor is None or valor == "":
        return None
    try:
        numero = float(valor)
    except (TypeError, ValueError) as exc:
        raise ValueError("La latitud debe ser un número") from exc
    if numero < -90 or numero > 90:
        raise ValueError("La latitud debe estar entre -90 y 90")
    return numero


def validar_longitud(valor: Optional[float]) -> Optional[float]:
    if valor is None or valor == "":
        return None
    try:
        numero = float(valor)
    except (TypeError, ValueError) as exc:
        raise ValueError("La longitud debe ser un número") from exc
    if numero < -180 or numero > 180:
        raise ValueError("La longitud debe estar entre -180 y 180")
    return numero


def _texto_opcional(valor: Optional[str]) -> Optional[str]:
    if valor is None:
        return None
    texto = str(valor).strip()
    return texto or None


class SucursalCampos(BaseModel):
    direccion: str
    municipio: str
    persona_contacto: str
    celular: str
    latitud: Optional[float] = None
    longitud: Optional[float] = None

    @validator("direccion")
    def direccion_obligatoria(cls, v):
        if not v or not str(v).strip():
            raise ValueError("Indica la dirección de la sucursal")
        return str(v).strip()

    @validator("latitud")
    def latitud_rango(cls, v):
        return validar_latitud(v)

    @validator("longitud")
    def longitud_rango(cls, v):
        return validar_longitud(v)

    @validator("municipio")
    def municipio_tolima(cls, v):
        return validar_municipio(v, obligatorio=True)

    @validator("persona_contacto")
    def contacto_obligatorio(cls, v):
        if not v or not str(v).strip():
            raise ValueError("Indica la persona de contacto de la sucursal")
        return str(v).strip()

    @validator("celular")
    def celular_valido(cls, v):
        return validar_celular(v, obligatorio=True)


class SucursalCreate(SucursalCampos):
    pass


class SucursalUpdate(SucursalCampos):
    activa: Optional[bool] = None


class SucursalEstado(BaseModel):
    activa: bool


class SucursalResponse(BaseModel):
    id: int
    empresa_id: int
    direccion: str
    municipio: str
    persona_contacto: str
    celular: str
    activa: bool = True
    latitud: Optional[float] = None
    longitud: Optional[float] = None
    created_at: datetime

    class Config:
        from_attributes = True


class EmpresaCreate(BaseModel):
    nombre: str
    nit: str
    direccion: Optional[str] = None
    municipio: Optional[str] = None
    persona_contacto: Optional[str] = None
    celular: Optional[str] = None
    observacion: Optional[str] = None
    latitud: Optional[float] = None
    longitud: Optional[float] = None
    sucursales: Optional[List[SucursalCreate]] = None

    @validator("nombre")
    def nombre_obligatorio(cls, v):
        if not v or not str(v).strip():
            raise ValueError("Indica el nombre de la empresa")
        return str(v).strip()

    @validator("nit")
    def nit_valido(cls, v):
        raw = str(v or "").strip()
        if not raw:
            raise ValueError("Indica el NIT de la empresa")
        if not _NIT_PERMITIDO.match(raw):
            raise ValueError("El NIT solo puede tener números, puntos y guion")
        digitos = nit_solo_digitos(raw)
        if len(digitos) < 6 or len(digitos) > 12:
            raise ValueError("El NIT debe tener entre 6 y 12 dígitos")
        return raw

    @validator("direccion", "persona_contacto", "observacion")
    def texto_limpio(cls, v):
        return _texto_opcional(v)

    @validator("municipio")
    def municipio_opcional(cls, v):
        return validar_municipio(v, obligatorio=False)

    @validator("celular")
    def celular_opcional(cls, v):
        if v is None or not str(v).strip():
            return None
        return validar_celular(v, obligatorio=True)

    @validator("latitud")
    def latitud_rango(cls, v):
        return validar_latitud(v)

    @validator("longitud")
    def longitud_rango(cls, v):
        return validar_longitud(v)


class EmpresaUpdate(BaseModel):
    nombre: str
    nit: str
    direccion: str
    municipio: str
    persona_contacto: str
    celular: str
    observacion: Optional[str] = None
    latitud: Optional[float] = None
    longitud: Optional[float] = None

    @validator("nombre")
    def nombre_obligatorio(cls, v):
        if not v or not str(v).strip():
            raise ValueError("Indica el nombre de la empresa")
        return str(v).strip()

    @validator("nit")
    def nit_valido(cls, v):
        raw = str(v or "").strip()
        if not raw:
            raise ValueError("Indica el NIT de la empresa")
        if not _NIT_PERMITIDO.match(raw):
            raise ValueError("El NIT solo puede tener números, puntos y guion")
        digitos = nit_solo_digitos(raw)
        if len(digitos) < 6 or len(digitos) > 12:
            raise ValueError("El NIT debe tener entre 6 y 12 dígitos")
        return raw

    @validator("latitud")
    def latitud_rango(cls, v):
        return validar_latitud(v)

    @validator("longitud")
    def longitud_rango(cls, v):
        return validar_longitud(v)

    @validator("direccion")
    def direccion_obligatoria(cls, v):
        if not v or not str(v).strip():
            raise ValueError("Indica la dirección de la empresa")
        return str(v).strip()

    @validator("municipio")
    def municipio_tolima(cls, v):
        return validar_municipio(v, obligatorio=True)

    @validator("persona_contacto")
    def contacto_obligatorio(cls, v):
        if not v or not str(v).strip():
            raise ValueError("Indica la persona de contacto")
        return str(v).strip()

    @validator("celular")
    def celular_valido(cls, v):
        return validar_celular(v, obligatorio=True)

    @validator("observacion")
    def observacion_limpia(cls, v):
        return _texto_opcional(v)


class EmpresaCatalogoItem(BaseModel):
    id: int
    nombre: str
    nit: Optional[str] = None
    tiene_contacto: bool = False
    municipio: Optional[str] = None
    direccion: Optional[str] = None
    latitud: Optional[float] = None
    longitud: Optional[float] = None
    tiene_ubicacion: bool = False


class SedeCatalogoItem(BaseModel):
    id: int
    activa: bool = True
    etiqueta: str
    tiene_contacto: bool = False
    municipio: Optional[str] = None
    direccion: Optional[str] = None
    latitud: Optional[float] = None
    longitud: Optional[float] = None
    tiene_ubicacion: bool = False


class EmpresaSedesCatalogo(BaseModel):
    id: int
    nombre: str
    nit: Optional[str] = None
    tiene_contacto: bool = False
    municipio: Optional[str] = None
    direccion: Optional[str] = None
    latitud: Optional[float] = None
    longitud: Optional[float] = None
    tiene_ubicacion: bool = False
    sucursales: List[SedeCatalogoItem] = []


class EmpresaResponse(BaseModel):
    id: int
    nombre: str
    nit: str
    direccion: Optional[str] = None
    municipio: Optional[str] = None
    persona_contacto: Optional[str] = None
    celular: Optional[str] = None
    observacion: Optional[str] = None
    latitud: Optional[float] = None
    longitud: Optional[float] = None
    created_at: datetime
    sucursales: List[SucursalResponse] = []
    sucursales_count: int = 0
    sucursales_activas_count: int = 0

    class Config:
        from_attributes = True


class MunicipiosTolimaResponse(BaseModel):
    municipios: List[str]
    total: int


class EmpresaKpis(BaseModel):
    total_actividades: int = 0
    finalizadas: int = 0
    programadas: int = 0
    pendientes: int = 0
    por_corregir: int = 0
    reprogramadas: int = 0
    ultima_actividad_fecha: Optional[str] = None
    total_sucursales: int = 0
    sucursales_activas: int = 0


class TopActividad(BaseModel):
    actividad: str
    cantidad: int
    porcentaje: float


class PromotorEmpresaStats(BaseModel):
    promotor_id: int
    promotor_nombre: str
    total: int
    finalizadas: int
    pendientes: int
    reprogramaciones: int
    ultima_solicitud: Optional[str] = None


class ConteoSucursal(BaseModel):
    sucursal_id: Optional[int] = None
    nombre: str
    total: int
    es_sede_principal: bool = False


class TendenciaMes(BaseModel):
    mes: str
    total: int
    finalizadas: int


class EmpresaResumenResponse(BaseModel):
    kpis: EmpresaKpis
    top_actividades: List[TopActividad] = []
    promotores: List[PromotorEmpresaStats] = []
    por_sucursal: List[ConteoSucursal] = []
    por_mes: List[TendenciaMes] = []
    sede_principal_actividades: int = 0


class ActividadEmpresaItem(BaseModel):
    id: int
    fecha: str
    hora_inicio: str
    hora_fin: str
    actividad: str
    estado: str
    sucursal_nombre: str
    municipio: Optional[str] = None
    ciudad: Optional[str] = None
    promotor_nombre: str
    promotor_id: Optional[int] = None
    recreadores: List[str] = []
    tiene_reprogramacion: bool = False


class PaginaActividadesEmpresa(BaseModel):
    items: List[ActividadEmpresaItem]
    total: int
    page: int
    page_size: int
    total_pages: int
