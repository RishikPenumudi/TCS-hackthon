from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.routes import router
from app.core.database import db_session, init_db
from app.data.ingest import ingest_data
from app.ml.engine import refresh_all_models


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    ingest_res = ingest_data(force=False)
    with db_session() as conn:
        runs = conn.execute("SELECT COUNT(*) AS cnt FROM model_runs").fetchone()["cnt"]
    if runs == 0 or ingest_res.get("status") == "ingested":
        refresh_all_models(trigger_source="initial_startup_pipeline")
    yield


app = FastAPI(
    title="RetailPulse AI — Personalized Promotion & Inventory Alignment API",
    version="1.0.0",
    description="Explainable, inventory-aware AI promotion planning and demand intelligence platform.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)

FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")

