from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, EmailStr, Field, validator

TIPOS_COMPRA = ("individual", "medio_bus", "bus_completo", "grupo_grande")


class TarifasDestino(BaseModel):
    A: float
    B: float
    C: float
    E: float
    seguro_nino: float = 3700


class DestinoTuristicoResponse(BaseModel):
    id: int
    slug: str
    nombre: str
    alias: List[str] = []
    tipo: str
    duracion: Optional[str] = None
    ciudad_salida: Optional[str] = None
    descripcion: Optional[str] = None
    itinerario: List[str] = []
    incluye: Optional[str] = None
    tarifas: TarifasDestino
    tarifas_provisionales: bool = True
    fuente_tarifas: str = "web_referencia"
    aviso_tarifas: Optional[str] = None
    publicado: bool = True
    imagen: Optional[str] = None


class TipoCompraResponse(BaseModel):
    id: str
    nombre: str
    descripcion: str
    capacidad_sugerida: int
    capacidad_bus: int = 40


class CotizacionTurismoCreate(BaseModel):
    destino_id: int
    tipo_compra: str
    capacidad_bus: int = 40
    total_personas: int
    pax_a: int = 0
    pax_b: int = 0
    pax_c: int = 0
    pax_e: int = 0
    ninos_menores_4: int = 0
    cliente: str
    observaciones: Optional[str] = None

    @validator("tipo_compra")
    def tipo_valido(cls, v):
        if v not in TIPOS_COMPRA:
            raise ValueError("Tipo de compra inválido")
        return v

    @validator("total_personas", "capacidad_bus")
    def positivos(cls, v):
        if v is None or int(v) <= 0:
            raise ValueError("Debe ser mayor a 0")
        return int(v)

    @validator("pax_a", "pax_b", "pax_c", "pax_e", "ninos_menores_4")
    def no_negativos(cls, v):
        if v is None or int(v) < 0:
            raise ValueError("No puede ser negativo")
        return int(v)

    @validator("cliente")
    def cliente_ok(cls, v):
        if not (v or "").strip():
            raise ValueError("Indica el nombre del cliente")
        return v.strip()


class EnviarCotizacionTurismoRequest(BaseModel):
    nombre_destinatario: str = Field(..., min_length=2)
    correo_destino: EmailStr


class LineaCategoria(BaseModel):
    categoria: str
    etiqueta: str
    tarifa: float
    cantidad: int
    subtotal: float


class CotizacionTurismoResponse(BaseModel):
    id: int
    numero: str
    destino_id: int
    destino_slug: Optional[str] = None
    destino_nombre: str
    destino_tipo: Optional[str] = None
    destino_descripcion: Optional[str] = None
    destino_itinerario: List[str] = []
    destino_incluye: Optional[str] = None
    destino_duracion: Optional[str] = None
    tipo_compra: str
    tipo_compra_nombre: Optional[str] = None
    capacidad_bus: int
    buses_ocupados: int = 1
    total_personas: int
    pax_a: int
    pax_b: int
    pax_c: int
    pax_e: int
    ninos_menores_4: int = 0
    tarifa_a: float
    tarifa_b: float
    tarifa_c: float
    tarifa_e: float
    tarifa_seguro_nino: float
    tarifas_provisionales: bool = True
    aviso_tarifas: Optional[str] = None
    lineas: List[LineaCategoria] = []
    subtotal_a: float = 0
    subtotal_b: float = 0
    subtotal_c: float = 0
    subtotal_e: float = 0
    subtotal_seguro: float = 0
    total: float = 0
    cliente: str
    nombre_destinatario: Optional[str] = None
    correo_destino: Optional[str] = None
    envios: List[dict] = []
    estado: str
    observaciones: Optional[str] = None
    creado_por_id: int
    creado_por_nombre: Optional[str] = None
    created_at: datetime
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class EnvioCotizacionTurismoResponse(BaseModel):
    ok: bool
    modo: str
    destinatario: str
    nombre_destinatario: str
    numero: str
    mailto: Optional[str] = None
    detalle: Optional[str] = None
