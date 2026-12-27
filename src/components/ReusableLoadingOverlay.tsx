import React, { useEffect, useState } from 'react';

interface ReusableLoadingOverlayProps {
  visible: boolean;
  label?: string;
  progress?: number;
}

/**
 * High-contrast console-style loading screen with live progress ring,
 * glowing bar, and percentage readout (zero backdrop-blur for low-RAM TVs).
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
      className="pointer-events-auto fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#040812] px-6 text-white select-none"
      style={{
        backgroundImage:
          'radial-gradient(ellipse at 50% 40%, #0d2242 0%, #050a14 58%, #020408 100%)',
      }}
    >
      <div className="flex w-full max-w-md flex-col items-center gap-6 rounded-3xl border border-sky-400/25 bg-[#071020] px-7 py-8 shadow-2xl">
        <div className="relative flex h-20 w-20 items-center justify-center">
          <div className="absolute inset-0 rounded-full border-[5px] border-white/10" />
          <div className="absolute inset-0 animate-spin rounded-full border-[5px] border-transparent border-t-sky-400 border-r-emerald-400" />
          <span className="font-display text-lg font-black tracking-tight text-white tabular-nums">
            {pct}%
          </span>
        </div>

        <div className="flex w-full flex-col items-center gap-3">
          <span className="max-w-full truncate text-center font-display text-lg sm:text-2xl font-black uppercase tracking-[0.14em] text-white">
            {label || 'Loading...'}
          </span>

          <div className="h-3 w-full overflow-hidden rounded-full border border-white/15 bg-black/70">
            <div
              className="h-full rounded-full transition-[width] duration-150 ease-out"
              style={{
                width: `${pct}%`,
                backgroundImage: 'linear-gradient(90deg, #38bdf8 0%, #34d399 100%)',
              }}
            />
          </div>

          <span className="text-center text-xs font-bold uppercase tracking-[0.16em] text-sky-200/80">
            Streaming nearby roads &amp; real sound as you drive
          </span>
        </div>
      </div>
    </div>
  );
};
