"""Government-ready export formatter.

Produces a CSV with the exact columns required by Israeli government
street-name submission process.
"""

from __future__ import annotations

import csv
import io

_GOV_COLUMNS = [
    "official_number",
    "municipality_code",
    "name_he",
    "name_ar",
    "name_en",
    "road_type",
    "status",
    "gov_validation_status",
]


def format_gov_export(streets: list[dict], municipality) -> bytes:
    """Return a government-formatted CSV as bytes (UTF-8 with BOM).

    Parameters
    ----------
    streets:
        List of dicts with street data.
    municipality:
        Municipality ORM object (used to stamp municipality_code on every row).

    Returns
    -------
    bytes
        CSV content suitable for government submission.
    """
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=_GOV_COLUMNS, extrasaction="ignore")
    writer.writeheader()

    muni_code = municipality.code or municipality.authority_code or ""

    for street in streets:
        row = {
            "official_number": street.get("official_number", ""),
            "municipality_code": muni_code,
            "name_he": street.get("name_he", ""),
            "name_ar": street.get("name_ar", ""),
            "name_en": street.get("name_en", ""),
            "road_type": street.get("road_type", ""),
            "status": street.get("status", ""),
            "gov_validation_status": street.get("gov_validation_status", ""),
        }
        writer.writerow(row)

    return b"\xef\xbb\xbf" + buf.getvalue().encode("utf-8")
