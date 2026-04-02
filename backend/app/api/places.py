from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.models import PublicPlace, User
from app.schemas.core import PublicPlaceOut

router = APIRouter()

@router.get('', response_model=list[PublicPlaceOut])
def list_places(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    places = db.query(PublicPlace).all()
    return [PublicPlaceOut(
        id=p.id,
        municipality_id=p.municipality_id,
        municipality_name=p.municipality.name_he,
        category=p.category,
        name_he=p.name_he,
        name_ar=p.name_ar,
        name_en=p.name_en,
        status=p.status,
        created_at=p.created_at,
    ) for p in places]
