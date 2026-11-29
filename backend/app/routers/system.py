from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel

from app.config import detect_hardware, load_settings, save_settings

router = APIRouter(prefix="/api/system", tags=["system"])


class SettingsPatch(BaseModel):
    gemini_api_key: str | None = None
    gemini_model: str | None = None
    youtube_api_key: str | None = None
    default_resolution: str | None = None
    default_fps: int | None = None
    default_encoder: str | None = None
    default_crf: int | None = None
    default_lufs: float | None = None
    whisper_model: str | None = None
    whisper_language: str | None = None


@router.get("/diagnostics")
async def get_diagnostics(refresh: bool = False) -> dict[str, Any]:
    hw = detect_hardware(force=refresh)
    settings = load_settings()
    return {
        "hardware": hw.to_dict(),
        "has_gemini_key": bool(settings.get("gemini_api_key")),
        "settings": {
            **settings,
            "gemini_api_key": ("*" * 8 + settings["gemini_api_key"][-4:])
            if settings.get("gemini_api_key")
            else "",
        },
    }


@router.get("/settings")
async def get_settings() -> dict[str, Any]:
    return load_settings()


@router.put("/settings")
async def update_settings(patch: SettingsPatch) -> dict[str, Any]:
    clean = {k: v for k, v in patch.model_dump().items() if v is not None}
    return save_settings(clean)


@router.post("/test-gemini")
async def test_gemini() -> dict[str, Any]:
    settings = load_settings()
    api_key = settings.get("gemini_api_key") or ""
    if not api_key:
        return {"ok": False, "message": "API-ключ Gemini не задан."}
    try:
        import asyncio
        from google import genai  # type: ignore

        def _ping() -> str:
            client = genai.Client(api_key=api_key)
            inter = client.interactions.create(
                model=settings.get("gemini_model") or "gemini-4-hydrogen",
                input="Reply with strictly one word: OK",
            )
            return (inter.output_text or "").strip()

        reply = await asyncio.to_thread(_ping)
        return {"ok": True, "message": f"Подключено успешно. Ответ модели: {reply}"}
    except Exception as exc:
        return {"ok": False, "message": f"Ошибка подключения: {exc}"}
