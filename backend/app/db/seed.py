from sqlalchemy.orm import Session
from app.core.security import get_password_hash
from app.db.session import SessionLocal
from app.models.models import (
    ImportColumnMapping, ImportSourceProfile, Municipality, PublicPlace,
    RoadTypeMapping, Street, User,
)


def seed_data() -> None:
    db: Session = SessionLocal()
    try:
        # ── Users ─────────────────────────────────────────────────
        if db.query(User).count() == 0:
            db.add(User(username='admin', full_name='System Administrator', role='admin', hashed_password=get_password_hash('admin123')))

        # ── Municipalities ────────────────────────────────────────
        if db.query(Municipality).count() == 0:
            ta = Municipality(code='5000', authority_code='5000', name_he='תל אביב-יפו', name_ar='تل أبيب-يافا', name_en='Tel Aviv-Yafo', region='Center')
            j = Municipality(code='3000', authority_code='3000', name_he='ירושלים', name_ar='القدس', name_en='Jerusalem', region='Jerusalem')
            bq = Municipality(code='4701', authority_code='4701', name_he="בוקעאתא", name_ar="بقعاثا", name_en="Buq'ata", region='Golan')
            db.add_all([ta, j, bq])
            db.flush()
            db.add_all([
                Street(municipality_id=ta.id, street_code='1001', official_number='1001', name_he='רחוב הרצל', name_ar='شارع هرتسل', name_en='Herzl Street', status='approved', workflow_status='approved'),
                Street(municipality_id=ta.id, street_code='1002', official_number='1002', name_he='דרך השלום', name_ar='طريق السلام', name_en='HaShalom Road', status='pending', workflow_status='under_review'),
                Street(municipality_id=j.id, street_code='2001', official_number='2001', name_he='יפו', name_ar='يافا', name_en='Jaffa Road', status='approved', workflow_status='approved'),
                PublicPlace(municipality_id=ta.id, category='square', name_he='כיכר הבימה', name_ar='ساحة هبيما', name_en='Habima Square', status='approved'),
                PublicPlace(municipality_id=j.id, category='garden', name_he='גן העצמאות', name_ar='حديقة الاستقلال', name_en='Independence Park', status='pending'),
            ])

        # ── Import source profiles ────────────────────────────────
        if db.query(ImportSourceProfile).count() == 0:
            db.add_all([
                ImportSourceProfile(code='legacy_csv', name='Legacy CSV Import', entity_type='street', description='Municipality legacy street CSV files'),
                ImportSourceProfile(code='legacy_xlsx', name='Legacy Excel Import', entity_type='street', description='Municipality legacy street Excel files'),
                ImportSourceProfile(code='gov_official', name='Government Official Dataset', entity_type='street', description='Official government street data'),
            ])

        # ── Default column mappings for legacy CSV ────────────────
        if db.query(ImportColumnMapping).count() == 0:
            db.add_all([
                ImportColumnMapping(source_type='legacy_csv', source_column='#', target_field='_row_num', priority=0),
                ImportColumnMapping(source_type='legacy_csv', source_column='Official #', target_field='official_number', priority=1),
                ImportColumnMapping(source_type='legacy_csv', source_column='Name HE', target_field='name_he', priority=2),
                ImportColumnMapping(source_type='legacy_csv', source_column='Name AR', target_field='name_ar', priority=3),
                ImportColumnMapping(source_type='legacy_csv', source_column='Name EN', target_field='name_en', priority=4),
                ImportColumnMapping(source_type='legacy_csv', source_column='Type', target_field='road_type', priority=5),
            ])

        # ── Road type mappings ────────────────────────────────────
        if db.query(RoadTypeMapping).count() == 0:
            road_types = [
                ('residential', 'residential', 'Residential Street'),
                ('service', 'service', 'Service Road'),
                ('track', 'track', 'Track / Dirt Road'),
                ('unclassified', 'unclassified', 'Unclassified Road'),
                ('tertiary', 'tertiary', 'Tertiary Road'),
                ('trunk', 'trunk', 'Trunk Road'),
                ('path', 'path', 'Path / Footpath'),
                ('primary', 'primary', 'Primary Road'),
                ('secondary', 'secondary', 'Secondary Road'),
            ]
            db.add_all([RoadTypeMapping(source_value=s, normalized_value=n, display_name=d) for s, n, d in road_types])

        db.commit()
    finally:
        db.close()
