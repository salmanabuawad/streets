"""Excel (XLSX) export formatter using openpyxl."""

from __future__ import annotations

import io

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill

_COLUMNS = [
    ("id", "ID"),
    ("official_number", "Official #"),
    ("name_he", "Name (Hebrew)"),
    ("name_ar", "Name (Arabic)"),
    ("name_en", "Name (English)"),
    ("road_type", "Road Type"),
    ("status", "Status"),
    ("gov_validation_status", "Gov Validation"),
    ("map_link_status", "Map Link"),
    ("municipality_name", "Municipality"),
    ("municipality_code", "Municipality Code"),
]


def format_streets_xlsx(streets: list[dict]) -> bytes:
    """Return an XLSX workbook as bytes.

    Parameters
    ----------
    streets:
        List of dicts with street data.

    Returns
    -------
    bytes
        Binary content of the .xlsx file.
    """
    wb = Workbook()
    ws = wb.active
    ws.title = "Streets"

    # Header row
    header_font = Font(bold=True)
    header_fill = PatternFill(start_color="D9E1F2", end_color="D9E1F2", fill_type="solid")

    for col_idx, (_, header_label) in enumerate(_COLUMNS, start=1):
        cell = ws.cell(row=1, column=col_idx, value=header_label)
        cell.font = header_font
        cell.fill = header_fill

    # Data rows
    for row_idx, street in enumerate(streets, start=2):
        for col_idx, (key, _) in enumerate(_COLUMNS, start=1):
            ws.cell(row=row_idx, column=col_idx, value=street.get(key))

    # Auto-fit column widths (approximate)
    for col_idx, (key, header_label) in enumerate(_COLUMNS, start=1):
        max_len = len(header_label)
        for street in streets[:100]:  # sample first 100 rows for width
            val = str(street.get(key) or "")
            if len(val) > max_len:
                max_len = len(val)
        ws.column_dimensions[ws.cell(row=1, column=col_idx).column_letter].width = min(
            max_len + 2, 50
        )

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
