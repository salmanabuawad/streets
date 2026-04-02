import csv
import io
from fastapi import APIRouter, Depends, Form, HTTPException, UploadFile, File, status
from sqlalchemy.orm import Session
from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.models import Municipality, Street, User
from app.schemas.core import ImportResult, StreetOut

router = APIRouter()

@router.get('', response_model=list[StreetOut])
def list_streets(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    streets = db.query(Street).all()
    return [StreetOut(
        id=s.id,
        municipality_id=s.municipality_id,
        municipality_name=s.municipality.name_he,
        official_code=s.official_number,
        name_he=s.name_he,
        name_ar=s.name_ar,
        name_en=s.name_en,
        status=s.status,
        created_at=s.created_at,
    ) for s in streets]


# Column header mapping (lowercase stripped -> model field)
_HEADER_MAP = {
    '#': '_row_num',
    'official #': 'official_number',
    'name he': 'name_he',
    'name ar': 'name_ar',
    'name en': 'name_en',
    'type': 'notes',
}


def _normalize_header(h: str) -> str | None:
    return _HEADER_MAP.get(h.strip().strip('"').lower())


def _parse_csv(raw: bytes) -> list[dict[str, str]]:
    # Try UTF-8 first, then cp1255 for Israeli government files
    for enc in ('utf-8-sig', 'utf-8', 'cp1255', 'latin-1'):
        try:
            text = raw.decode(enc)
            break
        except (UnicodeDecodeError, ValueError):
            continue
    else:
        raise HTTPException(status_code=400, detail='Cannot decode file encoding')

    reader = csv.DictReader(io.StringIO(text))
    rows: list[dict[str, str]] = []
    for raw_row in reader:
        row: dict[str, str] = {}
        for col, val in raw_row.items():
            field = _normalize_header(col or '')
            if field and field != '_row_num':
                row[field] = (val or '').strip().strip('"')
        rows.append(row)
    return rows


def _parse_xlsx(raw: bytes) -> list[dict[str, str]]:
    import openpyxl
    wb = openpyxl.load_workbook(io.BytesIO(raw), data_only=True, read_only=True)
    ws = wb.active
    rows_iter = ws.iter_rows(values_only=True)
    headers_raw = next(rows_iter, None)
    if not headers_raw:
        return []
    fields = [_normalize_header(str(h or '')) for h in headers_raw]

    rows: list[dict[str, str]] = []
    for vals in rows_iter:
        row: dict[str, str] = {}
        for field, val in zip(fields, vals):
            if field and field != '_row_num':
                row[field] = str(val or '').strip()
        rows.append(row)
    wb.close()
    return rows


@router.post('/import', response_model=ImportResult)
async def import_streets(
    file: UploadFile = File(...),
    municipality_id: int = Form(...),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> ImportResult:
    # Validate municipality
    muni = db.query(Municipality).filter(Municipality.id == municipality_id).first()
    if not muni:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Municipality not found')

    raw = await file.read()
    filename = (file.filename or '').lower()

    if filename.endswith(('.xlsx', '.xls')):
        rows = _parse_xlsx(raw)
    elif filename.endswith('.csv'):
        rows = _parse_csv(raw)
    else:
        raise HTTPException(status_code=400, detail='Unsupported file type. Use .csv or .xlsx')

    imported = 0
    skipped = 0
    errors: list[str] = []

    for i, row in enumerate(rows, start=2):  # start=2 because row 1 is header
        name_he = row.get('name_he', '').strip()
        name_ar = row.get('name_ar', '').strip()
        name_en = row.get('name_en', '').strip()

        # Fallback for required name_he: use any available name, or road type
        if not name_he:
            road_type = row.get('notes', '').strip() or row.get('road_type', '').strip()
            name_he = name_ar or name_en or road_type or f'unnamed_{i}'

        street = Street(
            municipality_id=municipality_id,
            official_number=row.get('official_number', '').strip() or None,
            name_he=name_he,
            name_ar=name_ar or None,
            name_en=name_en or None,
            notes=row.get('notes', '').strip() or None,
            status='approved',
        )
        db.add(street)
        imported += 1

    try:
        db.commit()
    except Exception as e:
        db.rollback()
        errors.append(f'Database error: {str(e)[:200]}')

    return ImportResult(imported=imported, skipped=skipped, errors=errors)
