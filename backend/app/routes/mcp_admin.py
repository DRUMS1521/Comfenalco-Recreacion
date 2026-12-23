"""API REST de administración MCP. JWT obligatorio. Mutaciones solo Super Admin."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.user import User
from app.services.auth_service import get_current_user
from app.services import mcp_admin_service as svc

router = APIRouter(prefix="/mcp-admin", tags=["mcp-admin"])


class RolePatch(BaseModel):
    enabled: bool


class TokenCreate(BaseModel):
    name: str = Field(..., min_length=1)
    role: str
    user_id: Optional[int] = None
    expires_at: Optional[str] = None


def require_super_admin(current_user: User = Depends(get_current_user)) -> User:
    if not current_user.is_super_admin:
        raise HTTPException(status_code=403, detail="Solo el Super Admin puede gestionar MCPs")
    return current_user


@router.get("/overview")
def get_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_super_admin),
):
    return svc.overview(db)


@router.patch("/roles/{role}")
def patch_role(
    role: str,
    body: RolePatch,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_super_admin),
):
    return svc.actualizar_rol(db, role, body.enabled, current_user)


@router.post("/tokens")
def post_token(
    body: TokenCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_super_admin),
):
    return svc.crear_token(
        db,
        name=body.name,
        role=body.role,
        user_id=body.user_id,
        created_by=current_user,
        expires_at=body.expires_at,
    )


@router.post("/tokens/{token_id}/rotate")
def rotate_token(
    token_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_super_admin),
):
    return svc.rotar_token(db, token_id, current_user)


@router.delete("/tokens/{token_id}")
def delete_token(
    token_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_super_admin),
):
    return svc.revocar_token(db, token_id)


@router.post("/tokens/{token_id}/revoke")
def revoke_token(
    token_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_super_admin),
):
    return svc.revocar_token(db, token_id)


@router.get("/audit")
def get_audit(
    role: Optional[str] = None,
    tool_name: Optional[str] = None,
    status: Optional[str] = None,
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_super_admin),
):
    return svc.listar_auditoria(
        db, role=role, tool_name=tool_name, status=status, limit=limit
    )


@router.get("/my-guide")
def get_my_guide(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return svc.my_guide(db, current_user, request)
