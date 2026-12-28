import React, { useEffect, useState } from 'react';
import { getLoadingWallpaperUrl, pickInitialWallpaperIndex } from '../lib/loadingWallpapers';

interface AuthLoadingOverlayProps {
  visible: boolean;
  label: string;
  complete?: boolean;
  initialProgress?: number;
}

const BACKDROP_URL = getLoadingWallpaperUrl(pickInitialWallpaperIndex());

/**
 * Full-screen sign-in / garage-entry transition styled like the CPM auth band
 * with a smooth animated horizontal draw loading line (never a blank black screen).
 */
export const AuthLoadingOverlay: React.FC<AuthLoadingOverlayProps> = ({
  visible,
  label,
  complete = false,
  initialProgress = 14,
}) => {
  const [progress, setProgress] = useState(initialProgress);
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    if (!visible) {
      setProgress(initialProgress);
      setFadingOut(false);
      return;
    }
    if (complete) {
      setProgress(100);
      const t = window.setTimeout(() => setFadingOut(true), 120);
      return () => window.clearTimeout(t);
    }

    setFadingOut(false);
    setProgress((prev) => Math.max(prev, initialProgress));
    const interval = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 88) return prev;
        const step = Math.max(1.2, (88 - prev) * 0.14);
        return Math.min(88, prev + step);
      });
    }, 90);
    return () => window.clearInterval(interval);
  }, [visible, complete, initialProgress]);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={`fixed inset-0 z-[90] flex items-center justify-center overflow-hidden bg-[#18120d] select-none transition-opacity duration-200 ease-out ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <img
        src={BACKDROP_URL}
        alt=""
        decoding="sync"
        draggable={false}
        className="absolute inset-0 h-full w-full object-cover object-center opacity-70"
      />
      <div className="absolute inset-0 bg-black/48" />

      {/* Yellow-framed horizontal dark band matching the Sign In screen */}
      <div className="relative z-10 w-full border-y-[1.5px] border-[#f5d90a] bg-black/78 px-6 py-6 short:py-4">
        <div className="mx-auto flex w-full max-w-[340px] flex-col items-center gap-3 short:gap-2">
          <span className="font-display text-xs sm:text-sm font-bold uppercase tracking-[0.18em] text-white">
            {label}
          </span>

          {/* Crisp draw loading line */}
          <div className="relative h-[3px] w-full overflow-hidden bg-white/18">
            <div
              className="h-full bg-gradient-to-r from-[#f5d90a] via-amber-300 to-white shadow-[0_0_10px_rgba(245,217,10,0.85)] transition-[width] duration-150 ease-out"
              style={{ width: `${Math.round(progress)}%` }}
            />
          </div>

          <span className="font-display text-[11px] font-semibold tabular-nums tracking-[0.2em] text-[#f5d90a]">
            {Math.round(progress)}%
          </span>
        </div>
      </div>
    </div>
  );
};
