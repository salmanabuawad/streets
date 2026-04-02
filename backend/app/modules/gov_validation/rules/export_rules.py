from sqlalchemy.orm import Session

from app.models.models import Municipality, Street, StreetName, ValidationIssue


def check_export_ready(db: Session, street_id: int) -> list[dict]:
    """Check whether a street is ready for government export.

    Checks performed:
      1. Street exists
      2. Municipality is valid and active
      3. At least one name is present (Hebrew required)
      4. No open blocking validation issues
      5. Workflow status is approved
    """
    issues: list[dict] = []

    street = db.query(Street).filter(Street.id == street_id).first()
    if street is None:
        return [
            {
                "entity_type": "street",
                "entity_id": street_id,
                "issue_type": "street_not_found",
                "severity": "error",
                "details": {"street_id": street_id},
            }
        ]

    # Check municipality
    muni = (
        db.query(Municipality)
        .filter(Municipality.id == street.municipality_id)
        .first()
    )
    if muni is None:
        issues.append(
            {
                "entity_type": "street",
                "entity_id": street_id,
                "issue_type": "municipality_not_found",
                "severity": "error",
                "details": {"municipality_id": street.municipality_id},
            }
        )
    elif not muni.is_active:
        issues.append(
            {
                "entity_type": "street",
                "entity_id": street_id,
                "issue_type": "municipality_inactive",
                "severity": "error",
                "details": {"municipality_name": muni.name_he},
            }
        )

    # Check names present
    if not street.name_he:
        issues.append(
            {
                "entity_type": "street",
                "entity_id": street_id,
                "issue_type": "missing_name_he",
                "severity": "error",
                "details": {"message": "Hebrew name is required for export"},
            }
        )

    # Check for StreetName records as well (belt-and-suspenders)
    name_count = (
        db.query(StreetName)
        .filter(StreetName.street_id == street_id)
        .count()
    )
    if name_count == 0:
        issues.append(
            {
                "entity_type": "street",
                "entity_id": street_id,
                "issue_type": "no_street_names",
                "severity": "warning",
                "details": {
                    "message": "No StreetName records found; only flat name columns present"
                },
            }
        )

    # Check no open blocking validation issues
    open_blockers = (
        db.query(ValidationIssue)
        .filter(
            ValidationIssue.entity_type == "street",
            ValidationIssue.entity_id == street_id,
            ValidationIssue.severity == "error",
            ValidationIssue.status == "open",
        )
        .count()
    )
    if open_blockers > 0:
        issues.append(
            {
                "entity_type": "street",
                "entity_id": street_id,
                "issue_type": "open_blocking_issues",
                "severity": "error",
                "details": {"open_error_count": open_blockers},
            }
        )

    # Check workflow approved
    if street.workflow_status != "approved":
        issues.append(
            {
                "entity_type": "street",
                "entity_id": street_id,
                "issue_type": "workflow_not_approved",
                "severity": "error",
                "details": {
                    "current_status": street.workflow_status,
                    "required_status": "approved",
                },
            }
        )

    return issues
