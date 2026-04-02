from __future__ import annotations

from pydantic import BaseModel, Field


# ── Suggest Names ────────────────────────────────────────────────────────────


class SuggestNamesIn(BaseModel):
    street_id: int | None = None
    context: str | None = None
    municipality_id: int
    language_codes: list[str] = Field(..., min_length=1)


class NameSuggestion(BaseModel):
    language_code: str
    suggested_name: str
    confidence: float
    source: str


class SuggestNamesOut(BaseModel):
    street_id: int | None = None
    suggestions: list[NameSuggestion]


# ── Suggest Duplicates ───────────────────────────────────────────────────────


class SuggestDuplicatesIn(BaseModel):
    municipality_id: int


class DuplicateStreetRef(BaseModel):
    street_id: int
    name_he: str
    name_ar: str | None = None
    name_en: str | None = None
    normalized: str


class DuplicateGroup(BaseModel):
    canonical: str
    similarity: float
    streets: list[DuplicateStreetRef]


class SuggestDuplicatesOut(BaseModel):
    municipality_id: int
    groups: list[DuplicateGroup]


# ── Suggest Categories ───────────────────────────────────────────────────────


class SuggestCategoriesIn(BaseModel):
    street_id: int


class CategorySuggestion(BaseModel):
    category_code: str
    category_label: str
    confidence: float
    matched_pattern: str


class SuggestCategoriesOut(BaseModel):
    street_id: int
    suggestions: list[CategorySuggestion]
