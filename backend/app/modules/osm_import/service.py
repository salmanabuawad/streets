"""OSM import service: fetch streets from Overpass API and import as segments."""

from __future__ import annotations

import logging
from datetime import datetime

import httpx
from geoalchemy2.shape import from_shape
from shapely.geometry import LineString
from sqlalchemy.orm import Session

from app.models.models import AuditLog, Street, StreetName, StreetSegment, StreetSegmentLink

logger = logging.getLogger(__name__)

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
OVERPASS_TIMEOUT = 60


def _build_overpass_query(
    municipality_name: str,
    bbox: tuple[float, float, float, float] | None = None,
) -> str:
    """Build an Overpass QL query for highway ways.

    Parameters
    ----------
    municipality_name:
        Name used for area lookup when *bbox* is not provided.
    bbox:
        Optional (south, west, north, east) bounding box.
    """
    if bbox:
        south, west, north, east = bbox
        bbox_str = f"{south},{west},{north},{east}"
        return (
            f"[out:json][timeout:{OVERPASS_TIMEOUT}];\n"
            f"way[\"highway\"]({bbox_str});\n"
            f"out body;\n"
            f">;\n"
            f"out skel qt;"
        )

    return (
        f"[out:json][timeout:{OVERPASS_TIMEOUT}];\n"
        f"area[\"name\"=\"{municipality_name}\"]->.searchArea;\n"
        f"way[\"highway\"](area.searchArea);\n"
        f"out body;\n"
        f">;\n"
        f"out skel qt;"
    )


def _parse_overpass_response(data: dict) -> list[dict]:
    """Parse Overpass JSON into a flat list of way dicts with geometry WKT.

    The response contains both *way* elements (with node refs and tags) and
    *node* elements (with lat/lon).  We first index the nodes, then build a
    LineString for each way that has at least two resolved coordinates.
    """
    elements = data.get("elements", [])

    # Index nodes by id
    nodes: dict[int, tuple[float, float]] = {}
    ways: list[dict] = []
    for el in elements:
        if el["type"] == "node":
            nodes[el["id"]] = (el["lon"], el["lat"])
        elif el["type"] == "way":
            ways.append(el)

    results: list[dict] = []
    for way in ways:
        tags = way.get("tags", {})
        node_refs = way.get("nodes", [])

        coords = [nodes[nid] for nid in node_refs if nid in nodes]
        if len(coords) < 2:
            continue

        line = LineString(coords)
        results.append(
            {
                "osm_id": way["id"],
                "name": tags.get("name"),
                "name:he": tags.get("name:he"),
                "name:ar": tags.get("name:ar"),
                "name:en": tags.get("name:en"),
                "highway_type": tags.get("highway"),
                "geometry_wkt": line.wkt,
            }
        )

    return results


async def fetch_osm_streets(
    municipality_name: str,
    bbox: tuple[float, float, float, float] | None = None,
) -> list[dict]:
    """Fetch highway ways from the Overpass API.

    Returns a list of dicts, each containing:
    - osm_id, name, name:he, name:ar, name:en, highway_type, geometry_wkt
    """
    query = _build_overpass_query(municipality_name, bbox)

    async with httpx.AsyncClient(timeout=httpx.Timeout(OVERPASS_TIMEOUT + 10)) as client:
        resp = await client.post(OVERPASS_URL, data={"data": query})
        resp.raise_for_status()
        data = resp.json()

    return _parse_overpass_response(data)


def import_osm_streets(
    db: Session,
    municipality_id: int,
    osm_data: list[dict],
    user_id: int,
) -> dict:
    """Import fetched OSM data into StreetSegment (and optionally Street) records.

    Parameters
    ----------
    db:
        Active SQLAlchemy session.
    municipality_id:
        Target municipality for the imported segments.
    osm_data:
        List of dicts as returned by :func:`fetch_osm_streets`.
    user_id:
        ID of the user performing the import.

    Returns
    -------
    dict with keys: imported_segments, imported_streets, skipped
    """
    imported_segments = 0
    imported_streets = 0
    skipped = 0

    # Check which osm_ids already exist so we can skip duplicates
    existing_osm_ids: set[int] = set()
    existing_segments = (
        db.query(StreetSegment)
        .filter(
            StreetSegment.municipality_id == municipality_id,
            StreetSegment.source == "osm",
        )
        .all()
    )
    for seg in existing_segments:
        props = seg.properties or {}
        if "osm_id" in props:
            existing_osm_ids.add(props["osm_id"])

    for way in osm_data:
        osm_id = way.get("osm_id")
        if osm_id in existing_osm_ids:
            skipped += 1
            continue

        wkt = way.get("geometry_wkt")
        if not wkt:
            skipped += 1
            continue

        # Build shapely LineString from WKT and convert to WKBElement
        try:
            from shapely import wkt as shapely_wkt
            geom = shapely_wkt.loads(wkt)
        except Exception:
            logger.warning("Failed to parse WKT for osm_id=%s", osm_id)
            skipped += 1
            continue

        # Try to find or create a Street if the way has a name
        street_id: int | None = None
        name = way.get("name") or way.get("name:he")
        if name:
            street = _find_or_create_street(
                db,
                municipality_id=municipality_id,
                name=name,
                name_he=way.get("name:he"),
                name_ar=way.get("name:ar"),
                name_en=way.get("name:en"),
                highway_type=way.get("highway_type"),
            )
            street_id = street.id
            if street_id and street.created_at and (
                datetime.utcnow() - street.created_at
            ).total_seconds() < 2:
                # Street was just created in this batch
                imported_streets += 1

        segment = StreetSegment(
            municipality_id=municipality_id,
            geometry=from_shape(geom, srid=4326),
            street_id=street_id,
            properties={"osm_id": osm_id, "highway_type": way.get("highway_type")},
            source="osm",
            created_at=datetime.utcnow(),
        )
        db.add(segment)
        db.flush()

        # Create segment link if we have a street
        if street_id:
            link = StreetSegmentLink(
                street_id=street_id,
                segment_id=segment.id,
                link_type="auto",
                source="osm_import",
                created_by=user_id,
            )
            db.add(link)

        imported_segments += 1

    # Audit
    db.add(
        AuditLog(
            entity_type="municipality",
            entity_id=municipality_id,
            action="osm_import",
            actor_id=user_id,
            details={
                "imported_segments": imported_segments,
                "imported_streets": imported_streets,
                "skipped": skipped,
            },
        )
    )
    db.commit()

    return {
        "imported_segments": imported_segments,
        "imported_streets": imported_streets,
        "skipped": skipped,
    }


def _find_or_create_street(
    db: Session,
    municipality_id: int,
    name: str,
    name_he: str | None,
    name_ar: str | None,
    name_en: str | None,
    highway_type: str | None,
) -> Street:
    """Find an existing street by name in the municipality, or create one."""
    # Try matching on name_he first, then fall back to generic name
    candidates = (
        db.query(Street)
        .filter(
            Street.municipality_id == municipality_id,
        )
        .all()
    )

    for candidate in candidates:
        if name_he and candidate.name_he == name_he:
            return candidate
        if candidate.name_he == name:
            return candidate
        if name_en and candidate.name_en and candidate.name_en == name_en:
            return candidate

    # Create new street
    street = Street(
        municipality_id=municipality_id,
        name_he=name_he or name,
        name_ar=name_ar,
        name_en=name_en,
        status="imported_draft",
        workflow_status="imported_draft",
        source="osm",
        road_type=highway_type,
        created_at=datetime.utcnow(),
    )
    db.add(street)
    db.flush()

    # Also add StreetName records for each language present
    for lang, val in [("he", name_he or name), ("ar", name_ar), ("en", name_en)]:
        if val:
            db.add(
                StreetName(
                    street_id=street.id,
                    language_code=lang,
                    name=val,
                    is_primary=True,
                    source="osm",
                )
            )

    db.flush()
    return street
