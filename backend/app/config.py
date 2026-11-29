from __future__ import annotations

import json
import os
import shutil
import subprocess
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Optional

ROOT_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT_DIR / "data"
MEDIA_DIR = DATA_DIR / "media"
BANNERS_DIR = DATA_DIR / "banners"
BACKGROUNDS_DIR = DATA_DIR / "backgrounds"
MUSIC_DIR = DATA_DIR / "music"
EXPORTS_DIR = DATA_DIR / "exports"
TEMP_DIR = DATA_DIR / "temp"
BIN_DIR = DATA_DIR / "bin"
DB_PATH = DATA_DIR / "studio.db"
SETTINGS_FILE = DATA_DIR / "settings.json"


def ensure_data_dirs() -> None:
    for d in (
        DATA_DIR,
        MEDIA_DIR,
        BANNERS_DIR,
        BACKGROUNDS_DIR,
        MUSIC_DIR,
        EXPORTS_DIR,
        TEMP_DIR,
        BIN_DIR,
    ):
        d.mkdir(parents=True, exist_ok=True)


def find_ffmpeg() -> Optional[str]:
    local_bin = BIN_DIR / ("ffmpeg.exe" if os.name == "nt" else "ffmpeg")
    if local_bin.exists():
        return str(local_bin)
    system_ffmpeg = shutil.which("ffmpeg")
    if system_ffmpeg:
        return system_ffmpeg
    try:
        import imageio_ffmpeg  # type: ignore

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return None


def find_ffprobe() -> Optional[str]:
    local_bin = BIN_DIR / ("ffprobe.exe" if os.name == "nt" else "ffprobe")
    if local_bin.exists():
        return str(local_bin)
    system_ffprobe = shutil.which("ffprobe")
    if system_ffprobe:
        return system_ffprobe
    ffmpeg_path = find_ffmpeg()
    if ffmpeg_path:
        candidate = Path(ffmpeg_path).with_name(
            "ffprobe.exe" if os.name == "nt" else "ffprobe"
        )
        if candidate.exists():
            return str(candidate)
    return None


@dataclass
class HardwareProfile:
    gpu_name: Optional[str]
    cuda_available: bool
    nvenc_available: bool
    recommended_encoder: str
    ffmpeg_path: Optional[str]
    ffprobe_path: Optional[str]
    ytdlp_available: bool
    whisper_available: bool
    edge_tts_available: bool
    gemini_sdk_available: bool

    def to_dict(self) -> dict:
        return asdict(self)


_cached_hardware: Optional[HardwareProfile] = None


def detect_hardware(force: bool = False) -> HardwareProfile:
    global _cached_hardware
    if _cached_hardware is not None and not force:
        return _cached_hardware

    ffmpeg_path = find_ffmpeg()
    ffprobe_path = find_ffprobe()

    gpu_name: Optional[str] = None
    cuda_available = False
    try:
        res = subprocess.run(
            ["nvidia-smi", "--query-gpu=name", "--format=csv,noheader"],
            capture_output=True,
            text=True,
            timeout=3,
        )
        if res.returncode == 0 and res.stdout.strip():
            gpu_name = res.stdout.strip().splitlines()[0].strip()
            cuda_available = True
    except Exception:
        pass

    nvenc_available = False
    if ffmpeg_path and cuda_available:
        try:
            enc_res = subprocess.run(
                [ffmpeg_path, "-hide_banner", "-encoders"],
                capture_output=True,
                text=True,
                timeout=5,
            )
            if "h264_nvenc" in enc_res.stdout:
                # Verify NVENC actually initializes on this GPU
                test_res = subprocess.run(
                    [
                        ffmpeg_path,
                        "-hide_banner",
                        "-loglevel",
                        "error",
                        "-f",
                        "lavfi",
                        "-i",
                        "color=c=black:s=256x256:d=0.1",
                        "-c:v",
                        "h264_nvenc",
                        "-f",
                        "null",
                        "-",
                    ],
                    capture_output=True,
                    text=True,
                    timeout=6,
                )
                nvenc_available = test_res.returncode == 0
        except Exception:
            nvenc_available = False

    def _can_import(mod: str) -> bool:
        try:
            __import__(mod)
            return True
        except Exception:
            return False

    _cached_hardware = HardwareProfile(
        gpu_name=gpu_name,
        cuda_available=cuda_available,
        nvenc_available=nvenc_available,
        recommended_encoder="h264_nvenc" if nvenc_available else "libx264",
        ffmpeg_path=ffmpeg_path,
        ffprobe_path=ffprobe_path,
        ytdlp_available=_can_import("yt_dlp"),
        whisper_available=_can_import("faster_whisper"),
        edge_tts_available=_can_import("edge_tts"),
        gemini_sdk_available=_can_import("google.genai"),
    )
    return _cached_hardware


DEFAULT_SETTINGS = {
    "gemini_api_key": "",
    "gemini_model": "gemini-4-hydrogen",
    "youtube_api_key": "",
    "default_resolution": "1080x1920",
    "default_fps": 60,
    "default_encoder": "auto",  # auto | h264_nvenc | libx264
    "default_crf": 20,
    "default_lufs": -14.0,
    "whisper_model": "small",
    "whisper_language": "ru",
    "export_dir": str(EXPORTS_DIR),
}


def load_settings() -> dict:
    ensure_data_dirs()
    data = dict(DEFAULT_SETTINGS)
    if SETTINGS_FILE.exists():
        try:
            raw = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                data.update(raw)
        except Exception:
            pass
    # Allow env var fallback if not set in file
    if not data.get("gemini_api_key") and os.environ.get("GEMINI_API_KEY"):
        data["gemini_api_key"] = os.environ["GEMINI_API_KEY"]
    return data


def save_settings(patch: dict) -> dict:
    current = load_settings()
    for k, v in patch.items():
        if k in DEFAULT_SETTINGS:
            current[k] = v
    SETTINGS_FILE.write_text(
        json.dumps(current, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return current
