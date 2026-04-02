"""CSV export formatter.

Produces a UTF-8 CSV with BOM so that Excel on Windows opens it correctly
with Hebrew / Arabic characters.
"""

from __future__ import annotations

import csv
import io

# Column order for the standard street export
_COLUMNS = [
    "id",
    "official_number",
    "name_he",
    "name_ar",
    "name_en",
    "road_type",
    "status",
    "gov_validation_status",
    "map_link_status",
    "municipality_name",
    "municipality_code",
]


def format_streets_csv(streets: list[dict]) -> bytes:
    """Return a UTF-8-BOM encoded CSV as bytes.

    Parameters
    ----------
    streets:
        List of dicts with street data.  Keys should match ``_COLUMNS``.

    Returns
    -------
    bytes
        CSV content with BOM prefix, ready to be saved or streamed.
    """
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=_COLUMNS, extrasaction="ignore")
    writer.writeheader()
    for row in streets:
        writer.writerow(row)

    # UTF-8 BOM + content
    return b"\xef\xbb\xbf" + buf.getvalue().encode("utf-8")
