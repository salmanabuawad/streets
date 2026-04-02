from sqlalchemy.orm import Session
from app.core.security import get_password_hash
from app.db.session import SessionLocal
from app.models.models import Municipality, PublicPlace, Street, User

def seed_data() -> None:
    db: Session = SessionLocal()
    try:
        if db.query(User).count() == 0:
            db.add(User(username='admin', full_name='System Administrator', role='admin', hashed_password=get_password_hash('admin123')))
        if db.query(Municipality).count() == 0:
            ta = Municipality(code='5000', name_he='תל אביב-יפו', name_ar='تل أبيب-يافا', name_en='Tel Aviv-Yafo', region='Center')
            j = Municipality(code='3000', name_he='ירושלים', name_ar='القدس', name_en='Jerusalem', region='Jerusalem')
            db.add_all([ta, j])
            db.flush()
            db.add_all([
                Street(municipality_id=ta.id, official_code='1001', name_he='רחוב הרצל', name_ar='شارع هرتسل', name_en='Herzl Street', status='approved'),
                Street(municipality_id=ta.id, official_code='1002', name_he='דרך השלום', name_ar='طريق السلام', name_en='HaShalom Road', status='pending'),
                Street(municipality_id=j.id, official_code='2001', name_he='יפו', name_ar='يافا', name_en='Jaffa Road', status='approved'),
                PublicPlace(municipality_id=ta.id, category='square', name_he='כיכר הבימה', name_ar='ساحة هبيما', name_en='Habima Square', status='approved'),
                PublicPlace(municipality_id=j.id, category='garden', name_he='גן העצמאות', name_ar='حديقة الاستقلال', name_en='Independence Park', status='pending'),
            ])
        db.commit()
    finally:
        db.close()
