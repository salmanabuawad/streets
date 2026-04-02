from datetime import datetime

from sqlalchemy.orm import Session

from app.models.models import (
    ImportJob,
    ImportJobRow,
    Municipality,
    Street,
    ValidationIssue,
)
from app.modules.gov_validation.matchers.street_matcher import match_row_to_official
from app.modules.gov_validation.schemas import GovResolutionIn, GovValidationSummary


def _get_municipality_code(db: Session, municipality_id: int) -> str | None:
    """Resolve a municipality_id to its authority_code used in the gov registry."""
    muni = db.query(Municipality).filter(Municipality.id == municipality_id).first()
    if muni is None:
        return None
    return muni.authority_code or muni.code


def run_gov_validation_for_job(db: Session, job_id: int) -> GovValidationSummary:
    """Run government-registry matching on every row of an import job.

    Updates each row's gov_match_status and gov_match_details columns.
    Returns an aggregate summary.
    """
    job = db.query(ImportJob).filter(ImportJob.id == job_id).first()
    if job is None:
        raise ValueError(f"ImportJob {job_id} not found")

    municipality_code = _get_municipality_code(db, job.municipality_id)
    if not municipality_code:
        raise ValueError(
            f"Municipality {job.municipality_id} has no authority/code for gov lookup"
        )

    rows = (
        db.query(ImportJobRow)
        .filter(ImportJobRow.import_job_id == job_id)
        .order_by(ImportJobRow.row_number)
        .all()
    )

    summary = GovValidationSummary(total=len(rows))

    for row in rows:
        mapped = row.mapped_data or {}

        # Skip rows that already failed basic validation
        if row.validation_status == "invalid":
            row.gov_match_status = "invalid"
            row.gov_match_details = {"reason": "row_failed_validation"}
            summary.invalid += 1
            continue

        result = match_row_to_official(db, municipality_code, mapped)

        row.gov_match_status = result["status"]
        row.gov_match_details = {
            "matched_id": result["matched_id"],
            "match_method": result["match_method"],
            "confidence_score": result["confidence_score"],
            "details": result["details"],
        }

        # Increment summary counters
        status = result["status"]
        if status == "exact_match":
            summary.exact_match += 1
        elif status == "synonym_match":
            summary.synonym_match += 1
        elif status == "probable_match":
            summary.probable_match += 1
        elif status == "ambiguous":
            summary.ambiguous += 1
        elif status == "no_match":
            summary.no_match += 1
        else:
            summary.invalid += 1

    db.commit()
    return summary


def recheck_street(db: Session, street_id: int) -> dict:
    """Re-run government validation on an already-committed street.

    Returns the match result dict.
    """
    street = db.query(Street).filter(Street.id == street_id).first()
    if street is None:
        raise ValueError(f"Street {street_id} not found")

    municipality_code = _get_municipality_code(db, street.municipality_id)
    if not municipality_code:
        raise ValueError(
            f"Municipality {street.municipality_id} has no authority/code for gov lookup"
        )

    mapped = {
        "official_number": street.official_number,
        "name_he": street.name_he,
        "name_ar": street.name_ar,
        "name_en": street.name_en,
    }
    result = match_row_to_official(db, municipality_code, mapped)

    street.gov_validation_status = result["status"]
    street.confidence_score = result["confidence_score"]
    db.commit()

    return result


def resolve_row(db: Session, row_id: int, resolution: GovResolutionIn) -> dict:
    """Resolve a government-match conflict on an import row.

    Supports resolution_type values:
      - accept: accept the current match as-is
      - override: manually assign a different gov street
      - skip: mark row as intentionally unmatched
    """
    row = db.query(ImportJobRow).filter(ImportJobRow.id == row_id).first()
    if row is None:
        raise ValueError(f"ImportJobRow {row_id} not found")

    if resolution.resolution_type == "accept":
        # Keep existing match, just mark as resolved
        details = row.gov_match_details or {}
        details["resolved"] = True
        details["resolution_type"] = "accept"
        details["resolution_notes"] = resolution.notes
        row.gov_match_details = details
        if row.gov_match_status == "ambiguous":
            row.gov_match_status = "probable_match"

    elif resolution.resolution_type == "override":
        if resolution.matched_gov_street_id is None:
            raise ValueError("matched_gov_street_id is required for override resolution")
        row.gov_match_status = "exact_match"
        row.gov_match_details = {
            "matched_id": resolution.matched_gov_street_id,
            "match_method": "manual_override",
            "confidence_score": 1.0,
            "details": {
                "resolution_type": "override",
                "notes": resolution.notes,
            },
            "resolved": True,
        }

    elif resolution.resolution_type == "skip":
        row.gov_match_status = "no_match"
        details = row.gov_match_details or {}
        details["resolved"] = True
        details["resolution_type"] = "skip"
        details["resolution_notes"] = resolution.notes
        row.gov_match_details = details

    else:
        raise ValueError(f"Unknown resolution_type: {resolution.resolution_type}")

    db.commit()

    return {
        "row_id": row.id,
        "gov_match_status": row.gov_match_status,
        "gov_match_details": row.gov_match_details,
    }
