from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field, validator

LINEAS = ("eventos", "turismo")
ESTADOS = ("por_cotizar", "cotizando", "en_vobo", "por_corregir", "aprobada")
REGIMENES = ("19", "5", "exento", "incluido")


class SolicitudCotizacionCreate(BaseModel):
    empresa: str
    nit_empresa: Optional[str] = None
    linea: str
    tipo_evento: Optional[str] = None
    fecha_tentativa: Optional[str] = None
    lugar: Optional[str] = None
    ciudad: Optional[str] = None
    pax: int = 1
    requerimientos: Optional[str] = None
    solicitud_id: Optional[int] = None

    @validator("linea")
    def linea_valida(cls, v):
        valor = (v or "").strip().lower()
        if valor in ("eventos & servicios", "eventos_servicios", "evento"):
            valor = "eventos"
        if valor in ("turismo & pasadías", "turismo & pasadias", "pasadia", "pasadía"):
            valor = "turismo"
        if valor not in LINEAS:
            raise ValueError("Línea inválida. Use eventos o turismo")
        return valor

    @validator("empresa")
    def empresa_requerida(cls, v):
        if not (v or "").strip():
            raise ValueError("La empresa es obligatoria")
        return v.strip()

    @validator("pax")
    def pax_positivo(cls, v):
        if v is None or int(v) <= 0:
            raise ValueError("PAX debe ser mayor a 0")
        return int(v)


class ItemPygIn(BaseModel):
    rubro_id: Optional[int] = None
    concepto: str
    proveedor: Optional[str] = None
    cantidad: float = 1
    valor_unitario: float = 0
    politica_pct: Optional[float] = None
    regimen_iva: str = "19"
    es_recreador: bool = False

    @validator("concepto")
    def concepto_requerido(cls, v):
        if not (v or "").strip():
            raise ValueError("El concepto es obligatorio")
        return v.strip()

    @validator("cantidad")
    def cantidad_positiva(cls, v):
        if v is None or float(v) <= 0:
            raise ValueError("La cantidad debe ser mayor a 0")
        return float(v)

    @validator("valor_unitario")
    def unitario_no_negativo(cls, v):
        if v is None or float(v) < 0:
            raise ValueError("El valor unitario no puede ser negativo")
        return float(v)

    @validator("regimen_iva")
    def regimen_valido(cls, v):
        valor = (v or "19").strip().lower()
        alias = {
            "iva 19%": "19", "iva19": "19", "19%": "19",
            "iva 5%": "5", "5%": "5",
            "exento": "exento", "exento 0%": "exento", "0": "exento", "0%": "exento",
            "incluido": "incluido", "iva incluido": "incluido", "iva incl.": "incluido",
            "iva incluido /1.19": "incluido",
        }
        valor = alias.get(valor, valor)
        if valor not in REGIMENES:
            raise ValueError("Régimen IVA inválido")
        return valor


class GuardarPygRequest(BaseModel):
    items: List[ItemPygIn] = []
    politica_global: Optional[float] = 10
    pax: Optional[int] = None
    pax_a: Optional[int] = None
    pax_b: Optional[int] = None
    pax_c: Optional[int] = None
    pax_d: Optional[int] = None
    ingreso_a: Optional[float] = None
    ingreso_b: Optional[float] = None
    ingreso_c: Optional[float] = None
    ingreso_d: Optional[float] = None
    incluye: Optional[str] = None
    tipo_evento: Optional[str] = None
    fecha_tentativa: Optional[str] = None
    lugar: Optional[str] = None
    ciudad: Optional[str] = None


class CorreccionRequest(BaseModel):
    motivo: str

    @validator("motivo")
    def motivo_obligatorio(cls, v):
        if not (v or "").strip():
            raise ValueError("El motivo de corrección es obligatorio")
        return v.strip()


class RecreadoresCalcRequest(BaseModel):
    recreadores: int = 1
    jornadas: int = 1
    taxis_trayecto: int = 0
    taxis_ida_vuelta: int = 0
    desayunos: int = 0
    almuerzos: int = 0
    cenas: int = 0
    seguros: Optional[int] = None
    recargos_nocturnos: int = 0
    horas_extra_diurnas: float = 0
    horas_extra_nocturnas: float = 0


class ParametroUpdate(BaseModel):
    valor: float = Field(..., ge=0)


class CatalogoRubroOut(BaseModel):
    id: int
    codigo: str
    nombre: str
    categoria: str
    linea: str
    unidad: str
    proveedor_sugerido: Optional[str] = None
    valor_unitario: float
    regimen_iva: str
    politica_pct: float
    activo: bool = True

    class Config:
        from_attributes = True
