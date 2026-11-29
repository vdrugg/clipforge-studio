import React, { useState } from 'react';
import {
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Ban,
  Terminal,
  Download,
  Film,
} from 'lucide-react';
import { api, toFileUrl } from '../api/client';
import { useStudioStore } from '../store/studioStore';

export const JobDrawer: React.FC = () => {
  const { jobs, exports, jobDrawerOpen, setJobDrawerOpen } = useStudioStore();
  const [tab, setTab] = useState<'jobs' | 'exports'>('jobs');
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  if (!jobDrawerOpen) return null;

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-[420px] max-w-full bg-[#15181E] border-l border-[#272C37] shadow-2xl flex flex-col">
      <div className="h-12 px-4 border-b border-[#272C37] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTab('jobs')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
              tab === 'jobs'
                ? 'bg-[#1D212A] text-[#F1F3F5] border border-[#2F3645]'
                : 'text-[#9AA4B2] hover:text-[#F1F3F5]'
            }`}
          >
            Очередь ({jobs.length})
          </button>
          <button
            onClick={() => setTab('exports')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
              tab === 'exports'
                ? 'bg-[#1D212A] text-[#F1F3F5] border border-[#2F3645]'
                : 'text-[#9AA4B2] hover:text-[#F1F3F5]'
            }`}
          >
            Готовые ролики ({exports.length})
          </button>
        </div>
        <button
          onClick={() => setJobDrawerOpen(false)}
          className="p-1.5 rounded text-[#9AA4B2] hover:text-[#F1F3F5] hover:bg-[#1D212A]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {tab === 'jobs' ? (
          jobs.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#9AA4B2]">
              Очередь пуста. Задачи рендера, скачивания и транскрипции появятся здесь.
            </div>
          ) : (
            jobs.map((job) => (
              <div
                key={job.id}
                className="p-3 rounded-md bg-[#0E1013] border border-[#272C37] space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {job.status === 'running' || job.status === 'queued' ? (
                      <Loader2 className="w-4 h-4 text-[#F59E0B] animate-spin shrink-0" />
                    ) : job.status === 'completed' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : job.status === 'cancelled' ? (
                      <Ban className="w-4 h-4 text-[#9AA4B2] shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#F1F3F5] truncate">
                        {job.title}
                      </div>
                      <div className="text-[11px] text-[#9AA4B2] truncate">
                        {job.message}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="font-mono text-[11px] text-[#9AA4B2]">
                      {Math.round(job.progress)}%
                    </span>
                    {(job.status === 'running' || job.status === 'queued') && (
                      <button
                        onClick={() => api.cancelJob(job.id)}
                        className="px-1.5 py-0.5 text-[10px] rounded bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                      >
                        Стоп
                      </button>
                    )}
                  </div>
                </div>

                <div className="h-1.5 w-full rounded-full bg-[#1D212A] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      job.status === 'failed'
                        ? 'bg-rose-500'
                        : job.status === 'completed'
                        ? 'bg-emerald-500'
                        : 'bg-[#F59E0B]'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, job.progress))}%` }}
                  />
                </div>

                {(job.logs || job.error) && (
                  <div>
                    <button
                      onClick={() =>
                        setExpandedLogId(expandedLogId === job.id ? null : job.id)
                      }
                      className="inline-flex items-center gap-1 text-[10px] text-[#9AA4B2] hover:text-[#F1F3F5]"
                    >
                      <Terminal className="w-3 h-3" />
                      {expandedLogId === job.id ? 'Скрыть лог' : 'Показать лог'}
                    </button>
                    {expandedLogId === job.id && (
                      <pre className="mt-1.5 p-2 rounded bg-[#15181E] border border-[#272C37] text-[10px] text-rose-200/90 overflow-x-auto max-h-40 whitespace-pre-wrap">
                        {job.error || job.logs}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            ))
          )
        ) : exports.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#9AA4B2]">
            Экспортированных роликов пока нет.
          </div>
        ) : (
          exports.map((exp) => {
            const url = toFileUrl(exp.file_path);
            return (
              <div
                key={exp.id}
                className="p-3 rounded-md bg-[#0E1013] border border-[#272C37] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Film className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                    <span className="text-xs font-medium text-[#F1F3F5] truncate">
                      {exp.title}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-[#9AA4B2] flex items-center gap-2">
                    <span>{exp.resolution}</span>
                    <span>{exp.fps}fps</span>
                    <span>{exp.duration.toFixed(1)}s</span>
                    <span>{exp.encoder}</span>
                  </div>
                </div>
                {url && (
                  <a
                    href={url}
                    download
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1.5 rounded bg-[#1D212A] hover:bg-[#272C37] text-xs text-[#F1F3F5] inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Файл
                  </a>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
