from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.models import Municipality, PublicPlace, Street

router = APIRouter()

SEARCH_LIMIT = 50
VALID_LANGUAGES = {"he", "ar", "en"}


# ── Schemas ──────────────────────────────────────────────────────────────────


class PublicMunicipalityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: Optional[str] = None
    name_he: str
    name_ar: Optional[str] = None
    name_en: Optional[str] = None
    region: Optional[str] = None


class PublicStreetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name_he: str
    name_ar: Optional[str] = None
    name_en: Optional[str] = None
    official_number: Optional[str] = None
    road_type: Optional[str] = None
    status: str


class MunicipalityStatsOut(BaseModel):
    municipality_id: int
    street_count: int
    place_count: int


class StreetSearchResultOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name_he: str
    name_ar: Optional[str] = None
    name_en: Optional[str] = None
    official_number: Optional[str] = None
    road_type: Optional[str] = None
    status: str
    municipality_id: int
    municipality_name_he: Optional[str] = None


# ── Endpoints ────────────────────────────────────────────────────────────────


@router.get("/municipalities", response_model=list[PublicMunicipalityOut])
def list_municipalities(db: Session = Depends(get_db)) -> list[Municipality]:
    return (
        db.query(Municipality)
        .filter(Municipality.is_active == True)  # noqa: E712
        .order_by(Municipality.name_he)
        .all()
    )


@router.get("/municipalities/{municipality_id}", response_model=PublicMunicipalityOut)
def get_municipality(
    municipality_id: int,
    db: Session = Depends(get_db),
) -> Municipality:
    municipality = (
        db.query(Municipality)
        .filter(Municipality.id == municipality_id, Municipality.is_active == True)  # noqa: E712
        .first()
    )
    if not municipality:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Municipality not found",
        )
    return municipality


@router.get(
    "/municipalities/{municipality_id}/streets",
    response_model=list[PublicStreetOut],
)
def list_municipality_streets(
    municipality_id: int,
    db: Session = Depends(get_db),
) -> list[Street]:
    municipality = (
        db.query(Municipality)
        .filter(Municipality.id == municipality_id, Municipality.is_active == True)  # noqa: E712
        .first()
    )
    if not municipality:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Municipality not found",
        )

    return (
        db.query(Street)
        .filter(
            Street.municipality_id == municipality_id,
            Street.status == "approved",
        )
        .order_by(Street.name_he)
        .all()
    )


@router.get(
    "/municipalities/{municipality_id}/stats",
    response_model=MunicipalityStatsOut,
)
def get_municipality_stats(
    municipality_id: int,
    db: Session = Depends(get_db),
) -> dict:
    municipality = (
        db.query(Municipality)
        .filter(Municipality.id == municipality_id, Municipality.is_active == True)  # noqa: E712
        .first()
    )
    if not municipality:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Municipality not found",
        )

    street_count = (
        db.query(func.count(Street.id))
        .filter(
            Street.municipality_id == municipality_id,
            Street.status == "approved",
        )
        .scalar()
    )

    place_count = (
        db.query(func.count(PublicPlace.id))
        .filter(PublicPlace.municipality_id == municipality_id)
        .scalar()
    )

    return {
        "municipality_id": municipality_id,
        "street_count": street_count or 0,
        "place_count": place_count or 0,
    }


@router.get("/search", response_model=list[StreetSearchResultOut])
def search_streets(
    q: str = Query(..., min_length=1, description="Search query"),
    lang: str = Query("he", description="Language to search: he, ar, or en"),
    db: Session = Depends(get_db),
) -> list[dict]:
    if lang not in VALID_LANGUAGES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid language. Must be one of: {', '.join(sorted(VALID_LANGUAGES))}",
        )

    name_column_map = {
        "he": Street.name_he,
        "ar": Street.name_ar,
        "en": Street.name_en,
    }
    name_col = name_column_map[lang]
    pattern = f"%{q}%"

    rows = (
        db.query(Street, Municipality.name_he.label("muni_name_he"))
        .join(Municipality, Street.municipality_id == Municipality.id)
        .filter(
            name_col.ilike(pattern),
            Street.status == "approved",
            Municipality.is_active == True,  # noqa: E712
        )
        .order_by(name_col)
        .limit(SEARCH_LIMIT)
        .all()
    )

    results = []
    for street, muni_name_he in rows:
        results.append(
            {
                "id": street.id,
                "name_he": street.name_he,
                "name_ar": street.name_ar,
                "name_en": street.name_en,
                "official_number": street.official_number,
                "road_type": street.road_type,
                "status": street.status,
                "municipality_id": street.municipality_id,
                "municipality_name_he": muni_name_he,
            }
        )

    return results
