from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .db.session import Base, engine
from .db.seed import seed_data
from .api import auth, dashboard, municipalities, streets, places
from .modules.imports.router import router as imports_router
from .modules.gov_validation.router import router as gov_validation_router
from .modules.map_linking.router import router as map_linking_router
from .modules.exports.router import router as exports_router
from .modules.membership.router import router as membership_router
from .modules.public_access.router import router as public_access_router
from .modules.quick_edit.router import router as quick_edit_router
from .modules.naming_categories.router import router as naming_categories_router
from .modules.ai_suggestions.router import router as ai_suggestions_router
from .modules.osm_import.router import router as osm_import_router
from .modules.merge.router import router as merge_router
from .modules.split.router import router as split_router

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
app.include_router(imports_router, prefix="/api/imports", tags=["imports"])
app.include_router(gov_validation_router, prefix="/api/gov-validation", tags=["gov-validation"])
app.include_router(map_linking_router, prefix="/api/map-linking", tags=["map-linking"])
app.include_router(exports_router, prefix="/api/exports", tags=["exports"])
app.include_router(membership_router, prefix="/api/membership", tags=["membership"])
app.include_router(public_access_router, prefix="/api/public", tags=["public"])
app.include_router(quick_edit_router, prefix="/api/quick-edit", tags=["quick-edit"])
app.include_router(naming_categories_router, prefix="/api/naming-categories", tags=["naming-categories"])
app.include_router(ai_suggestions_router, prefix="/api/ai-suggestions", tags=["ai-suggestions"])
app.include_router(osm_import_router, prefix="/api/osm-import", tags=["osm-import"])
app.include_router(merge_router, prefix="/api/merge", tags=["merge"])
app.include_router(split_router, prefix="/api/split", tags=["split"])

@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
