import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  Link2,
  Play,
  Pause,
  Sparkles,
  Scissors,
  Type,
  Volume2,
  Megaphone,
  Download,
  Trash2,
  Eye,
  Film,
  Check,
} from 'lucide-react';
import {
  api,
  toFileUrl,
  type BannerPreset,
  type HighlightItem,
  type MediaAsset,
  type TranscriptSegment,
} from '../api/client';
import { useStudioStore } from '../store/studioStore';
import { SafeZoneOverlay, type SafeZonePlatform } from '../components/SafeZoneOverlay';

type InspectorTab = 'frame' | 'subtitles' | 'audio' | 'banner' | 'export';

function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

export const ClipperPage: React.FC = () => {
  const {
    mediaList,
    banners,
    prefillUrl,
    setPrefillUrl,
    refreshMedia,
    setJobDrawerOpen,
  } = useStudioStore();

  const sourceVideos = useMemo(
    () => mediaList.filter((m) => !['background', 'music'].includes(m.source_type)),
    [mediaList]
  );
  const musicTracks = useMemo(
    () => mediaList.filter((m) => m.source_type === 'music'),
    [mediaList]
  );

  const [selectedId, setSelectedId] = useState<string>('');
  const selectedMedia: MediaAsset | undefined = useMemo(
    () => sourceVideos.find((m) => m.id === selectedId) || sourceVideos[0],
    [sourceVideos, selectedId]
  );

  const [importUrl, setImportUrl] = useState('');
  const [busyMsg, setBusyMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Playback & timeline state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(15);
  const [clipTitle, setClipTitle] = useState('Клип #1');
  const [safeZone, setSafeZone] = useState<SafeZonePlatform>('tiktok');

  // Inspector state
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('frame');
  const [cropMode, setCropMode] = useState<'center' | 'blur_bg'>('center');
  const [cropX, setCropX] = useState(0);
  const [zoom, setZoom] = useState(1.0);

  // Subtitles state
  const [includeSubtitles, setIncludeSubtitles] = useState(true);
  const [subFontSize, setSubFontSize] = useState(74);
  const [subPrimary, setSubPrimary] = useState('#FFFFFF');
  const [subHighlight, setSubHighlight] = useState('#F59E0B');
  const [subMarginV, setSubMarginV] = useState(420);
  const [subUppercase, setSubUppercase] = useState(true);
  const [editableSubs, setEditableSubs] = useState<TranscriptSegment[]>([]);
  const [subsSaved, setSubsSaved] = useState(false);

  // Audio state
  const [volume, setVolume] = useState(1.0);
  const [normalizeLufs, setNormalizeLufs] = useState(true);
  const [targetLufs, setTargetLufs] = useState(-14);
  const [musicId, setMusicId] = useState('');
  const [musicVolume, setMusicVolume] = useState(0.16);

  // Banner state
  const [bannerId, setBannerId] = useState('');

  // Export state
  const [resolution, setResolution] = useState('1080x1920');
  const [fps, setFps] = useState(60);
  const [encoder, setEncoder] = useState('auto');
  const [crf, setCrf] = useState(20);

  useEffect(() => {
    if (prefillUrl) {
      setImportUrl(prefillUrl);
      setPrefillUrl('');
    }
  }, [prefillUrl, setPrefillUrl]);

  useEffect(() => {
    if (selectedMedia) {
      setSelectedId(selectedMedia.id);
      setStartSec(0);
      setEndSec(Math.min(selectedMedia.duration || 15, 30));
      setClipTitle(selectedMedia.title.slice(0, 42));
      setEditableSubs(selectedMedia.transcript || []);
      setCurrentTime(0);
      setIsPlaying(false);
    }
  }, [selectedMedia?.id]);

  // Sync transcript if analysis finishes in background
  useEffect(() => {
    if (selectedMedia?.transcript) {
      setEditableSubs(selectedMedia.transcript);
    }
  }, [selectedMedia?.transcript?.length]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 'i') {
        setStartSec(Math.min(currentTime, Math.max(0, endSec - 1)));
      } else if (e.key.toLowerCase() === 'o') {
        setEndSec(Math.max(currentTime, startSec + 1));
      } else if (e.key.toLowerCase() === 's') {
        setSafeZone((prev) =>
          prev === 'none'
            ? 'tiktok'
            : prev === 'tiktok'
            ? 'shorts'
            : prev === 'shorts'
            ? 'reels'
            : 'none'
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentTime, startSec, endSec]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      if (v.currentTime < startSec || v.currentTime >= endSec) {
        v.currentTime = startSec;
      }
      v.play().catch(() => {});
      setIsPlaying(true);
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const handleTimeUpdate = () => {
    const v = videoRef.current;
    if (!v) return;
    setCurrentTime(v.currentTime);
    if (v.currentTime >= endSec) {
      v.pause();
      v.currentTime = startSec;
      setIsPlaying(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setBusyMsg('Загрузка файла...');
    try {
      const created = await api.uploadMedia(file, 'local');
      await refreshMedia();
      setSelectedId(created.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setBusyMsg('');
      e.target.value = '';
    }
  };

  const handleMusicUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const created = await api.uploadMedia(file, 'music');
      await refreshMedia();
      setMusicId(created.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка загрузки музыки');
    } finally {
      e.target.value = '';
    }
  };

  const handleImportUrl = async () => {
    if (!importUrl.trim()) return;
    setErrorMsg('');
    try {
      await api.importMediaUrl(importUrl.trim());
      setImportUrl('');
      setJobDrawerOpen(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка импорта URL');
    }
  };

  const handleAnalyze = async () => {
    if (!selectedMedia) return;
    setErrorMsg('');
    try {
      await api.analyzeMedia(selectedMedia.id);
      setJobDrawerOpen(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка анализа');
    }
  };

  const applyHighlight = (h: HighlightItem) => {
    setStartSec(h.start);
    setEndSec(h.end);
    setClipTitle(h.title);
    if (videoRef.current) {
      videoRef.current.currentTime = h.start;
    }
  };

  const handleSaveTranscript = async () => {
    if (!selectedMedia) return;
    await api.updateTranscript(selectedMedia.id, editableSubs);
    setSubsSaved(true);
    setTimeout(() => setSubsSaved(false), 1800);
    await refreshMedia();
  };

  const handleRender = async () => {
    if (!selectedMedia) return;
    setErrorMsg('');
    try {
      await api.renderClip({
        media_id: selectedMedia.id,
        title: clipTitle.trim() || selectedMedia.title,
        start_sec: startSec,
        end_sec: endSec,
        resolution,
        fps,
        crop_mode: cropMode,
        crop_x_offset: cropX,
        zoom,
        encoder,
        crf,
        volume,
        normalize_lufs: normalizeLufs,
        target_lufs: targetLufs,
        music_media_id: musicId || null,
        music_volume: musicVolume,
        include_subtitles: includeSubtitles,
        subtitle_style: {
          font_size: subFontSize,
          primary_color: subPrimary,
          highlight_color: subHighlight,
          margin_v: subMarginV,
          uppercase: subUppercase,
        },
        banner_id: bannerId || null,
      });
      setJobDrawerOpen(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка запуска рендера');
    }
  };

  const activeBanner: BannerPreset | undefined = useMemo(
    () => banners.find((b) => b.id === bannerId),
    [banners, bannerId]
  );

  const activeSubtitle = useMemo(() => {
    if (!includeSubtitles) return null;
    return editableSubs.find(
      (s) => currentTime >= s.start && currentTime <= s.end
    );
  }, [editableSubs, currentTime, includeSubtitles]);

  const clipDuration = Math.max(0, endSec - startSec);
  const mediaUrl = selectedMedia ? toFileUrl(selectedMedia.file_path) : '';

  return (
    <div className="h-full grid grid-cols-[270px_1fr_340px] divide-x divide-[#272C37] overflow-hidden">
      {/* LEFT PANEL: Media Library + Highlights */}
      <div className="flex flex-col bg-[#15181E] overflow-hidden">
        <div className="p-3 border-b border-[#272C37] space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#9AA4B2]">
              Исходники
            </h2>
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#1D212A] hover:bg-[#272C37] border border-[#2F3645] text-xs font-medium text-[#F1F3F5] transition-colors">
              <Upload className="w-3.5 h-3.5 text-[#F59E0B]" />
              Файл
              <input
                type="file"
                accept="video/*"
                onChange={handleUpload}
                className="hidden"
              />
            </label>
          </div>

          <div className="flex gap-1.5">
            <input
              type="text"
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleImportUrl()}
              placeholder="YouTube / Twitch / TikTok URL..."
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5] placeholder:text-[#636D7E] focus:outline-none focus:border-[#F59E0B]"
            />
            <button
              onClick={handleImportUrl}
              title="Скачать через yt-dlp"
              className="px-2.5 py-1.5 rounded bg-[#F59E0B] hover:bg-[#D97706] text-[#0E1013] font-semibold text-xs transition-colors shrink-0"
            >
              <Link2 className="w-3.5 h-3.5" />
            </button>
          </div>
          {busyMsg && <div className="text-[11px] text-[#F59E0B]">{busyMsg}</div>}
          {errorMsg && <div className="text-[11px] text-rose-400">{errorMsg}</div>}
        </div>

        {/* Media list */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {sourceVideos.length === 0 ? (
            <div className="p-4 text-center text-xs text-[#9AA4B2] space-y-1">
              <Film className="w-6 h-6 mx-auto text-[#4B5565]" />
              <div>Загрузи видео с ПК или вставь ссылку сверху</div>
            </div>
          ) : (
            sourceVideos.map((m) => (
              <div
                key={m.id}
                onClick={() => setSelectedId(m.id)}
                className={`group p-2 rounded cursor-pointer border transition-colors ${
                  selectedMedia?.id === m.id
                    ? 'bg-[#1D212A] border-[#F59E0B]/60'
                    : 'bg-transparent border-transparent hover:bg-[#1A1E26]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs font-medium text-[#F1F3F5] line-clamp-2 leading-snug">
                    {m.title}
                  </div>
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      await api.deleteMedia(m.id);
                      await refreshMedia();
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 text-[#9AA4B2] hover:text-rose-400"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="mt-1 font-mono text-[10px] text-[#9AA4B2] flex items-center gap-2">
                  <span>{formatTime(m.duration)}</span>
                  <span>
                    {m.width}×{m.height}
                  </span>
                  {m.highlights?.length > 0 && (
                    <span className="text-[#F59E0B]">
                      {m.highlights.length} хайлайт.
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* AI Highlights section */}
        <div className="h-[42%] border-t border-[#272C37] flex flex-col">
          <div className="px-3 py-2 border-b border-[#272C37] flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#9AA4B2]">
              ИИ-хайлайты
            </span>
            <button
              disabled={!selectedMedia}
              onClick={handleAnalyze}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#F59E0B]/15 hover:bg-[#F59E0B]/25 disabled:opacity-40 text-[#F59E0B] text-[11px] font-medium transition-colors"
            >
              <Sparkles className="w-3 h-3" />
              Найти
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {!selectedMedia?.highlights?.length ? (
              <div className="p-3 text-[11px] text-[#9AA4B2] leading-relaxed">
                Нажми «Найти» — программа расшифрует речь и предложит лучшие
                вирусные моменты с таймкодами и хуками.
              </div>
            ) : (
              selectedMedia.highlights.map((h, i) => (
                <button
                  key={i}
                  onClick={() => applyHighlight(h)}
                  className="w-full text-left p-2.5 rounded bg-[#0E1013] hover:bg-[#1D212A] border border-[#272C37] hover:border-[#F59E0B]/50 transition-colors space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#F1F3F5] truncate">
                      {h.title}
                    </span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 shrink-0">
                      {h.score}/100
                    </span>
                  </div>
                  <div className="font-mono text-[10px] text-[#F59E0B]">
                    {formatTime(h.start)} → {formatTime(h.end)} (
                    {(h.end - h.start).toFixed(0)}s)
                  </div>
                  <div className="text-[11px] text-[#9AA4B2] line-clamp-2">
                    {h.reason}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* CENTER PANEL: 9:16 Viewport + Timeline */}
      <div className="flex flex-col bg-[#0E1013] overflow-hidden">
        {/* Top toolbar */}
        <div className="h-11 px-4 border-b border-[#272C37] bg-[#15181E] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Scissors className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <input
              type="text"
              value={clipTitle}
              onChange={(e) => setClipTitle(e.target.value)}
              className="bg-transparent text-xs font-medium text-[#F1F3F5] focus:outline-none border-b border-transparent focus:border-[#F59E0B] px-1 py-0.5 w-56"
              placeholder="Название клипа"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[#9AA4B2] flex items-center gap-1">
              <Eye className="w-3.5 h-3.5" /> Safe-Zone:
            </span>
            {(['none', 'tiktok', 'shorts', 'reels'] as SafeZonePlatform[]).map(
              (p) => (
                <button
                  key={p}
                  onClick={() => setSafeZone(p)}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium uppercase transition-colors ${
                    safeZone === p
                      ? 'bg-[#F59E0B] text-[#0E1013]'
                      : 'bg-[#1D212A] text-[#9AA4B2] hover:text-[#F1F3F5]'
                  }`}
                >
                  {p === 'none' ? 'Выкл' : p}
                </button>
              )
            )}
          </div>
        </div>

        {/* 9:16 Preview canvas */}
        <div className="flex-1 flex items-center justify-center p-4 overflow-hidden">
          {selectedMedia && mediaUrl ? (
            <div className="relative h-full max-h-[600px] aspect-[9/16] bg-black rounded-lg overflow-hidden border border-[#272C37] shadow-2xl">
              <video
                ref={videoRef}
                src={mediaUrl}
                onTimeUpdate={handleTimeUpdate}
                onEnded={() => setIsPlaying(false)}
                className={`w-full h-full ${
                  cropMode === 'blur_bg' ? 'object-contain' : 'object-cover'
                }`}
                style={{
                  transform: `scale(${zoom})`,
                  objectPosition: `${50 + cropX * 50}% 50%`,
                }}
              />

              {/* Live banner preview */}
              {activeBanner && (
                <div
                  className="pointer-events-none absolute z-10"
                  style={
                    activeBanner.banner_type === 'midroll_pause'
                      ? {
                          inset: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: 'rgba(0,0,0,0.22)',
                        }
                      : {
                          top: activeBanner.position.startsWith('top')
                            ? `${(activeBanner.offset_y / 1920) * 100}%`
                            : undefined,
                          bottom: activeBanner.position.startsWith('bottom')
                            ? `${(activeBanner.offset_y / 1920) * 100}%`
                            : undefined,
                          left: activeBanner.position.endsWith('left')
                            ? `${(activeBanner.offset_x / 1080) * 100}%`
                            : undefined,
                          right: activeBanner.position.endsWith('right')
                            ? `${(activeBanner.offset_x / 1080) * 100}%`
                            : undefined,
                          width: `${activeBanner.scale * 100}%`,
                          opacity: activeBanner.opacity,
                        }
                  }
                >
                  {activeBanner.media_kind === 'video' ? (
                    <video
                      src={toFileUrl(activeBanner.file_path)}
                      autoPlay
                      loop
                      muted
                      style={{
                        width:
                          activeBanner.banner_type === 'midroll_pause'
                            ? `${activeBanner.scale * 100}%`
                            : '100%',
                        opacity: activeBanner.opacity,
                      }}
                      className="rounded shadow-lg"
                    />
                  ) : (
                    <img
                      src={toFileUrl(activeBanner.file_path)}
                      alt={activeBanner.name}
                      style={{
                        width:
                          activeBanner.banner_type === 'midroll_pause'
                            ? `${activeBanner.scale * 100}%`
                            : '100%',
                        opacity: activeBanner.opacity,
                      }}
                      className="rounded shadow-lg object-contain"
                    />
                  )}
                  {activeBanner.banner_type === 'midroll_pause' && (
                    <span className="absolute top-3 left-3 px-2 py-0.5 rounded bg-[#0E1013]/85 border border-[#F59E0B]/50 font-mono text-[10px] text-[#F59E0B]">
                      MID-ROLL PAUSE ({activeBanner.pause_duration}s)
                    </span>
                  )}
                </div>
              )}

              {/* Live subtitle preview */}
              {includeSubtitles && activeSubtitle && (
                <div
                  className="pointer-events-none absolute inset-x-4 z-15 text-center font-extrabold tracking-tight leading-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]"
                  style={{
                    bottom: `${(subMarginV / 1920) * 100}%`,
                    fontSize: `${Math.max(13, subFontSize * 0.28)}px`,
                    color: subPrimary,
                    textTransform: subUppercase ? 'uppercase' : 'none',
                  }}
                >
                  {activeSubtitle.text}
                </div>
              )}

              <SafeZoneOverlay platform={safeZone} />
            </div>
          ) : (
            <div className="text-center space-y-2 text-[#9AA4B2]">
              <Scissors className="w-8 h-8 mx-auto text-[#3F4758]" />
              <div className="text-sm font-medium text-[#F1F3F5]">
                Нет выбранного видео
              </div>
              <div className="text-xs">
                Загрузи локальный файл или скачай ролик по ссылке слева
              </div>
            </div>
          )}
        </div>

        {/* Bottom Timeline & Transport */}
        <div className="h-36 border-t border-[#272C37] bg-[#15181E] px-4 py-3 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                onClick={togglePlay}
                disabled={!selectedMedia}
                className="w-8 h-8 rounded bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-40 text-[#0E1013] flex items-center justify-center transition-colors"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4 ml-0.5" />
                )}
              </button>
              <div className="font-mono text-xs text-[#F1F3F5]">
                {formatTime(currentTime)}
                <span className="text-[#636D7E]"> / </span>
                <span className="text-[#9AA4B2]">
                  {formatTime(selectedMedia?.duration || 0)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-4 font-mono text-[11px] text-[#9AA4B2]">
              <span>
                IN: <strong className="text-[#F1F3F5]">{formatTime(startSec)}</strong>
              </span>
              <span>
                OUT: <strong className="text-[#F1F3F5]">{formatTime(endSec)}</strong>
              </span>
              <span className="px-2 py-0.5 rounded bg-[#1D212A] text-[#F59E0B]">
                Длина: {clipDuration.toFixed(1)}s
              </span>
            </div>

            <div className="text-[10px] text-[#636D7E] hidden xl:block font-mono">
              Space Play · I/O Trim · S Safe-Zone
            </div>
          </div>

          {/* Interactive Trim Sliders */}
          {selectedMedia && (
            <div className="space-y-2">
              <div className="relative h-7 bg-[#0E1013] rounded border border-[#272C37] overflow-hidden">
                {/* Active trim highlight */}
                <div
                  className="absolute inset-y-0 bg-[#F59E0B]/20 border-x-2 border-[#F59E0B]"
                  style={{
                    left: `${(startSec / Math.max(0.1, selectedMedia.duration)) * 100}%`,
                    width: `${
                      ((endSec - startSec) / Math.max(0.1, selectedMedia.duration)) *
                      100
                    }%`,
                  }}
                />
                {/* Playhead */}
                <div
                  className="absolute inset-y-0 w-0.5 bg-[#F1F3F5]"
                  style={{
                    left: `${
                      (currentTime / Math.max(0.1, selectedMedia.duration)) * 100
                    }%`,
                  }}
                />
                <input
                  type="range"
                  min={0}
                  max={selectedMedia.duration || 1}
                  step={0.1}
                  value={currentTime}
                  onChange={(e) => {
                    const t = parseFloat(e.target.value);
                    setCurrentTime(t);
                    if (videoRef.current) videoRef.current.currentTime = t;
                  }}
                  className="absolute inset-0 w-full opacity-0 cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <label className="flex items-center gap-2 text-[11px] text-[#9AA4B2]">
                  <span className="w-12 shrink-0">Начало</span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0.5, endSec - 0.5)}
                    step={0.1}
                    value={startSec}
                    onChange={(e) => setStartSec(parseFloat(e.target.value))}
                    className="flex-1"
                  />
                </label>
                <label className="flex items-center gap-2 text-[11px] text-[#9AA4B2]">
                  <span className="w-12 shrink-0">Конец</span>
                  <input
                    type="range"
                    min={Math.min(selectedMedia.duration, startSec + 0.5)}
                    max={selectedMedia.duration || 1}
                    step={0.1}
                    value={endSec}
                    onChange={(e) => setEndSec(parseFloat(e.target.value))}
                    className="flex-1"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* RIGHT PANEL: Inspector */}
      <div className="flex flex-col bg-[#15181E] overflow-hidden">
        <div className="grid grid-cols-5 border-b border-[#272C37] bg-[#0E1013]">
          {(
            [
              { id: 'frame', label: 'Кадр', icon: Scissors },
              { id: 'subtitles', label: 'Субт.', icon: Type },
              { id: 'audio', label: 'Звук', icon: Volume2 },
              { id: 'banner', label: 'Баннер', icon: Megaphone },
              { id: 'export', label: 'Рендер', icon: Download },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setInspectorTab(id)}
              className={`py-2.5 flex flex-col items-center gap-1 text-[10px] font-medium border-b-2 transition-colors ${
                inspectorTab === id
                  ? 'border-[#F59E0B] text-[#F1F3F5] bg-[#15181E]'
                  : 'border-transparent text-[#9AA4B2] hover:text-[#F1F3F5]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {inspectorTab === 'frame' && (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#9AA4B2]">
                  Режим кадрирования 9:16
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setCropMode('center')}
                    className={`py-2 px-3 rounded text-xs font-medium border transition-colors ${
                      cropMode === 'center'
                        ? 'bg-[#1D212A] border-[#F59E0B] text-[#F1F3F5]'
                        : 'bg-[#0E1013] border-[#272C37] text-[#9AA4B2]'
                    }`}
                  >
                    Fill Crop (9:16)
                  </button>
                  <button
                    onClick={() => setCropMode('blur_bg')}
                    className={`py-2 px-3 rounded text-xs font-medium border transition-colors ${
                      cropMode === 'blur_bg'
                        ? 'bg-[#1D212A] border-[#F59E0B] text-[#F1F3F5]'
                        : 'bg-[#0E1013] border-[#272C37] text-[#9AA4B2]'
                    }`}
                  >
                    Blur Background
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9AA4B2]">Смещение по X</span>
                  <span className="font-mono text-[#F1F3F5]">
                    {(cropX * 100).toFixed(0)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  value={cropX}
                  onChange={(e) => setCropX(parseFloat(e.target.value))}
                  className="w-full"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9AA4B2]">Масштаб (Zoom)</span>
                  <span className="font-mono text-[#F1F3F5]">
                    {zoom.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={2.2}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => setZoom(parseFloat(e.target.value))}
                  className="w-full"
                />
              </div>
            </>
          )}

          {inspectorTab === 'subtitles' && (
            <>
              <label className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#F1F3F5]">
                  Вжечь динамичные ASS-субтитры
                </span>
                <input
                  type="checkbox"
                  checked={includeSubtitles}
                  onChange={(e) => setIncludeSubtitles(e.target.checked)}
                  className="accent-[#F59E0B]"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 text-xs">
                  <span className="text-[#9AA4B2]">Основной цвет</span>
                  <input
                    type="color"
                    value={subPrimary}
                    onChange={(e) => setSubPrimary(e.target.value)}
                    className="w-full h-8 rounded bg-[#0E1013] border border-[#272C37] cursor-pointer"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[#9AA4B2]">Активное слово</span>
                  <input
                    type="color"
                    value={subHighlight}
                    onChange={(e) => setSubHighlight(e.target.value)}
                    className="w-full h-8 rounded bg-[#0E1013] border border-[#272C37] cursor-pointer"
                  />
                </label>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9AA4B2]">Размер шрифта</span>
                  <span className="font-mono">{subFontSize}px</span>
                </div>
                <input
                  type="range"
                  min={44}
                  max={110}
                  value={subFontSize}
                  onChange={(e) => setSubFontSize(parseInt(e.target.value, 10))}
                  className="w-full"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9AA4B2]">Отступ снизу (Safe-Zone)</span>
                  <span className="font-mono">{subMarginV}px</span>
                </div>
                <input
                  type="range"
                  min={180}
                  max={900}
                  step={10}
                  value={subMarginV}
                  onChange={(e) => setSubMarginV(parseInt(e.target.value, 10))}
                  className="w-full"
                />
              </div>

              <label className="flex items-center justify-between text-xs">
                <span className="text-[#9AA4B2]">Заглавные буквы (CAPS)</span>
                <input
                  type="checkbox"
                  checked={subUppercase}
                  onChange={(e) => setSubUppercase(e.target.checked)}
                  className="accent-[#F59E0B]"
                />
              </label>

              {/* Editable transcript list */}
              <div className="pt-2 border-t border-[#272C37] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#9AA4B2]">
                    Реплики ({editableSubs.length})
                  </span>
                  {editableSubs.length > 0 && (
                    <button
                      onClick={handleSaveTranscript}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#1D212A] hover:bg-[#272C37] text-[11px] text-[#F1F3F5]"
                    >
                      {subsSaved ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" /> Сохранено
                        </>
                      ) : (
                        'Сохранить правки'
                      )}
                    </button>
                  )}
                </div>
                <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                  {editableSubs.length === 0 ? (
                    <div className="text-[11px] text-[#636D7E]">
                      Запусти «Найти» в панели хайлайтов слева для автоматической
                      транскрипции.
                    </div>
                  ) : (
                    editableSubs.map((seg, idx) => (
                      <div
                        key={idx}
                        className="p-2 rounded bg-[#0E1013] border border-[#272C37] space-y-1"
                      >
                        <div className="font-mono text-[10px] text-[#9AA4B2]">
                          {formatTime(seg.start)} → {formatTime(seg.end)}
                        </div>
                        <input
                          type="text"
                          value={seg.text}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEditableSubs((prev) =>
                              prev.map((item, j) =>
                                j === idx ? { ...item, text: val, words: undefined } : item
                              )
                            );
                          }}
                          className="w-full bg-transparent text-xs text-[#F1F3F5] focus:outline-none"
                        />
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          )}

          {inspectorTab === 'audio' && (
            <>
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9AA4B2]">Громкость оригинала</span>
                  <span className="font-mono">{Math.round(volume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={volume}
                  onChange={(e) => setVolume(parseFloat(e.target.value))}
                  className="w-full"
                />
              </div>

              <label className="flex items-center justify-between text-xs">
                <span className="text-[#F1F3F5]">Нормализация громкости (LUFS)</span>
                <input
                  type="checkbox"
                  checked={normalizeLufs}
                  onChange={(e) => setNormalizeLufs(e.target.checked)}
                  className="accent-[#F59E0B]"
                />
              </label>

              {normalizeLufs && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#9AA4B2]">Целевой уровень</span>
                    <span className="font-mono">{targetLufs} LUFS</span>
                  </div>
                  <input
                    type="range"
                    min={-20}
                    max={-9}
                    step={0.5}
                    value={targetLufs}
                    onChange={(e) => setTargetLufs(parseFloat(e.target.value))}
                    className="w-full"
                  />
                </div>
              )}

              <div className="pt-3 border-t border-[#272C37] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#9AA4B2]">
                    Фоновая музыка (Auto-Ducking)
                  </span>
                  <label className="cursor-pointer text-[11px] text-[#F59E0B] hover:underline">
                    + Загрузить MP3
                    <input
                      type="file"
                      accept="audio/*"
                      onChange={handleMusicUpload}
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
                  {musicTracks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>

                {musicId && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#9AA4B2]">Громкость музыки</span>
                      <span className="font-mono">
                        {Math.round(musicVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={0.5}
                      step={0.01}
                      value={musicVolume}
                      onChange={(e) => setMusicVolume(parseFloat(e.target.value))}
                      className="w-full"
                    />
                  </div>
                )}
              </div>
            </>
          )}

          {inspectorTab === 'banner' && (
            <div className="space-y-3">
              <div className="text-xs text-[#9AA4B2] leading-relaxed">
                Выбери рекламный пресет из Ad Slot Manager (угловая плашка или
                мид-ролл пауза по центру видео).
              </div>
              <select
                value={bannerId}
                onChange={(e) => setBannerId(e.target.value)}
                className="w-full px-2.5 py-2 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5]"
              >
                <option value="">Без рекламного баннера</option>
                {banners.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.banner_type === 'midroll_pause' ? 'Mid-roll пауза' : 'Угловая плашка'})
                  </option>
                ))}
              </select>

              {activeBanner && (
                <div className="p-3 rounded bg-[#0E1013] border border-[#272C37] space-y-1.5 text-xs">
                  <div className="font-medium text-[#F1F3F5]">
                    {activeBanner.name}
                  </div>
                  <div className="font-mono text-[11px] text-[#9AA4B2] space-y-0.5">
                    <div>
                      Тип:{' '}
                      {activeBanner.banner_type === 'midroll_pause'
                        ? `Пауза ${activeBanner.pause_duration}s (${activeBanner.trigger_value}${
                            activeBanner.trigger_mode === 'percent' ? '%' : 's'
                          })`
                        : `Плашка (${activeBanner.position})`}
                    </div>
                    <div>
                      Масштаб: {Math.round(activeBanner.scale * 100)}% · Прозрачность:{' '}
                      {Math.round(activeBanner.opacity * 100)}%
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {inspectorTab === 'export' && (
            <div className="space-y-3">
              <label className="block space-y-1 text-xs">
                <span className="text-[#9AA4B2]">Разрешение</span>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                  className="w-full px-2.5 py-2 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5]"
                >
                  <option value="1080x1920">1080 × 1920 (Full HD 9:16)</option>
                  <option value="720x1280">720 × 1280 (HD 9:16, быстро)</option>
                  <option value="1440x2560">1440 × 2560 (2K QHD 9:16)</option>
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 text-xs">
                  <span className="text-[#9AA4B2]">FPS</span>
                  <select
                    value={fps}
                    onChange={(e) => setFps(parseInt(e.target.value, 10))}
                    className="w-full px-2.5 py-2 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5]"
                  >
                    <option value={60}>60 fps</option>
                    <option value={30}>30 fps</option>
                  </select>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="text-[#9AA4B2]">Кодек</span>
                  <select
                    value={encoder}
                    onChange={(e) => setEncoder(e.target.value)}
                    className="w-full px-2.5 py-2 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5]"
                  >
                    <option value="auto">Авто (NVENC / x264)</option>
                    <option value="h264_nvenc">NVIDIA NVENC (GPU)</option>
                    <option value="libx264">libx264 (CPU)</option>
                  </select>
                </label>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9AA4B2]">Качество (CRF / CQ)</span>
                  <span className="font-mono">{crf} (меньше = выше)</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={28}
                  value={crf}
                  onChange={(e) => setCrf(parseInt(e.target.value, 10))}
                  className="w-full"
                />
              </div>
            </div>
          )}
        </div>

        {/* Bottom primary CTA */}
        <div className="p-3 border-t border-[#272C37] bg-[#0E1013]">
          <button
            disabled={!selectedMedia}
            onClick={handleRender}
            className="w-full py-2.5 px-4 rounded bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-40 text-[#0E1013] font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
          >
            <Download className="w-4 h-4" />
            Экспортировать клип ({clipDuration.toFixed(1)}s)
          </button>
        </div>
      </div>
    </div>
  );
};
