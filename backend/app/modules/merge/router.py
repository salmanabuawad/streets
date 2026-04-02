"""Merge router: preview and execute street merges."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.models import User
from app.modules.merge import service

router = APIRouter()


# ── Schemas ───────────────────────────────────────────────────────────────────


class MergePreviewRequest(BaseModel):
    street_ids: list[int] = Field(..., min_length=2)


class MergePreviewStreet(BaseModel):
    id: int
    name_he: str | None = None
    name_ar: str | None = None
    name_en: str | None = None
    status: str | None = None
    municipality_id: int


class MergePreviewName(BaseModel):
    id: int
    street_id: int
    language_code: str
    name: str
    is_primary: bool
    source: str | None = None


class MergePreviewResponse(BaseModel):
    primary: MergePreviewStreet
    all_names: list[MergePreviewName]
    all_segments: list[int]
    conflicts: list[str]


class MergeExecuteRequest(BaseModel):
    primary_street_id: int
    secondary_street_ids: list[int] = Field(..., min_length=1)


class MergedStreetOut(BaseModel):
    id: int
    municipality_id: int
    name_he: str | None = None
    name_ar: str | None = None
    name_en: str | None = None
    status: str | None = None
    workflow_status: str | None = None
    source: str | None = None

    model_config = {"from_attributes": True}


# ── Routes ────────────────────────────────────────────────────────────────────


@router.post("/preview", response_model=MergePreviewResponse)
def merge_preview(
    body: MergePreviewRequest,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Preview the result of merging the specified streets."""
    try:
        preview = service.get_merge_preview(db, body.street_ids)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )
    return preview


@router.post("/execute", response_model=MergedStreetOut)
def merge_execute(
    body: MergeExecuteRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Execute a street merge: fold secondary streets into the primary."""
    try:
        street = service.merge_streets(
            db=db,
            primary_street_id=body.primary_street_id,
            secondary_street_ids=body.secondary_street_ids,
            user_id=user.id,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )
    return street
