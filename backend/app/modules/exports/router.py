"""Export router: run exports, list jobs, download files, view exceptions."""

from __future__ import annotations

import os
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.models import ExportJob, User
from app.modules.exports import schemas, service
from app.modules.exports.validators.export_readiness_validator import (
    check_export_readiness,
)

router = APIRouter()


# ── Run export ──────────────────────────────────────────────────────────────


@router.post("/run", response_model=schemas.ExportJobOut)
def run_export(
    body: schemas.ExportRunIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    try:
        job = service.run_export(
            db,
            municipality_id=body.municipality_id,
            export_type=body.export_type,
            filters=body.filters,
            user_id=user.id,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        )
    return job


# ── List export jobs ────────────────────────────────────────────────────────


@router.get("", response_model=list[schemas.ExportJobOut])
def list_exports(
    municipality_id: int | None = Query(None),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    query = db.query(ExportJob).order_by(ExportJob.created_at.desc())
    if municipality_id is not None:
        query = query.filter(ExportJob.municipality_id == municipality_id)
    return query.all()


# ── Single export job ───────────────────────────────────────────────────────


@router.get("/{job_id}", response_model=schemas.ExportJobOut)
def get_export(
    job_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    job = db.query(ExportJob).filter(ExportJob.id == job_id).first()
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Export job not found"
        )
    return job


# ── Download ────────────────────────────────────────────────────────────────


@router.get("/{job_id}/download")
def download_export(
    job_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    try:
        file_path = service.get_export_download(db, job_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        )

    filename = Path(file_path).name
    media_type = "text/csv" if filename.endswith(".csv") else (
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        if filename.endswith(".xlsx")
        else "application/octet-stream"
    )
    return FileResponse(
        path=file_path,
        filename=filename,
        media_type=media_type,
    )


# ── Exceptions / readiness ──────────────────────────────────────────────────


@router.get("/{job_id}/exceptions")
def get_export_exceptions(
    job_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    try:
        issues = service.get_export_exceptions(db, job_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        )
    return issues
