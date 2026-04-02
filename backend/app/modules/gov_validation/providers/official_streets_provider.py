import re

from sqlalchemy.orm import Session

from app.models.models import GovOfficialStreet


def _normalize(text: str) -> str:
    """Strip, lowercase, and collapse whitespace for comparison."""
    text = text.strip().lower()
    return re.sub(r"\s+", " ", text)


def get_official_streets(
    db: Session, municipality_code: str
) -> list[GovOfficialStreet]:
    return (
        db.query(GovOfficialStreet)
        .filter(GovOfficialStreet.municipality_code == municipality_code)
        .all()
    )


def find_by_code(
    db: Session, municipality_code: str, street_code: str
) -> GovOfficialStreet | None:
    return (
        db.query(GovOfficialStreet)
        .filter(
            GovOfficialStreet.municipality_code == municipality_code,
            GovOfficialStreet.street_code == street_code,
        )
        .first()
    )


def find_by_name(
    db: Session, municipality_code: str, name: str, language_code: str
) -> list[GovOfficialStreet]:
    """Find official streets by exact normalized name in a given language."""
    normalized = _normalize(name)
    if not normalized:
        return []

    col_map = {
        "he": GovOfficialStreet.name_he,
        "ar": GovOfficialStreet.name_ar,
        "en": GovOfficialStreet.name_en,
    }
    col = col_map.get(language_code)
    if col is None:
        return []

    candidates = (
        db.query(GovOfficialStreet)
        .filter(GovOfficialStreet.municipality_code == municipality_code)
        .filter(col.isnot(None))
        .all()
    )

    return [
        c for c in candidates if _normalize(getattr(c, f"name_{language_code}") or "") == normalized
    ]
