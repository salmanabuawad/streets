from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class QuickEditIn(BaseModel):
    field_name: str
    value: Any


class BatchUpdateItem(BaseModel):
    street_id: int
    field_name: str
    value: Any


class BatchUpdateIn(BaseModel):
    updates: list[BatchUpdateItem] = Field(..., min_length=1, max_length=500)


class StreetOut(BaseModel):
    id: int
    municipality_id: int
    street_code: str | None = None
    official_number: str | None = None
    name_he: str
    name_ar: str | None = None
    name_en: str | None = None
    status: str
    workflow_status: str
    source: str | None = None
    gov_validation_status: str
    map_link_status: str
    road_type: str | None = None
    notes: str | None = None
    created_at: datetime

    model_config = {"from_attributes": True}
