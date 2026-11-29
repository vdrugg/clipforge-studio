from __future__ import annotations

import os
import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from app.config import BANNERS_DIR
from app.db.database import execute, fetch_all, fetch_one

router = APIRouter(prefix="/api/banners", tags=["banners"])


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class BannerUpdateRequest(BaseModel):
    name: str | None = None
    advertiser: str | None = None
    banner_type: str | None = None
    position: str | None = None
    offset_x: int | None = None
    offset_y: int | None = None
    scale: float | None = None
    opacity: float | None = None
    pause_duration: float | None = None
    trigger_mode: str | None = None
    trigger_value: float | None = None
    duck_volume: float | None = None
    animation: str | None = None


@router.get("")
async def list_banners() -> list[dict]:
    return await fetch_all("SELECT * FROM banners ORDER BY created_at DESC")


@router.post("")
async def create_banner(
    file: UploadFile = File(...),
    name: str = Form(...),
    advertiser: str = Form(""),
    banner_type: str = Form("corner"),
    position: str = Form("top-right"),
    offset_x: int = Form(40),
    offset_y: int = Form(140),
    scale: float = Form(0.28),
    opacity: float = Form(0.95),
    pause_duration: float = Form(3.5),
    trigger_mode: str = Form("percent"),
    trigger_value: float = Form(50.0),
    duck_volume: float = Form(0.0),
    animation: str = Form("fade"),
) -> dict:
    ext = Path(file.filename or "banner.png").suffix.lower() or ".png"
    media_kind = "video" if ext in (".mp4", ".mov", ".webm", ".mkv") else "image"
    banner_id = uuid.uuid4().hex[:12]
    dest = BANNERS_DIR / f"{banner_id}{ext}"
    dest.write_bytes(await file.read())

    await execute(
        """
        INSERT INTO banners (
            id, name, advertiser, banner_type, file_path, media_kind,
            position, offset_x, offset_y, scale, opacity,
            pause_duration, trigger_mode, trigger_value, duck_volume, animation, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            banner_id,
            name.strip(),
            advertiser.strip(),
            banner_type,
            str(dest),
            media_kind,
            position,
            offset_x,
            offset_y,
            scale,
            opacity,
            pause_duration,
            trigger_mode,
            trigger_value,
            duck_volume,
            animation,
            _utc_now(),
        ),
    )
    row = await fetch_one("SELECT * FROM banners WHERE id = ?", (banner_id,))
    assert row is not None
    return row


@router.put("/{banner_id}")
async def update_banner(banner_id: str, patch: BannerUpdateRequest) -> dict:
    row = await fetch_one("SELECT * FROM banners WHERE id = ?", (banner_id,))
    if not row:
        raise HTTPException(status_code=404, detail="Баннер не найден")
    updates = {k: v for k, v in patch.model_dump().items() if v is not None}
    if not updates:
        return row
    cols = ", ".join(f"{k} = ?" for k in updates.keys())
    vals = list(updates.values()) + [banner_id]
    await execute(f"UPDATE banners SET {cols} WHERE id = ?", tuple(vals))
    updated = await fetch_one("SELECT * FROM banners WHERE id = ?", (banner_id,))
    assert updated is not None
    return updated


@router.delete("/{banner_id}")
async def delete_banner(banner_id: str) -> dict:
    row = await fetch_one("SELECT * FROM banners WHERE id = ?", (banner_id,))
    if not row:
        raise HTTPException(status_code=404, detail="Баннер не найден")
    if row.get("file_path") and os.path.exists(row["file_path"]):
        try:
            os.remove(row["file_path"])
        except OSError:
            pass
    await execute("DELETE FROM banners WHERE id = ?", (banner_id,))
    return {"ok": True}
