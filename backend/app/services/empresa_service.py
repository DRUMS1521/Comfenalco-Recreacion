"""Serialización y reglas de empresas / sucursales."""
from __future__ import annotations

from typing import Optional

from sqlalchemy.orm import Session

from app.models.empresa import Empresa, EmpresaSucursal
from app.schemas.empresa import EmpresaResponse, SucursalResponse, nit_solo_digitos


def tiene_contacto_registrado(persona_contacto: Optional[str], celular: Optional[str]) -> bool:
    """True si hay persona de contacto y celular, sin exponer esos valores."""
    return bool((persona_contacto or "").strip() and (celular or "").strip())


def tiene_ubicacion_registrada(municipio: Optional[str], direccion: Optional[str]) -> bool:
    """True si hay municipio y dirección de sede, sin datos de contacto."""
    return bool((municipio or "").strip() and (direccion or "").strip())


def empresa_to_response(empresa: Empresa) -> EmpresaResponse:
    sucursales = [SucursalResponse.model_validate(s) for s in (empresa.sucursales or [])]
    data = EmpresaResponse.model_validate(empresa)
    data.sucursales = sucursales
    data.sucursales_count = len(sucursales)
    data.sucursales_activas_count = sum(1 for s in sucursales if s.activa)
    return data


def nit_duplicado(db: Session, nit: str, excluir_id: Optional[int] = None) -> bool:
    nit_nuevo = nit_solo_digitos(nit)
    query = db.query(Empresa)
    if excluir_id is not None:
        query = query.filter(Empresa.id != excluir_id)
    return any(nit_solo_digitos(emp.nit) == nit_nuevo for emp in query.all())


def _texto_sede(valor: Optional[str]) -> str:
    return (valor or "").strip()


def actualizar_sede_desde_solicitud(db: Session, data) -> None:
    """Actualiza ubicación y contacto de la sede usada al radicar.

    Solo corre si el solicitante lo pidió de forma explícita. No exige
    `puede_gestionar_empresas`: cualquier rol que pueda crear la solicitud
    puede persistir estos campos. Los textos vacíos no borran datos existentes;
    las coordenadas se escriben solo cuando llegan no nulas.
    """
    if not bool(getattr(data, "actualizar_datos_empresa", False)):
        return
    tipo = (getattr(data, "tipo_cliente", None) or "empresarial").strip().lower()
    if tipo != "empresarial":
        return
    empresa_id = getattr(data, "empresa_id", None)
    if not empresa_id:
        return

    empresa = db.query(Empresa).filter(Empresa.id == empresa_id).first()
    if not empresa:
        raise ValueError("La empresa seleccionada no existe")

    destino = empresa
    sucursal_id = getattr(data, "sucursal_id", None)
    if sucursal_id:
        sucursal = (
            db.query(EmpresaSucursal)
            .filter(
                EmpresaSucursal.id == sucursal_id,
                EmpresaSucursal.empresa_id == empresa_id,
            )
            .first()
        )
        if not sucursal:
            raise ValueError("La sucursal no pertenece a la empresa seleccionada")
        destino = sucursal

    municipio = _texto_sede(getattr(data, "ciudad", None))
    direccion = _texto_sede(getattr(data, "direccion", None))
    contacto = _texto_sede(getattr(data, "contacto", None))
    celular = _texto_sede(getattr(data, "telefono_email", None))
    if municipio:
        destino.municipio = municipio
    if direccion:
        destino.direccion = direccion
    if contacto:
        destino.persona_contacto = contacto
    if celular:
        destino.celular = celular

    latitud = getattr(data, "latitud", None)
    longitud = getattr(data, "longitud", None)
    if latitud is not None and latitud != "":
        destino.latitud = float(latitud)
    if longitud is not None and longitud != "":
        destino.longitud = float(longitud)
    db.flush()


def datos_orm_solicitud(data) -> dict:
    """Campos persistibles de la solicitud, sin flags de actualización de sede."""
    payload = data.model_dump()
    payload.pop("actualizar_datos_empresa", None)
    payload.pop("fechas", None)
    payload.pop("patron_recurrencia", None)
    return payload


def validar_sede_solicitud(
    db: Session,
    empresa_id: Optional[int],
    sucursal_id: Optional[int],
    exigir_activa: bool = True,
) -> None:
    """Valida FKs opcionales de una solicitud. Lanza ValueError con mensaje en español."""
    if sucursal_id and not empresa_id:
        raise ValueError("Indica la empresa de la sucursal seleccionada")
    if empresa_id:
        empresa = db.query(Empresa).filter(Empresa.id == empresa_id).first()
        if not empresa:
            raise ValueError("La empresa seleccionada no existe")
    if sucursal_id:
        sucursal = db.query(EmpresaSucursal).filter(EmpresaSucursal.id == sucursal_id).first()
        if not sucursal:
            raise ValueError("La sucursal seleccionada no existe")
        if empresa_id and sucursal.empresa_id != empresa_id:
            raise ValueError("La sucursal no pertenece a la empresa seleccionada")
        if exigir_activa and not sucursal.activa:
            raise ValueError("La sucursal seleccionada está inactiva")
