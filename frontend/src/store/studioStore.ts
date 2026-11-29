import { create } from 'zustand';
import {
  api,
  type BannerPreset,
  type ExportItem,
  type HardwareProfile,
  type JobItem,
  type MediaAsset,
} from '../api/client';

export type NavTab = 'clipper' | 'faceless' | 'banners' | 'analytics' | 'settings';

interface StudioState {
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  prefillUrl: string;
  setPrefillUrl: (url: string) => void;
  prefillTopic: string;
  setPrefillTopic: (topic: string) => void;

  hardware: HardwareProfile | null;
  hasGeminiKey: boolean;
  mediaList: MediaAsset[];
  banners: BannerPreset[];
  exports: ExportItem[];
  jobs: JobItem[];
  jobDrawerOpen: boolean;
  setJobDrawerOpen: (open: boolean) => void;

  refreshAll: () => Promise<void>;
  refreshMedia: () => Promise<void>;
  refreshBanners: () => Promise<void>;
  refreshExports: () => Promise<void>;
  refreshDiagnostics: (force?: boolean) => Promise<void>;
  upsertJob: (job: JobItem) => void;
  setJobs: (jobs: JobItem[]) => void;
}

export const useStudioStore = create<StudioState>((set) => ({
  activeTab: 'clipper',
  setActiveTab: (activeTab) => set({ activeTab }),
  prefillUrl: '',
  setPrefillUrl: (prefillUrl) => set({ prefillUrl }),
  prefillTopic: '',
  setPrefillTopic: (prefillTopic) => set({ prefillTopic }),

  hardware: null,
  hasGeminiKey: false,
  mediaList: [],
  banners: [],
  exports: [],
  jobs: [],
  jobDrawerOpen: false,
  setJobDrawerOpen: (jobDrawerOpen) => set({ jobDrawerOpen }),

  refreshAll: async () => {
    const [diag, mediaList, banners, exports, jobs] = await Promise.all([
      api.getDiagnostics().catch(() => null),
      api.listMedia().catch(() => []),
      api.listBanners().catch(() => []),
      api.listExports().catch(() => []),
      api.listJobs().catch(() => []),
    ]);
    set({
      hardware: diag?.hardware ?? null,
      hasGeminiKey: diag?.has_gemini_key ?? false,
      mediaList,
      banners,
      exports,
      jobs,
    });
  },
  refreshMedia: async () => {
    const mediaList = await api.listMedia().catch(() => []);
    set({ mediaList });
  },
  refreshBanners: async () => {
    const banners = await api.listBanners().catch(() => []);
    set({ banners });
  },
  refreshExports: async () => {
    const exports = await api.listExports().catch(() => []);
    set({ exports });
  },
  refreshDiagnostics: async (force = false) => {
    const diag = await api.getDiagnostics(force).catch(() => null);
    if (diag) {
      set({ hardware: diag.hardware, hasGeminiKey: diag.has_gemini_key });
    }
  },
  upsertJob: (job) =>
    set((state) => {
      const exists = state.jobs.some((j) => j.id === job.id);
      const next = exists
        ? state.jobs.map((j) => (j.id === job.id ? job : j))
        : [job, ...state.jobs].slice(0, 50);
      return { jobs: next };
    }),
  setJobs: (jobs) => set({ jobs }),
}));
