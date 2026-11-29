import React, { useEffect, useState } from 'react';
import {
  Radar,
  RefreshCw,
  Plus,
  Trash2,
  ExternalLink,
  Sparkles,
  Scissors,
  Wand2,
  BarChart3,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  api,
  type CompetitorChannel,
  type CompetitorVideo,
  type TrackedVideo,
} from '../api/client';
import { useStudioStore } from '../store/studioStore';

function fmtNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export const AnalyticsPage: React.FC = () => {
  const { setActiveTab, setPrefillUrl, setPrefillTopic, setJobDrawerOpen } =
    useStudioStore();

  const [subTab, setSubTab] = useState<'radar' | 'tracked' | 'postmortem'>('radar');
  const [channels, setChannels] = useState<CompetitorChannel[]>([]);
  const [outliers, setOutliers] = useState<CompetitorVideo[]>([]);
  const [tracked, setTracked] = useState<TrackedVideo[]>([]);
  const [selectedTrackedId, setSelectedTrackedId] = useState<string>('');

  // Add channel form
  const [chUrl, setChUrl] = useState('');
  const [chName, setChName] = useState('');

  // Add tracked video form
  const [vidUrl, setVidUrl] = useState('');
  const [vidHook, setVidHook] = useState('');
  const [vidBanner, setVidBanner] = useState('');
  const [addingTracked, setAddingTracked] = useState(false);

  // Post-mortem report
  const [report, setReport] = useState<{
    summary: string;
    what_worked: string[];
    what_failed: string[];
    next_actions: string[];
  } | null>(null);
  const [runningPm, setRunningPm] = useState(false);
  const [error, setError] = useState('');

  const loadData = async () => {
    const [chs, outs, trk] = await Promise.all([
      api.listChannels().catch(() => []),
      api.listOutliers().catch(() => []),
      api.listTracked().catch(() => []),
    ]);
    setChannels(chs);
    setOutliers(outs);
    setTracked(trk);
    if (!selectedTrackedId && trk[0]) {
      setSelectedTrackedId(trk[0].id);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAddChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chUrl.trim()) return;
    setError('');
    try {
      await api.addChannel(chUrl.trim(), chName.trim());
      setChUrl('');
      setChName('');
      setJobDrawerOpen(true);
      setTimeout(loadData, 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка добавления канала');
    }
  };

  const handleAddTracked = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vidUrl.trim()) return;
    setError('');
    setAddingTracked(true);
    try {
      const created = await api.addTracked({
        url: vidUrl.trim(),
        title: '',
        hook_type: vidHook.trim(),
        subtitle_style: '',
        banner_name: vidBanner.trim(),
        notes: '',
      });
      setVidUrl('');
      setVidHook('');
      setVidBanner('');
      setSelectedTrackedId(created.id);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка добавления ролика');
    } finally {
      setAddingTracked(false);
    }
  };

  const handleRunPostMortem = async () => {
    setRunningPm(true);
    setError('');
    try {
      const res = await api.runPostMortem();
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка ИИ-разбора');
    } finally {
      setRunningPm(false);
    }
  };

  const selectedTracked =
    tracked.find((t) => t.id === selectedTrackedId) || tracked[0];

  const chartData = (selectedTracked?.snapshots || []).map((s, idx) => ({
    label: new Date(s.captured_at).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }) || `#${idx + 1}`,
    views: s.views,
    likes: s.likes,
  }));

  return (
    <div className="h-full flex flex-col bg-[#0E1013] overflow-hidden">
      {/* Header tabs */}
      <div className="h-12 px-5 border-b border-[#272C37] bg-[#15181E] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setSubTab('radar')}
            className={`px-3 py-1.5 rounded text-xs font-medium inline-flex items-center gap-1.5 ${
              subTab === 'radar'
                ? 'bg-[#1D212A] text-[#F1F3F5] border border-[#F59E0B]/60'
                : 'text-[#9AA4B2] hover:text-[#F1F3F5]'
            }`}
          >
            <Radar className="w-3.5 h-3.5 text-[#F59E0B]" />
            Радар конкурентов и трендов ({outliers.length})
          </button>
          <button
            onClick={() => setSubTab('tracked')}
            className={`px-3 py-1.5 rounded text-xs font-medium inline-flex items-center gap-1.5 ${
              subTab === 'tracked'
                ? 'bg-[#1D212A] text-[#F1F3F5] border border-[#F59E0B]/60'
                : 'text-[#9AA4B2] hover:text-[#F1F3F5]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 text-[#F59E0B]" />
            Мои ролики и динамика ({tracked.length})
          </button>
          <button
            onClick={() => setSubTab('postmortem')}
            className={`px-3 py-1.5 rounded text-xs font-medium inline-flex items-center gap-1.5 ${
              subTab === 'postmortem'
                ? 'bg-[#1D212A] text-[#F1F3F5] border border-[#F59E0B]/60'
                : 'text-[#9AA4B2] hover:text-[#F1F3F5]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#F59E0B]" />
            ИИ-разбор ошибок (Post-Mortem)
          </button>
        </div>

        <button
          onClick={loadData}
          className="px-2.5 py-1.5 rounded bg-[#1D212A] hover:bg-[#272C37] text-xs text-[#9AA4B2] hover:text-[#F1F3F5] inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Обновить
        </button>
      </div>

      {error && (
        <div className="px-5 py-2 bg-rose-500/10 border-b border-rose-500/30 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* TAB 1: RADAR */}
      {subTab === 'radar' && (
        <div className="flex-1 grid grid-cols-[300px_1fr] divide-x divide-[#272C37] overflow-hidden">
          <div className="bg-[#15181E] flex flex-col overflow-hidden">
            <form
              onSubmit={handleAddChannel}
              className="p-3 border-b border-[#272C37] space-y-2"
            >
              <div className="text-xs font-semibold uppercase tracking-wider text-[#9AA4B2]">
                Добавить канал-донор
              </div>
              <input
                type="text"
                value={chUrl}
                onChange={(e) => setChUrl(e.target.value)}
                placeholder="https://www.youtube.com/@channel/shorts"
                className="w-full px-2.5 py-1.5 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5]"
              />
              <input
                type="text"
                value={chName}
                onChange={(e) => setChName(e.target.value)}
                placeholder="Название (необязательно)"
                className="w-full px-2.5 py-1.5 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5]"
              />
              <button
                type="submit"
                className="w-full py-1.5 rounded bg-[#F59E0B] hover:bg-[#D97706] text-[#0E1013] font-semibold text-xs inline-flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Отслеживать канал
              </button>
            </form>

            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {channels.length === 0 ? (
                <div className="p-4 text-xs text-[#9AA4B2] text-center">
                  Добавь каналы лидеров ниши — программа вычислит их медиану и
                  покажет ролики, которые аномально выстрелили (Outlier Score).
                </div>
              ) : (
                channels.map((c) => (
                  <div
                    key={c.id}
                    className="p-2.5 rounded bg-[#0E1013] border border-[#272C37] space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#F1F3F5] truncate">
                          {c.name}
                        </div>
                        <div className="font-mono text-[10px] text-[#9AA4B2]">
                          {c.platform.toUpperCase()} · Медиана:{' '}
                          {fmtNum(Math.round(c.median_views))}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={async () => {
                            await api.syncChannel(c.id);
                            setJobDrawerOpen(true);
                          }}
                          title="Синхронизировать"
                          className="p-1 text-[#9AA4B2] hover:text-[#F59E0B]"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={async () => {
                            await api.deleteChannel(c.id);
                            await loadData();
                          }}
                          className="p-1 text-[#9AA4B2] hover:text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Outliers table */}
          <div className="overflow-y-auto p-4">
            {outliers.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#9AA4B2]">
                Список выстреливших роликов появится после синхронизации хотя бы
                одного канала.
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#272C37] text-[11px] uppercase tracking-wider text-[#9AA4B2]">
                    <th className="py-2 pr-3">Outlier</th>
                    <th className="py-2 pr-3">Ролик / Канал</th>
                    <th className="py-2 pr-3 font-mono">Просмотры</th>
                    <th className="py-2 text-right">Действия</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1D212A] text-xs">
                  {outliers.map((v) => (
                    <tr key={v.id} className="hover:bg-[#15181E]">
                      <td className="py-2.5 pr-3 font-mono">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                            v.outlier_score >= 2
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : v.outlier_score >= 1.2
                              ? 'bg-[#F59E0B]/20 text-[#F59E0B]'
                              : 'bg-[#1D212A] text-[#9AA4B2]'
                          }`}
                        >
                          {v.outlier_score.toFixed(1)}x
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 max-w-md">
                        <div className="font-medium text-[#F1F3F5] line-clamp-1">
                          {v.title}
                        </div>
                        <div className="text-[11px] text-[#9AA4B2]">
                          {v.channel_name}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[#F1F3F5]">
                        {fmtNum(v.views)}
                      </td>
                      <td className="py-2.5 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => {
                            setPrefillUrl(v.url);
                            setActiveTab('clipper');
                          }}
                          title="Загрузить в Нарезчик"
                          className="px-2 py-1 rounded bg-[#1D212A] hover:bg-[#272C37] text-[11px] text-[#F1F3F5] inline-flex items-center gap-1"
                        >
                          <Scissors className="w-3 h-3 text-[#F59E0B]" /> Нарезать
                        </button>
                        <button
                          onClick={() => {
                            setPrefillTopic(v.title);
                            setActiveTab('faceless');
                          }}
                          title="Взять тему в Faceless Studio"
                          className="px-2 py-1 rounded bg-[#1D212A] hover:bg-[#272C37] text-[11px] text-[#F1F3F5] inline-flex items-center gap-1"
                        >
                          <Wand2 className="w-3 h-3 text-[#F59E0B]" /> Идея
                        </button>
                        {v.url && (
                          <a
                            href={v.url}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1 inline-flex text-[#9AA4B2] hover:text-[#F1F3F5]"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MY TRACKED VIDEOS */}
      {subTab === 'tracked' && (
        <div className="flex-1 grid grid-cols-[340px_1fr] divide-x divide-[#272C37] overflow-hidden">
          <div className="bg-[#15181E] flex flex-col overflow-hidden">
            <form
              onSubmit={handleAddTracked}
              className="p-3 border-b border-[#272C37] space-y-2"
            >
              <div className="text-xs font-semibold uppercase tracking-wider text-[#9AA4B2]">
                Добавить свой опубликованный ролик
              </div>
              <input
                type="text"
                value={vidUrl}
                onChange={(e) => setVidUrl(e.target.value)}
                placeholder="Ссылка на YouTube Shorts / TikTok / Reels"
                className="w-full px-2.5 py-1.5 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5]"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={vidHook}
                  onChange={(e) => setVidHook(e.target.value)}
                  placeholder="Тип хука (интрига...)"
                  className="px-2.5 py-1.5 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5]"
                />
                <input
                  type="text"
                  value={vidBanner}
                  onChange={(e) => setVidBanner(e.target.value)}
                  placeholder="Баннер (FunPay...)"
                  className="px-2.5 py-1.5 rounded bg-[#0E1013] border border-[#272C37] text-xs text-[#F1F3F5]"
                />
              </div>
              <button
                type="submit"
                disabled={addingTracked}
                className="w-full py-1.5 rounded bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-40 text-[#0E1013] font-semibold text-xs"
              >
                {addingTracked ? 'Сбор метрик...' : 'Добавить в трекер'}
              </button>
            </form>

            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {tracked.map((t) => (
                <div
                  key={t.id}
                  onClick={() => setSelectedTrackedId(t.id)}
                  className={`p-2.5 rounded cursor-pointer border ${
                    selectedTracked?.id === t.id
                      ? 'bg-[#1D212A] border-[#F59E0B]/60'
                      : 'bg-[#0E1013] border-[#272C37]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-medium text-[#F1F3F5] line-clamp-1">
                      {t.title}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={async (e) => {
                          e.stopPropagation();
                          await api.refreshTracked(t.id);
                          await loadData();
                        }}
                        title="Снять новый срез метрик"
                        className="p-1 text-[#9AA4B2] hover:text-[#F59E0B]"
                      >
                        <RefreshCw className="w-3 h-3" />
                      </button>
                      <button
                        onClick={async (e) => {
                          e.stopPropagation();
                          await api.deleteTracked(t.id);
                          await loadData();
                        }}
                        className="p-1 text-[#9AA4B2] hover:text-rose-400"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-[#9AA4B2] flex items-center gap-3">
                    <span className="text-[#F1F3F5]">{fmtNum(t.latest_views)} просм.</span>
                    <span>{fmtNum(t.latest_likes)} лайк.</span>
                    {t.hook_type && <span className="text-[#F59E0B]">{t.hook_type}</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Chart & details */}
          <div className="p-6 overflow-y-auto space-y-5">
            {selectedTracked ? (
              <>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-sm font-semibold text-[#F1F3F5]">
                      {selectedTracked.title}
                    </h2>
                    <div className="mt-1 font-mono text-xs text-[#9AA4B2] flex items-center gap-4">
                      <span>Платформа: {selectedTracked.platform.toUpperCase()}</span>
                      {selectedTracked.hook_type && (
                        <span>Хук: {selectedTracked.hook_type}</span>
                      )}
                      {selectedTracked.banner_name && (
                        <span>Баннер: {selectedTracked.banner_name}</span>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={async () => {
                      await api.refreshTracked(selectedTracked.id);
                      await loadData();
                    }}
                    className="px-3 py-1.5 rounded bg-[#1D212A] hover:bg-[#272C37] text-xs text-[#F1F3F5] inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#F59E0B]" />
                    Снять срез сейчас
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="p-4 rounded bg-[#15181E] border border-[#272C37]">
                    <div className="text-[11px] text-[#9AA4B2]">Просмотры</div>
                    <div className="mt-1 font-mono text-2xl font-semibold text-[#F1F3F5]">
                      {selectedTracked.latest_views.toLocaleString('ru-RU')}
                    </div>
                  </div>
                  <div className="p-4 rounded bg-[#15181E] border border-[#272C37]">
                    <div className="text-[11px] text-[#9AA4B2]">Лайки</div>
                    <div className="mt-1 font-mono text-2xl font-semibold text-[#F1F3F5]">
                      {selectedTracked.latest_likes.toLocaleString('ru-RU')}
                    </div>
                  </div>
                  <div className="p-4 rounded bg-[#15181E] border border-[#272C37]">
                    <div className="text-[11px] text-[#9AA4B2]">Комментарии</div>
                    <div className="mt-1 font-mono text-2xl font-semibold text-[#F1F3F5]">
                      {selectedTracked.latest_comments.toLocaleString('ru-RU')}
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded bg-[#15181E] border border-[#272C37] h-72">
                  <div className="text-xs font-medium text-[#9AA4B2] mb-3">
                    История роста просмотров (по срезам)
                  </div>
                  <ResponsiveContainer width="100%" height="88%">
                    <AreaChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#272C37" />
                      <XAxis dataKey="label" stroke="#9AA4B2" fontSize={10} />
                      <YAxis stroke="#9AA4B2" fontSize={10} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0E1013',
                          borderColor: '#272C37',
                          fontSize: '12px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="views"
                        stroke="#F59E0B"
                        fill="#F59E0B"
                        fillOpacity={0.18}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[#9AA4B2]">
                Добавь ссылку на свой опубликованный ролик слева, чтобы отслеживать
                динамику просмотров.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: POST-MORTEM */}
      {subTab === 'postmortem' && (
        <div className="flex-1 overflow-y-auto p-6 max-w-4xl space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#F1F3F5]">
                ИИ-разбор результатов и гипотезы на сегодня
              </h2>
              <p className="text-xs text-[#9AA4B2] mt-0.5">
                Сопоставляет твои ролики с аутлайерами конкурентов и находит, что
                усилить, а что вырезать.
              </p>
            </div>
            <button
              onClick={handleRunPostMortem}
              disabled={runningPm}
              className="px-4 py-2 rounded bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-40 text-[#0E1013] font-semibold text-xs inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {runningPm ? 'Анализ...' : 'Запустить разбор'}
            </button>
          </div>

          {report ? (
            <div className="space-y-4">
              <div className="p-4 rounded bg-[#15181E] border border-[#272C37]">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#F59E0B] mb-1.5">
                  Вердикт
                </div>
                <p className="text-sm text-[#F1F3F5] leading-relaxed">
                  {report.summary}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 rounded bg-[#15181E] border border-[#272C37] space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                    Что сработало
                  </div>
                  <ul className="space-y-1.5 text-xs text-[#F1F3F5] list-disc pl-4">
                    {report.what_worked.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-4 rounded bg-[#15181E] border border-[#272C37] space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-rose-400">
                    Ошибки и просадки
                  </div>
                  <ul className="space-y-1.5 text-xs text-[#F1F3F5] list-disc pl-4">
                    {report.what_failed.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="p-4 rounded bg-[#15181E] border border-[#272C37] space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#F59E0B]">
                  План тестов на сегодня
                </div>
                <ol className="space-y-1.5 text-xs text-[#F1F3F5] list-decimal pl-4">
                  {report.next_actions.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ol>
              </div>
            </div>
          ) : (
            <div className="p-8 rounded bg-[#15181E] border border-[#272C37] text-center text-xs text-[#9AA4B2]">
              Нажми «Запустить разбор», чтобы получить анализ по текущим роликам и
              конкурентам.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
