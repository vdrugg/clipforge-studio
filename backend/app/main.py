from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import DATA_DIR, ROOT_DIR, ensure_data_dirs
from app.db.database import init_db
from app.routers import analytics, banners, faceless, jobs, media, system


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_data_dirs()
    await init_db()
    yield


app = FastAPI(title="ClipForge Studio API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(system.router)
app.include_router(media.router)
app.include_router(banners.router)
app.include_router(faceless.router)
app.include_router(analytics.router)
app.include_router(jobs.router)

# Serve local media, banners, exports directly for instant preview in workbench
ensure_data_dirs()
app.mount("/files", StaticFiles(directory=str(DATA_DIR)), name="files")

# Serve built frontend if present (for production / start.bat single-server mode)
FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")
