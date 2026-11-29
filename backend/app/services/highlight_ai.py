from __future__ import annotations

import asyncio
import json
import re
from typing import Any

from app.config import detect_hardware, load_settings


def _extract_json_block(text: str, default: Any) -> Any:
    if not text:
        return default
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        return json.loads(cleaned)
    except Exception:
        m = re.search(r"(\[.*\]|\{.*\})", cleaned, re.DOTALL)
        if m:
            try:
                return json.loads(m.group(1))
            except Exception:
                return default
    return default


async def _ask_gemini(prompt: str) -> str:
    settings = load_settings()
    api_key = settings.get("gemini_api_key") or ""
    model = settings.get("gemini_model") or "gemini-4-hydrogen"
    hw = detect_hardware()
    if not api_key or not hw.gemini_sdk_available:
        return ""

    def _call() -> str:
        from google import genai  # type: ignore

        client = genai.Client(api_key=api_key)
        interaction = client.interactions.create(model=model, input=prompt)
        return interaction.output_text or ""

    return await asyncio.to_thread(_call)


async def find_viral_highlights(
    transcript: list[dict[str, Any]],
    duration: float,
    title: str = "",
) -> list[dict[str, Any]]:
    """
    Uses Gemini API to identify high-retention 15-55s vertical clip candidates from transcript.
    Falls back to smart evenly-spaced candidates if API key is not configured yet.
    """
    if transcript:
        lines = [
            f"[{s['start']:.1f}s - {s['end']:.1f}s] {s.get('text', '')}"
            for s in transcript[:250]
        ]
        transcript_text = "\n".join(lines)
        prompt = f"""Ты — опытный продюсер вирусных YouTube Shorts / TikTok нарезок.
Проанализируй транскрипт видео "{title}" (общая длина {duration:.1f} сек) и найди 3-6 самых сильных фрагментов длиной от 12 до 55 секунд, которые удержат зрителя.

Транскрипт:
{transcript_text}

Верни СТРОГО валидный JSON-массив без лишнего текста:
[
  {{
    "title": "Короткое название клипа",
    "hook": "Заголовок-хук на первые 1.5 секунды",
    "start": 12.5,
    "end": 38.0,
    "score": 88,
    "reason": "Почему момент зацепит зрителя (1 предложение)"
  }}
]"""
        raw = await _ask_gemini(prompt)
        parsed = _extract_json_block(raw, [])
        if isinstance(parsed, list) and parsed:
            valid = []
            for item in parsed:
                s = max(0.0, float(item.get("start", 0.0)))
                e = min(duration, float(item.get("end", s + 20.0)))
                if e - s < 3.0:
                    e = min(duration, s + 15.0)
                valid.append(
                    {
                        "title": str(item.get("title") or "Хайлайт"),
                        "hook": str(item.get("hook") or ""),
                        "start": round(s, 2),
                        "end": round(e, 2),
                        "score": int(item.get("score") or 75),
                        "reason": str(item.get("reason") or "Высокий потенциал удержания"),
                    }
                )
            return sorted(valid, key=lambda x: x["score"], reverse=True)

    # Heuristic fallback when no Gemini API key is set
    if duration <= 0:
        return []
    clip_len = min(30.0, max(6.0, duration * 0.45))
    candidates = []
    anchors = [0.0, max(0.0, duration * 0.35), max(0.0, duration - clip_len)]
    seen: set[int] = set()
    for idx, st in enumerate(anchors):
        key = int(st)
        if key in seen:
            continue
        seen.add(key)
        en = min(duration, st + clip_len)
        if en - st < 2.0:
            continue
        candidates.append(
            {
                "title": f"Фрагмент #{idx + 1}",
                "hook": "Смотри до конца — развязка удивит",
                "start": round(st, 2),
                "end": round(en, 2),
                "score": 78 - idx * 6,
                "reason": "Авторазметка (добавь Gemini API ключ в Настройках для семантического поиска хайлайтов)",
            }
        )
    return candidates


async def generate_faceless_script(
    topic: str,
    format_type: str = "story",
    duration_sec: int = 35,
    language: str = "ru",
) -> dict[str, Any]:
    word_budget = max(35, int(duration_sec * 2.4))
    prompt = f"""Ты — сценарист вирусных faceless-роликов для YouTube Shorts и TikTok (формат под официальную монетизацию AdSense).
Тема: "{topic}"
Формат: {format_type} (story = захватывающая история, facts = неожиданные факты, breakdown = разбор явления, top = быстрый топ-3)
Язык: {language}
Целевая длина: ~{duration_sec} секунд (~{word_budget} слов).

Требования:
- Первое предложение — жёсткий хук в первые 1.5 секунды, никакой воды и приветствий.
- Короткие, динамичные фразы, удобные для озвучки и субтитров.
- Финал с петлёй или сильной точкой.

Верни СТРОГО валидный JSON:
{{
  "title": "Цепляющее название ролика",
  "hook": "Первая фраза-хук",
  "script": "Полный чистый текст для озвучки без ремарок и таймкодов",
  "hashtags": ["#shorts", "#факты"]
}}"""
    raw = await _ask_gemini(prompt)
    parsed = _extract_json_block(raw, None)
    if isinstance(parsed, dict) and parsed.get("script"):
        return parsed

    # Clean offline fallback if no API key
    return {
        "title": f"{topic} — главный секрет",
        "hook": f"Почти никто не знает, что на самом деле скрывается за темой «{topic}».",
        "script": (
            f"Почти никто не знает, что на самом деле скрывается за темой {topic}. "
            f"Большинство людей упускают главную деталь, которая полностью меняет картину. "
            f"В первые три секунды всё кажется очевидным, но если присмотреться к фактам, "
            f"результат оказывается в разы интереснее. "
            f"Сохрани это видео, чтобы не потерять, и напиши в комментариях, сталкивался ли ты с этим."
        ),
        "hashtags": ["#shorts", "#истории", "#факты"],
    }


async def generate_post_mortem(
    tracked_videos: list[dict[str, Any]],
    competitor_outliers: list[dict[str, Any]],
) -> dict[str, Any]:
    prompt = f"""Ты — аналитик YouTube Shorts / TikTok. Проанализируй результаты автора и выстрелившие ролики конкурентов.

Мои ролики:
{json.dumps(tracked_videos[:25], ensure_ascii=False)}

Топ-аутлайеры конкурентов (outlier_score = просмотры / медиана канала):
{json.dumps(competitor_outliers[:15], ensure_ascii=False)}

Верни СТРОГО валидный JSON:
{{
  "summary": "Короткий честный вердикт в 2 предложениях",
  "what_worked": ["Пункт 1", "Пункт 2"],
  "what_failed": ["Ошибка 1", "Ошибка 2"],
  "next_actions": ["Конкретная идея/тест на сегодня 1", "Конкретная идея 2", "Конкретная идея 3"]
}}"""
    raw = await _ask_gemini(prompt)
    parsed = _extract_json_block(raw, None)
    if isinstance(parsed, dict) and parsed.get("summary"):
        return parsed

    top_my = sorted(tracked_videos, key=lambda x: x.get("latest_views", 0), reverse=True)
    best_title = top_my[0]["title"] if top_my else "пока нет роликов"
    return {
        "summary": (
            f"Отслеживается роликов: {len(tracked_videos)}, аутлайеров конкурентов: {len(competitor_outliers)}. "
            f"Лидер на канале: «{best_title}». Добавь Gemini API ключ для глубокого разбора паттернов."
        ),
        "what_worked": [
            "Собери минимум 5 опубликованных роликов с тегами хука и стиля субтитров для точного сравнения."
        ],
        "what_failed": [
            "Недостаточно данных или не подключён Gemini API ключ для семантического анализа."
        ],
        "next_actions": [
            "Возьми топ-1 ролик конкурента с outlier_score > 2.0 и адаптируй его структуру хука.",
            "Протестируй два варианта первой фразы (интрига vs конфликт) на одной теме.",
        ],
    }
