import re

from sqlalchemy.orm import Session

from app.modules.gov_validation.providers.official_streets_provider import (
    find_by_code,
    find_by_name,
)
from app.modules.gov_validation.matchers.synonym_matcher import (
    find_synonym_matches,
)


def _normalize(text: str) -> str:
    text = text.strip().lower()
    return re.sub(r"\s+", " ", text)


def match_row_to_official(
    db: Session, municipality_code: str, mapped_data: dict
) -> dict:
    """Match a single import row against the official government streets registry.

    Deterministic matching order:
      1. official_number (street_code)
      2. exact name_he
      3. exact name_ar
      4. exact name_en
      5. synonym match (all languages)
      6. no_match

    Returns a dict with keys:
      status, matched_id, match_method, confidence_score, details
    """
    official_number = _normalize(mapped_data.get("official_number", "") or "")
    name_he = _normalize(mapped_data.get("name_he", "") or "")
    name_ar = _normalize(mapped_data.get("name_ar", "") or "")
    name_en = _normalize(mapped_data.get("name_en", "") or "")

    # Step 1: match by official number / street code
    if official_number:
        hit = find_by_code(db, municipality_code, official_number)
        if hit:
            return {
                "status": "exact_match",
                "matched_id": hit.id,
                "match_method": "official_number",
                "confidence_score": 1.0,
                "details": {
                    "matched_street_code": hit.street_code,
                    "matched_name_he": hit.name_he,
                },
            }

    # Step 2-4: exact name matches (HE -> AR -> EN)
    for lang_code, name_val in [("he", name_he), ("ar", name_ar), ("en", name_en)]:
        if not name_val:
            continue
        hits = find_by_name(db, municipality_code, name_val, lang_code)
        if len(hits) == 1:
            hit = hits[0]
            return {
                "status": "exact_match",
                "matched_id": hit.id,
                "match_method": f"exact_name_{lang_code}",
                "confidence_score": 1.0,
                "details": {
                    "matched_name_he": hit.name_he,
                    "matched_language": lang_code,
                },
            }
        if len(hits) > 1:
            return {
                "status": "ambiguous",
                "matched_id": None,
                "match_method": f"exact_name_{lang_code}",
                "confidence_score": 0.0,
                "details": {
                    "candidate_count": len(hits),
                    "candidates": [
                        {"id": h.id, "name_he": h.name_he} for h in hits[:10]
                    ],
                    "matched_language": lang_code,
                },
            }

    # Step 5: synonym match across all provided names
    all_synonym_hits: list[dict] = []
    for lang_code, name_val in [("he", name_he), ("ar", name_ar), ("en", name_en)]:
        if not name_val:
            continue
        syn_matches = find_synonym_matches(db, municipality_code, name_val, lang_code)
        all_synonym_hits.extend(syn_matches)

    if all_synonym_hits:
        # Deduplicate by gov_street_id
        seen: dict[int, dict] = {}
        for m in all_synonym_hits:
            gid = m["gov_street_id"]
            if gid not in seen or m["confidence"] > seen[gid]["confidence"]:
                seen[gid] = m

        unique = list(seen.values())
        if len(unique) == 1:
            best = unique[0]
            return {
                "status": "synonym_match",
                "matched_id": best["gov_street_id"],
                "match_method": f"synonym_{best['language_code']}",
                "confidence_score": best["confidence"],
                "details": {
                    "matched_name_he": best["gov_street"].name_he,
                    "synonym_text": best["synonym"].synonym,
                    "synonym_language": best["language_code"],
                },
            }
        # Multiple distinct official streets matched via synonyms
        return {
            "status": "ambiguous",
            "matched_id": None,
            "match_method": "synonym_multiple",
            "confidence_score": 0.0,
            "details": {
                "candidate_count": len(unique),
                "candidates": [
                    {
                        "id": m["gov_street_id"],
                        "name_he": m["gov_street"].name_he,
                        "synonym": m["synonym"].synonym,
                    }
                    for m in unique[:10]
                ],
            },
        }

    # Step 6: no match
    return {
        "status": "no_match",
        "matched_id": None,
        "match_method": None,
        "confidence_score": 0.0,
        "details": {
            "searched_names": {
                k: v
                for k, v in {"he": name_he, "ar": name_ar, "en": name_en}.items()
                if v
            }
        },
    }
