import React, { useEffect, useState } from 'react';

interface ReusableLoadingOverlayProps {
  visible: boolean;
  label?: string;
  progress?: number;
}

/**
 * Solid pure-black CPM-style loading screen with GPU-composited spinner,
 * live progress bar, and percentage readout (zero backdrop-blur).
 */
export const ReusableLoadingOverlay: React.FC<ReusableLoadingOverlayProps> = ({
  visible,
  label = 'Loading world...',
  progress,
}) => {
  const [smoothPct, setSmoothPct] = useState(0);

  useEffect(() => {
    if (!visible) {
      setSmoothPct(0);
      return;
    }
    if (typeof progress === 'number' && Number.isFinite(progress)) {
      const clamped = Math.max(0, Math.min(100, Math.round(progress * 100)));
      setSmoothPct((prev) => (clamped >= prev ? clamped : clamped === 0 ? 0 : prev));
      return;
    }
    // Gentle indeterminate ramp when caller does not supply a live fraction
    setSmoothPct((prev) => (prev > 4 ? prev : 6));
    const id = window.setInterval(() => {
      setSmoothPct((prev) => (prev >= 92 ? prev : prev + Math.max(1, Math.round((92 - prev) * 0.12))));
    }, 140);
    return () => window.clearInterval(id);
  }, [visible, progress]);

  if (!visible) return null;

  const pct = Math.max(0, Math.min(100, smoothPct));

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      data-testid="reusable-loading-overlay"
      className="pointer-events-auto fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black px-6 text-white select-none"
    >
      <div className="flex w-full max-w-xs flex-col items-center gap-5">
        <div className="relative flex h-14 w-14 items-center justify-center">
          <div className="absolute inset-0 rounded-full border-[4px] border-white/15" />
          <div className="absolute inset-0 animate-spin rounded-full border-[4px] border-transparent border-t-amber-400 border-r-white/80" />
          <span className="font-display text-xs font-extrabold tracking-tight text-white tabular-nums">
            {pct}%
          </span>
        </div>

        <div className="flex w-full flex-col items-center gap-2.5">
          <span className="max-w-full truncate text-center font-display text-sm sm:text-base font-extrabold uppercase tracking-[0.18em] text-white">
            {label || 'Loading...'}
          </span>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-amber-400 transition-[width] duration-150 ease-out"
              style={{ width: `${pct}%` }}
            />
          </div>

          <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-neutral-500">
            Streaming world assets
          </span>
        </div>
      </div>
    </div>
  );
};
