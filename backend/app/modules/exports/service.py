"""Export service: run exports, retrieve jobs and files."""

from __future__ import annotations

import os
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.models import (
    AuditLog,
    ExportJob,
    Municipality,
    Street,
    ValidationIssue,
)
from app.modules.exports.formatters.csv_formatter import format_streets_csv
from app.modules.exports.formatters.excel_formatter import format_streets_xlsx
from app.modules.exports.formatters.gov_export_formatter import format_gov_export
from app.modules.exports.validators.export_readiness_validator import (
    check_export_readiness,
)


def _upload_dir() -> Path:
    """Return the configured upload directory, creating it if needed."""
    base = getattr(settings, "upload_dir", "/home/streets/app/uploads")
    path = Path(base)
    path.mkdir(parents=True, exist_ok=True)
    return path


def _street_to_dict(street: Street) -> dict[str, Any]:
    """Flatten a Street ORM instance into a plain dict for formatters."""
    muni = street.municipality
    return {
        "id": street.id,
        "official_number": street.official_number,
        "name_he": street.name_he,
        "name_ar": street.name_ar,
        "name_en": street.name_en,
        "road_type": street.road_type,
        "status": street.status,
        "gov_validation_status": street.gov_validation_status,
        "map_link_status": street.map_link_status,
        "municipality_name": muni.name_he if muni else "",
        "municipality_code": muni.code or (muni.authority_code if muni else ""),
    }


def _query_streets(
    db: Session,
    municipality_id: int,
    filters: dict[str, Any],
) -> list[Street]:
    """Build and execute the street query with optional filters."""
    query = db.query(Street).filter(Street.municipality_id == municipality_id)

    if filters.get("status"):
        query = query.filter(Street.status == filters["status"])
    if filters.get("gov_validation_status"):
        query = query.filter(
            Street.gov_validation_status == filters["gov_validation_status"]
        )
    if filters.get("map_link_status"):
        query = query.filter(Street.map_link_status == filters["map_link_status"])

    return query.order_by(Street.name_he).all()


def run_export(
    db: Session,
    municipality_id: int,
    export_type: str,
    filters: dict[str, Any],
    user_id: int,
) -> ExportJob:
    """Execute a full export: query, format, save file, return job record."""
    municipality = (
        db.query(Municipality).filter(Municipality.id == municipality_id).first()
    )
    if municipality is None:
        raise ValueError(f"Municipality {municipality_id} not found")

    # Create job record
    job = ExportJob(
        municipality_id=municipality_id,
        export_type=export_type,
        status="running",
        filters=filters,
        created_by=user_id,
    )
    db.add(job)
    db.flush()  # get job.id

    try:
        streets_orm = _query_streets(db, municipality_id, filters)
        streets = [_street_to_dict(s) for s in streets_orm]

        # Format output
        if export_type == "csv":
            content = format_streets_csv(streets)
            ext = "csv"
        elif export_type == "xlsx":
            content = format_streets_xlsx(streets)
            ext = "xlsx"
        elif export_type == "gov":
            content = format_gov_export(streets, municipality)
            ext = "csv"
        else:
            raise ValueError(f"Unsupported export type: {export_type}")

        # Save file
        filename = f"export_{job.id}_{uuid.uuid4().hex[:8]}.{ext}"
        file_path = _upload_dir() / filename
        file_path.write_bytes(content)

        job.output_file_path = str(file_path)
        job.total_records = len(streets)
        job.status = "completed"
        job.completed_at = datetime.utcnow()

    except Exception as exc:
        job.status = "failed"
        job.completed_at = datetime.utcnow()
        db.add(
            AuditLog(
                entity_type="export_job",
                entity_id=job.id,
                action="export_failed",
                actor_id=user_id,
                details={"error": str(exc)[:500]},
            )
        )
        db.commit()
        raise

    db.add(
        AuditLog(
            entity_type="export_job",
            entity_id=job.id,
            action="export_completed",
            actor_id=user_id,
            details={
                "export_type": export_type,
                "total_records": job.total_records,
            },
        )
    )
    db.commit()
    db.refresh(job)
    return job


def get_export_download(db: Session, job_id: int) -> str:
    """Return the file path for a completed export job.

    Raises
    ------
    ValueError
        If the job is not found, not completed, or the file is missing.
    """
    job = db.query(ExportJob).filter(ExportJob.id == job_id).first()
    if job is None:
        raise ValueError(f"Export job {job_id} not found")
    if job.status != "completed" or not job.output_file_path:
        raise ValueError(f"Export job {job_id} is not completed or has no output file")
    if not os.path.isfile(job.output_file_path):
        raise ValueError(f"Output file not found on disk for job {job_id}")
    return job.output_file_path


def get_export_exceptions(db: Session, job_id: int) -> list[dict]:
    """Return validation issues / readiness problems for an export job.

    Re-runs the readiness check against the same municipality + filters that
    were used when the job was created.
    """
    job = db.query(ExportJob).filter(ExportJob.id == job_id).first()
    if job is None:
        raise ValueError(f"Export job {job_id} not found")

    filters = job.filters or {}
    filters["export_type"] = job.export_type

    readiness = check_export_readiness(db, job.municipality_id, filters)
    return readiness.get("issues", [])
