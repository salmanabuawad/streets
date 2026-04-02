from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .db.session import Base, engine
from .db.seed import seed_data
from .api import auth, dashboard, municipalities, streets, places

app = FastAPI(title="Streetbase API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
def on_startup() -> None:
    Base.metadata.create_all(bind=engine)
    seed_data()

app.include_router(auth.router, prefix="/api/auth", tags=["auth"])
app.include_router(dashboard.router, prefix="/api/dashboard", tags=["dashboard"])
app.include_router(municipalities.router, prefix="/api/municipalities", tags=["municipalities"])
app.include_router(streets.router, prefix="/api/streets", tags=["streets"])
app.include_router(places.router, prefix="/api/places", tags=["places"])

@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
