import re

from sqlalchemy.orm import Session

from app.models.models import GovOfficialStreet, GovStreetSynonym


def _normalize(text: str) -> str:
    text = text.strip().lower()
    return re.sub(r"\s+", " ", text)


def get_synonyms_for_street(
    db: Session, gov_street_id: int
) -> list[GovStreetSynonym]:
    return (
        db.query(GovStreetSynonym)
        .filter(GovStreetSynonym.gov_street_id == gov_street_id)
        .all()
    )


def find_by_synonym(
    db: Session, municipality_code: str, synonym_text: str
) -> list[tuple[GovOfficialStreet, GovStreetSynonym]]:
    """Find official streets that have a synonym matching the given text.

    Returns a list of (GovOfficialStreet, GovStreetSynonym) tuples.
    """
    normalized = _normalize(synonym_text)
    if not normalized:
        return []

    rows = (
        db.query(GovOfficialStreet, GovStreetSynonym)
        .join(
            GovStreetSynonym,
            GovStreetSynonym.gov_street_id == GovOfficialStreet.id,
        )
        .filter(GovOfficialStreet.municipality_code == municipality_code)
        .all()
    )

    return [
        (street, syn)
        for street, syn in rows
        if _normalize(syn.synonym) == normalized
    ]
