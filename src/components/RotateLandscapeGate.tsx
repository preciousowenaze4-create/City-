import React from 'react';
import { Maximize2 } from 'lucide-react';
import { requestFullscreenAndLockLandscape } from '../lib/pwaEnvironment';

interface RotateLandscapeGateProps {
  isIOS: boolean;
}

export const RotateLandscapeGate: React.FC<RotateLandscapeGateProps> = ({ isIOS }) => {
  const handleLockLandscape = () => {
    void requestFullscreenAndLockLandscape();
  };

  return (
    <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center overflow-hidden bg-[#0b101b] text-white select-none">
      <div className="w-full border-y-[1.5px] border-[#f5d90a] bg-[#06090f]/92 px-6 py-8">
        <div className="mx-auto flex max-w-xs flex-col items-center text-center">
          {/* Animated portrait -> landscape phone outline */}
          <div className="relative flex h-24 w-24 items-center justify-center">
            <svg
              viewBox="0 0 64 96"
              fill="none"
              className="animate-rotate-landscape h-20 w-auto text-[#f5d90a]"
              aria-hidden="true"
            >
              <rect
                x="10"
                y="6"
                width="44"
                height="84"
                rx="8"
                stroke="currentColor"
                strokeWidth="3.5"
                fill="rgba(245, 217, 10, 0.08)"
              />
              <line
                x1="25"
                y1="14"
                x2="39"
                y2="14"
                stroke="currentColor"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              <circle cx="32" cy="80" r="3" fill="currentColor" />
            </svg>
          </div>

          <h1 className="mt-3 font-display text-xl font-bold uppercase tracking-[0.1em] text-white">
            Rotate Your Phone
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            {isIOS
              ? 'Turn off Portrait Orientation Lock in Control Center and turn your iPhone sideways to start loading.'
              : 'Turn your phone sideways to landscape mode. The game will start loading automatically.'}
          </p>

          {!isIOS && (
            <button
              type="button"
              onClick={handleLockLandscape}
              className="mt-5 flex h-10 w-full items-center justify-center gap-2 bg-[#f5d90a] px-4 font-display text-xs font-bold uppercase tracking-wider text-[#0b101b] transition-colors hover:bg-[#ffe424] active:scale-[0.98]"
            >
              <Maximize2 className="h-4 w-4" />
              <span>Fullscreen Landscape</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
