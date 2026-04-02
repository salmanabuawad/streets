"""Map-linking router: segment candidates, assignment, and GeoJSON upload."""

from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, status
from geoalchemy2.shape import to_shape
from shapely.geometry import mapping
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.models import Street, StreetSegment, StreetSegmentLink, User
from app.modules.map_linking import schemas, service

router = APIRouter()


# ── Candidates ──────────────────────────────────────────────────────────────


@router.get(
    "/streets/{street_id}/candidates",
    response_model=list[schemas.SegmentCandidateOut],
)
def get_candidates(
    street_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    street = db.query(Street).filter(Street.id == street_id).first()
    if not street:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Street not found")
    return service.get_candidates(db, street_id)


# ── Assign / Unassign ──────────────────────────────────────────────────────


@router.post(
    "/streets/{street_id}/assign-segments",
    response_model=schemas.StreetLinkStatusOut,
)
def assign_segments(
    street_id: int,
    body: schemas.AssignSegmentsIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    street = db.query(Street).filter(Street.id == street_id).first()
    if not street:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Street not found")

    service.assign_segments(db, street_id, body.segment_ids, user.id)
    return _build_link_status(db, street_id)


@router.post(
    "/streets/{street_id}/unassign-segments",
    response_model=schemas.StreetLinkStatusOut,
)
def unassign_segments(
    street_id: int,
    body: schemas.AssignSegmentsIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    street = db.query(Street).filter(Street.id == street_id).first()
    if not street:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Street not found")

    service.unassign_segments(db, street_id, body.segment_ids, user.id)
    return _build_link_status(db, street_id)


# ── Status changes ──────────────────────────────────────────────────────────


@router.post(
    "/streets/{street_id}/mark-no-geometry",
    response_model=schemas.StreetLinkStatusOut,
)
def mark_no_geometry(
    street_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    try:
        service.mark_no_geometry(db, street_id, user.id)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Street not found")
    return _build_link_status(db, street_id)


@router.post(
    "/streets/{street_id}/approve-link",
    response_model=schemas.StreetLinkStatusOut,
)
def approve_link(
    street_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    try:
        service.approve_link(db, street_id, user.id)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Street not found")
    return _build_link_status(db, street_id)


# ── Segments listing + GeoJSON upload ───────────────────────────────────────


@router.get("/segments", response_model=list[schemas.SegmentOut])
def list_segments(
    municipality_id: int = Query(...),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    segments = (
        db.query(StreetSegment)
        .filter(StreetSegment.municipality_id == municipality_id)
        .all()
    )
    results: list[dict] = []
    for seg in segments:
        geojson = mapping(to_shape(seg.geometry)) if seg.geometry else {}
        results.append(
            {
                "id": seg.id,
                "geometry": geojson,
                "street_id": seg.street_id,
                "properties": seg.properties,
                "source": seg.source,
            }
        )
    return results


@router.post("/segments/upload-geojson", response_model=schemas.GeoJSONUploadResult)
async def upload_geojson(
    municipality_id: int = Query(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    raw = await file.read()
    try:
        geojson_data = json.loads(raw)
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid GeoJSON: {exc}",
        )

    if geojson_data.get("type") != "FeatureCollection":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Expected a GeoJSON FeatureCollection",
        )

    return service.import_geojson(db, municipality_id, geojson_data)


# ── Helpers ─────────────────────────────────────────────────────────────────


def _build_link_status(db: Session, street_id: int) -> schemas.StreetLinkStatusOut:
    street = db.query(Street).filter(Street.id == street_id).first()
    links = (
        db.query(StreetSegmentLink)
        .filter(StreetSegmentLink.street_id == street_id)
        .all()
    )
    return schemas.StreetLinkStatusOut(
        street_id=street_id,
        link_status=street.map_link_status if street else "unlinked",
        linked_segment_count=len(links),
        segment_ids=[link.segment_id for link in links],
    )
