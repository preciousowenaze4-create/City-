import React from 'react';

interface ReusableLoadingOverlayProps {
  visible: boolean;
  label?: string;
}

/**
 * Single reusable solid dark #161616 "LOADING..." screen (matching IMG_6270).
 * Mounts immediately at full opacity with zero fade-in delay so transitions across
 * Exterior Workshop, City travel/spawn, and Race entry never blink or flash frames.
 */
export const ReusableLoadingOverlay: React.FC<ReusableLoadingOverlayProps> = ({
  visible,
  label = 'Loading',
}) => {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      data-testid="reusable-loading-overlay"
      className="pointer-events-auto fixed inset-0 z-[100] flex items-center justify-center bg-[#161616] text-white select-none"
    >
      <span className="font-display text-lg sm:text-xl font-extrabold uppercase tracking-[0.14em] text-white">
        LOADING...
      </span>
    </div>
  );
};
