"""Merge service: combine multiple streets into a single primary street."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy.orm import Session

from app.models.models import (
    AuditLog,
    Street,
    StreetName,
    StreetSegment,
    StreetSegmentLink,
)


def get_merge_preview(db: Session, street_ids: list[int]) -> dict:
    """Build a preview of what merging the given streets would produce.

    Validates that all streets exist and belong to the same municipality.

    Returns
    -------
    dict with keys:
        primary        – dict representation of the street that will be kept
        all_names      – combined list of names across all streets
        all_segments   – combined list of segment ids across all streets
        conflicts      – list of conflict descriptions (e.g. differing statuses)
    """
    if len(street_ids) < 2:
        raise ValueError("At least two street IDs are required for a merge")

    streets = db.query(Street).filter(Street.id.in_(street_ids)).all()
    found_ids = {s.id for s in streets}
    missing = set(street_ids) - found_ids
    if missing:
        raise ValueError(f"Streets not found: {sorted(missing)}")

    # Ensure same municipality
    municipalities = {s.municipality_id for s in streets}
    if len(municipalities) > 1:
        raise ValueError("All streets must belong to the same municipality")

    # Order streets so primary is the first one in the original list
    street_map = {s.id: s for s in streets}
    ordered = [street_map[sid] for sid in street_ids]
    primary = ordered[0]

    # Collect names
    all_names: list[dict] = []
    for street in ordered:
        names = db.query(StreetName).filter(StreetName.street_id == street.id).all()
        for n in names:
            all_names.append(
                {
                    "id": n.id,
                    "street_id": n.street_id,
                    "language_code": n.language_code,
                    "name": n.name,
                    "is_primary": n.is_primary,
                    "source": n.source,
                }
            )

    # Collect segments
    all_segments: list[int] = []
    for street in ordered:
        links = (
            db.query(StreetSegmentLink)
            .filter(StreetSegmentLink.street_id == street.id)
            .all()
        )
        all_segments.extend(link.segment_id for link in links)

        # Also include directly-assigned segments
        direct = (
            db.query(StreetSegment)
            .filter(StreetSegment.street_id == street.id)
            .all()
        )
        for seg in direct:
            if seg.id not in all_segments:
                all_segments.append(seg.id)

    # Detect conflicts
    conflicts: list[str] = []
    statuses = {s.status for s in ordered}
    if len(statuses) > 1:
        conflicts.append(
            f"Streets have different statuses: {', '.join(sorted(statuses))}"
        )

    workflow_statuses = {s.workflow_status for s in ordered}
    if len(workflow_statuses) > 1:
        conflicts.append(
            f"Streets have different workflow statuses: {', '.join(sorted(workflow_statuses))}"
        )

    sources = {s.source for s in ordered if s.source}
    if len(sources) > 1:
        conflicts.append(
            f"Streets have different sources: {', '.join(sorted(sources))}"
        )

    return {
        "primary": {
            "id": primary.id,
            "name_he": primary.name_he,
            "name_ar": primary.name_ar,
            "name_en": primary.name_en,
            "status": primary.status,
            "municipality_id": primary.municipality_id,
        },
        "all_names": all_names,
        "all_segments": all_segments,
        "conflicts": conflicts,
    }


def merge_streets(
    db: Session,
    primary_street_id: int,
    secondary_street_ids: list[int],
    user_id: int,
) -> Street:
    """Merge secondary streets into the primary street.

    - Moves all StreetName records to primary
    - Moves all StreetSegmentLink records to primary
    - Reassigns StreetSegment.street_id to primary
    - Copies any missing names from secondaries to primary flat fields
    - Deletes secondary streets
    - Creates AuditLog entries

    Returns the updated primary street.
    """
    primary = db.query(Street).filter(Street.id == primary_street_id).first()
    if not primary:
        raise ValueError(f"Primary street {primary_street_id} not found")

    secondaries = (
        db.query(Street).filter(Street.id.in_(secondary_street_ids)).all()
    )
    found_ids = {s.id for s in secondaries}
    missing = set(secondary_street_ids) - found_ids
    if missing:
        raise ValueError(f"Secondary streets not found: {sorted(missing)}")

    # Validate same municipality
    for sec in secondaries:
        if sec.municipality_id != primary.municipality_id:
            raise ValueError(
                f"Street {sec.id} belongs to municipality {sec.municipality_id}, "
                f"but primary belongs to {primary.municipality_id}"
            )

    for secondary in secondaries:
        # Move StreetName records
        (
            db.query(StreetName)
            .filter(StreetName.street_id == secondary.id)
            .update({"street_id": primary.id}, synchronize_session="fetch")
        )

        # Move StreetSegmentLink records
        (
            db.query(StreetSegmentLink)
            .filter(StreetSegmentLink.street_id == secondary.id)
            .update({"street_id": primary.id}, synchronize_session="fetch")
        )

        # Reassign direct segment references
        (
            db.query(StreetSegment)
            .filter(StreetSegment.street_id == secondary.id)
            .update({"street_id": primary.id}, synchronize_session="fetch")
        )

        # Copy missing flat name fields to primary
        if not primary.name_ar and secondary.name_ar:
            primary.name_ar = secondary.name_ar
        if not primary.name_en and secondary.name_en:
            primary.name_en = secondary.name_en

        # Audit per secondary
        db.add(
            AuditLog(
                entity_type="street",
                entity_id=secondary.id,
                action="merged_into",
                actor_id=user_id,
                details={"primary_street_id": primary.id},
            )
        )

        # Delete secondary street
        db.delete(secondary)

    # Deduplicate StreetName records on the primary (same lang + name)
    _deduplicate_names(db, primary.id)

    # Update primary status
    primary.workflow_status = "merged"

    db.add(
        AuditLog(
            entity_type="street",
            entity_id=primary.id,
            action="merge_primary",
            actor_id=user_id,
            details={
                "secondary_street_ids": secondary_street_ids,
            },
        )
    )

    db.commit()
    db.refresh(primary)
    return primary


def _deduplicate_names(db: Session, street_id: int) -> None:
    """Remove duplicate StreetName rows (same language + name) on a street."""
    names = (
        db.query(StreetName)
        .filter(StreetName.street_id == street_id)
        .order_by(StreetName.id)
        .all()
    )
    seen: set[tuple[str, str]] = set()
    for name in names:
        key = (name.language_code, name.name)
        if key in seen:
            db.delete(name)
        else:
            seen.add(key)
