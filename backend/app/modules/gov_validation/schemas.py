from datetime import datetime

from pydantic import BaseModel


class GovValidationSummary(BaseModel):
    total: int = 0
    exact_match: int = 0
    synonym_match: int = 0
    probable_match: int = 0
    ambiguous: int = 0
    no_match: int = 0
    invalid: int = 0

    model_config = {"from_attributes": True}


class GovValidationRowOut(BaseModel):
    row_id: int
    row_number: int
    gov_match_status: str | None = None
    gov_match_details: dict | None = None
    validation_status: str
    name_he: str | None = None
    name_ar: str | None = None
    name_en: str | None = None

    model_config = {"from_attributes": True}


class GovResolutionIn(BaseModel):
    resolution_type: str
    matched_gov_street_id: int | None = None
    notes: str | None = None


class ValidationIssueOut(BaseModel):
    id: int
    entity_type: str
    entity_id: int | None = None
    import_job_row_id: int | None = None
    issue_type: str
    severity: str
    details: dict | None = None
    status: str
    resolved_by: int | None = None
    resolved_at: datetime | None = None
    created_at: datetime

    model_config = {"from_attributes": True}
