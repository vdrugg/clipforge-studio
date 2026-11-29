from __future__ import annotations

import asyncio
import os
import statistics
import uuid
from pathlib import Path
from typing import Any, Callable, Optional

from app.config import MEDIA_DIR, find_ffmpeg


def detect_platform(url: str) -> str:
    u = url.lower()
    if "youtube.com" in u or "youtu.be" in u:
        return "youtube"
    if "tiktok.com" in u:
        return "tiktok"
    if "instagram.com" in u:
        return "instagram"
    if "twitch.tv" in u:
        return "twitch"
    return "other"


async def download_video(
    url: str,
    *,
    max_height: int = 1080,
    on_progress: Optional[Callable[[float, str], Any]] = None,
) -> dict[str, Any]:
    import yt_dlp

    loop = asyncio.get_running_loop()
    file_id = uuid.uuid4().hex[:10]
    out_template = str(MEDIA_DIR / f"{file_id}.%(ext)s")
    ffmpeg_path = find_ffmpeg()

    def _hook(d: dict) -> None:
        if not on_progress:
            return
        if d.get("status") == "downloading":
            total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
            dl = d.get("downloaded_bytes") or 0
            pct = (dl / total * 100.0) if total else 15.0
            spd = d.get("_speed_str") or ""
            asyncio.run_coroutine_threadsafe(
                on_progress(min(95.0, pct), f"Скачивание: {pct:.0f}% {spd}".strip()),
                loop,
            )
        elif d.get("status") == "finished":
            asyncio.run_coroutine_threadsafe(
                on_progress(97.0, "Объединение аудио и видео..."), loop
            )

    ydl_opts: dict[str, Any] = {
        "format": f"bestvideo[height<={max_height}][ext=mp4]+bestaudio[ext=m4a]/best[height<={max_height}][ext=mp4]/best",
        "outtmpl": out_template,
        "merge_output_format": "mp4",
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
        "progress_hooks": [_hook],
    }
    if ffmpeg_path:
        ydl_opts["ffmpeg_location"] = str(Path(ffmpeg_path).parent)

    def _run() -> dict[str, Any]:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=True)
            filename = ydl.prepare_filename(info)
            mp4_candidate = str(Path(filename).with_suffix(".mp4"))
            final_path = mp4_candidate if os.path.exists(mp4_candidate) else filename
            return {
                "title": info.get("title") or f"Video {file_id}",
                "file_path": final_path,
                "duration": float(info.get("duration") or 0.0),
                "platform": detect_platform(url),
                "source_url": url,
            }

    return await asyncio.to_thread(_run)


async def fetch_video_metrics(url: str) -> dict[str, Any]:
    import yt_dlp

    ydl_opts = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "noplaylist": True,
    }

    def _run() -> dict[str, Any]:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=False)
            return {
                "title": info.get("title") or url,
                "platform": detect_platform(url),
                "views": int(info.get("view_count") or 0),
                "likes": int(info.get("like_count") or 0),
                "comments": int(info.get("comment_count") or 0),
                "duration": float(info.get("duration") or 0.0),
                "uploader": info.get("uploader") or info.get("channel") or "",
                "thumbnail": info.get("thumbnail") or "",
                "published_at": str(info.get("upload_date") or ""),
            }

    return await asyncio.to_thread(_run)


async def fetch_channel_videos(channel_url: str, max_items: int = 20) -> dict[str, Any]:
    import yt_dlp

    ydl_opts = {
        "quiet": True,
        "no_warnings": True,
        "extract_flat": "in_playlist",
        "playlistend": max_items,
        "skip_download": True,
    }

    def _run() -> dict[str, Any]:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(channel_url, download=False)
            channel_name = (
                info.get("channel")
                or info.get("uploader")
                or info.get("title")
                or channel_url
            )
            entries = info.get("entries") or []
            videos: list[dict[str, Any]] = []
            for e in entries:
                if not e:
                    continue
                vid_url = e.get("url") or e.get("webpage_url") or ""
                if vid_url and not vid_url.startswith("http"):
                    if detect_platform(channel_url) == "youtube":
                        vid_url = f"https://www.youtube.com/watch?v={vid_url}"
                views = int(e.get("view_count") or 0)
                videos.append(
                    {
                        "id": str(e.get("id") or uuid.uuid4().hex[:10]),
                        "title": e.get("title") or "Без названия",
                        "url": vid_url,
                        "thumbnail": (e.get("thumbnails") or [{}])[-1].get("url", "")
                        if isinstance(e.get("thumbnails"), list) and e.get("thumbnails")
                        else (e.get("thumbnail") or ""),
                        "views": views,
                        "likes": int(e.get("like_count") or 0),
                        "comments": int(e.get("comment_count") or 0),
                        "duration": float(e.get("duration") or 0.0),
                        "published_at": str(e.get("upload_date") or ""),
                    }
                )

            non_zero_views = [v["views"] for v in videos if v["views"] > 0]
            median_views = float(statistics.median(non_zero_views)) if non_zero_views else 0.0
            for v in videos:
                if median_views > 0 and v["views"] > 0:
                    v["outlier_score"] = round(v["views"] / median_views, 2)
                else:
                    v["outlier_score"] = 1.0

            return {
                "channel_name": channel_name,
                "platform": detect_platform(channel_url),
                "median_views": round(median_views, 1),
                "videos": videos,
            }

    return await asyncio.to_thread(_run)
