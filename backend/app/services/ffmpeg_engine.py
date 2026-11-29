from __future__ import annotations

import asyncio
import json
import os
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Optional

from app.config import TEMP_DIR, detect_hardware, find_ffmpeg, find_ffprobe


@dataclass
class MediaInfo:
    duration: float
    width: int
    height: int
    fps: float
    has_audio: bool
    file_size: int


def _parse_ffmpeg_duration_fallback(file_path: str, ffmpeg_path: str) -> MediaInfo:
    proc = subprocess.run(
        [ffmpeg_path, "-hide_banner", "-i", file_path],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=15,
    )
    stderr = proc.stderr or ""
    dur = 0.0
    m_dur = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", stderr)
    if m_dur:
        dur = (
            int(m_dur.group(1)) * 3600
            + int(m_dur.group(2)) * 60
            + float(m_dur.group(3))
        )

    width, height = 1920, 1080
    m_res = re.search(r"Video:.*?,\s*(\d{2,5})x(\d{2,5})", stderr)
    if m_res:
        width, height = int(m_res.group(1)), int(m_res.group(2))

    fps = 30.0
    m_fps = re.search(r"(\d+(?:\.\d+)?)\s*fps", stderr)
    if m_fps:
        fps = float(m_fps.group(1))

    has_audio = "Audio:" in stderr
    size = os.path.getsize(file_path) if os.path.exists(file_path) else 0
    return MediaInfo(
        duration=dur,
        width=width,
        height=height,
        fps=fps,
        has_audio=has_audio,
        file_size=size,
    )


def probe_media(file_path: str) -> MediaInfo:
    ffprobe_path = find_ffprobe()
    if ffprobe_path:
        try:
            res = subprocess.run(
                [
                    ffprobe_path,
                    "-v",
                    "quiet",
                    "-print_format",
                    "json",
                    "-show_format",
                    "-show_streams",
                    file_path,
                ],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=15,
            )
            if res.returncode == 0 and res.stdout.strip():
                data = json.loads(res.stdout)
                fmt = data.get("format", {})
                dur = float(fmt.get("duration") or 0.0)
                size = int(fmt.get("size") or os.path.getsize(file_path))
                width, height, fps = 1920, 1080, 30.0
                has_audio = False
                for st in data.get("streams", []):
                    if st.get("codec_type") == "video":
                        width = int(st.get("width") or width)
                        height = int(st.get("height") or height)
                        r_fps = st.get("r_frame_rate") or "30/1"
                        if "/" in r_fps:
                            n, d = r_fps.split("/", 1)
                            if float(d) > 0:
                                fps = round(float(n) / float(d), 2)
                    elif st.get("codec_type") == "audio":
                        has_audio = True
                return MediaInfo(
                    duration=dur,
                    width=width,
                    height=height,
                    fps=fps,
                    has_audio=has_audio,
                    file_size=size,
                )
        except Exception:
            pass

    ffmpeg_path = find_ffmpeg()
    if not ffmpeg_path:
        raise RuntimeError("FFmpeg не найден. Проверьте настройки или установите imageio-ffmpeg.")
    return _parse_ffmpeg_duration_fallback(file_path, ffmpeg_path)


def _format_ass_time(seconds: float) -> str:
    s = max(0.0, seconds)
    h = int(s // 3600)
    m = int((s % 3600) // 60)
    sec = s % 60
    cs = int(round((sec - int(sec)) * 100))
    if cs >= 100:
        cs = 99
    return f"{h}:{m:02d}:{int(sec):02d}.{cs:02d}"


def _hex_to_ass_color(hex_color: str, alpha: int = 0) -> str:
    c = hex_color.strip().lstrip("#")
    if len(c) != 6:
        c = "FFFFFF"
    r, g, b = c[0:2], c[2:4], c[4:6]
    return f"&H{alpha:02X}{b}{g}{r}".upper()


def _escape_ffmpeg_filter_path(path: str) -> str:
    # Escape path for FFmpeg subtitles filter on Windows/POSIX
    p = path.replace("\\", "/")
    p = p.replace(":", "\\:")
    p = p.replace("'", "\\'")
    return p


def generate_ass_subtitles(
    segments: list[dict[str, Any]],
    out_path: str,
    *,
    play_res_x: int = 1080,
    play_res_y: int = 1920,
    font_name: str = "Arial",
    font_size: int = 74,
    primary_color: str = "#FFFFFF",
    highlight_color: str = "#F59E0B",
    outline_color: str = "#0E1013",
    outline_size: int = 5,
    margin_v: int = 420,
    uppercase: bool = True,
    time_offset: float = 0.0,
    pause_at: Optional[float] = None,
    pause_duration: float = 0.0,
) -> str:
    """
    Generates dynamic word-by-word highlighted ASS subtitles.
    If pause_at is specified, shifts subtitle timestamps after pause_at by pause_duration
    so subtitles stay locked to the video after a mid-roll banner pause.
    """
    def _shift(t: float) -> float:
        rel = t - time_offset
        if pause_at is not None and pause_duration > 0 and rel >= pause_at:
            rel += pause_duration
        return max(0.0, rel)

    pri = _hex_to_ass_color(primary_color)
    hi = _hex_to_ass_color(highlight_color)
    out_c = _hex_to_ass_color(outline_color)
    back_c = _hex_to_ass_color("#000000", alpha=140)

    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {play_res_x}
PlayResY: {play_res_y}
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,{font_name},{font_size},{pri},{hi},{out_c},{back_c},-1,0,0,0,100,100,0,0,1,{outline_size},3,2,70,70,{margin_v},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    lines: list[str] = [header]

    for seg in segments:
        words = seg.get("words") or []
        if words:
            # Group words into punchy 3-word chunks for Shorts readability
            chunk_size = 3
            for i in range(0, len(words), chunk_size):
                chunk = words[i : i + chunk_size]
                for idx, active_w in enumerate(chunk):
                    w_start = _shift(float(active_w["start"]))
                    w_end = _shift(float(active_w["end"]))
                    if w_end <= w_start:
                        w_end = w_start + 0.12
                    parts = []
                    for j, w in enumerate(chunk):
                        txt = str(w.get("word", "")).strip()
                        if uppercase:
                            txt = txt.upper()
                        txt = txt.replace("{", "").replace("}", "")
                        if j == idx:
                            parts.append(f"{{\\c{hi}\\fscx108\\fscy108}}{txt}{{\\c{pri}\\fscx100\\fscy100}}")
                        else:
                            parts.append(txt)
                    line_txt = " ".join(parts)
                    lines.append(
                        f"Dialogue: 0,{_format_ass_time(w_start)},{_format_ass_time(w_end)},Default,,0,0,0,,{line_txt}"
                    )
        else:
            s = _shift(float(seg.get("start", 0.0)))
            e = _shift(float(seg.get("end", s + 1.5)))
            txt = str(seg.get("text", "")).strip()
            if uppercase:
                txt = txt.upper()
            if txt:
                lines.append(
                    f"Dialogue: 0,{_format_ass_time(s)},{_format_ass_time(e)},Default,,0,0,0,,{txt}"
                )

    Path(out_path).write_text("\n".join(lines), encoding="utf-8")
    return out_path


def resolve_encoder(requested: str) -> str:
    hw = detect_hardware()
    if requested == "h264_nvenc" and hw.nvenc_available:
        return "h264_nvenc"
    if requested == "auto":
        return hw.recommended_encoder
    return "libx264"


async def run_ffmpeg_with_progress(
    cmd: list[str],
    total_duration: float,
    on_progress: Optional[Callable[[float, str], Any]] = None,
) -> None:
    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    stderr_lines: list[str] = []
    time_re = re.compile(r"time=(\d+):(\d+):(\d+(?:\.\d+)?)")
    speed_re = re.compile(r"speed=\s*([\d.]+x)")

    assert proc.stderr is not None
    while True:
        raw = await proc.stderr.readline()
        if not raw:
            break
        line = raw.decode("utf-8", errors="replace").strip()
        if not line:
            continue
        stderr_lines.append(line)
        m = time_re.search(line)
        if m and total_duration > 0 and on_progress:
            cur = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
            pct = min(98.0, (cur / total_duration) * 100.0)
            sm = speed_re.search(line)
            spd = sm.group(1) if sm else ""
            res = on_progress(pct, f"Рендер FFmpeg: {pct:.0f}% {spd}".strip())
            if asyncio.iscoroutine(res):
                await res

    code = await proc.wait()
    if code != 0:
        tail = "\n".join(stderr_lines[-20:])
        raise RuntimeError(f"FFmpeg завершился с кодом {code}:\n{tail}")


def _position_expr(position: str, offset_x: int, offset_y: int) -> tuple[str, str]:
    if position == "top-left":
        return f"{offset_x}", f"{offset_y}"
    if position == "top-right":
        return f"W-w-{offset_x}", f"{offset_y}"
    if position == "bottom-left":
        return f"{offset_x}", f"H-h-{offset_y}"
    if position == "bottom-right":
        return f"W-w-{offset_x}", f"H-h-{offset_y}"
    return "(W-w)/2", "(H-h)/2"


async def render_vertical_clip(
    *,
    input_path: str,
    output_path: str,
    start_sec: float,
    end_sec: float,
    width: int = 1080,
    height: int = 1920,
    fps: int = 60,
    crop_mode: str = "center",          # center | blur_bg | split_zoom
    crop_x_offset: float = 0.0,         # -1.0 .. 1.0
    zoom: float = 1.0,
    encoder: str = "auto",
    crf: int = 20,
    volume: float = 1.0,
    normalize_lufs: bool = True,
    target_lufs: float = -14.0,
    music_path: Optional[str] = None,
    music_volume: float = 0.18,
    subtitles_segments: Optional[list[dict[str, Any]]] = None,
    subtitle_style: Optional[dict[str, Any]] = None,
    banner: Optional[dict[str, Any]] = None,
    on_progress: Optional[Callable[[float, str], Any]] = None,
) -> dict[str, Any]:
    """
    Full vertical clip export pipeline:
    - Trim [start_sec, end_sec]
    - Vertical 9:16 crop (center / blur_bg / split_zoom)
    - Optional mid-roll pause banner (freezes video, shows central banner for N sec, resumes seamlessly)
    - Optional constant corner banner (PNG/WebM/MP4 with opacity & position)
    - Optional ASS dynamic subtitles (automatically shifted around mid-roll pause)
    - Optional background music with auto-ducking + LUFS loudness normalization
    - Hardware NVENC or CPU libx264 export
    """
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        raise RuntimeError("FFmpeg не найден.")

    info = probe_media(input_path)
    clip_dur = max(0.5, end_sec - start_sec)
    chosen_encoder = resolve_encoder(encoder)

    # Determine if mid-roll pause banner is active
    has_midroll = bool(
        banner
        and banner.get("banner_type") == "midroll_pause"
        and banner.get("file_path")
        and os.path.exists(banner["file_path"])
    )
    has_corner = bool(
        banner
        and banner.get("banner_type") == "corner"
        and banner.get("file_path")
        and os.path.exists(banner["file_path"])
    )

    pause_at: Optional[float] = None
    pause_dur: float = 0.0
    if has_midroll and banner:
        pause_dur = max(1.0, min(15.0, float(banner.get("pause_duration") or 3.5)))
        if banner.get("trigger_mode") == "seconds":
            pause_at = float(banner.get("trigger_value") or (clip_dur * 0.5))
        else:
            pause_at = clip_dur * (float(banner.get("trigger_value") or 50.0) / 100.0)
        pause_at = max(0.5, min(clip_dur - 0.5, pause_at))

    total_expected_dur = clip_dur + (pause_dur if has_midroll else 0.0)

    # Build ASS subtitles file if provided
    ass_path: Optional[str] = None
    if subtitles_segments:
        style = subtitle_style or {}
        ass_path = str(TEMP_DIR / f"sub_{os.getpid()}_{abs(hash(output_path)) % 100000}.ass")
        generate_ass_subtitles(
            subtitles_segments,
            ass_path,
            play_res_x=width,
            play_res_y=height,
            font_name=style.get("font_name", "Arial"),
            font_size=int(style.get("font_size", 74)),
            primary_color=style.get("primary_color", "#FFFFFF"),
            highlight_color=style.get("highlight_color", "#F59E0B"),
            outline_color=style.get("outline_color", "#0E1013"),
            outline_size=int(style.get("outline_size", 5)),
            margin_v=int(style.get("margin_v", 420)),
            uppercase=bool(style.get("uppercase", True)),
            time_offset=start_sec,
            pause_at=pause_at,
            pause_duration=pause_dur,
        )

    # Inputs assembly
    cmd: list[str] = [ffmpeg, "-y", "-hide_banner"]
    # Input 0: main video trimmed accurately
    cmd += ["-ss", f"{start_sec:.3f}", "-t", f"{clip_dur:.3f}", "-i", input_path]
    next_idx = 1

    banner_idx: Optional[int] = None
    banner_is_video = False
    if (has_midroll or has_corner) and banner:
        b_path = banner["file_path"]
        banner_is_video = banner.get("media_kind") == "video" or b_path.lower().endswith(
            (".mp4", ".mov", ".webm", ".mkv")
        )
        if not banner_is_video:
            cmd += ["-loop", "1", "-i", b_path]
        else:
            cmd += ["-stream_loop", "-1", "-i", b_path]
        banner_idx = next_idx
        next_idx += 1

    music_idx: Optional[int] = None
    if music_path and os.path.exists(music_path):
        cmd += ["-stream_loop", "-1", "-i", music_path]
        music_idx = next_idx
        next_idx += 1

    fc: list[str] = []

    # Step 1: Vertical 9:16 framing of main video -> [v_framed]
    safe_zoom = max(1.0, min(2.5, float(zoom)))
    if crop_mode == "blur_bg":
        fc.append(
            f"[0:v]split=2[bg_src][fg_src];"
            f"[bg_src]scale={width}:{height}:force_original_aspect_ratio=increase,"
            f"crop={width}:{height},boxblur=24:4[bg];"
            f"[fg_src]scale={int(width * safe_zoom)}:-2:force_original_aspect_ratio=decrease[fg];"
            f"[bg][fg]overlay=(W-w)/2:(H-h)/2,fps={fps},format=yuv420p,setsar=1[v_framed]"
        )
    else:
        scaled_w = int(width * safe_zoom)
        scaled_h = int(height * safe_zoom)
        x_shift = f"max(0\\,min(iw-{width}\\,(iw-{width})/2+({crop_x_offset:.3f})*(iw-{width})/2))"
        fc.append(
            f"[0:v]scale={scaled_w}:{scaled_h}:force_original_aspect_ratio=increase,"
            f"crop=w={width}:h={height}:x='{x_shift}':y='(ih-{height})/2',"
            f"fps={fps},format=yuv420p,setsar=1[v_framed]"
        )

    # Step 2: Audio source -> [a_base]
    if info.has_audio:
        fc.append(
            f"[0:a]aformat=sample_rates=48000:channel_layouts=stereo,"
            f"volume={volume:.3f},asetpts=PTS-STARTPTS[a_base]"
        )
    else:
        fc.append(
            f"anullsrc=channel_layout=stereo:sample_rate=48000,"
            f"atrim=duration={clip_dur:.3f},asetpts=PTS-STARTPTS[a_base]"
        )

    # Step 3: Mid-roll pause insertion (splits video & audio, freezes frame, overlays central banner, concatenates)
    if has_midroll and banner and banner_idx is not None and pause_at is not None:
        b_scale_w = int(width * max(0.25, min(0.95, float(banner.get("scale") or 0.78))))
        b_opacity = max(0.1, min(1.0, float(banner.get("opacity") or 1.0)))
        fade_in_out = ""
        if banner.get("animation") == "fade":
            fade_out_start = max(0.2, pause_dur - 0.35)
            fade_in_out = f",fade=t=in:st=0:d=0.3:alpha=1,fade=t=out:st={fade_out_start:.2f}:d=0.3:alpha=1"

        fc.append(f"[v_framed]split=3[v_s1][v_sf][v_s2]")
        fc.append(f"[v_s1]trim=start=0:end={pause_at:.3f},setpts=PTS-STARTPTS[vp1]")
        fc.append(
            f"[v_sf]trim=start={pause_at:.3f}:end={pause_at + 0.08:.3f},setpts=PTS-STARTPTS,"
            f"tpad=stop_mode=clone:stop_duration={pause_dur:.3f},"
            f"trim=start=0:end={pause_dur:.3f},setpts=PTS-STARTPTS,"
            f"eq=brightness=-0.12[vp_freeze]"
        )
        fc.append(f"[v_s2]trim=start={pause_at:.3f},setpts=PTS-STARTPTS[vp2]")

        fc.append(
            f"[{banner_idx}:v]trim=start=0:end={pause_dur:.3f},setpts=PTS-STARTPTS,"
            f"scale={b_scale_w}:-2:force_original_aspect_ratio=decrease,"
            f"format=rgba,colorchannelmixer=aa={b_opacity:.2f}{fade_in_out}[b_mid]"
        )
        fc.append(
            f"[vp_freeze][b_mid]overlay=(W-w)/2:(H-h)/2:shortest=1,format=yuv420p[vp_mid]"
        )

        # Split audio around pause_at and insert silence during pause
        fc.append(f"[a_base]asplit=2[a_s1][a_s2]")
        fc.append(f"[a_s1]atrim=start=0:end={pause_at:.3f},asetpts=PTS-STARTPTS[ap1]")
        fc.append(
            f"anullsrc=channel_layout=stereo:sample_rate=48000,"
            f"atrim=duration={pause_dur:.3f},asetpts=PTS-STARTPTS[ap_mid]"
        )
        fc.append(f"[a_s2]atrim=start={pause_at:.3f},asetpts=PTS-STARTPTS[ap2]")

        fc.append(
            f"[vp1][ap1][vp_mid][ap_mid][vp2][ap2]concat=n=3:v=1:a=1[v_after_mid][a_after_mid]"
        )
        v_cur = "v_after_mid"
        a_cur = "a_after_mid"
    else:
        v_cur = "v_framed"
        a_cur = "a_base"

    # Step 4: Constant corner banner overlay
    if has_corner and banner and banner_idx is not None:
        b_scale_w = int(width * max(0.08, min(0.65, float(banner.get("scale") or 0.28))))
        b_opacity = max(0.1, min(1.0, float(banner.get("opacity") or 0.95)))
        ox, oy = _position_expr(
            str(banner.get("position") or "top-right"),
            int(banner.get("offset_x") or 40),
            int(banner.get("offset_y") or 140),
        )
        fc.append(
            f"[{banner_idx}:v]scale={b_scale_w}:-2:force_original_aspect_ratio=decrease,"
            f"format=rgba,colorchannelmixer=aa={b_opacity:.2f}[b_corner]"
        )
        fc.append(
            f"[{v_cur}][b_corner]overlay={ox}:{oy}:shortest=1,format=yuv420p[v_after_corner]"
        )
        v_cur = "v_after_corner"

    # Step 5: Burn ASS subtitles
    if ass_path and os.path.exists(ass_path):
        escaped_ass = _escape_ffmpeg_filter_path(ass_path)
        fc.append(f"[{v_cur}]subtitles='{escaped_ass}'[v_final]")
        v_cur = "v_final"

    # Step 6: Background music with auto-ducking
    if music_idx is not None:
        fc.append(
            f"[{music_idx}:a]aformat=sample_rates=48000:channel_layouts=stereo,"
            f"atrim=duration={total_expected_dur:.3f},asetpts=PTS-STARTPTS,"
            f"volume={music_volume:.3f}[m_trim]"
        )
        fc.append(f"[{a_cur}]asplit=2[v_voice][v_sc]")
        fc.append(
            f"[m_trim][v_sc]sidechaincompress=threshold=0.03:ratio=6:attack=40:release=350[m_duck]"
        )
        fc.append(f"[v_voice][m_duck]amix=inputs=2:duration=first:dropout_transition=2[a_mixed]")
        a_cur = "a_mixed"

    # Step 7: Loudness normalization
    if normalize_lufs:
        fc.append(
            f"[{a_cur}]loudnorm=I={target_lufs:.1f}:TP=-1.5:LRA=11[a_final]"
        )
        a_cur = "a_final"

    filter_complex = ";".join(fc)
    cmd += ["-filter_complex", filter_complex, "-map", f"[{v_cur}]", "-map", f"[{a_cur}]"]

    if chosen_encoder == "h264_nvenc":
        cmd += ["-c:v", "h264_nvenc", "-preset", "p5", "-cq", str(crf), "-pix_fmt", "yuv420p"]
    else:
        cmd += ["-c:v", "libx264", "-preset", "medium", "-crf", str(crf), "-pix_fmt", "yuv420p"]

    cmd += ["-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output_path]

    try:
        await run_ffmpeg_with_progress(cmd, total_expected_dur, on_progress=on_progress)
    finally:
        if ass_path and os.path.exists(ass_path):
            try:
                os.remove(ass_path)
            except OSError:
                pass

    out_info = probe_media(output_path)
    return {
        "output_path": output_path,
        "duration": round(out_info.duration, 2),
        "width": out_info.width,
        "height": out_info.height,
        "file_size": out_info.file_size,
        "encoder": chosen_encoder,
    }


async def render_faceless_video(
    *,
    voice_audio_path: str,
    background_video_path: Optional[str],
    output_path: str,
    width: int = 1080,
    height: int = 1920,
    fps: int = 60,
    encoder: str = "auto",
    crf: int = 20,
    music_path: Optional[str] = None,
    music_volume: float = 0.16,
    normalize_lufs: bool = True,
    target_lufs: float = -14.0,
    subtitles_segments: Optional[list[dict[str, Any]]] = None,
    subtitle_style: Optional[dict[str, Any]] = None,
    banner: Optional[dict[str, Any]] = None,
    on_progress: Optional[Callable[[float, str], Any]] = None,
) -> dict[str, Any]:
    """
    Renders an original faceless vertical video from TTS voiceover + looping background video
    (or procedural dark animated gradient if no background provided) + dynamic ASS subtitles
    + optional background music with ducking + optional corner banner.
    """
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        raise RuntimeError("FFmpeg не найден.")

    voice_info = probe_media(voice_audio_path)
    total_dur = max(2.0, voice_info.duration + 0.4)
    chosen_encoder = resolve_encoder(encoder)

    ass_path: Optional[str] = None
    if subtitles_segments:
        style = subtitle_style or {}
        ass_path = str(TEMP_DIR / f"fsub_{os.getpid()}_{abs(hash(output_path)) % 100000}.ass")
        generate_ass_subtitles(
            subtitles_segments,
            ass_path,
            play_res_x=width,
            play_res_y=height,
            font_name=style.get("font_name", "Arial"),
            font_size=int(style.get("font_size", 76)),
            primary_color=style.get("primary_color", "#FFFFFF"),
            highlight_color=style.get("highlight_color", "#F59E0B"),
            outline_color=style.get("outline_color", "#0E1013"),
            outline_size=int(style.get("outline_size", 5)),
            margin_v=int(style.get("margin_v", 460)),
            uppercase=bool(style.get("uppercase", True)),
        )

    cmd: list[str] = [ffmpeg, "-y", "-hide_banner"]
    # Input 0: background video or generated matte dark backdrop
    if background_video_path and os.path.exists(background_video_path):
        cmd += ["-stream_loop", "-1", "-i", background_video_path]
    else:
        cmd += [
            "-f",
            "lavfi",
            "-i",
            f"color=c=#12151C:s={width}x{height}:r={fps}:d={total_dur:.3f}",
        ]
    # Input 1: voice audio
    cmd += ["-i", voice_audio_path]
    next_idx = 2

    banner_idx: Optional[int] = None
    has_corner = bool(
        banner
        and banner.get("file_path")
        and os.path.exists(banner["file_path"])
    )
    if has_corner and banner:
        b_path = banner["file_path"]
        is_vid = banner.get("media_kind") == "video" or b_path.lower().endswith(
            (".mp4", ".mov", ".webm", ".mkv")
        )
        cmd += (["-stream_loop", "-1", "-i", b_path] if is_vid else ["-loop", "1", "-i", b_path])
        banner_idx = next_idx
        next_idx += 1

    music_idx: Optional[int] = None
    if music_path and os.path.exists(music_path):
        cmd += ["-stream_loop", "-1", "-i", music_path]
        music_idx = next_idx
        next_idx += 1

    fc: list[str] = []
    fc.append(
        f"[0:v]trim=duration={total_dur:.3f},setpts=PTS-STARTPTS,"
        f"scale={width}:{height}:force_original_aspect_ratio=increase,"
        f"crop={width}:{height},fps={fps},format=yuv420p,setsar=1[v_bg]"
    )
    v_cur = "v_bg"

    if has_corner and banner and banner_idx is not None:
        b_scale_w = int(width * max(0.08, min(0.65, float(banner.get("scale") or 0.26))))
        b_opacity = max(0.1, min(1.0, float(banner.get("opacity") or 0.95)))
        ox, oy = _position_expr(
            str(banner.get("position") or "top-right"),
            int(banner.get("offset_x") or 40),
            int(banner.get("offset_y") or 140),
        )
        fc.append(
            f"[{banner_idx}:v]scale={b_scale_w}:-2:force_original_aspect_ratio=decrease,"
            f"format=rgba,colorchannelmixer=aa={b_opacity:.2f}[b_ov]"
        )
        fc.append(f"[{v_cur}][b_ov]overlay={ox}:{oy}:shortest=1,format=yuv420p[v_b]")
        v_cur = "v_b"

    if ass_path and os.path.exists(ass_path):
        escaped_ass = _escape_ffmpeg_filter_path(ass_path)
        fc.append(f"[{v_cur}]subtitles='{escaped_ass}'[v_sub]")
        v_cur = "v_sub"

    fc.append("[1:a]aformat=sample_rates=48000:channel_layouts=stereo,asetpts=PTS-STARTPTS[a_voice]")
    a_cur = "a_voice"

    if music_idx is not None:
        fc.append(
            f"[{music_idx}:a]aformat=sample_rates=48000:channel_layouts=stereo,"
            f"atrim=duration={total_dur:.3f},asetpts=PTS-STARTPTS,"
            f"volume={music_volume:.3f}[m_trim]"
        )
        fc.append(f"[{a_cur}]asplit=2[av1][av2]")
        fc.append(
            f"[m_trim][av2]sidechaincompress=threshold=0.025:ratio=6:attack=40:release=350[m_duck]"
        )
        fc.append(f"[av1][m_duck]amix=inputs=2:duration=first:dropout_transition=2[a_mix]")
        a_cur = "a_mix"

    if normalize_lufs:
        fc.append(f"[{a_cur}]loudnorm=I={target_lufs:.1f}:TP=-1.5:LRA=11[a_norm]")
        a_cur = "a_norm"

    cmd += ["-filter_complex", ";".join(fc), "-map", f"[{v_cur}]", "-map", f"[{a_cur}]"]
    if chosen_encoder == "h264_nvenc":
        cmd += ["-c:v", "h264_nvenc", "-preset", "p5", "-cq", str(crf), "-pix_fmt", "yuv420p"]
    else:
        cmd += ["-c:v", "libx264", "-preset", "medium", "-crf", str(crf), "-pix_fmt", "yuv420p"]

    cmd += ["-c:a", "aac", "-b:a", "192k", "-t", f"{total_dur:.3f}", "-movflags", "+faststart", output_path]

    try:
        await run_ffmpeg_with_progress(cmd, total_dur, on_progress=on_progress)
    finally:
        if ass_path and os.path.exists(ass_path):
            try:
                os.remove(ass_path)
            except OSError:
                pass

    out_info = probe_media(output_path)
    return {
        "output_path": output_path,
        "duration": round(out_info.duration, 2),
        "width": out_info.width,
        "height": out_info.height,
        "file_size": out_info.file_size,
        "encoder": chosen_encoder,
    }
