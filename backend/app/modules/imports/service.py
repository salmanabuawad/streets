"""Core business-logic layer for the street import pipeline.

Every public function receives a SQLAlchemy ``Session`` as its first argument
and is responsible for committing its own transaction boundary so that callers
(the router) stay thin.
"""

from __future__ import annotations

import os
from datetime import datetime
from typing import Any

from fastapi import HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.models.models import (
    ImportColumnMapping,
    ImportConflictResolution,
    ImportJob,
    ImportJobRow,
    RoadTypeMapping,
    Street,
    StreetName,
    ValidationIssue,
)

from .column_mapper import apply_column_mapping
from .normalizer import normalize_row
from .parsers import parse_csv, parse_xlsx

# Directory where uploaded files are persisted on disk.  Created lazily.
_UPLOAD_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "..", "uploads", "imports")


def _ensure_upload_dir() -> str:
    path = os.path.abspath(_UPLOAD_DIR)
    os.makedirs(path, exist_ok=True)
    return path


def _get_job_or_404(db: Session, job_id: int) -> ImportJob:
    job = db.query(ImportJob).filter(ImportJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Import job not found")
    return job


def _assert_status(job: ImportJob, *allowed: str) -> None:
    if job.status not in allowed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Job status is '{job.status}'; expected one of {allowed}",
        )


# ── Create + parse ───────────────────────────────────────────────────────────


async def create_import_job(
    db: Session,
    file: UploadFile,
    municipality_id: int,
    source_type: str,
    mode: str,
    user_id: int,
) -> ImportJob:
    """Create an :class:`ImportJob` record and persist the uploaded file."""
    filename = file.filename or "unknown"
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in ("csv", "xlsx"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type. Use .csv or .xlsx",
        )

    raw = await file.read()
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty",
        )

    # Persist file to disk
    upload_dir = _ensure_upload_dir()
    ts = datetime.utcnow().strftime("%Y%m%d%H%M%S")
    stored_name = f"{ts}_{municipality_id}_{filename}"
    stored_path = os.path.join(upload_dir, stored_name)
    with open(stored_path, "wb") as fh:
        fh.write(raw)

    job = ImportJob(
        municipality_id=municipality_id,
        source_type=source_type,
        file_name=filename,
        file_type=ext,
        status="uploaded",
        mode=mode,
        created_by=user_id,
        metadata_={"stored_path": stored_path},
    )
    db.add(job)
    db.flush()  # get the id

    # Eagerly parse to create row stubs
    _parse_into_rows(db, job, raw, ext)

    db.commit()
    db.refresh(job)
    return job


def _parse_into_rows(db: Session, job: ImportJob, raw: bytes, ext: str) -> None:
    if ext == "csv":
        rows = parse_csv(raw)
    elif ext == "xlsx":
        rows = parse_xlsx(raw)
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported extension: {ext}",
        )

    for idx, row_data in enumerate(rows, start=1):
        db.add(ImportJobRow(
            import_job_id=job.id,
            row_number=idx,
            raw_data=row_data,
        ))

    job.total_rows = len(rows)
    job.parsed_rows = len(rows)
    job.status = "parsed"


def parse_job(db: Session, job_id: int) -> ImportJob:
    """Re-parse an existing job from its stored file.

    Useful if the file was uploaded but parsing was deferred or needs to be
    re-run.
    """
    job = _get_job_or_404(db, job_id)
    _assert_status(job, "uploaded")

    stored_path = (job.metadata_ or {}).get("stored_path")
    if not stored_path or not os.path.isfile(stored_path):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Stored file not found on disk",
        )

    with open(stored_path, "rb") as fh:
        raw = fh.read()

    # Remove any existing rows from a previous failed parse
    db.query(ImportJobRow).filter(ImportJobRow.import_job_id == job.id).delete()

    _parse_into_rows(db, job, raw, job.file_type)
    db.commit()
    db.refresh(job)
    return job


# ── Column mapping ───────────────────────────────────────────────────────────


def map_columns(
    db: Session,
    job_id: int,
    mappings: list[dict[str, Any]],
) -> ImportJob:
    """Apply column mappings to all rows of the given job.

    *mappings* is a list of dicts with keys ``source_column``,
    ``target_field``, and optionally ``transform_rule``.
    """
    job = _get_job_or_404(db, job_id)
    _assert_status(job, "parsed", "mapped")

    # Persist the mappings in the DB for audit
    for m in mappings:
        db.merge(ImportColumnMapping(
            source_type=job.source_type,
            municipality_id=job.municipality_id,
            source_column=m["source_column"],
            target_field=m["target_field"],
            transform_rule=m.get("transform_rule"),
            active=True,
        ))
    db.flush()

    # Fetch canonical mapping objects for this source/municipality
    db_mappings = (
        db.query(ImportColumnMapping)
        .filter(
            ImportColumnMapping.source_type == job.source_type,
            ImportColumnMapping.active.is_(True),
            (
                (ImportColumnMapping.municipality_id == job.municipality_id)
                | (ImportColumnMapping.municipality_id.is_(None))
            ),
        )
        .order_by(ImportColumnMapping.priority.desc())
        .all()
    )

    rows = (
        db.query(ImportJobRow)
        .filter(ImportJobRow.import_job_id == job.id)
        .order_by(ImportJobRow.row_number)
        .all()
    )

    raw_dicts = [r.raw_data or {} for r in rows]
    mapped_dicts = apply_column_mapping(raw_dicts, db_mappings)

    for row, mapped in zip(rows, mapped_dicts):
        row.mapped_data = mapped

    job.status = "mapped"
    db.commit()
    db.refresh(job)
    return job


# ── Normalisation ────────────────────────────────────────────────────────────


def normalize_job(db: Session, job_id: int) -> ImportJob:
    job = _get_job_or_404(db, job_id)
    _assert_status(job, "mapped", "normalized")

    # Load road-type mappings
    rt_rows = db.query(RoadTypeMapping).filter(RoadTypeMapping.active.is_(True)).all()
    rt_map: dict[str, str] = {r.source_value.lower(): r.normalized_value for r in rt_rows}

    rows = (
        db.query(ImportJobRow)
        .filter(ImportJobRow.import_job_id == job.id)
        .order_by(ImportJobRow.row_number)
        .all()
    )

    for row in rows:
        if not row.mapped_data:
            continue
        row.normalized_data = normalize_row(row.mapped_data, rt_map)

    job.status = "normalized"
    db.commit()
    db.refresh(job)
    return job


# ── Validation ───────────────────────────────────────────────────────────────


def validate_job(db: Session, job_id: int) -> ImportJob:
    """Validate all rows: required fields, road-type validity, in-file duplicates."""
    job = _get_job_or_404(db, job_id)
    _assert_status(job, "normalized", "validated")

    rows = (
        db.query(ImportJobRow)
        .filter(ImportJobRow.import_job_id == job.id)
        .order_by(ImportJobRow.row_number)
        .all()
    )

    # Duplicate detection: track (name_he lowered) within this file
    seen_names: dict[str, int] = {}
    valid_count = 0
    warning_count = 0
    error_count = 0

    for row in rows:
        data = row.normalized_data or row.mapped_data or {}
        errors: list[dict[str, Any]] = []
        warnings: list[dict[str, Any]] = []

        # -- required name check
        name_he = (data.get("name_he") or "").strip()
        name_ar = (data.get("name_ar") or "").strip()
        name_en = (data.get("name_en") or "").strip()

        if not name_he and not name_ar and not name_en:
            errors.append({"field": "name", "message": "At least one name (he/ar/en) is required"})

        # -- road type validity
        road_type = data.get("road_type")
        if road_type:
            rt_exists = (
                db.query(RoadTypeMapping)
                .filter(
                    RoadTypeMapping.active.is_(True),
                    RoadTypeMapping.normalized_value == road_type,
                )
                .first()
            )
            if not rt_exists:
                warnings.append({"field": "road_type", "message": f"Unknown road type: {road_type}"})

        # -- in-file duplicate by name_he
        if name_he:
            key = name_he.lower()
            if key in seen_names:
                warnings.append({
                    "field": "name_he",
                    "message": f"Duplicate of row {seen_names[key]}",
                })
            else:
                seen_names[key] = row.row_number

        # Determine status
        if errors:
            row.validation_status = "error"
            error_count += 1
        elif warnings:
            row.validation_status = "warning"
            warning_count += 1
        else:
            row.validation_status = "valid"
            valid_count += 1

        row.validation_errors = errors or None
        row.validation_warnings = warnings or None

        # Persist validation issues for the wider system
        for err in errors:
            db.add(ValidationIssue(
                entity_type="import_row",
                import_job_row_id=row.id,
                issue_type=f"missing_{err['field']}",
                severity="error",
                details=err,
            ))
        for warn in warnings:
            db.add(ValidationIssue(
                entity_type="import_row",
                import_job_row_id=row.id,
                issue_type=f"warning_{warn['field']}",
                severity="warning",
                details=warn,
            ))

    job.valid_rows = valid_count
    job.warning_rows = warning_count
    job.error_rows = error_count
    job.status = "validated"
    db.commit()
    db.refresh(job)
    return job


# ── Conflict resolution ──────────────────────────────────────────────────────


def resolve_conflicts(
    db: Session,
    job_id: int,
    resolutions: list[dict[str, Any]],
    user_id: int,
) -> ImportJob:
    """Apply user-supplied conflict resolutions to specific rows."""
    job = _get_job_or_404(db, job_id)
    _assert_status(job, "validated")

    row_ids = [r["row_id"] for r in resolutions]
    rows_by_id: dict[int, ImportJobRow] = {
        r.id: r
        for r in db.query(ImportJobRow).filter(
            ImportJobRow.import_job_id == job.id,
            ImportJobRow.id.in_(row_ids),
        ).all()
    }

    for res in resolutions:
        row = rows_by_id.get(res["row_id"])
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Row {res['row_id']} not found in job {job_id}",
            )

        resolution_type = res["resolution_type"]
        row.conflict_status = "resolved"
        row.conflict_details = {"resolution": resolution_type}

        if resolution_type == "skip":
            row.commit_status = "skipped"
        elif resolution_type == "use_import":
            row.commit_status = "pending"
        elif resolution_type == "keep_existing":
            row.commit_status = "skipped"
        elif resolution_type == "merge":
            # Merge payload overwrites specific fields in normalised data
            payload = res.get("resolution_payload") or {}
            merged = dict(row.normalized_data or row.mapped_data or {})
            merged.update(payload)
            row.normalized_data = merged
            row.commit_status = "pending"

        db.add(ImportConflictResolution(
            import_job_row_id=row.id,
            resolution_type=resolution_type,
            resolution_payload=res.get("resolution_payload"),
            resolved_by=user_id,
        ))

    db.commit()
    db.refresh(job)
    return job


# ── Commit ───────────────────────────────────────────────────────────────────


def commit_job(db: Session, job_id: int) -> ImportJob:
    """Create ``Street`` and ``StreetName`` records from valid/resolved rows."""
    job = _get_job_or_404(db, job_id)
    _assert_status(job, "validated")

    rows = (
        db.query(ImportJobRow)
        .filter(
            ImportJobRow.import_job_id == job.id,
            ImportJobRow.commit_status != "skipped",
            ImportJobRow.validation_status.in_(("valid", "warning")),
        )
        .order_by(ImportJobRow.row_number)
        .all()
    )

    committed = 0
    for row in rows:
        data = row.normalized_data or row.mapped_data or {}
        name_he = (data.get("name_he") or "").strip()
        name_ar = (data.get("name_ar") or "").strip()
        name_en = (data.get("name_en") or "").strip()

        if not name_he and not name_ar and not name_en:
            row.commit_status = "skipped"
            continue

        # Use first available name as Hebrew fallback
        if not name_he:
            name_he = name_ar or name_en

        street = Street(
            municipality_id=job.municipality_id,
            street_code=data.get("street_code") or None,
            official_number=data.get("official_number") or None,
            name_he=name_he,
            name_ar=name_ar or None,
            name_en=name_en or None,
            status="imported_draft",
            workflow_status="imported_draft",
            source=job.source_type,
            source_import_job_id=job.id,
            road_type=data.get("road_type") or None,
            notes=data.get("notes") or None,
        )
        db.add(street)
        db.flush()

        # Create StreetName records for each language present
        for lang, value in [("he", name_he), ("ar", name_ar), ("en", name_en)]:
            if value:
                db.add(StreetName(
                    street_id=street.id,
                    language_code=lang,
                    name=value,
                    is_primary=True,
                    source=job.source_type,
                ))

        row.target_entity_type = "street"
        row.target_entity_id = street.id
        row.commit_status = "committed"
        committed += 1

    job.status = "committed"
    job.completed_at = datetime.utcnow()
    db.commit()
    db.refresh(job)
    return job


# ── Cancel ───────────────────────────────────────────────────────────────────


def cancel_job(db: Session, job_id: int) -> ImportJob:
    job = _get_job_or_404(db, job_id)
    if job.status == "committed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot cancel a committed job",
        )
    job.status = "cancelled"
    db.commit()
    db.refresh(job)
    return job
