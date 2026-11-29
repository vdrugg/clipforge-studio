from __future__ import annotations

import aiosqlite
from app.config import DB_PATH, ensure_data_dirs

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS media_assets (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    source_type TEXT NOT NULL,           -- local | youtube | twitch | tiktok | background | music
    source_url TEXT DEFAULT '',
    file_path TEXT NOT NULL,
    duration REAL DEFAULT 0,
    width INTEGER DEFAULT 0,
    height INTEGER DEFAULT 0,
    fps REAL DEFAULT 30,
    file_size INTEGER DEFAULT 0,
    transcript_json TEXT DEFAULT '[]',
    highlights_json TEXT DEFAULT '[]',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS banners (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    advertiser TEXT DEFAULT '',
    banner_type TEXT NOT NULL,           -- corner | midroll_pause
    file_path TEXT NOT NULL,
    media_kind TEXT NOT NULL DEFAULT 'image', -- image | video
    position TEXT DEFAULT 'top-right',   -- top-left | top-right | bottom-left | bottom-right | center
    offset_x INTEGER DEFAULT 40,
    offset_y INTEGER DEFAULT 140,
    scale REAL DEFAULT 0.28,
    opacity REAL DEFAULT 0.95,
    pause_duration REAL DEFAULT 3.5,
    trigger_mode TEXT DEFAULT 'percent', -- percent | seconds
    trigger_value REAL DEFAULT 50.0,
    duck_volume REAL DEFAULT 0.0,
    animation TEXT DEFAULT 'fade',       -- none | fade | slide
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS exports (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    mode TEXT NOT NULL,                  -- clipper | faceless
    source_media_id TEXT DEFAULT '',
    file_path TEXT NOT NULL,
    duration REAL DEFAULT 0,
    resolution TEXT DEFAULT '1080x1920',
    fps INTEGER DEFAULT 60,
    encoder TEXT DEFAULT 'libx264',
    banner_id TEXT DEFAULT '',
    config_json TEXT DEFAULT '{}',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS competitor_channels (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    platform TEXT NOT NULL,              -- youtube | tiktok | instagram | twitch
    url TEXT NOT NULL,
    median_views REAL DEFAULT 0,
    last_synced_at TEXT DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS competitor_videos (
    id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL,
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    thumbnail TEXT DEFAULT '',
    views INTEGER DEFAULT 0,
    likes INTEGER DEFAULT 0,
    comments INTEGER DEFAULT 0,
    duration REAL DEFAULT 0,
    published_at TEXT DEFAULT '',
    outlier_score REAL DEFAULT 1.0,
    fetched_at TEXT NOT NULL,
    FOREIGN KEY (channel_id) REFERENCES competitor_channels(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tracked_videos (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    platform TEXT NOT NULL,              -- youtube | tiktok | instagram
    url TEXT NOT NULL,
    hook_type TEXT DEFAULT '',
    subtitle_style TEXT DEFAULT '',
    banner_name TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    latest_views INTEGER DEFAULT 0,
    latest_likes INTEGER DEFAULT 0,
    latest_comments INTEGER DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS video_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tracked_video_id TEXT NOT NULL,
    views INTEGER DEFAULT 0,
    likes INTEGER DEFAULT 0,
    comments INTEGER DEFAULT 0,
    captured_at TEXT NOT NULL,
    FOREIGN KEY (tracked_video_id) REFERENCES tracked_videos(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,                  -- download | transcribe | highlights | render_clip | render_faceless | sync_channel | sync_video
    title TEXT NOT NULL,
    status TEXT NOT NULL,                -- queued | running | completed | failed | cancelled
    progress REAL DEFAULT 0.0,
    message TEXT DEFAULT '',
    logs TEXT DEFAULT '',
    result_json TEXT DEFAULT '{}',
    error TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
"""


async def init_db() -> None:
    ensure_data_dirs()
    async with aiosqlite.connect(DB_PATH) as db:
        await db.executescript(SCHEMA_SQL)
        await db.commit()


async def fetch_all(query: str, params: tuple = ()) -> list[dict]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(query, params) as cur:
            rows = await cur.fetchall()
            return [dict(r) for r in rows]


async def fetch_one(query: str, params: tuple = ()) -> dict | None:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(query, params) as cur:
            row = await cur.fetchone()
            return dict(row) if row else None


async def execute(query: str, params: tuple = ()) -> None:
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("PRAGMA foreign_keys = ON;")
        await db.execute(query, params)
        await db.commit()
