from __future__ import annotations

import asyncio
import base64
import os
import subprocess
from pathlib import Path
from typing import Any

from app.config import TEMP_DIR, detect_hardware, find_ffmpeg, load_settings

VOICES = [
    {"id": "ru-RU-DmitryNeural", "name": "Дмитрий (RU, уверенный мужской)", "lang": "ru"},
    {"id": "ru-RU-SvetlanaNeural", "name": "Светлана (RU, чистый женский)", "lang": "ru"},
    {"id": "en-US-AndrewNeural", "name": "Andrew (EN, storytelling male)", "lang": "en"},
    {"id": "en-US-AriaNeural", "name": "Aria (EN, expressive female)", "lang": "en"},
    {"id": "en-US-ChristopherNeural", "name": "Christopher (EN, deep documentary)", "lang": "en"},
]


async def _try_edge_tts(
    text: str, out_audio_path: str, voice: str, rate: str, pitch: str
) -> list[dict[str, Any]]:
    import edge_tts

    communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch)
    words: list[dict[str, Any]] = []
    audio_chunks: list[bytes] = []

    async for chunk in communicate.stream():
        ctype = chunk.get("type")
        if ctype == "audio":
            audio_chunks.append(chunk["data"])
        elif ctype == "WordBoundary":
            start = float(chunk.get("offset", 0)) / 10_000_000.0
            dur = float(chunk.get("duration", 0)) / 10_000_000.0
            word_txt = str(chunk.get("text", "")).strip()
            if word_txt:
                words.append(
                    {
                        "word": word_txt,
                        "start": round(start, 3),
                        "end": round(start + max(0.08, dur), 3),
                    }
                )

    if not audio_chunks:
        raise RuntimeError("Edge TTS returned empty audio")
    Path(out_audio_path).write_bytes(b"".join(audio_chunks))
    return words


async def _try_gemini_tts(text: str, out_audio_path: str) -> bool:
    settings = load_settings()
    api_key = settings.get("gemini_api_key") or ""
    hw = detect_hardware()
    if not api_key or not hw.gemini_sdk_available:
        return False

    def _call() -> bytes | None:
        from google import genai  # type: ignore

        client = genai.Client(api_key=api_key)
        inter = client.interactions.create(
            model="gemini-3.8-flash-lite-tts",
            input=text,
        )
        audio = getattr(inter, "output_audio", None)
        if audio and getattr(audio, "data", None):
            return base64.b64decode(audio.data)
        return None

    data = await asyncio.to_thread(_call)
    if not data:
        return False

    wav_tmp = str(TEMP_DIR / f"gtts_{os.getpid()}_{abs(hash(out_audio_path)) % 100000}.wav")
    Path(wav_tmp).write_bytes(data)
    ffmpeg = find_ffmpeg()
    try:
        if ffmpeg:
            await asyncio.to_thread(
                subprocess.run,
                [ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-i", wav_tmp, "-b:a", "192k", out_audio_path],
                check=True,
                capture_output=True,
            )
        else:
            Path(out_audio_path).write_bytes(data)
    finally:
        if os.path.exists(wav_tmp):
            try:
                os.remove(wav_tmp)
            except OSError:
                pass
    return True


async def _windows_sapi_tts(text: str, out_audio_path: str, rate: str = "+0%") -> None:
    """Offline Windows SAPI5 speech synthesis fallback -> converted to MP3 via FFmpeg."""
    ffmpeg = find_ffmpeg()
    wav_tmp = str(TEMP_DIR / f"sapi_{os.getpid()}_{abs(hash(out_audio_path)) % 100000}.wav")
    txt_tmp = str(TEMP_DIR / f"sapi_{os.getpid()}_{abs(hash(out_audio_path)) % 100000}.txt")
    Path(txt_tmp).write_text(text, encoding="utf-8")

    sapi_rate = 1 if "+" in rate and rate != "+0%" else (-1 if "-" in rate else 0)
    ps_script = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        f"$s.Rate = {sapi_rate}; "
        f"$s.SetOutputToWaveFile('{wav_tmp}'); "
        f"$t = Get-Content -Raw -Encoding UTF8 '{txt_tmp}'; "
        "$s.Speak($t); "
        "$s.Dispose();"
    )

    try:
        await asyncio.to_thread(
            subprocess.run,
            ["powershell", "-NoProfile", "-Command", ps_script],
            check=True,
            capture_output=True,
        )
        if ffmpeg:
            await asyncio.to_thread(
                subprocess.run,
                [
                    ffmpeg,
                    "-y",
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-i",
                    wav_tmp,
                    "-c:a",
                    "libmp3lame",
                    "-b:a",
                    "192k",
                    out_audio_path,
                ],
                check=True,
                capture_output=True,
            )
        else:
            Path(out_audio_path).write_bytes(Path(wav_tmp).read_bytes())
    finally:
        for p in (wav_tmp, txt_tmp):
            if os.path.exists(p):
                try:
                    os.remove(p)
                except OSError:
                    pass


async def synthesize_speech_with_timestamps(
    text: str,
    out_audio_path: str,
    *,
    voice: str = "ru-RU-DmitryNeural",
    rate: str = "+5%",
    pitch: str = "+0Hz",
) -> dict[str, Any]:
    """
    Synthesizes TTS audio with word-level subtitle timing.
    Cascade: Edge Neural TTS -> Gemini TTS (if API key set) -> Offline Windows SAPI5 TTS.
    """
    words: list[dict[str, Any]] = []
    engine_used = "edge-tts"

    try:
        words = await _try_edge_tts(text, out_audio_path, voice, rate, pitch)
    except Exception:
        gemini_ok = False
        try:
            gemini_ok = await _try_gemini_tts(text, out_audio_path)
        except Exception:
            gemini_ok = False

        if gemini_ok:
            engine_used = "gemini-tts"
        elif os.name == "nt":
            await _windows_sapi_tts(text, out_audio_path, rate=rate)
            engine_used = "windows-sapi"
        else:
            raise RuntimeError(
                "Edge TTS недоступен в текущей сети. Добавьте Gemini API ключ в Настройках для облачной озвучки."
            )

    segments: list[dict[str, Any]] = []
    if words:
        chunk_sz = 6
        for i in range(0, len(words), chunk_sz):
            grp = words[i : i + chunk_sz]
            segments.append(
                {
                    "start": grp[0]["start"],
                    "end": grp[-1]["end"],
                    "text": " ".join(w["word"] for w in grp),
                    "words": grp,
                }
            )
    else:
        from app.services.ffmpeg_engine import probe_media
        from app.services.transcriber import _interpolate_words

        info = await asyncio.to_thread(probe_media, out_audio_path)
        dur = max(1.0, info.duration)
        interp = _interpolate_words(text, 0.0, dur)
        # Split interpolated words into 6-word subtitle segments
        for i in range(0, len(interp), 6):
            grp = interp[i : i + 6]
            segments.append(
                {
                    "start": grp[0]["start"],
                    "end": grp[-1]["end"],
                    "text": " ".join(w["word"] for w in grp),
                    "words": grp,
                }
            )
        words = interp

    return {
        "audio_path": out_audio_path,
        "segments": segments,
        "word_count": len(words),
        "engine": engine_used,
    }
