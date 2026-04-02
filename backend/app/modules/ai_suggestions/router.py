from __future__ import annotations

import re
import unicodedata
from collections import defaultdict
from difflib import SequenceMatcher

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.models import Street, StreetName, User

from .schemas import (
    CategorySuggestion,
    DuplicateGroup,
    DuplicateStreetRef,
    NameSuggestion,
    SuggestCategoriesIn,
    SuggestCategoriesOut,
    SuggestDuplicatesIn,
    SuggestDuplicatesOut,
    SuggestNamesIn,
    SuggestNamesOut,
)

router = APIRouter()


# ── Helpers ──────────────────────────────────────────────────────────────────

# Simple transliteration tables (Hebrew -> Latin, Arabic -> Latin).
# These are approximate phonetic mappings for rule-based suggestions.
_HE_TO_LATIN: dict[str, str] = {
    "\u05d0": "",     # alef
    "\u05d1": "b",    # bet
    "\u05d2": "g",    # gimel
    "\u05d3": "d",    # dalet
    "\u05d4": "h",    # he
    "\u05d5": "v",    # vav
    "\u05d6": "z",    # zayin
    "\u05d7": "ch",   # chet
    "\u05d8": "t",    # tet
    "\u05d9": "y",    # yod
    "\u05da": "k",    # kaf sofit
    "\u05db": "k",    # kaf
    "\u05dc": "l",    # lamed
    "\u05dd": "m",    # mem sofit
    "\u05de": "m",    # mem
    "\u05df": "n",    # nun sofit
    "\u05e0": "n",    # nun
    "\u05e1": "s",    # samekh
    "\u05e2": "",     # ayin
    "\u05e3": "f",    # pe sofit
    "\u05e4": "p",    # pe
    "\u05e5": "tz",   # tsadi sofit
    "\u05e6": "tz",   # tsadi
    "\u05e7": "k",    # qof
    "\u05e8": "r",    # resh
    "\u05e9": "sh",   # shin
    "\u05ea": "t",    # tav
}

_AR_TO_LATIN: dict[str, str] = {
    "\u0627": "a",    # alif
    "\u0628": "b",    # ba
    "\u062a": "t",    # ta
    "\u062b": "th",   # tha
    "\u062c": "j",    # jim
    "\u062d": "h",    # ha
    "\u062e": "kh",   # kha
    "\u062f": "d",    # dal
    "\u0630": "dh",   # dhal
    "\u0631": "r",    # ra
    "\u0632": "z",    # zay
    "\u0633": "s",    # sin
    "\u0634": "sh",   # shin
    "\u0635": "s",    # sad
    "\u0636": "d",    # dad
    "\u0637": "t",    # ta
    "\u0638": "z",    # za
    "\u0639": "'",    # ain
    "\u063a": "gh",   # ghain
    "\u0641": "f",    # fa
    "\u0642": "q",    # qaf
    "\u0643": "k",    # kaf
    "\u0644": "l",    # lam
    "\u0645": "m",    # mim
    "\u0646": "n",    # nun
    "\u0647": "h",    # ha
    "\u0648": "w",    # waw
    "\u064a": "y",    # ya
    "\u0629": "a",    # ta marbuta
}


def _transliterate_he(text: str) -> str:
    """Rough Hebrew-to-Latin transliteration."""
    result: list[str] = []
    for ch in text:
        if ch in _HE_TO_LATIN:
            result.append(_HE_TO_LATIN[ch])
        elif ch == " ":
            result.append(" ")
        elif ch == "-":
            result.append("-")
        elif ch == "'":
            result.append("'")
        # Skip niqqud and other marks.
    return "".join(result).strip()


def _transliterate_ar(text: str) -> str:
    """Rough Arabic-to-Latin transliteration."""
    result: list[str] = []
    for ch in text:
        if ch in _AR_TO_LATIN:
            result.append(_AR_TO_LATIN[ch])
        elif ch == " ":
            result.append(" ")
        elif ch == "-":
            result.append("-")
    return "".join(result).strip()


def _normalize(name: str) -> str:
    """Normalize a street name for duplicate detection."""
    name = name.strip().lower()
    name = unicodedata.normalize("NFKD", name)
    # Collapse whitespace.
    name = re.sub(r"\s+", " ", name)
    return name


# ── Suggest Names ────────────────────────────────────────────────────────────


@router.post("/suggest-names", response_model=SuggestNamesOut)
def suggest_names(
    body: SuggestNamesIn,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    street: Street | None = None
    if body.street_id:
        street = db.query(Street).filter(Street.id == body.street_id).first()
        if not street:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Street {body.street_id} not found",
            )

    suggestions: list[NameSuggestion] = []

    # Gather existing names.
    has_he = street.name_he if street else None
    has_ar = street.name_ar if street else None
    has_en = street.name_en if street else None

    for lang in body.language_codes:
        if lang == "ar" and not has_ar and has_he:
            # We cannot truly transliterate Hebrew -> Arabic without AI,
            # but we can suggest the romanised form as a placeholder.
            roman = _transliterate_he(has_he)
            if roman:
                suggestions.append(
                    NameSuggestion(
                        language_code="ar",
                        suggested_name=roman,
                        confidence=0.3,
                        source="transliteration_rule",
                    )
                )

        elif lang == "he" and not has_he and has_ar:
            roman = _transliterate_ar(has_ar)
            if roman:
                suggestions.append(
                    NameSuggestion(
                        language_code="he",
                        suggested_name=roman,
                        confidence=0.3,
                        source="transliteration_rule",
                    )
                )

        elif lang == "en":
            if not has_en:
                # Prefer romanisation from Hebrew, fallback to Arabic.
                source_name = has_he or has_ar
                if source_name:
                    if has_he:
                        roman = _transliterate_he(has_he)
                    else:
                        roman = _transliterate_ar(has_ar)  # type: ignore[arg-type]
                    if roman:
                        # Title-case for English.
                        suggested = roman.title()
                        suggestions.append(
                            NameSuggestion(
                                language_code="en",
                                suggested_name=suggested,
                                confidence=0.5,
                                source="transliteration_rule",
                            )
                        )

    return SuggestNamesOut(street_id=body.street_id, suggestions=suggestions)


# ── Suggest Duplicates ───────────────────────────────────────────────────────

_SIMILARITY_THRESHOLD = 0.85


@router.post("/suggest-duplicates", response_model=SuggestDuplicatesOut)
def suggest_duplicates(
    body: SuggestDuplicatesIn,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    streets = (
        db.query(Street)
        .filter(Street.municipality_id == body.municipality_id)
        .all()
    )

    # Build normalised index.
    entries: list[tuple[Street, str]] = []
    for s in streets:
        norm = _normalize(s.name_he) if s.name_he else ""
        if norm:
            entries.append((s, norm))

    # Group exact normalized matches first.
    exact_groups: dict[str, list[tuple[Street, str]]] = defaultdict(list)
    for s, norm in entries:
        exact_groups[norm].append((s, norm))

    groups: list[DuplicateGroup] = []
    seen_ids: set[int] = set()

    # Report exact duplicates.
    for norm_key, members in exact_groups.items():
        if len(members) > 1:
            refs = [
                DuplicateStreetRef(
                    street_id=s.id,
                    name_he=s.name_he,
                    name_ar=s.name_ar,
                    name_en=s.name_en,
                    normalized=n,
                )
                for s, n in members
            ]
            groups.append(
                DuplicateGroup(
                    canonical=norm_key,
                    similarity=1.0,
                    streets=refs,
                )
            )
            for s, _ in members:
                seen_ids.add(s.id)

    # Fuzzy pass for remaining streets.
    remaining = [(s, n) for s, n in entries if s.id not in seen_ids]
    matched: set[int] = set()

    for i, (s1, n1) in enumerate(remaining):
        if s1.id in matched:
            continue
        cluster: list[tuple[Street, str]] = [(s1, n1)]
        for j in range(i + 1, len(remaining)):
            s2, n2 = remaining[j]
            if s2.id in matched:
                continue
            ratio = SequenceMatcher(None, n1, n2).ratio()
            if ratio >= _SIMILARITY_THRESHOLD:
                cluster.append((s2, n2))
                matched.add(s2.id)
        if len(cluster) > 1:
            matched.add(s1.id)
            refs = [
                DuplicateStreetRef(
                    street_id=s.id,
                    name_he=s.name_he,
                    name_ar=s.name_ar,
                    name_en=s.name_en,
                    normalized=n,
                )
                for s, n in cluster
            ]
            # Use the lowest pairwise similarity in the cluster as the group score.
            min_sim = min(
                SequenceMatcher(None, cluster[0][1], c[1]).ratio()
                for c in cluster[1:]
            )
            groups.append(
                DuplicateGroup(
                    canonical=n1,
                    similarity=round(min_sim, 3),
                    streets=refs,
                )
            )

    return SuggestDuplicatesOut(municipality_id=body.municipality_id, groups=groups)


# ── Suggest Categories ───────────────────────────────────────────────────────

# Pattern -> (category_code, label)
_CATEGORY_PATTERNS: list[tuple[str, str, str]] = [
    ("\u05e9\u05d3\u05e8\u05d5\u05ea", "boulevard", "Boulevard / Sderot"),           # שדרות
    ("\u05e9\u05d3\u05e8\u05d4", "boulevard", "Boulevard / Sderot"),                  # שדרה
    ("\u05db\u05d1\u05d9\u05e9", "highway", "Highway / Kvish"),                       # כביש
    ("\u05d3\u05e8\u05da", "road", "Road / Derekh"),                                  # דרך
    ("\u05e8\u05d7\u05d5\u05d1", "street", "Street / Rehov"),                         # רחוב
    ("\u05e8\u05d7'", "street", "Street / Rehov"),                                     # רח'
    ("\u05e1\u05de\u05d8\u05d4", "alley", "Alley / Simta"),                           # סמטה
    ("\u05e1\u05de\u05d8", "alley", "Alley / Simta"),                                 # סמט
    ("\u05de\u05e2\u05d1\u05e8", "passage", "Passage / Ma'avar"),                     # מעבר
    ("\u05db\u05d9\u05db\u05e8", "square", "Square / Kikar"),                         # כיכר
    ("\u05de\u05d3\u05e8\u05d7\u05d5\u05ea", "stairs", "Stairs / Madrekhot"),         # מדרחות
    ("\u05de\u05d3\u05e8\u05d7\u05d5\u05d1", "pedestrian_mall", "Pedestrian Mall / Midrakhov"),  # מדרחוב
    ("\u05de\u05e9\u05e2\u05d5\u05dc", "path", "Path / Mish'ol"),                     # משעול
    ("\u05d8\u05d9\u05d9\u05dc\u05ea", "promenade", "Promenade / Tayelet"),           # טיילת
]


@router.post("/suggest-categories", response_model=SuggestCategoriesOut)
def suggest_categories(
    body: SuggestCategoriesIn,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    street = db.query(Street).filter(Street.id == body.street_id).first()
    if not street:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Street {body.street_id} not found",
        )

    suggestions: list[CategorySuggestion] = []
    name = street.name_he or ""

    for pattern, code, label in _CATEGORY_PATTERNS:
        if pattern in name:
            suggestions.append(
                CategorySuggestion(
                    category_code=code,
                    category_label=label,
                    confidence=0.9,
                    matched_pattern=pattern,
                )
            )

    # If nothing matched, default to generic "street".
    if not suggestions:
        suggestions.append(
            CategorySuggestion(
                category_code="street",
                category_label="Street / Rehov",
                confidence=0.4,
                matched_pattern="(default)",
            )
        )

    return SuggestCategoriesOut(street_id=body.street_id, suggestions=suggestions)
