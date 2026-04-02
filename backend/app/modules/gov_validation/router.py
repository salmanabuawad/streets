from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.models import ImportJob, ImportJobRow, Street, User
from app.modules.gov_validation.schemas import (
    GovResolutionIn,
    GovValidationRowOut,
    GovValidationSummary,
)
from app.modules.gov_validation.service import (
    recheck_street,
    resolve_row,
    run_gov_validation_for_job,
)

router = APIRouter(tags=["gov-validation"])


# ── Import-job level endpoints ──────────────────────────────────────────────


@router.post(
    "/import-jobs/{job_id}/run",
    response_model=GovValidationSummary,
)
def run_validation(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Run government validation matching on all rows of an import job."""
    job = db.query(ImportJob).filter(ImportJob.id == job_id).first()
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Import job {job_id} not found",
        )
    try:
        return run_gov_validation_for_job(db, job_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc


@router.get(
    "/import-jobs/{job_id}/summary",
    response_model=GovValidationSummary,
)
def get_summary(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return a summary of government match statuses for a job's rows."""
    job = db.query(ImportJob).filter(ImportJob.id == job_id).first()
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Import job {job_id} not found",
        )

    rows = (
        db.query(ImportJobRow)
        .filter(ImportJobRow.import_job_id == job_id)
        .all()
    )

    summary = GovValidationSummary(total=len(rows))
    for row in rows:
        match row.gov_match_status:
            case "exact_match":
                summary.exact_match += 1
            case "synonym_match":
                summary.synonym_match += 1
            case "probable_match":
                summary.probable_match += 1
            case "ambiguous":
                summary.ambiguous += 1
            case "no_match":
                summary.no_match += 1
            case "invalid":
                summary.invalid += 1
            case _:
                pass  # pending or null rows are counted in total only

    return summary


@router.get(
    "/import-jobs/{job_id}/rows",
    response_model=list[GovValidationRowOut],
)
def list_rows(
    job_id: int,
    status_filter: str | None = Query(None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List import-job rows with their gov-validation results.

    Optional ?status= filter for gov_match_status values.
    """
    job = db.query(ImportJob).filter(ImportJob.id == job_id).first()
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Import job {job_id} not found",
        )

    query = db.query(ImportJobRow).filter(ImportJobRow.import_job_id == job_id)

    if status_filter:
        query = query.filter(ImportJobRow.gov_match_status == status_filter)

    rows = query.order_by(ImportJobRow.row_number).all()

    result: list[GovValidationRowOut] = []
    for row in rows:
        mapped = row.mapped_data or {}
        result.append(
            GovValidationRowOut(
                row_id=row.id,
                row_number=row.row_number,
                gov_match_status=row.gov_match_status,
                gov_match_details=row.gov_match_details,
                validation_status=row.validation_status,
                name_he=mapped.get("name_he"),
                name_ar=mapped.get("name_ar"),
                name_en=mapped.get("name_en"),
            )
        )

    return result


# ── Row-level endpoints ─────────────────────────────────────────────────────


@router.post("/rows/{row_id}/resolve")
def resolve_row_endpoint(
    row_id: int,
    body: GovResolutionIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Resolve a government-match conflict on a specific import row."""
    row = db.query(ImportJobRow).filter(ImportJobRow.id == row_id).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Import job row {row_id} not found",
        )
    try:
        return resolve_row(db, row_id, body)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc


# ── Street-level endpoints ──────────────────────────────────────────────────


@router.post("/streets/{street_id}/recheck")
def recheck_street_endpoint(
    street_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Re-run government validation on an already-committed street."""
    street = db.query(Street).filter(Street.id == street_id).first()
    if street is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Street {street_id} not found",
        )
    try:
        return recheck_street(db, street_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc
