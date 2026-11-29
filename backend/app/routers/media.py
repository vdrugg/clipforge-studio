from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from app.config import BACKGROUNDS_DIR, EXPORTS_DIR, MEDIA_DIR, MUSIC_DIR
from app.db.database import execute, fetch_all, fetch_one
from app.services.ffmpeg_engine import probe_media, render_vertical_clip
from app.services.highlight_ai import find_viral_highlights
from app.services.job_manager import JobContext, job_manager
from app.services.transcriber import transcribe_media
from app.services.ytdlp_service import download_video

router = APIRouter(prefix="/api/media", tags=["media"])


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _hydrate_media(row: dict) -> dict:
    row["transcript"] = json.loads(row.get("transcript_json") or "[]")
    row["highlights"] = json.loads(row.get("highlights_json") or "[]")
    return row


class ImportUrlRequest(BaseModel):
    url: str
    max_height: int = 1080


class TranscriptUpdateRequest(BaseModel):
    transcript: list[dict[str, Any]]


class RenderClipRequest(BaseModel):
    media_id: str
    title: str = "Новый клип"
    start_sec: float
    end_sec: float
    resolution: str = "1080x1920"
    fps: int = 60
    crop_mode: str = "center"
    crop_x_offset: float = 0.0
    zoom: float = 1.0
    encoder: str = "auto"
    crf: int = 20
    volume: float = 1.0
    normalize_lufs: bool = True
    target_lufs: float = -14.0
    music_media_id: Optional[str] = None
    music_volume: float = 0.16
    include_subtitles: bool = True
    subtitle_style: dict[str, Any] = {}
    banner_id: Optional[str] = None


@router.get("")
async def list_media(source_type: Optional[str] = None) -> list[dict]:
    if source_type:
        rows = await fetch_all(
            "SELECT * FROM media_assets WHERE source_type = ? ORDER BY created_at DESC",
            (source_type,),
        )
    else:
        rows = await fetch_all("SELECT * FROM media_assets ORDER BY created_at DESC")
    return [_hydrate_media(r) for r in rows]


@router.get("/exports")
async def list_exports() -> list[dict]:
    return await fetch_all("SELECT * FROM exports ORDER BY created_at DESC LIMIT 60")


@router.get("/{media_id}")
async def get_media(media_id: str) -> dict:
    row = await fetch_one("SELECT * FROM media_assets WHERE id = ?", (media_id,))
    if not row:
        raise HTTPException(status_code=404, detail="Медиафайл не найден")
    return _hydrate_media(row)


@router.post("/upload")
async def upload_media(
    file: UploadFile = File(...),
    source_type: str = Form("local"),
    title: str = Form(""),
) -> dict:
    ext = Path(file.filename or "video.mp4").suffix.lower() or ".mp4"
    asset_id = uuid.uuid4().hex[:12]
    target_dir = (
        BACKGROUNDS_DIR
        if source_type == "background"
        else MUSIC_DIR
        if source_type == "music"
        else MEDIA_DIR
    )
    target_path = target_dir / f"{asset_id}{ext}"

    content = await file.read()
    target_path.write_bytes(content)

    info = probe_media(str(target_path))
    clean_title = title.strip() or Path(file.filename or asset_id).stem
    now = _utc_now()
    await execute(
        """
        INSERT INTO media_assets (id, title, source_type, source_url, file_path, duration, width, height, fps, file_size, created_at)
        VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            asset_id,
            clean_title,
            source_type,
            str(target_path),
            round(info.duration, 2),
            info.width,
            info.height,
            info.fps,
            info.file_size,
            now,
        ),
    )
    row = await fetch_one("SELECT * FROM media_assets WHERE id = ?", (asset_id,))
    assert row is not None
    return _hydrate_media(row)


@router.post("/import-url")
async def import_from_url(req: ImportUrlRequest) -> dict:
    url = req.url.strip()
    if not url.startswith(("http://", "https://")):
        raise HTTPException(status_code=400, detail="Укажите корректный URL (http/https)")

    async def _worker(ctx: JobContext) -> dict[str, Any]:
        dl = await download_video(
            url,
            max_height=req.max_height,
            on_progress=lambda p, m: ctx.update(progress=p, message=m),
        )
        info = probe_media(dl["file_path"])
        asset_id = uuid.uuid4().hex[:12]
        await execute(
            """
            INSERT INTO media_assets (id, title, source_type, source_url, file_path, duration, width, height, fps, file_size, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                asset_id,
                dl["title"],
                dl["platform"],
                url,
                dl["file_path"],
                round(info.duration, 2),
                info.width,
                info.height,
                info.fps,
                info.file_size,
                _utc_now(),
            ),
        )
        return {"media_id": asset_id, "title": dl["title"]}

    return await job_manager.enqueue("download", f"Загрузка: {url[:45]}", _worker)


@router.post("/{media_id}/analyze")
async def analyze_media(media_id: str) -> dict:
    row = await fetch_one("SELECT * FROM media_assets WHERE id = ?", (media_id,))
    if not row:
        raise HTTPException(status_code=404, detail="Медиафайл не найден")

    async def _worker(ctx: JobContext) -> dict[str, Any]:
        await ctx.update(progress=8.0, message="Запуск транскрипции речи...")
        transcript = await transcribe_media(
            row["file_path"],
            on_progress=lambda p, m: ctx.update(progress=p * 0.75, message=m),
        )
        await ctx.update(progress=80.0, message="Поиск вирусных хайлайтов через ИИ...")
        highlights = await find_viral_highlights(
            transcript, float(row["duration"] or 0.0), title=row["title"]
        )
        await execute(
            "UPDATE media_assets SET transcript_json = ?, highlights_json = ? WHERE id = ?",
            (
                json.dumps(transcript, ensure_ascii=False),
                json.dumps(highlights, ensure_ascii=False),
                media_id,
            ),
        )
        return {
            "media_id": media_id,
            "segments_count": len(transcript),
            "highlights_count": len(highlights),
        }

    return await job_manager.enqueue("highlights", f"Анализ: {row['title'][:36]}", _worker)


@router.put("/{media_id}/transcript")
async def update_transcript(media_id: str, req: TranscriptUpdateRequest) -> dict:
    row = await fetch_one("SELECT * FROM media_assets WHERE id = ?", (media_id,))
    if not row:
        raise HTTPException(status_code=404, detail="Медиафайл не найден")
    await execute(
        "UPDATE media_assets SET transcript_json = ? WHERE id = ?",
        (json.dumps(req.transcript, ensure_ascii=False), media_id),
    )
    return {"ok": True}


@router.post("/render-clip")
async def render_clip(req: RenderClipRequest) -> dict:
    media = await fetch_one("SELECT * FROM media_assets WHERE id = ?", (req.media_id,))
    if not media:
        raise HTTPException(status_code=404, detail="Исходный медиафайл не найден")

    banner = None
    if req.banner_id:
        banner = await fetch_one("SELECT * FROM banners WHERE id = ?", (req.banner_id,))

    music_path = None
    if req.music_media_id:
        m_row = await fetch_one(
            "SELECT * FROM media_assets WHERE id = ?", (req.music_media_id,)
        )
        if m_row:
            music_path = m_row["file_path"]

    try:
        w_str, h_str = req.resolution.lower().split("x")
        width, height = int(w_str), int(h_str)
    except Exception:
        width, height = 1080, 1920

    transcript = json.loads(media.get("transcript_json") or "[]")
    clip_subs = []
    if req.include_subtitles and transcript:
        for seg in transcript:
            if float(seg.get("end", 0)) >= req.start_sec and float(seg.get("start", 0)) <= req.end_sec:
                clip_subs.append(seg)

    async def _worker(ctx: JobContext) -> dict[str, Any]:
        export_id = uuid.uuid4().hex[:12]
        out_path = str(EXPORTS_DIR / f"clip_{export_id}.mp4")
        res = await render_vertical_clip(
            input_path=media["file_path"],
            output_path=out_path,
            start_sec=req.start_sec,
            end_sec=req.end_sec,
            width=width,
            height=height,
            fps=req.fps,
            crop_mode=req.crop_mode,
            crop_x_offset=req.crop_x_offset,
            zoom=req.zoom,
            encoder=req.encoder,
            crf=req.crf,
            volume=req.volume,
            normalize_lufs=req.normalize_lufs,
            target_lufs=req.target_lufs,
            music_path=music_path,
            music_volume=req.music_volume,
            subtitles_segments=clip_subs if req.include_subtitles else None,
            subtitle_style=req.subtitle_style,
            banner=banner,
            on_progress=lambda p, m: ctx.update(progress=p, message=m),
        )
        await execute(
            """
            INSERT INTO exports (id, title, mode, source_media_id, file_path, duration, resolution, fps, encoder, banner_id, config_json, created_at)
            VALUES (?, ?, 'clipper', ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                export_id,
                req.title,
                req.media_id,
                out_path,
                res["duration"],
                f"{width}x{height}",
                req.fps,
                res["encoder"],
                req.banner_id or "",
                json.dumps(req.model_dump(), ensure_ascii=False),
                _utc_now(),
            ),
        )
        return {"export_id": export_id, **res}

    return await job_manager.enqueue("render_clip", f"Рендер клипа: {req.title[:34]}", _worker)


@router.delete("/{media_id}")
async def delete_media(media_id: str) -> dict:
    row = await fetch_one("SELECT * FROM media_assets WHERE id = ?", (media_id,))
    if not row:
        raise HTTPException(status_code=404, detail="Не найдено")
    if row.get("file_path") and os.path.exists(row["file_path"]):
        try:
            os.remove(row["file_path"])
        except OSError:
            pass
    await execute("DELETE FROM media_assets WHERE id = ?", (media_id,))
    return {"ok": True}
