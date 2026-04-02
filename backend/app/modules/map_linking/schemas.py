from typing import Any

from pydantic import BaseModel, Field


class SegmentOut(BaseModel):
    id: int
    geometry: dict[str, Any]
    street_id: int | None = None
    properties: dict[str, Any] | None = None
    source: str | None = None

    model_config = {"from_attributes": True}


class SegmentCandidateOut(BaseModel):
    segment_id: int
    distance: float
    name_similarity: float
    confidence_score: float
    properties: dict[str, Any] | None = None


class AssignSegmentsIn(BaseModel):
    segment_ids: list[int] = Field(..., min_length=1)


class StreetLinkStatusOut(BaseModel):
    street_id: int
    link_status: str
    linked_segment_count: int
    segment_ids: list[int]


class GeoJSONUploadResult(BaseModel):
    imported: int
    errors: list[str]
