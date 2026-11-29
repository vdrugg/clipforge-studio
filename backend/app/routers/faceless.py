from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.config import EXPORTS_DIR, TEMP_DIR
from app.db.database import execute, fetch_one
from app.services.ffmpeg_engine import render_faceless_video
from app.services.highlight_ai import generate_faceless_script
from app.services.job_manager import JobContext, job_manager
from app.services.tts_service import VOICES, synthesize_speech_with_timestamps

router = APIRouter(prefix="/api/faceless", tags=["faceless"])


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class ScriptGenerateRequest(BaseModel):
    topic: str
    format_type: str = "story"
    duration_sec: int = 35
    language: str = "ru"


class FacelessRenderRequest(BaseModel):
    title: str = "Faceless ролик"
    script: str
    voice: str = "ru-RU-DmitryNeural"
    rate: str = "+5%"
    pitch: str = "+0Hz"
    background_media_id: Optional[str] = None
    music_media_id: Optional[str] = None
    music_volume: float = 0.16
    banner_id: Optional[str] = None
    resolution: str = "1080x1920"
    fps: int = 60
    encoder: str = "auto"
    crf: int = 20
    normalize_lufs: bool = True
    target_lufs: float = -14.0
    subtitle_style: dict[str, Any] = {}


@router.get("/voices")
async def list_voices() -> list[dict]:
    return VOICES


@router.post("/generate-script")
async def create_script(req: ScriptGenerateRequest) -> dict[str, Any]:
    if not req.topic.strip():
        raise HTTPException(status_code=400, detail="Введите тему ролика")
    return await generate_faceless_script(
        topic=req.topic.strip(),
        format_type=req.format_type,
        duration_sec=req.duration_sec,
        language=req.language,
    )


@router.post("/render")
async def render_faceless(req: FacelessRenderRequest) -> dict:
    if not req.script.strip():
        raise HTTPException(status_code=400, detail="Сценарий не может быть пустым")

    bg_path = None
    if req.background_media_id:
        bg_row = await fetch_one(
            "SELECT * FROM media_assets WHERE id = ?", (req.background_media_id,)
        )
        if bg_row:
            bg_path = bg_row["file_path"]

    music_path = None
    if req.music_media_id:
        m_row = await fetch_one(
            "SELECT * FROM media_assets WHERE id = ?", (req.music_media_id,)
        )
        if m_row:
            music_path = m_row["file_path"]

    banner = None
    if req.banner_id:
        banner = await fetch_one("SELECT * FROM banners WHERE id = ?", (req.banner_id,))

    try:
        w_str, h_str = req.resolution.lower().split("x")
        width, height = int(w_str), int(h_str)
    except Exception:
        width, height = 1080, 1920

    async def _worker(ctx: JobContext) -> dict[str, Any]:
        export_id = uuid.uuid4().hex[:12]
        voice_path = str(TEMP_DIR / f"tts_{export_id}.mp3")
        out_path = str(EXPORTS_DIR / f"faceless_{export_id}.mp4")

        await ctx.update(progress=10.0, message="Синтез речи (TTS) и разметка таймкодов слов...")
        tts = await synthesize_speech_with_timestamps(
            req.script.strip(),
            voice_path,
            voice=req.voice,
            rate=req.rate,
            pitch=req.pitch,
        )
        await ctx.update(progress=30.0, message="Сборка видео, субтитров и аудио-микса...")

        try:
            res = await render_faceless_video(
                voice_audio_path=voice_path,
                background_video_path=bg_path,
                output_path=out_path,
                width=width,
                height=height,
                fps=req.fps,
                encoder=req.encoder,
                crf=req.crf,
                music_path=music_path,
                music_volume=req.music_volume,
                normalize_lufs=req.normalize_lufs,
                target_lufs=req.target_lufs,
                subtitles_segments=tts["segments"],
                subtitle_style=req.subtitle_style,
                banner=banner,
                on_progress=lambda p, m: ctx.update(progress=30.0 + p * 0.68, message=m),
            )
        finally:
            if os.path.exists(voice_path):
                try:
                    os.remove(voice_path)
                except OSError:
                    pass

        await execute(
            """
            INSERT INTO exports (id, title, mode, source_media_id, file_path, duration, resolution, fps, encoder, banner_id, config_json, created_at)
            VALUES (?, ?, 'faceless', ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                export_id,
                req.title,
                req.background_media_id or "",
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

    return await job_manager.enqueue(
        "render_faceless", f"Faceless: {req.title[:34]}", _worker
    )
