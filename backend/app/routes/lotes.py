from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.festivos_colombia import festivos_colombia, festivos_en_rango
from app.models.user import User
from app.schemas.lote import (
    CancelarLoteRequest,
    LoteResponse,
    MotivoLoteRequest,
    ProgramarFechaLoteRequest,
    ProgramarMesLoteRequest,
    RevisarLoteRequest,
)
from app.services.auth_service import get_current_user
from app.services.lote_service import (
    cancelar_lote,
    devolver_lote,
    listar_lotes,
    obtener_lote,
    disponibilidad_mes,
    disponibilidad_recreadores,
    programar_fecha_lote,
    programar_mes_lote,
    revisar_lote_gestor,
)
from app.services.solicitud_service import ConflictoHorarioError

router = APIRouter(tags=["lotes"])


def _http(exc: Exception):
    if isinstance(exc, PermissionError):
        raise HTTPException(status_code=403, detail=str(exc))
    if isinstance(exc, LookupError):
        raise HTTPException(status_code=404, detail=str(exc))
    if isinstance(exc, ConflictoHorarioError):
        raise HTTPException(status_code=409, detail=str(exc))
    if isinstance(exc, ValueError):
        raise HTTPException(status_code=400, detail=str(exc))
    raise exc


@router.get("/festivos-colombia")
def listar_festivos(
    anio: Optional[int] = Query(None),
    desde: Optional[str] = Query(None),
    hasta: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
):
    del current_user
    try:
        if desde and hasta:
            return festivos_en_rango(desde, hasta)
        year = anio or __import__("datetime").date.today().year
        return [{"fecha": fecha, "nombre": nombre} for fecha, nombre in festivos_colombia(year)]
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/lotes", response_model=List[LoteResponse])
def get_lotes(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return listar_lotes(db, current_user)


@router.get("/lotes/{lote_id}", response_model=LoteResponse)
def get_lote(
    lote_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return obtener_lote(db, lote_id, current_user)
    except (PermissionError, LookupError, ValueError) as e:
        _http(e)


@router.post("/lotes/{lote_id}/revisar-gestor", response_model=LoteResponse)
def post_revisar_gestor(
    lote_id: int,
    data: RevisarLoteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return revisar_lote_gestor(
            db,
            lote_id,
            current_user,
            data.accion,
            data.excluir_solicitud_ids,
            data.motivo,
        )
    except (PermissionError, LookupError, ValueError) as e:
        _http(e)


@router.get("/lotes/{lote_id}/disponibilidad")
def get_disponibilidad(
    lote_id: int,
    solicitud_id: int = Query(...),
    hora_inicio: Optional[str] = Query(None),
    hora_fin: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return disponibilidad_recreadores(
            db, lote_id, current_user, solicitud_id, hora_inicio, hora_fin
        )
    except (PermissionError, LookupError, ValueError) as e:
        _http(e)


@router.get("/lotes/{lote_id}/disponibilidad-mes")
def get_disponibilidad_mes(
    lote_id: int,
    mes: str = Query(...),
    recreador_ids: str = Query(""),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ids = []
    for token in (recreador_ids or "").split(","):
        token = token.strip()
        if not token:
            continue
        if not token.isdigit():
            raise HTTPException(status_code=400, detail=f"Id de recreador inválido: {token}")
        ids.append(int(token))
    try:
        return disponibilidad_mes(db, lote_id, current_user, mes, ids)
    except (PermissionError, LookupError, ValueError) as e:
        _http(e)


@router.post("/lotes/{lote_id}/programar-mes")
def post_programar_mes(
    lote_id: int,
    data: ProgramarMesLoteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return programar_mes_lote(
            db, lote_id, current_user, data.solicitud_ids, data.recreador_ids
        )
    except (PermissionError, LookupError, ValueError, ConflictoHorarioError) as e:
        _http(e)


@router.post("/lotes/{lote_id}/programar-fecha/{solicitud_id}")
def post_programar_fecha(
    lote_id: int,
    solicitud_id: int,
    data: ProgramarFechaLoteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return programar_fecha_lote(db, lote_id, solicitud_id, current_user, data)
    except (PermissionError, LookupError, ValueError, ConflictoHorarioError) as e:
        _http(e)


@router.post("/lotes/{lote_id}/devolver", response_model=LoteResponse)
def post_devolver_lote(
    lote_id: int,
    data: MotivoLoteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return devolver_lote(db, lote_id, current_user, data.motivo)
    except (PermissionError, LookupError, ValueError) as e:
        _http(e)


@router.post("/lotes/{lote_id}/cancelar", response_model=LoteResponse)
def post_cancelar_lote(
    lote_id: int,
    data: Optional[CancelarLoteRequest] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        motivo = data.motivo if data else None
        return cancelar_lote(db, lote_id, current_user, motivo)
    except (PermissionError, LookupError, ValueError) as e:
        _http(e)
