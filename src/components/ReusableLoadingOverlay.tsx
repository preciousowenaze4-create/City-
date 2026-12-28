import React from 'react';

interface ReusableLoadingOverlayProps {
  visible: boolean;
  label?: string;
  progress?: number;
}

/**
 * Clean solid dark transition screen matching the app's black LOADING... stage
 * (zero BMW image, zero percentage counter, zero backdrop-blur for low-RAM TVs).
 */
export const ReusableLoadingOverlay: React.FC<ReusableLoadingOverlayProps> = ({
  visible,
  label,
}) => {
  if (!visible) return null;

  const text = (label && label.trim() ? label.trim() : 'LOADING...').toUpperCase();

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={text}
      data-testid="reusable-loading-overlay"
      className="pointer-events-auto fixed inset-0 z-[100] flex items-center justify-center bg-[#121212] px-6 select-none"
    >
      <span className="max-w-full truncate text-center font-display text-2xl sm:text-3xl font-bold uppercase tracking-[0.14em] text-white">
        {text}
      </span>
    </div>
  );
};
