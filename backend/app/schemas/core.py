from datetime import datetime
from pydantic import BaseModel

class MunicipalityOut(BaseModel):
    id: int
    code: str | None = None
    name_he: str
    name_ar: str | None = None
    name_en: str | None = None
    region: str | None = None
    is_active: bool
    created_at: datetime
    model_config = {"from_attributes": True}

class StreetOut(BaseModel):
    id: int
    municipality_id: int
    municipality_name: str
    official_code: str | None = None
    name_he: str
    name_ar: str | None = None
    name_en: str | None = None
    status: str
    created_at: datetime

class PublicPlaceOut(BaseModel):
    id: int
    municipality_id: int
    municipality_name: str
    category: str
    name_he: str
    name_ar: str | None = None
    name_en: str | None = None
    status: str
    created_at: datetime

class ImportResult(BaseModel):
    imported: int
    skipped: int
    errors: list[str]

class DashboardStats(BaseModel):
    municipality_count: int
    street_count: int
    place_count: int
    pending_proposals: int
