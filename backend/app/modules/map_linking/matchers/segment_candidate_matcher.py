"""Segment candidate matching for street-to-geometry linking.

Finds StreetSegment records that are likely matches for a given street,
based on municipality membership and name similarity between segment
properties and the street's registered names.
"""

from __future__ import annotations

from difflib import SequenceMatcher

from sqlalchemy.orm import Session

from app.models.models import Street, StreetName, StreetSegment


def _name_similarity(a: str | None, b: str | None) -> float:
    """Return a 0-1 similarity ratio between two strings."""
    if not a or not b:
        return 0.0
    return SequenceMatcher(None, a.strip().lower(), b.strip().lower()).ratio()


def _best_name_similarity(
    segment_name: str | None,
    street_names: list[str],
) -> float:
    """Return the highest similarity between a segment name and any street name."""
    if not segment_name or not street_names:
        return 0.0
    return max(_name_similarity(segment_name, sn) for sn in street_names)


def _compute_confidence(distance: float, name_sim: float) -> float:
    """Combine distance and name-similarity into a single 0-1 confidence score.

    Weights:
      - name similarity: 70 %
      - proximity bonus: 30 % (segments in same municipality get full bonus)
    """
    proximity_score = 1.0 if distance == 0.0 else max(0.0, 1.0 - distance / 1000.0)
    return round(name_sim * 0.7 + proximity_score * 0.3, 4)


def find_candidates(
    db: Session,
    street_id: int,
    limit: int = 20,
) -> list[dict]:
    """Return scored candidate segments for the given street.

    Algorithm
    ---------
    1. Load the street and all of its registered names.
    2. Query segments in the same municipality that are **not** already linked
       to this street.
    3. For each segment, compute name similarity against every street name and
       keep the best match.
    4. Return candidates sorted by confidence descending, limited to *limit*.
    """
    street = db.query(Street).filter(Street.id == street_id).first()
    if street is None:
        return []

    # Collect all known names for this street
    name_rows = db.query(StreetName).filter(StreetName.street_id == street_id).all()
    street_names: list[str] = [n.name for n in name_rows]
    # Also include the flat name columns as fallbacks
    for flat in (street.name_he, street.name_ar, street.name_en):
        if flat and flat not in street_names:
            street_names.append(flat)

    if not street_names:
        return []

    # Segments in same municipality, not yet directly linked to this street
    segments = (
        db.query(StreetSegment)
        .filter(StreetSegment.municipality_id == street.municipality_id)
        .all()
    )

    # Already-linked segment ids for this street
    linked_ids = {link.segment_id for link in street.segment_links}

    candidates: list[dict] = []
    for seg in segments:
        if seg.id in linked_ids:
            continue

        seg_name = (seg.properties or {}).get("name") or (seg.properties or {}).get("NAME")
        name_sim = _best_name_similarity(seg_name, street_names)

        # distance=0 because we pre-filter by municipality (same admin boundary)
        distance = 0.0
        confidence = _compute_confidence(distance, name_sim)

        candidates.append(
            {
                "segment_id": seg.id,
                "distance": distance,
                "name_similarity": round(name_sim, 4),
                "confidence_score": confidence,
                "properties": seg.properties,
            }
        )

    candidates.sort(key=lambda c: c["confidence_score"], reverse=True)
    return candidates[:limit]
