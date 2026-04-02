from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class ExportRunIn(BaseModel):
    municipality_id: int
    export_type: str = Field(..., pattern=r"^(csv|xlsx|gov)$")
    filters: dict[str, Any] = Field(default_factory=dict)


class ExportJobOut(BaseModel):
    id: int
    municipality_id: int | None = None
    export_type: str
    status: str
    filters: dict[str, Any] | None = None
    total_records: int
    created_by: int | None = None
    created_at: datetime
    completed_at: datetime | None = None
    output_file_path: str | None = None

    model_config = {"from_attributes": True}


class ExportReadinessIssue(BaseModel):
    street_id: int | None = None
    issue_type: str
    message: str


class ExportReadinessResult(BaseModel):
    total: int
    ready: int
    not_ready: int
    issues: list[ExportReadinessIssue]
