from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session
from typing import List, Optional
from app.core.database import get_db
from app.models.empresa import Empresa
from app.schemas.empresa import EmpresaCreate, EmpresaResponse, nit_solo_digitos
from app.services.auth_service import get_current_user
from app.models.user import User
from app.core.roles import es_jefe_mercadeo

router = APIRouter(prefix="/empresas", tags=["empresas"])


def _nit_digitos(valor: str) -> str:
    return "".join(ch for ch in (valor or "") if ch.isdigit())


@router.get("/", response_model=List[EmpresaResponse])
def listar_empresas(
    q: Optional[str] = Query(None, description="Filtra por NIT o nombre parcial"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(Empresa)
    termino = (q or "").strip()
    if termino:
        like = f"%{termino}%"
        filtros = [Empresa.nombre.ilike(like), Empresa.nit.ilike(like)]
        digitos = _nit_digitos(termino)
        if digitos:
            nit_plano = func.replace(func.replace(func.replace(Empresa.nit, ".", ""), "-", ""), " ", "")
            filtros.append(nit_plano.contains(digitos))
        query = query.filter(or_(*filtros))
    return query.order_by(Empresa.nombre.asc()).all()


@router.post("/", response_model=EmpresaResponse, status_code=status.HTTP_201_CREATED)
def crear_empresa(
    data: EmpresaCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not (current_user.is_admin or es_jefe_mercadeo(current_user)):
        raise HTTPException(
            status_code=403,
            detail="Solo Recreación o el Jefe de Mercadeo pueden registrar empresas",
        )
    nit_nuevo = nit_solo_digitos(data.nit)
    existentes = db.query(Empresa).all()
    if any(nit_solo_digitos(emp.nit) == nit_nuevo for emp in existentes):
        raise HTTPException(status_code=400, detail="Ya existe una empresa con ese NIT")
    empresa = Empresa(nombre=data.nombre, nit=data.nit)
    db.add(empresa)
    db.commit()
    db.refresh(empresa)
    return empresa


@router.delete("/{empresa_id}", status_code=status.HTTP_204_NO_CONTENT)
def eliminar_empresa(
    empresa_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Ningún rol comercial edita ni elimina empresas.
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Solo el administrador puede eliminar empresas")
    empresa = db.query(Empresa).filter(Empresa.id == empresa_id).first()
    if not empresa:
        raise HTTPException(status_code=404, detail="Empresa no encontrada")
    db.delete(empresa)
    db.commit()
