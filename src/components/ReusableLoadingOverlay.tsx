import React from 'react';

interface ReusableLoadingOverlayProps {
  visible: boolean;
  label?: string;
  progress?: number;
}

/**
 * Colored city/mode loading screen used when starting a city, traveling across districts,
 * entering race mode, or opening the exterior workshop (zero backdrop-blur for Smart TVs).
 */
export const ReusableLoadingOverlay: React.FC<ReusableLoadingOverlayProps> = ({
  visible,
  label,
  progress,
}) => {
  if (!visible) return null;

  const text = (label && label.trim() ? label.trim() : 'Loading city...').toUpperCase();
  const hasProgress = typeof progress === 'number' && Number.isFinite(progress);
  const clamped = hasProgress ? Math.max(0.03, Math.min(1, progress)) : 0.68;
  const pct = hasProgress ? Math.max(1, Math.min(100, Math.round(clamped * 100))) : null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={text}
      data-testid="reusable-loading-overlay"
      className="pointer-events-auto fixed inset-0 z-[100] flex items-center justify-center bg-[#080f1c] px-6 select-none"
    >
      {/* Subtle colored top accent line matching the colored city loader */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-sky-500 via-cyan-300 to-blue-600" />

      <div className="flex w-full max-w-[360px] flex-col items-center gap-3 text-center">
        <div className="flex items-center gap-2">
          <img
            src="/pwa-192x192.png"
            alt=""
            draggable={false}
            className="h-6 w-6 rounded-md border border-white/20 object-cover"
          />
          <span className="font-display text-xs font-extrabold uppercase tracking-[0.22em] text-sky-300">
            CITY ONLINE
          </span>
        </div>

        <span className="max-w-full truncate font-display text-sm sm:text-base font-bold uppercase tracking-[0.14em] text-white">
          {text}
        </span>

        {/* Colored progress loading bar */}
        <div className="relative h-2.5 w-full overflow-hidden rounded-full border border-sky-400/35 bg-slate-900 shadow-inner">
          <div
            className={`h-full rounded-full bg-gradient-to-r from-sky-400 via-cyan-300 to-blue-500 shadow-[0_0_12px_rgba(56,189,248,0.75)] transition-[width] duration-200 ease-out ${
              hasProgress ? '' : 'animate-pulse'
            }`}
            style={{ width: `${Math.round(clamped * 100)}%` }}
          />
        </div>

        {pct !== null && (
          <span className="font-display text-xs font-extrabold tabular-nums tracking-[0.2em] text-sky-300">
            {pct}%
          </span>
        )}
      </div>
    </div>
  );
};
