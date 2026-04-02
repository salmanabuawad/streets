from sqlalchemy.orm import Session

from app.models.models import Municipality, ValidationIssue


def check_municipality_valid(db: Session, municipality_id: int) -> list[dict]:
    """Return a list of validation-issue dicts for municipality-level problems."""
    issues: list[dict] = []

    muni = db.query(Municipality).filter(Municipality.id == municipality_id).first()
    if muni is None:
        issues.append(
            {
                "entity_type": "municipality",
                "entity_id": municipality_id,
                "issue_type": "municipality_not_found",
                "severity": "error",
                "details": {"municipality_id": municipality_id},
            }
        )
        return issues

    if not muni.is_active:
        issues.append(
            {
                "entity_type": "municipality",
                "entity_id": municipality_id,
                "issue_type": "municipality_inactive",
                "severity": "error",
                "details": {"name": muni.name_he},
            }
        )

    if not muni.authority_code:
        issues.append(
            {
                "entity_type": "municipality",
                "entity_id": municipality_id,
                "issue_type": "missing_authority_code",
                "severity": "warning",
                "details": {"name": muni.name_he},
            }
        )

    return issues


def check_authority_code(db: Session, municipality_id: int) -> list[dict]:
    """Verify the authority code is present and unique."""
    issues: list[dict] = []

    muni = db.query(Municipality).filter(Municipality.id == municipality_id).first()
    if muni is None:
        return [
            {
                "entity_type": "municipality",
                "entity_id": municipality_id,
                "issue_type": "municipality_not_found",
                "severity": "error",
                "details": {"municipality_id": municipality_id},
            }
        ]

    if not muni.authority_code:
        issues.append(
            {
                "entity_type": "municipality",
                "entity_id": municipality_id,
                "issue_type": "missing_authority_code",
                "severity": "warning",
                "details": {"name": muni.name_he},
            }
        )
        return issues

    duplicates = (
        db.query(Municipality)
        .filter(
            Municipality.authority_code == muni.authority_code,
            Municipality.id != municipality_id,
        )
        .count()
    )
    if duplicates > 0:
        issues.append(
            {
                "entity_type": "municipality",
                "entity_id": municipality_id,
                "issue_type": "duplicate_authority_code",
                "severity": "error",
                "details": {
                    "authority_code": muni.authority_code,
                    "duplicate_count": duplicates,
                },
            }
        )

    return issues
