from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.models import Municipality, PublicPlace, Street, User
from app.schemas.core import DashboardStats

router = APIRouter()

@router.get('/stats', response_model=DashboardStats)
def stats(db: Session = Depends(get_db), _: User = Depends(get_current_user)) -> DashboardStats:
    return DashboardStats(
        municipality_count=db.query(func.count(Municipality.id)).scalar() or 0,
        street_count=db.query(func.count(Street.id)).scalar() or 0,
        place_count=db.query(func.count(PublicPlace.id)).scalar() or 0,
        pending_proposals=(db.query(func.count(Street.id)).filter(Street.status == 'pending').scalar() or 0) + (db.query(func.count(PublicPlace.id)).filter(PublicPlace.status == 'pending').scalar() or 0),
    )
