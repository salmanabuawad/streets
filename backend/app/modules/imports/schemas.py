from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


# ── Output schemas ───────────────────────────────────────────────────────────


class ImportJobOut(BaseModel):
    id: int
    municipality_id: int
    source_type: str
    file_name: str
    file_type: str
    status: str
    mode: str
    total_rows: int
    parsed_rows: int
    valid_rows: int
    warning_rows: int
    error_rows: int
    created_by: int | None = None
    created_at: datetime
    completed_at: datetime | None = None
    metadata_: dict[str, Any] | None = Field(None, alias="metadata_")

    model_config = {"from_attributes": True, "populate_by_name": True}


class ImportJobRowOut(BaseModel):
    id: int
    import_job_id: int
    row_number: int
    raw_data: dict[str, Any] | None = None
    mapped_data: dict[str, Any] | None = None
    normalized_data: dict[str, Any] | None = None
    validation_status: str
    validation_errors: list[dict[str, Any]] | None = None
    validation_warnings: list[dict[str, Any]] | None = None
    conflict_status: str | None = None
    conflict_details: dict[str, Any] | None = None
    gov_match_status: str | None = None
    gov_match_details: dict[str, Any] | None = None
    existing_match_status: str | None = None
    existing_match_details: dict[str, Any] | None = None
    commit_status: str
    target_entity_type: str | None = None
    target_entity_id: int | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


# ── Input schemas ────────────────────────────────────────────────────────────


class ImportJobCreate(BaseModel):
    municipality_id: int
    source_type: str = Field(..., min_length=1, max_length=50)
    mode: str = Field("insert", pattern=r"^(insert|upsert|replace)$")


class ColumnMappingItem(BaseModel):
    source_column: str
    target_field: str
    transform_rule: str | None = None


class ColumnMappingIn(BaseModel):
    mappings: list[ColumnMappingItem] = Field(..., min_length=1)


class ConflictResolutionIn(BaseModel):
    row_id: int
    resolution_type: str = Field(..., pattern=r"^(keep_existing|use_import|merge|skip)$")
    resolution_payload: dict[str, Any] | None = None


# ── Summary schema ───────────────────────────────────────────────────────────


class ImportJobSummary(BaseModel):
    id: int
    status: str
    total_rows: int
    parsed_rows: int
    valid_rows: int
    warning_rows: int
    error_rows: int

    model_config = {"from_attributes": True}
