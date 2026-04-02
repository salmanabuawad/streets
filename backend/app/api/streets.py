from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.models import Street, User
from app.schemas.core import StreetOut

router = APIRouter()

@router.get('', response_model=list[StreetOut])
def list_streets(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    streets = db.query(Street).all()
    return [StreetOut(
        id=s.id,
        municipality_id=s.municipality_id,
        municipality_name=s.municipality.name_he,
        official_code=s.official_code,
        name_he=s.name_he,
        name_ar=s.name_ar,
        name_en=s.name_en,
        status=s.status,
        created_at=s.created_at,
    ) for s in streets]
