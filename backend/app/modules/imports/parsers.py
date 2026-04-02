"""File parsers for CSV and XLSX import files.

Each parser accepts raw bytes and returns a list of dicts whose keys are the
original column headers exactly as they appear in the file.  No mapping or
normalization is performed here.
"""

from __future__ import annotations

import csv
import io
from typing import Any


_ENCODINGS = ("utf-8-sig", "utf-8", "cp1255", "latin-1")


def parse_csv(raw_bytes: bytes) -> list[dict[str, Any]]:
    """Decode *raw_bytes* as CSV trying several encodings in order.

    Returns a list of row-dicts with the original header strings as keys.
    Values are stripped strings; completely empty values become empty strings
    (the normalizer converts those to ``None`` later).
    """
    text: str | None = None
    for enc in _ENCODINGS:
        try:
            text = raw_bytes.decode(enc)
            break
        except (UnicodeDecodeError, ValueError):
            continue

    if text is None:
        raise ValueError(
            "Cannot decode CSV file. Tried encodings: "
            + ", ".join(_ENCODINGS)
        )

    reader = csv.DictReader(io.StringIO(text))
    rows: list[dict[str, Any]] = []
    for raw_row in reader:
        row: dict[str, Any] = {}
        for col, val in raw_row.items():
            if col is None:
                continue
            row[col.strip()] = (val or "").strip()
        rows.append(row)
    return rows


def parse_xlsx(raw_bytes: bytes) -> list[dict[str, Any]]:
    """Parse an XLSX workbook (first/active sheet) from *raw_bytes*.

    Returns a list of row-dicts with original header strings as keys.
    """
    import openpyxl

    wb = openpyxl.load_workbook(
        io.BytesIO(raw_bytes), data_only=True, read_only=True
    )
    ws = wb.active
    if ws is None:
        wb.close()
        return []

    rows_iter = ws.iter_rows(values_only=True)
    headers_raw = next(rows_iter, None)
    if not headers_raw:
        wb.close()
        return []

    # Build header list, skipping columns with no header
    headers: list[tuple[int, str]] = []
    for idx, h in enumerate(headers_raw):
        if h is not None:
            headers.append((idx, str(h).strip()))

    rows: list[dict[str, Any]] = []
    for vals in rows_iter:
        row: dict[str, Any] = {}
        for col_idx, header in headers:
            val = vals[col_idx] if col_idx < len(vals) else None
            row[header] = str(val).strip() if val is not None else ""
        rows.append(row)

    wb.close()
    return rows
