"""OSM import router: fetch, preview, and import OSM street data."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.models import Municipality, StreetSegment, User
from app.modules.osm_import import service

router = APIRouter()


# ── Schemas ───────────────────────────────────────────────────────────────────


class FetchRequest(BaseModel):
    municipality_name: str
    bbox: tuple[float, float, float, float] | None = None


class OsmWayOut(BaseModel):
    osm_id: int
    name: str | None = None
    name_he: str | None = Field(None, alias="name:he")
    name_ar: str | None = Field(None, alias="name:ar")
    name_en: str | None = Field(None, alias="name:en")
    highway_type: str | None = None
    geometry_wkt: str | None = None

    model_config = {"populate_by_name": True}


class ImportRequest(BaseModel):
    municipality_id: int
    ways: list[dict]


class ImportResult(BaseModel):
    imported_segments: int
    imported_streets: int
    skipped: int


# ── Routes ────────────────────────────────────────────────────────────────────


@router.post("/fetch", response_model=list[OsmWayOut])
async def fetch_osm(
    body: FetchRequest,
    _user: User = Depends(get_current_user),
):
    """Fetch OSM highway data for a municipality (preview only, nothing saved)."""
    try:
        ways = await service.fetch_osm_streets(
            municipality_name=body.municipality_name,
            bbox=body.bbox,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Overpass API error: {exc}",
        )
    return ways


@router.post("/import", response_model=ImportResult)
def import_osm(
    body: ImportRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Import selected OSM ways into the database as street segments."""
    municipality = (
        db.query(Municipality)
        .filter(Municipality.id == body.municipality_id)
        .first()
    )
    if not municipality:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Municipality not found",
        )

    result = service.import_osm_streets(
        db=db,
        municipality_id=body.municipality_id,
        osm_data=body.ways,
        user_id=user.id,
    )
    return result


@router.get("/preview/{municipality_id}")
def preview_osm_segments(
    municipality_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Return OSM-sourced segments that exist but are not yet linked to a street."""
    municipality = (
        db.query(Municipality)
        .filter(Municipality.id == municipality_id)
        .first()
    )
    if not municipality:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Municipality not found",
        )

    segments = (
        db.query(StreetSegment)
        .filter(
            StreetSegment.municipality_id == municipality_id,
            StreetSegment.source == "osm",
            StreetSegment.street_id.is_(None),
        )
        .all()
    )

    return [
        {
            "id": seg.id,
            "properties": seg.properties,
            "source": seg.source,
            "created_at": seg.created_at.isoformat() if seg.created_at else None,
        }
        for seg in segments
    ]
