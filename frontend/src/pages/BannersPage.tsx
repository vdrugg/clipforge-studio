import React, { useState } from 'react';
import { Plus, Trash2, Megaphone, Eye } from 'lucide-react';
import { api, toFileUrl, type BannerPreset } from '../api/client';
import { useStudioStore } from '../store/studioStore';
import { SafeZoneOverlay, type SafeZonePlatform } from '../components/SafeZoneOverlay';

export const BannersPage: React.FC = () => {
  const { banners, refreshBanners } = useStudioStore();
  const [selectedId, setSelectedId] = useState<string>('');
  const [safeZone, setSafeZone] = useState<SafeZonePlatform>('tiktok');
  const [creating, setCreating] = useState(false);

  // Create form
  const [name, setName] = useState('');
  const [advertiser, setAdvertiser] = useState('');
  const [bannerType, setBannerType] = useState<'corner' | 'midroll_pause'>('corner');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');

  const active: BannerPreset | undefined =
    banners.find((b) => b.id === selectedId) || banners[0];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !file) {
      setError('Укажите название и выберите файл баннера (PNG / WebM / MP4)');
      return;
    }
    setError('');
    setCreating(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('name', name.trim());
      fd.append('advertiser', advertiser.trim());
      fd.append('banner_type', bannerType);
      fd.append('position', bannerType === 'midroll_pause' ? 'center' : 'top-right');
      fd.append('scale', bannerType === 'midroll_pause' ? '0.78' : '0.28');
      fd.append('pause_duration', '3.5');
      const created = await api.createBanner(fd);
      await refreshBanners();
      setSelectedId(created.id);
      setName('');
      setAdvertiser('');
      setFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка создания баннера');
    } finally {
      setCreating(false);
    }
  };

  const patchActive = async (patch: Partial<BannerPreset>) => {
    if (!active) return;
    await api.updateBanner(active.id, patch);
    await refreshBanners();
  };

  return (
    <div className="h-full grid grid-cols-[300px_1fr_340px] divide-x divide-[#272C37] overflow-hidden">
      {/* LEFT: Create + Presets list */}
      <div className="flex flex-col bg-[#15181E] overflow-hidden">
        <form onSubmit={handleCreate} className="p-3 border-b border-[#272C37] space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#9AA4B2]">
            Новый рекламный слот
          </div>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Название (напр. FunPay пауза)"
            className="w-full px-2.5 py-1.5 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5] focus:outline-none focus:border-[#F59E0B]"
          />
          <input
            type="text"
            value={advertiser}
            onChange={(e) => setAdvertiser(e.target.value)}
            placeholder="Рекламодатель (FunPay, Playerok...)"
            className="w-full px-2.5 py-1.5 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5] focus:outline-none focus:border-[#F59E0B]"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setBannerType('corner')}
              className={`py-1.5 rounded text-[11px] font-medium border ${
                bannerType === 'corner'
                  ? 'bg-[#1D212A] border-[#F59E0B] text-[#F1F3F5]'
                  : 'bg-[#0E1013] border-[#272C37] text-[#9AA4B2]'
              }`}
            >
              Угловая плашка
            </button>
            <button
              type="button"
              onClick={() => setBannerType('midroll_pause')}
              className={`py-1.5 rounded text-[11px] font-medium border ${
                bannerType === 'midroll_pause'
                  ? 'bg-[#1D212A] border-[#F59E0B] text-[#F1F3F5]'
                  : 'bg-[#0E1013] border-[#272C37] text-[#9AA4B2]'
              }`}
            >
              Мид-ролл пауза
            </button>
          </div>
          <label className="block w-full px-2.5 py-2 rounded border border-dashed border-[#363D4C] hover:border-[#F59E0B] text-center text-[11px] text-[#9AA4B2] cursor-pointer">
            {file ? file.name : 'Выбрать PNG / WebM / MP4'}
            <input
              type="file"
              accept="image/*,video/*"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="hidden"
            />
          </label>
          {error && <div className="text-[11px] text-rose-400">{error}</div>}
          <button
            type="submit"
            disabled={creating}
            className="w-full py-2 rounded bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-40 text-[#0E1013] font-semibold text-xs inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            {creating ? 'Сохранение...' : 'Добавить пресет'}
          </button>
        </form>

        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {banners.length === 0 ? (
            <div className="p-4 text-center text-xs text-[#9AA4B2]">
              Пресеты баннеров пока не добавлены.
            </div>
          ) : (
            banners.map((b) => (
              <div
                key={b.id}
                onClick={() => setSelectedId(b.id)}
                className={`group p-2.5 rounded cursor-pointer border transition-colors ${
                  active?.id === b.id
                    ? 'bg-[#1D212A] border-[#F59E0B]/60'
                    : 'bg-[#0E1013] border-[#272C37] hover:border-[#3A4150]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-[#F1F3F5]">{b.name}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-[#9AA4B2]">
                      {b.banner_type === 'midroll_pause'
                        ? `MID-ROLL · ${b.pause_duration}s`
                        : `CORNER · ${b.position}`}
                    </div>
                  </div>
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      await api.deleteBanner(b.id);
                      await refreshBanners();
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 text-[#9AA4B2] hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* CENTER: Live 9:16 Safe-Zone Stage */}
      <div className="flex flex-col bg-[#0E1013] overflow-hidden">
        <div className="h-11 px-4 border-b border-[#272C37] bg-[#15181E] flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-medium text-[#F1F3F5]">
            <Megaphone className="w-4 h-4 text-[#F59E0B]" />
            Предпросмотр размещения 9:16
          </div>
          <div className="flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5 text-[#9AA4B2]" />
            {(['none', 'tiktok', 'shorts', 'reels'] as SafeZonePlatform[]).map((p) => (
              <button
                key={p}
                onClick={() => setSafeZone(p)}
                className={`px-2 py-0.5 rounded text-[11px] font-medium uppercase ${
                  safeZone === p
                    ? 'bg-[#F59E0B] text-[#0E1013]'
                    : 'bg-[#1D212A] text-[#9AA4B2]'
                }`}
              >
                {p === 'none' ? 'Выкл' : p}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 flex items-center justify-center p-6">
          <div className="relative h-full max-h-[620px] aspect-[9/16] rounded-lg overflow-hidden border border-[#272C37] bg-[#14171F]">
            {/* Grid background representing video frame */}
            <div
              className="absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  'linear-gradient(#2E3545 1px, transparent 1px), linear-gradient(90deg, #2E3545 1px, transparent 1px)',
                backgroundSize: '24px 24px',
              }}
            />

            {active ? (
              <div
                className="absolute z-10"
                style={
                  active.banner_type === 'midroll_pause'
                    ? {
                        inset: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: 'rgba(0,0,0,0.45)',
                      }
                    : {
                        top: active.position.startsWith('top')
                          ? `${(active.offset_y / 1920) * 100}%`
                          : undefined,
                        bottom: active.position.startsWith('bottom')
                          ? `${(active.offset_y / 1920) * 100}%`
                          : undefined,
                        left: active.position.endsWith('left')
                          ? `${(active.offset_x / 1080) * 100}%`
                          : undefined,
                        right: active.position.endsWith('right')
                          ? `${(active.offset_x / 1080) * 100}%`
                          : undefined,
                        width: `${active.scale * 100}%`,
                        opacity: active.opacity,
                      }
                }
              >
                {active.media_kind === 'video' ? (
                  <video
                    src={toFileUrl(active.file_path)}
                    autoPlay
                    loop
                    muted
                    style={{
                      width:
                        active.banner_type === 'midroll_pause'
                          ? `${active.scale * 100}%`
                          : '100%',
                      opacity: active.opacity,
                    }}
                    className="rounded shadow-xl"
                  />
                ) : (
                  <img
                    src={toFileUrl(active.file_path)}
                    alt={active.name}
                    style={{
                      width:
                        active.banner_type === 'midroll_pause'
                          ? `${active.scale * 100}%`
                          : '100%',
                      opacity: active.opacity,
                    }}
                    className="rounded shadow-xl object-contain"
                  />
                )}
              </div>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-xs text-[#9AA4B2] px-6 text-center">
                Загрузи PNG/MP4 баннер слева, чтобы настроить его позицию и
                тайминг паузы
              </div>
            )}

            <SafeZoneOverlay platform={safeZone} />
          </div>
        </div>
      </div>

      {/* RIGHT: Banner Parameters */}
      <div className="bg-[#15181E] p-4 overflow-y-auto space-y-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9AA4B2]">
          Параметры интеграции
        </h3>
        {!active ? (
          <div className="text-xs text-[#636D7E]">Выбери баннер слева.</div>
        ) : (
          <>
            <div className="space-y-1.5 text-xs">
              <span className="text-[#9AA4B2]">Формат показа</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => patchActive({ banner_type: 'corner' })}
                  className={`py-2 rounded border font-medium ${
                    active.banner_type === 'corner'
                      ? 'bg-[#1D212A] border-[#F59E0B] text-[#F1F3F5]'
                      : 'bg-[#0E1013] border-[#272C37] text-[#9AA4B2]'
                  }`}
                >
                  Постоянная плашка
                </button>
                <button
                  onClick={() =>
                    patchActive({ banner_type: 'midroll_pause', position: 'center' })
                  }
                  className={`py-2 rounded border font-medium ${
                    active.banner_type === 'midroll_pause'
                      ? 'bg-[#1D212A] border-[#F59E0B] text-[#F1F3F5]'
                      : 'bg-[#0E1013] border-[#272C37] text-[#9AA4B2]'
                  }`}
                >
                  Мид-ролл пауза
                </button>
              </div>
            </div>

            {active.banner_type === 'corner' ? (
              <>
                <label className="block space-y-1 text-xs">
                  <span className="text-[#9AA4B2]">Угол экрана</span>
                  <select
                    value={active.position}
                    onChange={(e) =>
                      patchActive({
                        position: e.target.value as BannerPreset['position'],
                      })
                    }
                    className="w-full px-2.5 py-2 rounded bg-[#0E1013] border border-[#272C37] text-xs"
                  >
                    <option value="top-left">Верх-лево</option>
                    <option value="top-right">Верх-право</option>
                    <option value="bottom-left">Низ-лево</option>
                    <option value="bottom-right">Низ-право</option>
                  </select>
                </label>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#9AA4B2]">Отступ X (px)</span>
                    <span className="font-mono">{active.offset_x}</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={300}
                    value={active.offset_x}
                    onChange={(e) =>
                      patchActive({ offset_x: parseInt(e.target.value, 10) })
                    }
                    className="w-full"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#9AA4B2]">Отступ Y (px)</span>
                    <span className="font-mono">{active.offset_y}</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={600}
                    value={active.offset_y}
                    onChange={(e) =>
                      patchActive({ offset_y: parseInt(e.target.value, 10) })
                    }
                    className="w-full"
                  />
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#9AA4B2]">Длительность паузы</span>
                    <span className="font-mono">{active.pause_duration}s</span>
                  </div>
                  <input
                    type="range"
                    min={1.5}
                    max={8}
                    step={0.5}
                    value={active.pause_duration}
                    onChange={(e) =>
                      patchActive({ pause_duration: parseFloat(e.target.value) })
                    }
                    className="w-full"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1 text-xs">
                    <span className="text-[#9AA4B2]">Точка вставки</span>
                    <select
                      value={active.trigger_mode}
                      onChange={(e) =>
                        patchActive({
                          trigger_mode: e.target.value as 'percent' | 'seconds',
                        })
                      }
                      className="w-full px-2 py-1.5 rounded bg-[#0E1013] border border-[#272C37] text-xs"
                    >
                      <option value="percent">% видео</option>
                      <option value="seconds">Секунда</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="text-[#9AA4B2]">Значение</span>
                    <input
                      type="number"
                      value={active.trigger_value}
                      onChange={(e) =>
                        patchActive({ trigger_value: parseFloat(e.target.value) || 50 })
                      }
                      className="w-full px-2 py-1.5 rounded bg-[#0E1013] border border-[#272C37] text-xs font-mono"
                    />
                  </label>
                </div>

                <label className="block space-y-1 text-xs">
                  <span className="text-[#9AA4B2]">Анимация появления</span>
                  <select
                    value={active.animation}
                    onChange={(e) =>
                      patchActive({
                        animation: e.target.value as 'none' | 'fade' | 'slide',
                      })
                    }
                    className="w-full px-2.5 py-2 rounded bg-[#0E1013] border border-[#272C37] text-xs"
                  >
                    <option value="fade">Плавный Fade In / Out</option>
                    <option value="none">Мгновенная врезка</option>
                  </select>
                </label>
              </>
            )}

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-[#9AA4B2]">Размер баннера (% ширины)</span>
                <span className="font-mono">{Math.round(active.scale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.12}
                max={0.92}
                step={0.02}
                value={active.scale}
                onChange={(e) => patchActive({ scale: parseFloat(e.target.value) })}
                className="w-full"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-[#9AA4B2]">Непрозрачность</span>
                <span className="font-mono">{Math.round(active.opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={active.opacity}
                onChange={(e) => patchActive({ opacity: parseFloat(e.target.value) })}
                className="w-full"
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
};
