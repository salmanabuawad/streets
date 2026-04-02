from __future__ import annotations

import json
from datetime import datetime

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.models import AuditLog, Street, StreetName

ALLOWED_FIELDS = frozenset({
    "name_he",
    "name_ar",
    "name_en",
    "official_number",
    "street_code",
    "road_type",
    "notes",
    "status",
    "workflow_status",
})

# Map flat name columns to StreetName language codes.
_NAME_FIELD_TO_LANG: dict[str, str] = {
    "name_he": "he",
    "name_ar": "ar",
    "name_en": "en",
}


def _normalize_name(name: str) -> str:
    """Produce a normalized form used for duplicate detection."""
    return " ".join(name.strip().lower().split())


def update_street_field(
    db: Session,
    street_id: int,
    field_name: str,
    value: str | None,
    user_id: int,
) -> Street:
    """Update a single allowed field on a Street, keeping StreetName in sync."""

    if field_name not in ALLOWED_FIELDS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Field '{field_name}' is not editable. Allowed: {sorted(ALLOWED_FIELDS)}",
        )

    street = db.query(Street).filter(Street.id == street_id).first()
    if not street:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Street {street_id} not found",
        )

    old_value = getattr(street, field_name)
    setattr(street, field_name, value)

    # Keep the StreetName table in sync for name columns.
    lang_code = _NAME_FIELD_TO_LANG.get(field_name)
    if lang_code is not None:
        street_name = (
            db.query(StreetName)
            .filter(
                StreetName.street_id == street_id,
                StreetName.language_code == lang_code,
                StreetName.is_primary.is_(True),
            )
            .first()
        )
        if street_name:
            street_name.name = value or ""
            street_name.normalized_name = _normalize_name(value) if value else None
        elif value:
            # No primary StreetName row yet -- create one.
            db.add(
                StreetName(
                    street_id=street_id,
                    language_code=lang_code,
                    name=value,
                    normalized_name=_normalize_name(value),
                    is_primary=True,
                    source="quick_edit",
                )
            )

    # Audit log
    db.add(
        AuditLog(
            entity_type="street",
            entity_id=street_id,
            action="quick_edit",
            actor_id=user_id,
            details={
                "field": field_name,
                "old_value": old_value,
                "new_value": value,
            },
        )
    )

    db.flush()
    return street


def batch_update_streets(
    db: Session,
    updates: list[dict],
    user_id: int,
) -> list[Street]:
    """Apply several quick-edit updates inside a single transaction."""

    results: list[Street] = []
    for item in updates:
        street = update_street_field(
            db,
            street_id=item["street_id"],
            field_name=item["field_name"],
            value=item["value"],
            user_id=user_id,
        )
        results.append(street)

    db.commit()
    return results
