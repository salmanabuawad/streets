from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.models import User

from . import service
from .schemas import BatchUpdateIn, QuickEditIn, StreetOut

router = APIRouter()


@router.patch("/streets/{street_id}", response_model=StreetOut)
def quick_edit_street(
    street_id: int,
    body: QuickEditIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    street = service.update_street_field(
        db,
        street_id=street_id,
        field_name=body.field_name,
        value=body.value,
        user_id=user.id,
    )
    db.commit()
    return street


@router.post("/streets/batch", response_model=list[StreetOut])
def batch_edit_streets(
    body: BatchUpdateIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    updates = [item.model_dump() for item in body.updates]
    streets = service.batch_update_streets(db, updates, user_id=user.id)
    return streets
