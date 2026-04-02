"""Map-linking service: assign/unassign geometry segments to streets."""

from __future__ import annotations

from datetime import datetime

from geoalchemy2.shape import from_shape
from shapely.geometry import shape as shapely_shape
from sqlalchemy.orm import Session

from app.models.models import (
    AuditLog,
    Street,
    StreetSegment,
    StreetSegmentLink,
)
from app.modules.map_linking.matchers.segment_candidate_matcher import find_candidates as _find_candidates
from app.modules.map_linking.schemas import GeoJSONUploadResult


def get_candidates(db: Session, street_id: int) -> list[dict]:
    """Return scored segment candidates for a street."""
    return _find_candidates(db, street_id)


def _refresh_link_status(db: Session, street: Street) -> None:
    """Recalculate and persist map_link_status based on current links."""
    count = (
        db.query(StreetSegmentLink)
        .filter(StreetSegmentLink.street_id == street.id)
        .count()
    )
    if count > 0 and street.map_link_status not in ("linked",):
        street.map_link_status = "partially_linked"
    elif count == 0 and street.map_link_status not in ("no_geometry",):
        street.map_link_status = "unlinked"


def assign_segments(
    db: Session,
    street_id: int,
    segment_ids: list[int],
    user_id: int,
) -> list[StreetSegmentLink]:
    """Create StreetSegmentLink records for the given segment ids."""
    # Verify segments exist
    existing = (
        db.query(StreetSegment.id)
        .filter(StreetSegment.id.in_(segment_ids))
        .all()
    )
    existing_ids = {row[0] for row in existing}

    # Avoid duplicate links
    already_linked = (
        db.query(StreetSegmentLink.segment_id)
        .filter(
            StreetSegmentLink.street_id == street_id,
            StreetSegmentLink.segment_id.in_(segment_ids),
        )
        .all()
    )
    already_ids = {row[0] for row in already_linked}

    links: list[StreetSegmentLink] = []
    for sid in segment_ids:
        if sid not in existing_ids or sid in already_ids:
            continue
        link = StreetSegmentLink(
            street_id=street_id,
            segment_id=sid,
            link_type="assigned",
            source="manual",
            created_by=user_id,
        )
        db.add(link)
        links.append(link)

    street = db.query(Street).filter(Street.id == street_id).first()
    if street:
        _refresh_link_status(db, street)

    db.add(
        AuditLog(
            entity_type="street",
            entity_id=street_id,
            action="assign_segments",
            actor_id=user_id,
            details={"segment_ids": segment_ids},
        )
    )
    db.commit()
    return links


def unassign_segments(
    db: Session,
    street_id: int,
    segment_ids: list[int],
    user_id: int,
) -> int:
    """Remove StreetSegmentLink records for the given segment ids.

    Returns the number of links removed.
    """
    deleted = (
        db.query(StreetSegmentLink)
        .filter(
            StreetSegmentLink.street_id == street_id,
            StreetSegmentLink.segment_id.in_(segment_ids),
        )
        .delete(synchronize_session="fetch")
    )

    street = db.query(Street).filter(Street.id == street_id).first()
    if street:
        _refresh_link_status(db, street)

    db.add(
        AuditLog(
            entity_type="street",
            entity_id=street_id,
            action="unassign_segments",
            actor_id=user_id,
            details={"segment_ids": segment_ids, "removed": deleted},
        )
    )
    db.commit()
    return deleted


def mark_no_geometry(db: Session, street_id: int, user_id: int) -> Street:
    """Mark a street as having no geometry available."""
    street = db.query(Street).filter(Street.id == street_id).first()
    if street is None:
        raise ValueError(f"Street {street_id} not found")

    street.map_link_status = "no_geometry"
    db.add(
        AuditLog(
            entity_type="street",
            entity_id=street_id,
            action="mark_no_geometry",
            actor_id=user_id,
        )
    )
    db.commit()
    db.refresh(street)
    return street


def approve_link(db: Session, street_id: int, user_id: int) -> Street:
    """Approve the current geometry link for a street."""
    street = db.query(Street).filter(Street.id == street_id).first()
    if street is None:
        raise ValueError(f"Street {street_id} not found")

    street.map_link_status = "linked"
    db.add(
        AuditLog(
            entity_type="street",
            entity_id=street_id,
            action="approve_link",
            actor_id=user_id,
        )
    )
    db.commit()
    db.refresh(street)
    return street


def import_geojson(
    db: Session,
    municipality_id: int,
    geojson_data: dict,
) -> GeoJSONUploadResult:
    """Import a GeoJSON FeatureCollection as StreetSegment records.

    Each Feature becomes one StreetSegment row. The geometry is stored as
    a PostGIS LINESTRING (SRID 4326). Non-LineString features are skipped
    with an error message.
    """
    features = geojson_data.get("features", [])
    imported = 0
    errors: list[str] = []

    for idx, feature in enumerate(features):
        geom_dict = feature.get("geometry")
        props = feature.get("properties") or {}

        if not geom_dict:
            errors.append(f"Feature {idx}: missing geometry")
            continue

        geom_type = geom_dict.get("type", "")
        if geom_type not in ("LineString", "MultiLineString"):
            errors.append(
                f"Feature {idx}: unsupported geometry type '{geom_type}', expected LineString"
            )
            continue

        try:
            shp = shapely_shape(geom_dict)
            # Convert MultiLineString with a single part to LineString
            if geom_type == "MultiLineString" and len(shp.geoms) == 1:
                shp = shp.geoms[0]
            elif geom_type == "MultiLineString":
                errors.append(
                    f"Feature {idx}: MultiLineString with multiple parts not supported"
                )
                continue

            segment = StreetSegment(
                municipality_id=municipality_id,
                geometry=from_shape(shp, srid=4326),
                properties=props,
                source="geojson_upload",
                created_at=datetime.utcnow(),
            )
            db.add(segment)
            imported += 1
        except Exception as exc:
            errors.append(f"Feature {idx}: {str(exc)[:200]}")

    if imported > 0:
        db.commit()

    return GeoJSONUploadResult(imported=imported, errors=errors)
