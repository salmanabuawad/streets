# Streetbase full-stack starter

This package turns your uploaded React UI base into a real **React + FastAPI + PostgreSQL** application starter for municipal street and public-place management.

## Included

- Frontend based on your uploaded UI shell and theme system
- FastAPI backend with JWT auth
- PostgreSQL-ready SQLAlchemy models
- Seed data for municipalities, streets, public places, and admin user
- Docker Compose for full local startup
- AG Grid list pages wired to the backend

## Default login

- Username: `admin`
- Password: `admin123`

## Run with Docker

```bash
docker compose up --build
```

Frontend: `http://localhost:5174`
Backend: `http://localhost:8000`
API docs: `http://localhost:8000/docs`

## Run locally without Docker

### Backend
```bash
cd backend
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
set DATABASE_URL=postgresql+psycopg://streetbase:streetbase@localhost:5432/streetbase   # Windows
export DATABASE_URL=postgresql+psycopg://streetbase:streetbase@localhost:5432/streetbase # macOS/Linux
uvicorn app.main:app --reload
```

### Frontend
```bash
cd frontend
npm install
# optionally create .env with VITE_API_BASE_URL=http://localhost:8000/api
npm run dev -- --port 5174
```

## Suggested next modules

1. GIS/map page for pinpointing streets and public places
2. Committee workflow for proposal, review, approval, and publication
3. CSV import/export matching ministry submission format
4. Audit log and version history for every name change
5. Role matrix: admin, municipal editor, reviewer, readonly, ministry liaison
6. Attachments and decision documents per street/place

## Backend structure

```text
backend/app/
  api/
  core/
  db/
  models/
  schemas/
```

## Frontend structure

```text
frontend/src/
  components/
  contexts/
  lib/
```
