import React from 'react';

interface ReusableLoadingOverlayProps {
  visible: boolean;
  label?: string;
}

/**
 * Clean dark-slate transition overlay with live spinner (zero pitch-black blackout,
 * zero backdrop-blur over active WebGL).
 */
export const ReusableLoadingOverlay: React.FC<ReusableLoadingOverlayProps> = ({
  visible,
  label = 'Loading world...',
}) => {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      data-testid="reusable-loading-overlay"
      className="pointer-events-auto fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 bg-[#0b1220]/92 text-white select-none"
    >
      <div className="h-9 w-9 animate-spin rounded-full border-[3px] border-white/20 border-t-amber-400" />
      <span className="font-display text-sm sm:text-base font-extrabold uppercase tracking-[0.16em] text-slate-100">
        {label || 'Loading world...'}
      </span>
    </div>
  );
};
