from datetime import datetime
import re

from pydantic import BaseModel, validator


_NIT_PERMITIDO = re.compile(r"^[\d.\-\s]+$")


def nit_solo_digitos(valor: str) -> str:
    return "".join(ch for ch in (valor or "") if ch.isdigit())


class EmpresaCreate(BaseModel):
    nombre: str
    nit: str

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


class EmpresaResponse(BaseModel):
    id: int
    nombre: str
    nit: str
    created_at: datetime

    class Config:
        from_attributes = True
