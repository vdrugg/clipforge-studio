import React from 'react';

export type SafeZonePlatform = 'none' | 'tiktok' | 'shorts' | 'reels';

interface Props {
  platform: SafeZonePlatform;
}

export const SafeZoneOverlay: React.FC<Props> = ({ platform }) => {
  if (platform === 'none') return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none">
      {/* Top status bar / camera cutout zone */}
      <div className="absolute inset-x-0 top-0 h-[11%] bg-red-500/18 border-b border-dashed border-red-400/60 flex items-end justify-center pb-1">
        <span className="font-mono text-[9px] uppercase tracking-wider text-red-200/90">
          {platform.toUpperCase()} TOP UI
        </span>
      </div>

      {/* Right action column (Like, Comment, Share, Avatar) */}
      <div className="absolute right-0 top-[36%] bottom-[16%] w-[19%] bg-red-500/18 border-l border-dashed border-red-400/60 flex flex-col items-center justify-end gap-3 pb-4">
        <div className="w-7 h-7 rounded-full border border-red-300/60 bg-red-500/20" />
        <div className="w-6 h-6 rounded-full border border-red-300/60 bg-red-500/20" />
        <div className="w-6 h-6 rounded-full border border-red-300/60 bg-red-500/20" />
        <div className="w-6 h-6 rounded-full border border-red-300/60 bg-red-500/20" />
      </div>

      {/* Bottom caption & audio bar zone */}
      <div className="absolute inset-x-0 bottom-0 h-[22%] bg-red-500/18 border-t border-dashed border-red-400/60 flex flex-col justify-end p-3 gap-1.5">
        <div className="w-2/3 h-2.5 rounded bg-red-300/35" />
        <div className="w-1/2 h-2 rounded bg-red-300/25" />
        <span className="font-mono text-[9px] uppercase tracking-wider text-red-200/90 mt-0.5">
          SAFE ZONE BOUNDARY
        </span>
      </div>

      {/* Safe inner frame highlight */}
      <div className="absolute left-[4%] right-[20%] top-[12%] bottom-[23%] border border-emerald-400/40 rounded-sm" />
    </div>
  );
};
