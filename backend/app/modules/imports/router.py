"""FastAPI router for the import pipeline."""

from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.models import ImportJob, ImportJobRow, User

from .schemas import (
    ColumnMappingIn,
    ConflictResolutionIn,
    ImportJobOut,
    ImportJobRowOut,
    ImportJobSummary,
)
from . import service

router = APIRouter()


# ── Upload + create ──────────────────────────────────────────────────────────


@router.post(
    "/upload",
    response_model=ImportJobOut,
    status_code=status.HTTP_201_CREATED,
)
async def upload_import_file(
    file: UploadFile = File(...),
    municipality_id: int = Form(...),
    source_type: str = Form(...),
    mode: str = Form("insert"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ImportJobOut:
    job = await service.create_import_job(
        db,
        file=file,
        municipality_id=municipality_id,
        source_type=source_type,
        mode=mode,
        user_id=user.id,
    )
    return ImportJobOut.model_validate(job)


# ── List jobs ────────────────────────────────────────────────────────────────


@router.get("", response_model=list[ImportJobSummary])
def list_import_jobs(
    municipality_id: int | None = Query(None),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> list[ImportJobSummary]:
    q = db.query(ImportJob).order_by(ImportJob.created_at.desc())
    if municipality_id is not None:
        q = q.filter(ImportJob.municipality_id == municipality_id)
    return [ImportJobSummary.model_validate(j) for j in q.all()]


# ── Job detail ───────────────────────────────────────────────────────────────


@router.get("/{job_id}", response_model=ImportJobOut)
def get_import_job(
    job_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> ImportJobOut:
    job = service._get_job_or_404(db, job_id)
    return ImportJobOut.model_validate(job)


# ── Paginated rows ───────────────────────────────────────────────────────────


@router.get("/{job_id}/rows", response_model=list[ImportJobRowOut])
def get_import_job_rows(
    job_id: int,
    status_filter: str | None = Query(None, alias="status"),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=500),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> list[ImportJobRowOut]:
    # Verify job exists
    service._get_job_or_404(db, job_id)

    q = (
        db.query(ImportJobRow)
        .filter(ImportJobRow.import_job_id == job_id)
        .order_by(ImportJobRow.row_number)
    )
    if status_filter:
        q = q.filter(ImportJobRow.validation_status == status_filter)

    rows = q.offset((page - 1) * page_size).limit(page_size).all()
    return [ImportJobRowOut.model_validate(r) for r in rows]


# ── Pipeline steps ───────────────────────────────────────────────────────────


@router.post("/{job_id}/map-columns", response_model=ImportJobOut)
def map_columns(
    job_id: int,
    body: ColumnMappingIn,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> ImportJobOut:
    mappings = [m.model_dump() for m in body.mappings]
    job = service.map_columns(db, job_id, mappings)
    return ImportJobOut.model_validate(job)


@router.post("/{job_id}/normalize", response_model=ImportJobOut)
def normalize(
    job_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> ImportJobOut:
    job = service.normalize_job(db, job_id)
    return ImportJobOut.model_validate(job)


@router.post("/{job_id}/validate", response_model=ImportJobOut)
def validate(
    job_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> ImportJobOut:
    job = service.validate_job(db, job_id)
    return ImportJobOut.model_validate(job)


@router.post("/{job_id}/resolve-conflicts", response_model=ImportJobOut)
def resolve_conflicts(
    job_id: int,
    body: list[ConflictResolutionIn],
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ImportJobOut:
    resolutions = [r.model_dump() for r in body]
    job = service.resolve_conflicts(db, job_id, resolutions, user.id)
    return ImportJobOut.model_validate(job)


@router.post("/{job_id}/commit", response_model=ImportJobOut)
def commit(
    job_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> ImportJobOut:
    job = service.commit_job(db, job_id)
    return ImportJobOut.model_validate(job)


@router.post("/{job_id}/cancel", response_model=ImportJobOut)
def cancel(
    job_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> ImportJobOut:
    job = service.cancel_job(db, job_id)
    return ImportJobOut.model_validate(job)
