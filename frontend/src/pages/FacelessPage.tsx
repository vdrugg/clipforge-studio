import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles, Mic, Upload, Film, Download } from 'lucide-react';
import { api, type VoiceOption } from '../api/client';
import { useStudioStore } from '../store/studioStore';

export const FacelessPage: React.FC = () => {
  const {
    mediaList,
    banners,
    prefillTopic,
    setPrefillTopic,
    refreshMedia,
    setJobDrawerOpen,
  } = useStudioStore();

  const backgrounds = useMemo(
    () => mediaList.filter((m) => m.source_type === 'background'),
    [mediaList]
  );
  const musicTracks = useMemo(
    () => mediaList.filter((m) => m.source_type === 'music'),
    [mediaList]
  );

  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [topic, setTopic] = useState('');
  const [formatType, setFormatType] = useState<'story' | 'facts' | 'breakdown' | 'top'>('story');
  const [durationSec, setDurationSec] = useState(35);
  const [language, setLanguage] = useState<'ru' | 'en'>('ru');

  const [title, setTitle] = useState('');
  const [hook, setHook] = useState('');
  const [script, setScript] = useState('');
  const [hashtags, setHashtags] = useState<string[]>([]);

  const [voice, setVoice] = useState('ru-RU-DmitryNeural');
  const [rate, setRate] = useState('+5%');
  const [bgId, setBgId] = useState('');
  const [musicId, setMusicId] = useState('');
  const [musicVolume, setMusicVolume] = useState(0.16);
  const [bannerId, setBannerId] = useState('');

  const [resolution, setResolution] = useState('1080x1920');
  const [fps, setFps] = useState(60);
  const [encoder, setEncoder] = useState('auto');
  const [subHighlight, setSubHighlight] = useState('#F59E0B');

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.listVoices().then(setVoices).catch(() => {});
  }, []);

  useEffect(() => {
    if (prefillTopic) {
      setTopic(prefillTopic);
      setPrefillTopic('');
    }
  }, [prefillTopic, setPrefillTopic]);

  const handleGenerateScript = async () => {
    if (!topic.trim()) {
      setError('Введи тему или идею ролика');
      return;
    }
    setError('');
    setGenerating(true);
    try {
      const res = await api.generateScript({
        topic: topic.trim(),
        format_type: formatType,
        duration_sec: durationSec,
        language,
      });
      setTitle(res.title || topic.trim());
      setHook(res.hook || '');
      setScript(res.script || '');
      setHashtags(res.hashtags || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка генерации сценария');
    } finally {
      setGenerating(false);
    }
  };

  const handleUploadBg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const created = await api.uploadMedia(f, 'background');
      await refreshMedia();
      setBgId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки фона');
    } finally {
      e.target.value = '';
    }
  };

  const handleUploadMusic = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const created = await api.uploadMedia(f, 'music');
      await refreshMedia();
      setMusicId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки трека');
    } finally {
      e.target.value = '';
    }
  };

  const handleRender = async () => {
    if (!script.trim()) {
      setError('Напиши или сгенерируй сценарий перед сборкой');
      return;
    }
    setError('');
    try {
      await api.renderFaceless({
        title: title.trim() || topic.trim() || 'Faceless ролик',
        script: script.trim(),
        voice,
        rate,
        background_media_id: bgId || null,
        music_media_id: musicId || null,
        music_volume: musicVolume,
        banner_id: bannerId || null,
        resolution,
        fps,
        encoder,
        subtitle_style: {
          highlight_color: subHighlight,
          font_size: 76,
          margin_v: 460,
          uppercase: true,
        },
      });
      setJobDrawerOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка запуска рендера');
    }
  };

  const wordCount = script.trim() ? script.trim().split(/\s+/).length : 0;
  const estSeconds = Math.round(wordCount / 2.4);

  return (
    <div className="h-full grid grid-cols-[1fr_360px] divide-x divide-[#272C37] overflow-hidden">
      {/* LEFT: Script Generator & Editor */}
      <div className="flex flex-col bg-[#0E1013] overflow-y-auto p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-base font-semibold text-[#F1F3F5]">
              Faceless Studio — оригинальный контент под AdSense
            </h1>
            <p className="text-xs text-[#9AA4B2] mt-0.5">
              Генерация сценария с жёстким хуком, нейронная озвучка с точными
              таймкодами слов, синхронизированные субтитры и фоновый видеоряд.
            </p>
          </div>
        </div>

        {/* Topic & format bar */}
        <div className="p-4 rounded-lg bg-[#15181E] border border-[#272C37] space-y-3">
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleGenerateScript()}
              placeholder="Тема ролика (например: Почему первый iPhone чуть не провалился на презентации)"
              className="px-3 py-2 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5] placeholder:text-[#636D7E] focus:outline-none focus:border-[#F59E0B]"
            />
            <button
              onClick={handleGenerateScript}
              disabled={generating}
              className="px-4 py-2 rounded bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-40 text-[#0E1013] font-semibold text-xs inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {generating ? 'Генерация...' : 'Сгенерировать сценарий'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'story', label: 'История' },
                  { id: 'facts', label: 'Факты' },
                  { id: 'breakdown', label: 'Разбор' },
                  { id: 'top', label: 'Топ-3' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFormatType(f.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                    formatType === f.id
                      ? 'bg-[#1D212A] text-[#F1F3F5] border border-[#F59E0B]/60'
                      : 'bg-[#0E1013] text-[#9AA4B2] border border-[#272C37]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 text-[#9AA4B2]">
              <span>Длина:</span>
              <select
                value={durationSec}
                onChange={(e) => setDurationSec(parseInt(e.target.value, 10))}
                className="px-2 py-1 rounded bg-[#0E1013] border border-[#272C37] text-[#F1F3F5] font-mono text-[11px]"
              >
                <option value={25}>~25 сек</option>
                <option value={35}>~35 сек</option>
                <option value={50}>~50 сек</option>
              </select>
            </label>

            <label className="flex items-center gap-2 text-[#9AA4B2]">
              <span>Язык:</span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as 'ru' | 'en')}
                className="px-2 py-1 rounded bg-[#0E1013] border border-[#272C37] text-[#F1F3F5] font-mono text-[11px]"
              >
                <option value="ru">RU</option>
                <option value="en">EN</option>
              </select>
            </label>
          </div>
          {error && <div className="text-xs text-rose-400">{error}</div>}
        </div>

        {/* Script editor */}
        <div className="flex-1 flex flex-col p-4 rounded-lg bg-[#15181E] border border-[#272C37] space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-xs">
              <span className="text-[#9AA4B2]">Название ролика</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Заголовок файла и видео"
                className="w-full px-2.5 py-1.5 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5]"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[#9AA4B2]">Хук (первые 1.5 сек)</span>
              <input
                type="text"
                value={hook}
                onChange={(e) => setHook(e.target.value)}
                placeholder="Первая цепляющая фраза"
                className="w-full px-2.5 py-1.5 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5]"
              />
            </label>
          </div>

          <div className="flex-1 flex flex-col space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#9AA4B2]">Текст для озвучки (TTS)</span>
              <span className="font-mono text-[11px] text-[#9AA4B2]">
                {wordCount} слов · ~{estSeconds}s
              </span>
            </div>
            <textarea
              value={script}
              onChange={(e) => setScript(e.target.value)}
              placeholder="Вставь или сгенерируй чистый текст диктора. Каждое слово автоматически получит таймкод для динамичных субтитров..."
              className="flex-1 min-h-[220px] w-full p-3 rounded bg-[#0E1013] border border-[#272C37] text-sm text-[#F1F3F5] leading-relaxed resize-none focus:outline-none focus:border-[#F59E0B]"
            />
          </div>

          {hashtags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {hashtags.map((tag, i) => (
                <span
                  key={i}
                  className="px-2 py-0.5 rounded bg-[#0E1013] border border-[#272C37] font-mono text-[11px] text-[#9AA4B2]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* RIGHT: Voice, Background, Audio & Export */}
      <div className="flex flex-col bg-[#15181E] overflow-hidden">
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Voice */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#9AA4B2]">
              <Mic className="w-3.5 h-3.5 text-[#F59E0B]" />
              Озвучка (Edge Neural TTS)
            </div>
            <select
              value={voice}
              onChange={(e) => setVoice(e.target.value)}
              className="w-full px-2.5 py-2 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5]"
            >
              {voices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
            <label className="block space-y-1 text-xs">
              <span className="text-[#9AA4B2]">Темп речи</span>
              <select
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                className="w-full px-2.5 py-2 rounded bg-[#0E1013] border border-[#272C37] text-xs font-mono"
              >
                <option value="-5%">-5% (спокойный)</option>
                <option value="+0%">0% (стандарт)</option>
                <option value="+5%">+5% (динамика Shorts)</option>
                <option value="+12%">+12% (быстрый темп)</option>
              </select>
            </label>
          </div>

          {/* Background video */}
          <div className="pt-4 border-t border-[#272C37] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#9AA4B2]">
                <Film className="w-3.5 h-3.5 text-[#F59E0B]" />
                Фоновый видеоряд
              </span>
              <label className="cursor-pointer inline-flex items-center gap-1 text-[11px] text-[#F59E0B] hover:underline">
                <Upload className="w-3 h-3" /> Загрузить
                <input
                  type="file"
                  accept="video/*"
                  onChange={handleUploadBg}
                  className="hidden"
                />
              </label>
            </div>
            <select
              value={bgId}
              onChange={(e) => setBgId(e.target.value)}
              className="w-full px-2.5 py-2 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5]"
            >
              <option value="">Тёмный студийный фон (авто)</option>
              {backgrounds.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title} ({b.duration.toFixed(0)}s)
                </option>
              ))}
            </select>
          </div>

          {/* Music & Banner */}
          <div className="pt-4 border-t border-[#272C37] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#9AA4B2]">
                Музыка (Ducking) и Баннер
              </span>
              <label className="cursor-pointer text-[11px] text-[#F59E0B] hover:underline">
                + MP3
                <input
                  type="file"
                  accept="audio/*"
                  onChange={handleUploadMusic}
                  className="hidden"
                />
              </label>
            </div>
            <select
              value={musicId}
              onChange={(e) => setMusicId(e.target.value)}
              className="w-full px-2.5 py-2 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5]"
            >
              <option value="">Без фоновой музыки</option>
              {musicTracks.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>

            {musicId && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9AA4B2]">Уровень музыки</span>
                  <span className="font-mono">{Math.round(musicVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.45}
                  step={0.01}
                  value={musicVolume}
                  onChange={(e) => setMusicVolume(parseFloat(e.target.value))}
                  className="w-full"
                />
              </div>
            )}

            <select
              value={bannerId}
              onChange={(e) => setBannerId(e.target.value)}
              className="w-full px-2.5 py-2 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5]"
            >
              <option value="">Без баннера (чистый AdSense)</option>
              {banners.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          {/* Export settings */}
          <div className="pt-4 border-t border-[#272C37] space-y-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#9AA4B2]">
              Параметры рендера
            </span>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
                className="px-2 py-1.5 rounded bg-[#0E1013] border border-[#272C37] text-xs"
              >
                <option value="1080x1920">1080×1920</option>
                <option value="720x1280">720×1280</option>
              </select>
              <select
                value={fps}
                onChange={(e) => setFps(parseInt(e.target.value, 10))}
                className="px-2 py-1.5 rounded bg-[#0E1013] border border-[#272C37] text-xs"
              >
                <option value={60}>60 fps</option>
                <option value={30}>30 fps</option>
              </select>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#9AA4B2]">Акцент субтитров</span>
              <input
                type="color"
                value={subHighlight}
                onChange={(e) => setSubHighlight(e.target.value)}
                className="w-10 h-6 rounded bg-[#0E1013] border border-[#272C37] cursor-pointer"
              />
            </div>
            <select
              value={encoder}
              onChange={(e) => setEncoder(e.target.value)}
              className="w-full px-2 py-1.5 rounded bg-[#0E1013] border border-[#272C37] text-xs"
            >
              <option value="auto">Кодек: Авто (NVENC / x264)</option>
              <option value="h264_nvenc">NVIDIA NVENC</option>
              <option value="libx264">libx264 (CPU)</option>
            </select>
          </div>
        </div>

        <div className="p-3 border-t border-[#272C37] bg-[#0E1013]">
          <button
            onClick={handleRender}
            disabled={!script.trim()}
            className="w-full py-2.5 px-4 rounded bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-40 text-[#0E1013] font-semibold text-xs flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            Собрать Faceless-видео
          </button>
        </div>
      </div>
    </div>
  );
};
