"""Row-level normalization for imported street data.

Operates on already-mapped dicts (keys are target field names such as
``name_he``, ``road_type``, etc.).
"""

from __future__ import annotations

import re


_MULTI_SPACE = re.compile(r"\s{2,}")
_SURROUNDING_QUOTES = re.compile(r'^["\u201c\u201d\u2018\u2019\']+|["\u201c\u201d\u2018\u2019\']+$')


def normalize_name(name: str) -> str:
    """Strip leading/trailing whitespace, collapse internal runs of
    whitespace to a single space, and remove surrounding quotation marks.
    """
    name = name.strip()
    name = _MULTI_SPACE.sub(" ", name)
    name = _SURROUNDING_QUOTES.sub("", name)
    return name.strip()


def normalize_row(
    mapped_data: dict,
    road_type_mappings: dict[str, str] | None = None,
) -> dict:
    """Return a new dict with normalised values.

    * All string values are trimmed; internal whitespace is collapsed.
    * Empty / whitespace-only strings become ``None``.
    * Name fields (``name_he``, ``name_ar``, ``name_en``) also have
      surrounding quotes stripped via :func:`normalize_name`.
    * ``road_type`` is looked up in *road_type_mappings* (a
      ``{source_lower: normalised}`` dict) when provided.
    """
    if road_type_mappings is None:
        road_type_mappings = {}

    name_fields = {"name_he", "name_ar", "name_en"}
    result: dict = {}

    for key, value in mapped_data.items():
        if not isinstance(value, str):
            result[key] = value
            continue

        # Basic whitespace normalisation
        cleaned = value.strip()
        cleaned = _MULTI_SPACE.sub(" ", cleaned)

        if not cleaned:
            result[key] = None
            continue

        # Extra name normalisation
        if key in name_fields:
            cleaned = normalize_name(cleaned)

        result[key] = cleaned

    # Road-type normalisation
    raw_road_type = result.get("road_type")
    if raw_road_type and road_type_mappings:
        lookup = raw_road_type.strip().lower()
        result["road_type"] = road_type_mappings.get(lookup, raw_road_type)

    return result
