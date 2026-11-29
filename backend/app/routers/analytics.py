from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.db.database import execute, fetch_all, fetch_one
from app.services.highlight_ai import generate_post_mortem
from app.services.job_manager import JobContext, job_manager
from app.services.ytdlp_service import detect_platform, fetch_channel_videos, fetch_video_metrics

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class AddChannelRequest(BaseModel):
    url: str
    name: str = ""
    max_items: int = 18


class TrackVideoRequest(BaseModel):
    url: str
    title: str = ""
    hook_type: str = ""
    subtitle_style: str = ""
    banner_name: str = ""
    notes: str = ""


@router.get("/channels")
async def list_channels() -> list[dict]:
    return await fetch_all("SELECT * FROM competitor_channels ORDER BY created_at DESC")


@router.get("/outliers")
async def list_outliers(limit: int = 50) -> list[dict]:
    return await fetch_all(
        """
        SELECT v.*, c.name AS channel_name, c.platform AS platform, c.median_views AS channel_median
        FROM competitor_videos v
        JOIN competitor_channels c ON c.id = v.channel_id
        ORDER BY v.outlier_score DESC, v.views DESC
        LIMIT ?
        """,
        (limit,),
    )


@router.post("/channels")
async def add_and_sync_channel(req: AddChannelRequest) -> dict:
    url = req.url.strip()
    if not url.startswith(("http://", "https://")):
        raise HTTPException(status_code=400, detail="Укажите корректную ссылку на канал")
    channel_id = uuid.uuid4().hex[:12]
    platform = detect_platform(url)
    now = _utc_now()
    await execute(
        """
        INSERT INTO competitor_channels (id, name, platform, url, median_views, last_synced_at, created_at)
        VALUES (?, ?, ?, ?, 0, '', ?)
        """,
        (channel_id, req.name.strip() or url, platform, url, now),
    )

    async def _worker(ctx: JobContext) -> dict[str, Any]:
        await ctx.update(progress=20.0, message="Сбор видео и метрик канала через yt-dlp...")
        data = await fetch_channel_videos(url, max_items=req.max_items)
        sync_now = _utc_now()
        await execute(
            "UPDATE competitor_channels SET name = ?, median_views = ?, last_synced_at = ? WHERE id = ?",
            (
                req.name.strip() or data["channel_name"],
                data["median_views"],
                sync_now,
                channel_id,
            ),
        )
        await execute("DELETE FROM competitor_videos WHERE channel_id = ?", (channel_id,))
        for v in data["videos"]:
            await execute(
                """
                INSERT OR REPLACE INTO competitor_videos (
                    id, channel_id, title, url, thumbnail, views, likes, comments,
                    duration, published_at, outlier_score, fetched_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    f"{channel_id}_{v['id']}",
                    channel_id,
                    v["title"],
                    v["url"],
                    v["thumbnail"],
                    v["views"],
                    v["likes"],
                    v["comments"],
                    v["duration"],
                    v["published_at"],
                    v["outlier_score"],
                    sync_now,
                ),
            )
        return {"channel_id": channel_id, "videos_count": len(data["videos"])}

    return await job_manager.enqueue("sync_channel", f"Радар канала: {url[:36]}", _worker)


@router.post("/channels/{channel_id}/sync")
async def resync_channel(channel_id: str) -> dict:
    ch = await fetch_one("SELECT * FROM competitor_channels WHERE id = ?", (channel_id,))
    if not ch:
        raise HTTPException(status_code=404, detail="Канал не найден")

    async def _worker(ctx: JobContext) -> dict[str, Any]:
        await ctx.update(progress=25.0, message=f"Обновление канала {ch['name']}...")
        data = await fetch_channel_videos(ch["url"], max_items=20)
        sync_now = _utc_now()
        await execute(
            "UPDATE competitor_channels SET median_views = ?, last_synced_at = ? WHERE id = ?",
            (data["median_views"], sync_now, channel_id),
        )
        await execute("DELETE FROM competitor_videos WHERE channel_id = ?", (channel_id,))
        for v in data["videos"]:
            await execute(
                """
                INSERT OR REPLACE INTO competitor_videos (
                    id, channel_id, title, url, thumbnail, views, likes, comments,
                    duration, published_at, outlier_score, fetched_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    f"{channel_id}_{v['id']}",
                    channel_id,
                    v["title"],
                    v["url"],
                    v["thumbnail"],
                    v["views"],
                    v["likes"],
                    v["comments"],
                    v["duration"],
                    v["published_at"],
                    v["outlier_score"],
                    sync_now,
                ),
            )
        return {"channel_id": channel_id, "videos_count": len(data["videos"])}

    return await job_manager.enqueue("sync_channel", f"Синхронизация: {ch['name'][:34]}", _worker)


@router.delete("/channels/{channel_id}")
async def delete_channel(channel_id: str) -> dict:
    await execute("DELETE FROM competitor_videos WHERE channel_id = ?", (channel_id,))
    await execute("DELETE FROM competitor_channels WHERE id = ?", (channel_id,))
    return {"ok": True}


@router.get("/tracked")
async def list_tracked_videos() -> list[dict]:
    videos = await fetch_all("SELECT * FROM tracked_videos ORDER BY created_at DESC")
    for v in videos:
        v["snapshots"] = await fetch_all(
            "SELECT views, likes, comments, captured_at FROM video_snapshots WHERE tracked_video_id = ? ORDER BY captured_at ASC",
            (v["id"],),
        )
    return videos


@router.post("/tracked")
async def add_tracked_video(req: TrackVideoRequest) -> dict:
    url = req.url.strip()
    if not url.startswith(("http://", "https://")):
        raise HTTPException(status_code=400, detail="Укажите корректную ссылку на ролик")
    vid_id = uuid.uuid4().hex[:12]
    platform = detect_platform(url)
    now = _utc_now()
    views, likes, comments = 0, 0, 0
    resolved_title = req.title.strip()

    try:
        m = await fetch_video_metrics(url)
        views = m["views"]
        likes = m["likes"]
        comments = m["comments"]
        if not resolved_title:
            resolved_title = m["title"]
    except Exception:
        if not resolved_title:
            resolved_title = url

    await execute(
        """
        INSERT INTO tracked_videos (
            id, title, platform, url, hook_type, subtitle_style, banner_name, notes,
            latest_views, latest_likes, latest_comments, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            vid_id,
            resolved_title,
            platform,
            url,
            req.hook_type.strip(),
            req.subtitle_style.strip(),
            req.banner_name.strip(),
            req.notes.strip(),
            views,
            likes,
            comments,
            now,
        ),
    )
    await execute(
        "INSERT INTO video_snapshots (tracked_video_id, views, likes, comments, captured_at) VALUES (?, ?, ?, ?, ?)",
        (vid_id, views, likes, comments, now),
    )
    row = await fetch_one("SELECT * FROM tracked_videos WHERE id = ?", (vid_id,))
    assert row is not None
    row["snapshots"] = await fetch_all(
        "SELECT views, likes, comments, captured_at FROM video_snapshots WHERE tracked_video_id = ? ORDER BY captured_at ASC",
        (vid_id,),
    )
    return row


@router.post("/tracked/{video_id}/refresh")
async def refresh_tracked_video(video_id: str) -> dict:
    row = await fetch_one("SELECT * FROM tracked_videos WHERE id = ?", (video_id,))
    if not row:
        raise HTTPException(status_code=404, detail="Ролик не найден")
    m = await fetch_video_metrics(row["url"])
    now = _utc_now()
    await execute(
        "UPDATE tracked_videos SET latest_views = ?, latest_likes = ?, latest_comments = ? WHERE id = ?",
        (m["views"], m["likes"], m["comments"], video_id),
    )
    await execute(
        "INSERT INTO video_snapshots (tracked_video_id, views, likes, comments, captured_at) VALUES (?, ?, ?, ?, ?)",
        (video_id, m["views"], m["likes"], m["comments"], now),
    )
    updated = await fetch_one("SELECT * FROM tracked_videos WHERE id = ?", (video_id,))
    assert updated is not None
    updated["snapshots"] = await fetch_all(
        "SELECT views, likes, comments, captured_at FROM video_snapshots WHERE tracked_video_id = ? ORDER BY captured_at ASC",
        (video_id,),
    )
    return updated


@router.delete("/tracked/{video_id}")
async def delete_tracked_video(video_id: str) -> dict:
    await execute("DELETE FROM video_snapshots WHERE tracked_video_id = ?", (video_id,))
    await execute("DELETE FROM tracked_videos WHERE id = ?", (video_id,))
    return {"ok": True}


@router.post("/post-mortem")
async def run_post_mortem() -> dict[str, Any]:
    tracked = await fetch_all("SELECT * FROM tracked_videos ORDER BY created_at DESC LIMIT 30")
    outliers = await fetch_all(
        """
        SELECT v.title, v.views, v.outlier_score, c.name AS channel_name
        FROM competitor_videos v
        JOIN competitor_channels c ON c.id = v.channel_id
        ORDER BY v.outlier_score DESC
        LIMIT 20
        """
    )
    return await generate_post_mortem(tracked, outliers)
