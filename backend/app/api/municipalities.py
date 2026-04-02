from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.models import Municipality, User
from app.schemas.core import MunicipalityOut

router = APIRouter()

@router.get('', response_model=list[MunicipalityOut])
def list_municipalities(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.query(Municipality).order_by(Municipality.name_he).all()
