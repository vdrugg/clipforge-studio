import React, { useEffect } from 'react';
import {
  Scissors,
  Wand2,
  Megaphone,
  Radar,
  Settings,
  Layers,
  Cpu,
} from 'lucide-react';
import { useStudioStore, type NavTab } from './store/studioStore';
import { ClipperPage } from './pages/ClipperPage';
import { FacelessPage } from './pages/FacelessPage';
import { BannersPage } from './pages/BannersPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SettingsPage } from './pages/SettingsPage';
import { JobDrawer } from './components/JobDrawer';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'clipper', label: 'Нарезчик', icon: Scissors },
  { id: 'faceless', label: 'Faceless', icon: Wand2 },
  { id: 'banners', label: 'Баннеры', icon: Megaphone },
  { id: 'analytics', label: 'Радар', icon: Radar },
  { id: 'settings', label: 'Система', icon: Settings },
];

export default function App() {
  const {
    activeTab,
    setActiveTab,
    hardware,
    jobs,
    setJobDrawerOpen,
    refreshAll,
    refreshMedia,
    refreshExports,
    upsertJob,
    setJobs,
  } = useStudioStore();

  useEffect(() => {
    refreshAll();

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/jobs`;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      ws = new WebSocket(wsUrl);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'snapshot' && Array.isArray(msg.jobs)) {
            setJobs(msg.jobs);
          } else if (msg.type === 'job_update' && msg.job) {
            upsertJob(msg.job);
            if (msg.job.status === 'completed') {
              if (msg.job.kind === 'download' || msg.job.kind === 'highlights') {
                refreshMedia();
              } else if (
                msg.job.kind === 'render_clip' ||
                msg.job.kind === 'render_faceless'
              ) {
                refreshExports();
              }
            }
          }
        } catch {
          // ignore malformed frames
        }
      };
      ws.onclose = () => {
        reconnectTimer = window.setTimeout(connect, 2500);
      };
    };

    connect();
    return () => {
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  const runningCount = jobs.filter(
    (j) => j.status === 'running' || j.status === 'queued'
  ).length;

  return (
    <div className="h-screen w-screen flex bg-[#0E1013] text-[#F1F3F5] overflow-hidden">
      {/* Compact Left Rail */}
      <aside className="w-[74px] shrink-0 bg-[#15181E] border-r border-[#272C37] flex flex-col items-center py-3 justify-between">
        <div className="flex flex-col items-center gap-4 w-full">
          {/* Brand mark */}
          <div
            title="ClipForge Studio"
            className="w-9 h-9 rounded-md bg-[#F59E0B] text-[#0E1013] font-bold text-sm flex items-center justify-center tracking-tight"
          >
            CF
          </div>

          <nav className="flex flex-col gap-1 w-full px-1.5">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={`py-2 px-1 rounded-md flex flex-col items-center gap-1 transition-colors ${
                    active
                      ? 'bg-[#1D212A] text-[#F59E0B] border border-[#2F3645]'
                      : 'text-[#9AA4B2] hover:text-[#F1F3F5] hover:bg-[#1A1E26] border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[10px] font-medium leading-none">
                    {label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom status & job queue trigger */}
        <div className="flex flex-col items-center gap-2 w-full px-1.5">
          <button
            onClick={() => setJobDrawerOpen(true)}
            title="Очередь рендера и готовые ролики"
            className="relative w-full py-2 rounded-md bg-[#0E1013] hover:bg-[#1D212A] border border-[#272C37] flex flex-col items-center gap-1 text-[#9AA4B2] hover:text-[#F1F3F5]"
          >
            <Layers className="w-4 h-4" />
            <span className="text-[10px] font-medium">Очередь</span>
            {runningCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#F59E0B] text-[#0E1013] font-mono text-[10px] font-bold flex items-center justify-center">
                {runningCount}
              </span>
            )}
          </button>

          <div
            title={hardware?.gpu_name || 'CPU libx264 режим'}
            className="w-full py-1.5 rounded bg-[#0E1013] border border-[#272C37] flex flex-col items-center gap-0.5"
          >
            <Cpu
              className={`w-3.5 h-3.5 ${
                hardware?.nvenc_available ? 'text-emerald-400' : 'text-[#9AA4B2]'
              }`}
            />
            <span className="font-mono text-[9px] text-[#9AA4B2]">
              {hardware?.nvenc_available ? 'NVENC' : 'CPU'}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Workbench Area */}
      <main className="flex-1 min-w-0 h-full overflow-hidden">
        {activeTab === 'clipper' && <ClipperPage />}
        {activeTab === 'faceless' && <FacelessPage />}
        {activeTab === 'banners' && <BannersPage />}
        {activeTab === 'analytics' && <AnalyticsPage />}
        {activeTab === 'settings' && <SettingsPage />}
      </main>

      <JobDrawer />
    </div>
  );
}
