from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class NamingCategoryCreate(BaseModel):
    code: str = Field(..., min_length=1, max_length=100)
    name_he: str = Field(..., min_length=1, max_length=255)
    name_ar: str | None = None
    name_en: str | None = None
    description: str | None = None
    parent_id: int | None = None
    sort_order: int = 0
    is_active: bool = True


class NamingCategoryUpdate(BaseModel):
    code: str | None = None
    name_he: str | None = None
    name_ar: str | None = None
    name_en: str | None = None
    description: str | None = None
    parent_id: int | None = None
    sort_order: int | None = None
    is_active: bool | None = None


class NamingCategoryOut(BaseModel):
    id: int
    code: str
    name_he: str
    name_ar: str | None = None
    name_en: str | None = None
    description: str | None = None
    parent_id: int | None = None
    sort_order: int
    is_active: bool
    children: list[NamingCategoryOut] = Field(default_factory=list)

    model_config = {"from_attributes": True}
