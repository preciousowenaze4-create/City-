import React, { useEffect, useState } from 'react';

interface ReusableLoadingOverlayProps {
  visible: boolean;
  label?: string;
  progress?: number;
}

const BACKDROP_URL = '/assets/aistudio/IMG_6001_062a0fc4.jpeg';

/**
 * Matches the app's original yellow-framed dark horizontal loading bar overlay
 * (same visual identity as AuthLoadingOverlay, zero backdrop-blur for low-RAM TVs).
 */
export const ReusableLoadingOverlay: React.FC<ReusableLoadingOverlayProps> = ({
  visible,
  label = 'Loading world...',
  progress,
}) => {
  const [smoothPct, setSmoothPct] = useState(14);

  useEffect(() => {
    if (!visible) {
      setSmoothPct(14);
      return;
    }
    if (typeof progress === 'number' && Number.isFinite(progress)) {
      const clamped = Math.max(0, Math.min(100, Math.round(progress * 100)));
      setSmoothPct((prev) => (clamped >= prev ? clamped : clamped === 0 ? 0 : prev));
      return;
    }
    setSmoothPct((prev) => (prev > 14 ? prev : 14));
    const id = window.setInterval(() => {
      setSmoothPct((prev) => (prev >= 88 ? prev : Math.min(88, prev + Math.max(1.2, (88 - prev) * 0.14))));
    }, 90);
    return () => window.clearInterval(id);
  }, [visible, progress]);

  if (!visible) return null;

  const pct = Math.max(0, Math.min(100, Math.round(smoothPct)));

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      data-testid="reusable-loading-overlay"
      className="pointer-events-auto fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-[#18120d] select-none"
    >
      <img
        src={BACKDROP_URL}
        alt=""
        decoding="sync"
        draggable={false}
        className="absolute inset-0 h-full w-full object-cover object-center opacity-70"
      />
      <div className="absolute inset-0 bg-black/48" />

      <div className="relative z-10 w-full border-y-[1.5px] border-[#f5d90a] bg-black/78 px-6 py-6 short:py-4">
        <div className="mx-auto flex w-full max-w-[340px] flex-col items-center gap-3 short:gap-2">
          <span className="max-w-full truncate text-center font-display text-xs sm:text-sm font-bold uppercase tracking-[0.18em] text-white">
            {label || 'Loading...'}
          </span>

          <div className="relative h-[3px] w-full overflow-hidden bg-white/18">
            <div
              className="h-full bg-gradient-to-r from-[#f5d90a] via-amber-300 to-white transition-[width] duration-150 ease-out"
              style={{ width: `${pct}%` }}
            />
          </div>

          <span className="font-display text-[11px] font-semibold tabular-nums tracking-[0.2em] text-[#f5d90a]">
            {pct}%
          </span>
        </div>
      </div>
    </div>
  );
};
