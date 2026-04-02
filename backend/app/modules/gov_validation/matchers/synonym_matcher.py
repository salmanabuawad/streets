import re

from sqlalchemy.orm import Session

from app.models.models import GovOfficialStreet, GovStreetSynonym


def _normalize(text: str) -> str:
    text = text.strip().lower()
    return re.sub(r"\s+", " ", text)


def find_synonym_matches(
    db: Session,
    municipality_code: str,
    name: str,
    language_code: str | None = None,
) -> list[dict]:
    """Find synonym-based matches for a street name.

    Returns a list of dicts with keys: gov_street_id, gov_street, synonym,
    language_code, confidence.
    """
    normalized = _normalize(name)
    if not normalized:
        return []

    query = (
        db.query(GovOfficialStreet, GovStreetSynonym)
        .join(
            GovStreetSynonym,
            GovStreetSynonym.gov_street_id == GovOfficialStreet.id,
        )
        .filter(GovOfficialStreet.municipality_code == municipality_code)
    )

    if language_code:
        query = query.filter(GovStreetSynonym.language_code == language_code)

    rows = query.all()

    matches: list[dict] = []
    for street, syn in rows:
        if _normalize(syn.synonym) == normalized:
            matches.append(
                {
                    "gov_street_id": street.id,
                    "gov_street": street,
                    "synonym": syn,
                    "language_code": syn.language_code,
                    "confidence": 0.85,
                }
            )

    return matches
