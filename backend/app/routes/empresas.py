import unicodedata

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, selectinload
from typing import List, Optional
from app.core.database import get_db
from app.core.municipios_tolima import MUNICIPIOS_TOLIMA
from app.models.empresa import Empresa, EmpresaSucursal
from app.schemas.empresa import (
    EmpresaCatalogoItem,
    EmpresaSedesCatalogo,
    SedeCatalogoItem,
    EmpresaCreate,
    EmpresaResponse,
    EmpresaResumenResponse,
    EmpresaUpdate,
    MunicipiosTolimaResponse,
    PaginaActividadesEmpresa,
    SucursalCreate,
    SucursalEstado,
    SucursalResponse,
    SucursalUpdate,
)
from app.services.auth_service import get_current_user
from app.services.empresa_analitica_service import (
    PAGE_SIZE_DEFAULT,
    PAGE_SIZE_MAX,
    listar_actividades_empresa,
    resumen_empresa,
)
from app.services.empresa_service import (
    empresa_to_response,
    nit_duplicado,
    tiene_contacto_registrado,
    tiene_ubicacion_registrada,
)
from app.models.user import User
from app.core.roles import (
    es_recreador,
    puede_gestionar_empresas,
    puede_ver_catalogo_empresas,
    puede_ver_empresas_sensibles,
)

router = APIRouter(prefix="/empresas", tags=["empresas"])


def _nit_digitos(valor: str) -> str:
    return "".join(ch for ch in (valor or "") if ch.isdigit())


def _sin_tildes(valor: str) -> str:
    nfkd = unicodedata.normalize("NFD", valor or "")
    return "".join(ch for ch in nfkd if unicodedata.category(ch) != "Mn").lower()


def _empresa_coincide_busqueda(empresa: Empresa, termino: str) -> bool:
    q = _sin_tildes((termino or "").strip())
    if not q:
        return True
    if q in _sin_tildes(empresa.nombre or ""):
        return True
    nit = empresa.nit or ""
    if q in _sin_tildes(nit):
        return True
    digitos = _nit_digitos(termino)
    return bool(digitos and digitos in _nit_digitos(nit))


def _puede_gestionar(user: User) -> bool:
    return puede_gestionar_empresas(user)


def _exigir_no_recreador(user: User) -> None:
    if es_recreador(user):
        raise HTTPException(
            status_code=403,
            detail="No tienes permiso para consultar empresas",
        )


def _exigir_datos_sensibles(user: User) -> None:
    _exigir_no_recreador(user)
    if not puede_ver_empresas_sensibles(user):
        raise HTTPException(
            status_code=403,
            detail="No tienes permiso para consultar los datos de empresas",
        )


def _exigir_catalogo(user: User) -> None:
    _exigir_no_recreador(user)
    if not puede_ver_catalogo_empresas(user):
        raise HTTPException(
            status_code=403,
            detail="No tienes permiso para consultar el catálogo de empresas",
        )


def _exigir_gestion(user: User) -> None:
    _exigir_datos_sensibles(user)
    if not _puede_gestionar(user):
        raise HTTPException(
            status_code=403,
            detail="Solo Recreación, el Jefe de Mercadeo o el Gestor Comercial pueden registrar empresas",
        )


def require_no_recreador(current_user: User = Depends(get_current_user)) -> User:
    _exigir_no_recreador(current_user)
    return current_user


def require_catalogo_empresas(current_user: User = Depends(get_current_user)) -> User:
    _exigir_catalogo(current_user)
    return current_user


def require_empresas_sensibles(current_user: User = Depends(get_current_user)) -> User:
    _exigir_datos_sensibles(current_user)
    return current_user


def require_gestion_empresas(current_user: User = Depends(get_current_user)) -> User:
    _exigir_gestion(current_user)
    return current_user


def _filtrar_empresas(db: Session, q: Optional[str]):
    query = db.query(Empresa)
    termino = (q or "").strip()
    if not termino:
        return query.order_by(Empresa.nombre.asc())
    ids = [emp.id for emp in query.all() if _empresa_coincide_busqueda(emp, termino)]
    if not ids:
        return db.query(Empresa).filter(Empresa.id == -1).order_by(Empresa.nombre.asc())
    return db.query(Empresa).filter(Empresa.id.in_(ids)).order_by(Empresa.nombre.asc())


def _empresa_or_404(db: Session, empresa_id: int) -> Empresa:
    empresa = (
        db.query(Empresa)
        .options(selectinload(Empresa.sucursales))
        .filter(Empresa.id == empresa_id)
        .first()
    )
    if not empresa:
        raise HTTPException(status_code=404, detail="Empresa no encontrada")
    return empresa


def _sucursal_or_404(db: Session, empresa_id: int, sucursal_id: int) -> EmpresaSucursal:
    sucursal = (
        db.query(EmpresaSucursal)
        .filter(EmpresaSucursal.id == sucursal_id, EmpresaSucursal.empresa_id == empresa_id)
        .first()
    )
    if not sucursal:
        raise HTTPException(status_code=404, detail="Sucursal no encontrada")
    return sucursal


@router.get("/municipios", response_model=MunicipiosTolimaResponse)
def listar_municipios_tolima(current_user: User = Depends(require_no_recreador)):
    return {"municipios": list(MUNICIPIOS_TOLIMA), "total": len(MUNICIPIOS_TOLIMA)}


@router.get("/catalogo", response_model=List[EmpresaCatalogoItem])
def catalogo_empresas(
    q: Optional[str] = Query(None, description="Filtra por NIT o nombre parcial"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_catalogo_empresas),
):
    """Catálogo para selectores: ubicación de sede y flags, sin PII de contacto."""
    return [
        EmpresaCatalogoItem(
            id=emp.id,
            nombre=emp.nombre,
            nit=emp.nit,
            tiene_contacto=tiene_contacto_registrado(emp.persona_contacto, emp.celular),
            municipio=emp.municipio,
            direccion=emp.direccion,
            latitud=emp.latitud,
            longitud=emp.longitud,
            tiene_ubicacion=tiene_ubicacion_registrada(emp.municipio, emp.direccion),
        )
        for emp in _filtrar_empresas(db, q).all()
    ]


@router.get("/catalogo/{empresa_id}/sedes", response_model=EmpresaSedesCatalogo)
def catalogo_sedes_empresa(
    empresa_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_catalogo_empresas),
):
    """Sedes para el formulario: ubicación de sede y flags, sin PII de contacto."""
    empresa = _empresa_or_404(db, empresa_id)
    sedes = []
    for indice, suc in enumerate(empresa.sucursales or [], start=1):
        estado = "Sucursal" if suc.activa else "Sucursal inactiva"
        sedes.append(SedeCatalogoItem(
            id=suc.id,
            activa=bool(suc.activa),
            etiqueta=f"{estado} {indice}",
            tiene_contacto=tiene_contacto_registrado(suc.persona_contacto, suc.celular),
            municipio=suc.municipio,
            direccion=suc.direccion,
            latitud=suc.latitud,
            longitud=suc.longitud,
            tiene_ubicacion=tiene_ubicacion_registrada(suc.municipio, suc.direccion),
        ))
    return EmpresaSedesCatalogo(
        id=empresa.id,
        nombre=empresa.nombre,
        nit=empresa.nit,
        tiene_contacto=tiene_contacto_registrado(empresa.persona_contacto, empresa.celular),
        municipio=empresa.municipio,
        direccion=empresa.direccion,
        latitud=empresa.latitud,
        longitud=empresa.longitud,
        tiene_ubicacion=tiene_ubicacion_registrada(empresa.municipio, empresa.direccion),
        sucursales=sedes,
    )


@router.get("/", response_model=List[EmpresaResponse])
def listar_empresas(
    q: Optional[str] = Query(None, description="Filtra por NIT o nombre parcial"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_empresas_sensibles),
):
    query = _filtrar_empresas(db, q).options(selectinload(Empresa.sucursales))
    return [empresa_to_response(emp) for emp in query.all()]


@router.get("/{empresa_id}/resumen", response_model=EmpresaResumenResponse)
@router.get("/{empresa_id}/analitica", response_model=EmpresaResumenResponse)
def resumen_empresa_360(
    empresa_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_empresas_sensibles),
):
    """KPIs y rankings de la empresa, agregados en SQL."""
    return resumen_empresa(db, _empresa_or_404(db, empresa_id))


@router.get("/{empresa_id}/actividades", response_model=PaginaActividadesEmpresa)
def actividades_empresa_360(
    empresa_id: int,
    page: int = Query(1, ge=1),
    page_size: int = Query(PAGE_SIZE_DEFAULT, ge=1, le=PAGE_SIZE_MAX),
    estado: Optional[str] = None,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    promotor_id: Optional[int] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_empresas_sensibles),
):
    """Historial paginado de actividades de la empresa."""
    return listar_actividades_empresa(
        db,
        _empresa_or_404(db, empresa_id),
        page=page,
        page_size=page_size,
        estado=estado,
        fecha_desde=fecha_desde,
        fecha_hasta=fecha_hasta,
        promotor_id=promotor_id,
        search=search,
    )


@router.get("/{empresa_id}", response_model=EmpresaResponse)
def obtener_empresa(
    empresa_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_empresas_sensibles),
):
    return empresa_to_response(_empresa_or_404(db, empresa_id))


@router.post("/", response_model=EmpresaResponse, status_code=status.HTTP_201_CREATED)
def crear_empresa(
    data: EmpresaCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_gestion_empresas),
):
    if nit_duplicado(db, data.nit):
        raise HTTPException(status_code=400, detail="Ya existe una empresa con ese NIT")
    empresa = Empresa(
        nombre=data.nombre,
        nit=data.nit,
        direccion=data.direccion,
        municipio=data.municipio,
        persona_contacto=data.persona_contacto,
        celular=data.celular,
        observacion=data.observacion,
        latitud=data.latitud,
        longitud=data.longitud,
    )
    db.add(empresa)
    db.flush()
    for item in data.sucursales or []:
        db.add(EmpresaSucursal(
            empresa_id=empresa.id,
            direccion=item.direccion,
            municipio=item.municipio,
            persona_contacto=item.persona_contacto,
            celular=item.celular,
            latitud=item.latitud,
            longitud=item.longitud,
            activa=True,
        ))
    db.commit()
    db.refresh(empresa)
    return empresa_to_response(_empresa_or_404(db, empresa.id))


@router.put("/{empresa_id}", response_model=EmpresaResponse)
def actualizar_empresa(
    empresa_id: int,
    data: EmpresaUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_gestion_empresas),
):
    empresa = _empresa_or_404(db, empresa_id)
    if nit_duplicado(db, data.nit, excluir_id=empresa.id):
        raise HTTPException(status_code=400, detail="Ya existe una empresa con ese NIT")
    empresa.nombre = data.nombre
    empresa.nit = data.nit
    empresa.direccion = data.direccion
    empresa.municipio = data.municipio
    empresa.persona_contacto = data.persona_contacto
    empresa.celular = data.celular
    empresa.observacion = data.observacion
    empresa.latitud = data.latitud
    empresa.longitud = data.longitud
    db.commit()
    return empresa_to_response(_empresa_or_404(db, empresa.id))


@router.post("/{empresa_id}/sucursales", response_model=SucursalResponse, status_code=status.HTTP_201_CREATED)
def crear_sucursal(
    empresa_id: int,
    data: SucursalCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_gestion_empresas),
):
    _empresa_or_404(db, empresa_id)
    sucursal = EmpresaSucursal(
        empresa_id=empresa_id,
        direccion=data.direccion,
        municipio=data.municipio,
        persona_contacto=data.persona_contacto,
        celular=data.celular,
        latitud=data.latitud,
        longitud=data.longitud,
        activa=True,
    )
    db.add(sucursal)
    db.commit()
    db.refresh(sucursal)
    return sucursal


@router.put("/{empresa_id}/sucursales/{sucursal_id}", response_model=SucursalResponse)
def actualizar_sucursal(
    empresa_id: int,
    sucursal_id: int,
    data: SucursalUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_gestion_empresas),
):
    sucursal = _sucursal_or_404(db, empresa_id, sucursal_id)
    sucursal.direccion = data.direccion
    sucursal.municipio = data.municipio
    sucursal.persona_contacto = data.persona_contacto
    sucursal.celular = data.celular
    sucursal.latitud = data.latitud
    sucursal.longitud = data.longitud
    if data.activa is not None:
        sucursal.activa = data.activa
    db.commit()
    db.refresh(sucursal)
    return sucursal


@router.patch("/{empresa_id}/sucursales/{sucursal_id}/estado", response_model=SucursalResponse)
def cambiar_estado_sucursal(
    empresa_id: int,
    sucursal_id: int,
    data: SucursalEstado,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_gestion_empresas),
):
    sucursal = _sucursal_or_404(db, empresa_id, sucursal_id)
    sucursal.activa = data.activa
    db.commit()
    db.refresh(sucursal)
    return sucursal


@router.delete("/{empresa_id}", status_code=status.HTTP_204_NO_CONTENT)
def eliminar_empresa(
    empresa_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_no_recreador),
):
    # El Jefe de Mercadeo puede crear y editar, pero no eliminar.
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Solo el administrador puede eliminar empresas")
    empresa = db.query(Empresa).filter(Empresa.id == empresa_id).first()
    if not empresa:
        raise HTTPException(status_code=404, detail="Empresa no encontrada")
    db.delete(empresa)
    db.commit()
