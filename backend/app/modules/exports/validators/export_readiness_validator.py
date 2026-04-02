"""Export readiness validation.

Checks whether a municipality's streets are ready for export by verifying
required data completeness and status constraints.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models.models import Municipality, Street, ValidationIssue


def check_export_readiness(
    db: Session,
    municipality_id: int,
    filters: dict[str, Any] | None = None,
) -> dict:
    """Check whether streets in a municipality are ready to export.

    Returns a dict matching the ExportReadinessResult schema:
    ``{"total": int, "ready": int, "not_ready": int, "issues": [...]}``.
    """
    filters = filters or {}

    municipality = (
        db.query(Municipality).filter(Municipality.id == municipality_id).first()
    )
    if municipality is None:
        return {
            "total": 0,
            "ready": 0,
            "not_ready": 0,
            "issues": [
                {
                    "street_id": None,
                    "issue_type": "municipality_not_found",
                    "message": f"Municipality {municipality_id} does not exist",
                }
            ],
        }

    query = db.query(Street).filter(Street.municipality_id == municipality_id)

    # Apply optional status filter
    status_filter = filters.get("status")
    if status_filter:
        query = query.filter(Street.status == status_filter)

    streets = query.all()
    total = len(streets)
    issues: list[dict] = []
    ready_count = 0

    for street in streets:
        street_ready = True

        # Must have Hebrew name
        if not street.name_he or not street.name_he.strip():
            issues.append(
                {
                    "street_id": street.id,
                    "issue_type": "missing_name_he",
                    "message": f"Street {street.id} is missing Hebrew name",
                }
            )
            street_ready = False

        # Gov export requires gov validation to be approved
        if filters.get("export_type") == "gov":
            if street.gov_validation_status not in ("approved", "exact_match", "synonym_match"):
                issues.append(
                    {
                        "street_id": street.id,
                        "issue_type": "gov_validation_incomplete",
                        "message": (
                            f"Street {street.id} gov validation status is "
                            f"'{street.gov_validation_status}'"
                        ),
                    }
                )
                street_ready = False

        # Check for open blocking validation issues
        blocking = (
            db.query(ValidationIssue)
            .filter(
                ValidationIssue.entity_type == "street",
                ValidationIssue.entity_id == street.id,
                ValidationIssue.severity == "error",
                ValidationIssue.status == "open",
            )
            .count()
        )
        if blocking > 0:
            issues.append(
                {
                    "street_id": street.id,
                    "issue_type": "blocking_validation_issues",
                    "message": (
                        f"Street {street.id} has {blocking} open blocking validation issue(s)"
                    ),
                }
            )
            street_ready = False

        if street_ready:
            ready_count += 1

    return {
        "total": total,
        "ready": ready_count,
        "not_ready": total - ready_count,
        "issues": issues,
    }
