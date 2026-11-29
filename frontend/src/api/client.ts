export interface HardwareProfile {
  gpu_name: string | null;
  cuda_available: boolean;
  nvenc_available: boolean;
  recommended_encoder: string;
  ffmpeg_path: string | null;
  ffprobe_path: string | null;
  ytdlp_available: boolean;
  whisper_available: boolean;
  edge_tts_available: boolean;
  gemini_sdk_available: boolean;
}

export interface StudioSettings {
  gemini_api_key: string;
  gemini_model: string;
  youtube_api_key: string;
  default_resolution: string;
  default_fps: number;
  default_encoder: string;
  default_crf: number;
  default_lufs: number;
  whisper_model: string;
  whisper_language: string;
  export_dir: string;
}

export interface TranscriptWord {
  word: string;
  start: number;
  end: number;
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  words?: TranscriptWord[];
}

export interface HighlightItem {
  title: string;
  hook: string;
  start: number;
  end: number;
  score: number;
  reason: string;
}

export interface MediaAsset {
  id: string;
  title: string;
  source_type: string;
  source_url: string;
  file_path: string;
  duration: number;
  width: number;
  height: number;
  fps: number;
  file_size: number;
  transcript: TranscriptSegment[];
  highlights: HighlightItem[];
  created_at: string;
}

export interface BannerPreset {
  id: string;
  name: string;
  advertiser: string;
  banner_type: 'corner' | 'midroll_pause';
  file_path: string;
  media_kind: 'image' | 'video';
  position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center';
  offset_x: number;
  offset_y: number;
  scale: number;
  opacity: number;
  pause_duration: number;
  trigger_mode: 'percent' | 'seconds';
  trigger_value: number;
  duck_volume: number;
  animation: 'none' | 'fade' | 'slide';
  created_at: string;
}

export interface ExportItem {
  id: string;
  title: string;
  mode: 'clipper' | 'faceless';
  source_media_id: string;
  file_path: string;
  duration: number;
  resolution: string;
  fps: number;
  encoder: string;
  banner_id: string;
  created_at: string;
}

export interface JobItem {
  id: string;
  kind: string;
  title: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  message: string;
  logs: string;
  result: Record<string, unknown>;
  error: string;
  created_at: string;
  updated_at: string;
}

export interface CompetitorChannel {
  id: string;
  name: string;
  platform: string;
  url: string;
  median_views: number;
  last_synced_at: string;
  created_at: string;
}

export interface CompetitorVideo {
  id: string;
  channel_id: string;
  channel_name: string;
  platform: string;
  channel_median: number;
  title: string;
  url: string;
  thumbnail: string;
  views: number;
  likes: number;
  comments: number;
  duration: number;
  published_at: string;
  outlier_score: number;
  fetched_at: string;
}

export interface TrackedVideo {
  id: string;
  title: string;
  platform: string;
  url: string;
  hook_type: string;
  subtitle_style: string;
  banner_name: string;
  notes: string;
  latest_views: number;
  latest_likes: number;
  latest_comments: number;
  created_at: string;
  snapshots: Array<{
    views: number;
    likes: number;
    comments: number;
    captured_at: string;
  }>;
}

export interface VoiceOption {
  id: string;
  name: string;
  lang: string;
}

export function toFileUrl(absPath: string): string {
  if (!absPath) return '';
  const norm = absPath.replace(/\\/g, '/');
  const idx = norm.indexOf('/data/');
  if (idx !== -1) {
    return '/files/' + norm.slice(idx + 6);
  }
  return '';
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      detail = err.detail || err.message || detail;
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return res.json();
}

export const api = {
  getDiagnostics: (refresh = false) =>
    request<{ hardware: HardwareProfile; has_gemini_key: boolean; settings: StudioSettings }>(
      `/api/system/diagnostics?refresh=${refresh}`
    ),
  getSettings: () => request<StudioSettings>('/api/system/settings'),
  updateSettings: (patch: Partial<StudioSettings>) =>
    request<StudioSettings>('/api/system/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),
  testGemini: () =>
    request<{ ok: boolean; message: string }>('/api/system/test-gemini', { method: 'POST' }),

  listMedia: (sourceType?: string) =>
    request<MediaAsset[]>(sourceType ? `/api/media?source_type=${sourceType}` : '/api/media'),
  getMedia: (id: string) => request<MediaAsset>(`/api/media/${id}`),
  uploadMedia: (file: File, sourceType = 'local', title = '') => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('source_type', sourceType);
    fd.append('title', title);
    return request<MediaAsset>('/api/media/upload', { method: 'POST', body: fd });
  },
  importMediaUrl: (url: string, maxHeight = 1080) =>
    request<JobItem>('/api/media/import-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, max_height: maxHeight }),
    }),
  analyzeMedia: (id: string) =>
    request<JobItem>(`/api/media/${id}/analyze`, { method: 'POST' }),
  updateTranscript: (id: string, transcript: TranscriptSegment[]) =>
    request<{ ok: boolean }>(`/api/media/${id}/transcript`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript }),
    }),
  renderClip: (payload: Record<string, unknown>) =>
    request<JobItem>('/api/media/render-clip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  deleteMedia: (id: string) =>
    request<{ ok: boolean }>(`/api/media/${id}`, { method: 'DELETE' }),
  listExports: () => request<ExportItem[]>('/api/media/exports'),

  listBanners: () => request<BannerPreset[]>('/api/banners'),
  createBanner: (fd: FormData) =>
    request<BannerPreset>('/api/banners', { method: 'POST', body: fd }),
  updateBanner: (id: string, patch: Partial<BannerPreset>) =>
    request<BannerPreset>(`/api/banners/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),
  deleteBanner: (id: string) =>
    request<{ ok: boolean }>(`/api/banners/${id}`, { method: 'DELETE' }),

  listVoices: () => request<VoiceOption[]>('/api/faceless/voices'),
  generateScript: (payload: {
    topic: string;
    format_type: string;
    duration_sec: number;
    language: string;
  }) =>
    request<{ title: string; hook: string; script: string; hashtags: string[] }>(
      '/api/faceless/generate-script',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    ),
  renderFaceless: (payload: Record<string, unknown>) =>
    request<JobItem>('/api/faceless/render', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  listChannels: () => request<CompetitorChannel[]>('/api/analytics/channels'),
  listOutliers: () => request<CompetitorVideo[]>('/api/analytics/outliers'),
  addChannel: (url: string, name = '') =>
    request<JobItem>('/api/analytics/channels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, name }),
    }),
  syncChannel: (id: string) =>
    request<JobItem>(`/api/analytics/channels/${id}/sync`, { method: 'POST' }),
  deleteChannel: (id: string) =>
    request<{ ok: boolean }>(`/api/analytics/channels/${id}`, { method: 'DELETE' }),

  listTracked: () => request<TrackedVideo[]>('/api/analytics/tracked'),
  addTracked: (payload: {
    url: string;
    title: string;
    hook_type: string;
    subtitle_style: string;
    banner_name: string;
    notes: string;
  }) =>
    request<TrackedVideo>('/api/analytics/tracked', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  refreshTracked: (id: string) =>
    request<TrackedVideo>(`/api/analytics/tracked/${id}/refresh`, { method: 'POST' }),
  deleteTracked: (id: string) =>
    request<{ ok: boolean }>(`/api/analytics/tracked/${id}`, { method: 'DELETE' }),
  runPostMortem: () =>
    request<{
      summary: string;
      what_worked: string[];
      what_failed: string[];
      next_actions: string[];
    }>('/api/analytics/post-mortem', { method: 'POST' }),

  listJobs: () => request<JobItem[]>('/api/jobs'),
  cancelJob: (id: string) =>
    request<{ ok: boolean }>(`/api/jobs/${id}/cancel`, { method: 'POST' }),
};
