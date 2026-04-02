"""Split router: preview and execute street splits."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.models import User
from app.modules.split import service

router = APIRouter()


# ── Schemas ───────────────────────────────────────────────────────────────────


class SplitPreviewRequest(BaseModel):
    street_id: int
    segment_groups: list[list[int]] = Field(..., min_length=2)


class SplitGroupPreview(BaseModel):
    group_index: int
    segment_ids: list[int]
    is_original: bool
    current_names: list[dict[str, Any]]


class SplitOriginal(BaseModel):
    id: int
    name_he: str | None = None
    name_ar: str | None = None
    name_en: str | None = None
    status: str | None = None
    municipality_id: int


class SplitPreviewResponse(BaseModel):
    original: SplitOriginal
    groups: list[SplitGroupPreview]
    warnings: list[str]


class StreetNameInput(BaseModel):
    name_he: str | None = None
    name_ar: str | None = None
    name_en: str | None = None


class SplitExecuteRequest(BaseModel):
    street_id: int
    segment_groups: list[list[int]] = Field(..., min_length=2)
    names: list[StreetNameInput] = Field(default_factory=list)


class SplitStreetOut(BaseModel):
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


@router.post("/preview", response_model=SplitPreviewResponse)
def split_preview(
    body: SplitPreviewRequest,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Preview the result of splitting a street into segment groups."""
    try:
        preview = service.get_split_preview(
            db=db,
            street_id=body.street_id,
            segment_groups=body.segment_groups,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )
    return preview


@router.post("/execute", response_model=list[SplitStreetOut])
def split_execute(
    body: SplitExecuteRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Execute a street split: divide into multiple streets by segment groups."""
    # Convert pydantic models to dicts for the service layer
    names_dicts = [n.model_dump() for n in body.names] if body.names else []

    try:
        streets = service.split_street(
            db=db,
            street_id=body.street_id,
            segment_groups=body.segment_groups,
            names=names_dicts,
            user_id=user.id,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )
    return streets
