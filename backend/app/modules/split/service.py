"""Split service: divide a street into multiple streets by segment grouping."""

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


def get_split_preview(
    db: Session,
    street_id: int,
    segment_groups: list[list[int]],
) -> dict:
    """Preview the result of splitting a street by segment groups.

    Parameters
    ----------
    db:
        Active SQLAlchemy session.
    street_id:
        The street to be split.
    segment_groups:
        Each inner list is a set of segment IDs that will form one resulting
        street.  The first group keeps the original street record.

    Returns
    -------
    dict with:
        original   – original street info
        groups     – list of group previews (segments + current names)
        warnings   – list of warning strings
    """
    street = db.query(Street).filter(Street.id == street_id).first()
    if not street:
        raise ValueError(f"Street {street_id} not found")

    if len(segment_groups) < 2:
        raise ValueError("At least two segment groups are required for a split")

    # Validate that all segments belong to this street (via link or direct assignment)
    linked_segment_ids = {
        link.segment_id
        for link in db.query(StreetSegmentLink)
        .filter(StreetSegmentLink.street_id == street_id)
        .all()
    }
    direct_segment_ids = {
        seg.id
        for seg in db.query(StreetSegment)
        .filter(StreetSegment.street_id == street_id)
        .all()
    }
    all_street_segments = linked_segment_ids | direct_segment_ids

    all_requested: set[int] = set()
    warnings: list[str] = []
    for group in segment_groups:
        for sid in group:
            if sid in all_requested:
                raise ValueError(f"Segment {sid} appears in multiple groups")
            all_requested.add(sid)
            if sid not in all_street_segments:
                warnings.append(
                    f"Segment {sid} is not currently associated with street {street_id}"
                )

    unassigned = all_street_segments - all_requested
    if unassigned:
        warnings.append(
            f"Segments not assigned to any group: {sorted(unassigned)}"
        )

    # Build group previews
    names = db.query(StreetName).filter(StreetName.street_id == street_id).all()
    name_dicts = [
        {
            "language_code": n.language_code,
            "name": n.name,
            "is_primary": n.is_primary,
        }
        for n in names
    ]

    groups: list[dict] = []
    for idx, group in enumerate(segment_groups):
        groups.append(
            {
                "group_index": idx,
                "segment_ids": group,
                "is_original": idx == 0,
                "current_names": name_dicts if idx == 0 else [],
            }
        )

    return {
        "original": {
            "id": street.id,
            "name_he": street.name_he,
            "name_ar": street.name_ar,
            "name_en": street.name_en,
            "status": street.status,
            "municipality_id": street.municipality_id,
        },
        "groups": groups,
        "warnings": warnings,
    }


def split_street(
    db: Session,
    street_id: int,
    segment_groups: list[list[int]],
    names: list[dict],
    user_id: int,
) -> list[Street]:
    """Execute a street split.

    Parameters
    ----------
    db:
        Active SQLAlchemy session.
    street_id:
        The street to split.
    segment_groups:
        Each inner list is a set of segment IDs forming one resulting street.
        The first group keeps the original street.
    names:
        List of dicts, one per group, each with optional keys:
        name_he, name_ar, name_en.
    user_id:
        ID of the user performing the split.

    Returns
    -------
    List of Street objects (original first, then newly created).
    """
    original = db.query(Street).filter(Street.id == street_id).first()
    if not original:
        raise ValueError(f"Street {street_id} not found")

    if len(segment_groups) < 2:
        raise ValueError("At least two segment groups are required for a split")

    if names and len(names) != len(segment_groups):
        raise ValueError(
            f"Expected {len(segment_groups)} name entries, got {len(names)}"
        )

    resulting_streets: list[Street] = []

    for idx, group in enumerate(segment_groups):
        if idx == 0:
            # First group keeps the original street
            street = original

            # Update names on original if provided
            if names and names[idx]:
                _apply_names(street, names[idx])
        else:
            # Create a new street for each subsequent group
            group_names = names[idx] if names else {}
            street = Street(
                municipality_id=original.municipality_id,
                name_he=group_names.get("name_he", f"{original.name_he} ({idx + 1})"),
                name_ar=group_names.get("name_ar"),
                name_en=group_names.get("name_en"),
                status="imported_draft",
                workflow_status="split_draft",
                source=original.source,
                road_type=original.road_type,
                created_at=datetime.utcnow(),
            )
            db.add(street)
            db.flush()

            # Create StreetName records for the new street
            for lang, val in [
                ("he", street.name_he),
                ("ar", street.name_ar),
                ("en", street.name_en),
            ]:
                if val:
                    db.add(
                        StreetName(
                            street_id=street.id,
                            language_code=lang,
                            name=val,
                            is_primary=True,
                            source="split",
                        )
                    )

        # Move segment links to this street
        segment_ids = group
        (
            db.query(StreetSegmentLink)
            .filter(
                StreetSegmentLink.street_id == street_id,
                StreetSegmentLink.segment_id.in_(segment_ids),
            )
            .update({"street_id": street.id}, synchronize_session="fetch")
        )

        # Reassign direct segment references
        (
            db.query(StreetSegment)
            .filter(
                StreetSegment.street_id == street_id,
                StreetSegment.id.in_(segment_ids),
            )
            .update({"street_id": street.id}, synchronize_session="fetch")
        )

        resulting_streets.append(street)

    # Update original street status
    original.workflow_status = "split"

    # Audit
    new_street_ids = [s.id for s in resulting_streets[1:]]
    db.add(
        AuditLog(
            entity_type="street",
            entity_id=street_id,
            action="split",
            actor_id=user_id,
            details={
                "segment_groups": segment_groups,
                "new_street_ids": new_street_ids,
            },
        )
    )
    for new_street in resulting_streets[1:]:
        db.add(
            AuditLog(
                entity_type="street",
                entity_id=new_street.id,
                action="created_from_split",
                actor_id=user_id,
                details={"original_street_id": street_id},
            )
        )

    db.commit()

    for s in resulting_streets:
        db.refresh(s)

    return resulting_streets


def _apply_names(street: Street, names_dict: dict) -> None:
    """Apply name overrides from a dict to a Street's flat fields."""
    if "name_he" in names_dict and names_dict["name_he"]:
        street.name_he = names_dict["name_he"]
    if "name_ar" in names_dict:
        street.name_ar = names_dict.get("name_ar")
    if "name_en" in names_dict:
        street.name_en = names_dict.get("name_en")
