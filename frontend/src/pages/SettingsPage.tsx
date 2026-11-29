import React, { useEffect, useState } from 'react';
import { Cpu, CheckCircle2, XCircle, RefreshCw, Save, Zap } from 'lucide-react';
import { api, type StudioSettings } from '../api/client';
import { useStudioStore } from '../store/studioStore';

export const SettingsPage: React.FC = () => {
  const { hardware, refreshDiagnostics } = useStudioStore();
  const [settings, setSettings] = useState<StudioSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    api.getSettings().then(setSettings).catch(() => {});
  }, []);

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    setSavedMsg('');
    try {
      const updated = await api.updateSettings(settings);
      setSettings(updated);
      await refreshDiagnostics(false);
      setSavedMsg('Настройки сохранены в ./data/settings.json');
      setTimeout(() => setSavedMsg(''), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleTestGemini = async () => {
    setTestResult(null);
    const res = await api.testGemini();
    setTestResult(res);
  };

  return (
    <div className="h-full overflow-y-auto p-6 bg-[#0E1013]">
      <div className="max-w-4xl space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-base font-semibold text-[#F1F3F5]">
              Настройки и диагностика системы
            </h1>
            <p className="text-xs text-[#9AA4B2] mt-0.5">
              Автодетект GPU/NVENC для переноса на ПК с RTX 4070 Ti, ключи API и
              параметры рендера по умолчанию.
            </p>
          </div>
          <button
            onClick={() => refreshDiagnostics(true)}
            className="px-3 py-1.5 rounded bg-[#1D212A] hover:bg-[#272C37] text-xs text-[#F1F3F5] inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#F59E0B]" />
            Перепроверить железо
          </button>
        </div>

        {/* Hardware Diagnostics */}
        <div className="p-4 rounded-lg bg-[#15181E] border border-[#272C37] space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#9AA4B2]">
            <Cpu className="w-4 h-4 text-[#F59E0B]" />
            Аппаратный профиль и движки
          </div>

          {hardware && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded bg-[#0E1013] border border-[#272C37]">
                <div className="text-[#9AA4B2]">Видеокарта / CUDA</div>
                <div className="mt-1 font-mono text-[#F1F3F5] truncate">
                  {hardware.gpu_name || 'CPU режим (GPU не найден)'}
                </div>
              </div>
              <div className="p-3 rounded bg-[#0E1013] border border-[#272C37]">
                <div className="text-[#9AA4B2]">Рекомендуемый кодек</div>
                <div className="mt-1 font-mono text-[#F59E0B]">
                  {hardware.recommended_encoder}
                </div>
              </div>
              <div className="p-3 rounded bg-[#0E1013] border border-[#272C37]">
                <div className="text-[#9AA4B2]">FFmpeg</div>
                <div className="mt-1 flex items-center gap-1.5 font-mono">
                  {hardware.ffmpeg_path ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-400" />
                  )}
                  {hardware.ffmpeg_path ? 'Готов' : 'Не найден'}
                </div>
              </div>
              <div className="p-3 rounded bg-[#0E1013] border border-[#272C37]">
                <div className="text-[#9AA4B2]">yt-dlp</div>
                <div className="mt-1 flex items-center gap-1.5 font-mono">
                  {hardware.ytdlp_available ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-400" />
                  )}
                  {hardware.ytdlp_available ? 'Установлен' : 'Нет'}
                </div>
              </div>
              <div className="p-3 rounded bg-[#0E1013] border border-[#272C37]">
                <div className="text-[#9AA4B2]">Edge Neural TTS</div>
                <div className="mt-1 flex items-center gap-1.5 font-mono">
                  {hardware.edge_tts_available ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-400" />
                  )}
                  {hardware.edge_tts_available ? 'Готов' : 'Нет'}
                </div>
              </div>
              <div className="p-3 rounded bg-[#0E1013] border border-[#272C37]">
                <div className="text-[#9AA4B2]">Локальный Whisper</div>
                <div className="mt-1 flex items-center gap-1.5 font-mono">
                  {hardware.whisper_available ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <span className="text-[#F59E0B]">Gemini / Fallback</span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* API & Defaults */}
        {settings && (
          <div className="p-4 rounded-lg bg-[#15181E] border border-[#272C37] space-y-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#9AA4B2]">
              Gemini API и параметры студии
            </div>

            <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
              <label className="space-y-1 text-xs">
                <span className="text-[#9AA4B2]">Gemini API Key</span>
                <input
                  type="password"
                  value={settings.gemini_api_key}
                  onChange={(e) =>
                    setSettings({ ...settings, gemini_api_key: e.target.value })
                  }
                  placeholder="AIza..."
                  className="w-full px-3 py-2 rounded bg-[#0E1013] border border-[#272C37] text-xs font-mono text-[#F1F3F5]"
                />
              </label>
              <button
                onClick={handleTestGemini}
                className="px-3 py-2 rounded bg-[#1D212A] hover:bg-[#272C37] text-xs text-[#F1F3F5] inline-flex items-center gap-1.5"
              >
                <Zap className="w-3.5 h-3.5 text-[#F59E0B]" />
                Проверить ключ
              </button>
            </div>

            {testResult && (
              <div
                className={`p-2.5 rounded text-xs border ${
                  testResult.ok
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                }`}
              >
                {testResult.message}
              </div>
            )}

            <div className="grid grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-[#9AA4B2]">Модель Gemini</span>
                <select
                  value={settings.gemini_model}
                  onChange={(e) =>
                    setSettings({ ...settings, gemini_model: e.target.value })
                  }
                  className="w-full px-2.5 py-2 rounded bg-[#0E1013] border border-[#272C37] font-mono"
                >
                  <option value="gemini-4-hydrogen">gemini-4-hydrogen</option>
                  <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite</option>
                  <option value="gemini-4-argon">gemini-4-argon</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[#9AA4B2]">Кодек по умолчанию</span>
                <select
                  value={settings.default_encoder}
                  onChange={(e) =>
                    setSettings({ ...settings, default_encoder: e.target.value })
                  }
                  className="w-full px-2.5 py-2 rounded bg-[#0E1013] border border-[#272C37] font-mono"
                >
                  <option value="auto">auto (NVENC на 4070 Ti)</option>
                  <option value="h264_nvenc">h264_nvenc</option>
                  <option value="libx264">libx264</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[#9AA4B2]">Целевой LUFS</span>
                <input
                  type="number"
                  step="0.5"
                  value={settings.default_lufs}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      default_lufs: parseFloat(e.target.value) || -14,
                    })
                  }
                  className="w-full px-2.5 py-2 rounded bg-[#0E1013] border border-[#272C37] font-mono"
                />
              </label>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-emerald-400">{savedMsg}</span>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-2 rounded bg-[#F59E0B] hover:bg-[#D97706] text-[#0E1013] font-semibold text-xs inline-flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Сохранение...' : 'Сохранить настройки'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
