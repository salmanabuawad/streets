from datetime import datetime
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from geoalchemy2 import Geometry
from app.db.session import Base


# ── Auth ──────────────────────────────────────────────────────────────────────

class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    username: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(50), default="viewer")
    hashed_password: Mapped[str] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


# ── Core domain ───────────────────────────────────────────────────────────────

class Municipality(Base):
    __tablename__ = "municipalities"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str | None] = mapped_column(String(50), nullable=True)
    authority_code: Mapped[str | None] = mapped_column(String(50), nullable=True)
    name_he: Mapped[str] = mapped_column(String(255))
    name_ar: Mapped[str | None] = mapped_column(String(255), nullable=True)
    name_en: Mapped[str | None] = mapped_column(String(255), nullable=True)
    region: Mapped[str | None] = mapped_column(String(100), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    streets: Mapped[list["Street"]] = relationship(back_populates="municipality")
    places: Mapped[list["PublicPlace"]] = relationship(back_populates="municipality")


class Street(Base):
    __tablename__ = "streets"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    municipality_id: Mapped[int] = mapped_column(ForeignKey("municipalities.id"))
    street_code: Mapped[str | None] = mapped_column(String(100), nullable=True)
    official_number: Mapped[str | None] = mapped_column(String(100), nullable=True)
    # Keep flat name columns for backwards compat + quick queries
    name_he: Mapped[str] = mapped_column(String(255))
    name_ar: Mapped[str | None] = mapped_column(String(255), nullable=True)
    name_en: Mapped[str | None] = mapped_column(String(255), nullable=True)
    status: Mapped[str] = mapped_column(String(50), default="imported_draft")
    workflow_status: Mapped[str] = mapped_column(String(50), default="imported_draft")
    source: Mapped[str | None] = mapped_column(String(100), nullable=True)
    source_import_job_id: Mapped[int | None] = mapped_column(ForeignKey("import_jobs.id", use_alter=True), nullable=True)
    gov_validation_status: Mapped[str] = mapped_column(String(50), default="pending")
    map_link_status: Mapped[str] = mapped_column(String(50), default="unlinked")
    confidence_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    road_type: Mapped[str | None] = mapped_column(String(100), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    municipality: Mapped[Municipality] = relationship(back_populates="streets")
    names: Mapped[list["StreetName"]] = relationship(back_populates="street", cascade="all, delete-orphan")
    segment_links: Mapped[list["StreetSegmentLink"]] = relationship(back_populates="street")


class StreetName(Base):
    __tablename__ = "street_names"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    street_id: Mapped[int] = mapped_column(ForeignKey("streets.id", ondelete="CASCADE"))
    language_code: Mapped[str] = mapped_column(String(10))  # he, ar, en
    name: Mapped[str] = mapped_column(String(255))
    transliteration: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_primary: Mapped[bool] = mapped_column(Boolean, default=True)
    source: Mapped[str | None] = mapped_column(String(100), nullable=True)
    normalized_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    street: Mapped[Street] = relationship(back_populates="names")


class PublicPlace(Base):
    __tablename__ = "public_places"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    municipality_id: Mapped[int] = mapped_column(ForeignKey("municipalities.id"))
    category: Mapped[str] = mapped_column(String(50), default="garden")
    name_he: Mapped[str] = mapped_column(String(255))
    name_ar: Mapped[str | None] = mapped_column(String(255), nullable=True)
    name_en: Mapped[str | None] = mapped_column(String(255), nullable=True)
    status: Mapped[str] = mapped_column(String(50), default="draft")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    municipality: Mapped[Municipality] = relationship(back_populates="places")


# ── Map / geometry ────────────────────────────────────────────────────────────

class StreetSegment(Base):
    __tablename__ = "street_segments"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    municipality_id: Mapped[int | None] = mapped_column(ForeignKey("municipalities.id"), nullable=True)
    geometry = mapped_column(Geometry("LINESTRING", srid=4326), nullable=True)
    street_id: Mapped[int | None] = mapped_column(ForeignKey("streets.id"), nullable=True)
    properties = mapped_column(JSONB, nullable=True)
    source: Mapped[str | None] = mapped_column(String(100), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    links: Mapped[list["StreetSegmentLink"]] = relationship(back_populates="segment")


class StreetSegmentLink(Base):
    __tablename__ = "street_segment_links"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    street_id: Mapped[int] = mapped_column(ForeignKey("streets.id"))
    segment_id: Mapped[int] = mapped_column(ForeignKey("street_segments.id"))
    link_type: Mapped[str] = mapped_column(String(50), default="assigned")
    confidence_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    source: Mapped[str | None] = mapped_column(String(100), nullable=True)
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    street: Mapped[Street] = relationship(back_populates="segment_links")
    segment: Mapped[StreetSegment] = relationship(back_populates="links")


# ── Import pipeline ───────────────────────────────────────────────────────────

class ImportJob(Base):
    __tablename__ = "import_jobs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    municipality_id: Mapped[int] = mapped_column(ForeignKey("municipalities.id"))
    source_type: Mapped[str] = mapped_column(String(50))
    file_name: Mapped[str] = mapped_column(String(500))
    file_type: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(50), default="uploaded")
    mode: Mapped[str] = mapped_column(String(50), default="insert")
    total_rows: Mapped[int] = mapped_column(Integer, default=0)
    parsed_rows: Mapped[int] = mapped_column(Integer, default=0)
    valid_rows: Mapped[int] = mapped_column(Integer, default=0)
    warning_rows: Mapped[int] = mapped_column(Integer, default=0)
    error_rows: Mapped[int] = mapped_column(Integer, default=0)
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    metadata_ = mapped_column("metadata", JSONB, nullable=True)
    rows: Mapped[list["ImportJobRow"]] = relationship(back_populates="job", cascade="all, delete-orphan")


class ImportJobRow(Base):
    __tablename__ = "import_job_rows"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    import_job_id: Mapped[int] = mapped_column(ForeignKey("import_jobs.id", ondelete="CASCADE"))
    row_number: Mapped[int] = mapped_column(Integer)
    raw_data = mapped_column(JSONB, nullable=True)
    mapped_data = mapped_column(JSONB, nullable=True)
    normalized_data = mapped_column(JSONB, nullable=True)
    validation_status: Mapped[str] = mapped_column(String(50), default="pending")
    validation_errors = mapped_column(JSONB, nullable=True)
    validation_warnings = mapped_column(JSONB, nullable=True)
    conflict_status: Mapped[str | None] = mapped_column(String(50), nullable=True)
    conflict_details = mapped_column(JSONB, nullable=True)
    gov_match_status: Mapped[str | None] = mapped_column(String(50), nullable=True)
    gov_match_details = mapped_column(JSONB, nullable=True)
    existing_match_status: Mapped[str | None] = mapped_column(String(50), nullable=True)
    existing_match_details = mapped_column(JSONB, nullable=True)
    commit_status: Mapped[str] = mapped_column(String(50), default="pending")
    target_entity_type: Mapped[str | None] = mapped_column(String(50), nullable=True)
    target_entity_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    job: Mapped[ImportJob] = relationship(back_populates="rows")


class ImportColumnMapping(Base):
    __tablename__ = "import_column_mappings"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    source_type: Mapped[str] = mapped_column(String(50))
    municipality_id: Mapped[int | None] = mapped_column(ForeignKey("municipalities.id"), nullable=True)
    source_column: Mapped[str] = mapped_column(String(255))
    target_field: Mapped[str] = mapped_column(String(255))
    transform_rule: Mapped[str | None] = mapped_column(String(255), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    priority: Mapped[int] = mapped_column(Integer, default=0)


class ImportSourceProfile(Base):
    __tablename__ = "import_source_profiles"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(100), unique=True)
    name: Mapped[str] = mapped_column(String(255))
    entity_type: Mapped[str] = mapped_column(String(50), default="street")
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class ImportConflictResolution(Base):
    __tablename__ = "import_conflict_resolutions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    import_job_row_id: Mapped[int] = mapped_column(ForeignKey("import_job_rows.id", ondelete="CASCADE"))
    resolution_type: Mapped[str] = mapped_column(String(50))
    resolution_payload = mapped_column(JSONB, nullable=True)
    resolved_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    resolved_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


# ── Normalization reference ───────────────────────────────────────────────────

class RoadTypeMapping(Base):
    __tablename__ = "road_type_mappings"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    source_value: Mapped[str] = mapped_column(String(100))
    normalized_value: Mapped[str] = mapped_column(String(100))
    display_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)


# ── Government validation ─────────────────────────────────────────────────────

class GovOfficialStreet(Base):
    __tablename__ = "gov_official_streets"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    municipality_code: Mapped[str] = mapped_column(String(50), index=True)
    street_code: Mapped[str | None] = mapped_column(String(100), nullable=True)
    name_he: Mapped[str | None] = mapped_column(String(255), nullable=True)
    name_ar: Mapped[str | None] = mapped_column(String(255), nullable=True)
    name_en: Mapped[str | None] = mapped_column(String(255), nullable=True)
    source: Mapped[str | None] = mapped_column(String(100), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class GovStreetSynonym(Base):
    __tablename__ = "gov_street_synonyms"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    gov_street_id: Mapped[int] = mapped_column(ForeignKey("gov_official_streets.id", ondelete="CASCADE"))
    language_code: Mapped[str] = mapped_column(String(10))
    synonym: Mapped[str] = mapped_column(String(255))
    source: Mapped[str | None] = mapped_column(String(100), nullable=True)


class ValidationIssue(Base):
    __tablename__ = "validation_issues"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    entity_type: Mapped[str] = mapped_column(String(50))
    entity_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    import_job_row_id: Mapped[int | None] = mapped_column(ForeignKey("import_job_rows.id", ondelete="SET NULL"), nullable=True)
    issue_type: Mapped[str] = mapped_column(String(100))
    severity: Mapped[str] = mapped_column(String(20), default="warning")
    details = mapped_column(JSONB, nullable=True)
    status: Mapped[str] = mapped_column(String(50), default="open")
    resolved_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


# ── Export ────────────────────────────────────────────────────────────────────

class ExportJob(Base):
    __tablename__ = "export_jobs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    municipality_id: Mapped[int | None] = mapped_column(ForeignKey("municipalities.id"), nullable=True)
    export_type: Mapped[str] = mapped_column(String(50))
    status: Mapped[str] = mapped_column(String(50), default="pending")
    filters = mapped_column(JSONB, nullable=True)
    total_records: Mapped[int] = mapped_column(Integer, default=0)
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    output_file_path: Mapped[str | None] = mapped_column(String(500), nullable=True)


# ── Audit ─────────────────────────────────────────────────────────────────────

class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    entity_type: Mapped[str] = mapped_column(String(50))
    entity_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    action: Mapped[str] = mapped_column(String(100))
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    details = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
