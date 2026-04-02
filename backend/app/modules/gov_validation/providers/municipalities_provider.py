from sqlalchemy.orm import Session

from app.models.models import Municipality


def validate_municipality(db: Session, municipality_id: int) -> tuple[bool, str]:
    """Check whether a municipality is valid for gov-validation workflows.

    Returns (is_valid, message).
    """
    muni = db.query(Municipality).filter(Municipality.id == municipality_id).first()
    if muni is None:
        return False, f"Municipality {municipality_id} not found"
    if not muni.is_active:
        return False, f"Municipality '{muni.name_he}' is inactive"
    if not muni.authority_code:
        return False, f"Municipality '{muni.name_he}' has no authority code"
    return True, "ok"


def find_by_authority_code(db: Session, code: str) -> Municipality | None:
    return (
        db.query(Municipality)
        .filter(Municipality.authority_code == code)
        .first()
    )
