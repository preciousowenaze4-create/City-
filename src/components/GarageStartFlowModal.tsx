import React, { useState } from 'react';
import { ChevronLeft, Globe, Loader2, X } from 'lucide-react';
import type { OpenWorldEngine } from '../world/OpenWorldEngine';
import { SPAWN_LOCATIONS, type SpawnDestination } from '../world/spawnCatalog';

export type StartFlowScreen = 'mode' | 'spawn' | 'levels';

interface GarageStartFlowModalProps {
  initialScreen?: StartFlowScreen;
  engineRef: React.RefObject<OpenWorldEngine | null>;
  onClose: () => void;
  onLaunchSpawn: (dest: SpawnDestination) => Promise<void> | void;
}

function SinglePlayerBadgeIcon({ className = 'h-5 w-5 sm:h-6 sm:w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <rect x="4" y="4" width="28" height="28" rx="4" stroke="#135b8d" strokeWidth="2.8" />
      <path
        d="M15 13.5L19 10.5V25.5"
        stroke="#135b8d"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export const GarageStartFlowModal: React.FC<GarageStartFlowModalProps> = ({
  onClose,
  onLaunchSpawn,
}) => {
  const [onlineNoticeOpen, setOnlineNoticeOpen] = useState(false);
  const [launching, setLaunching] = useState(false);

  const handleLaunchSinglePlayer = async () => {
    if (launching) return;
    setLaunching(true);
    try {
      await onLaunchSpawn(SPAWN_LOCATIONS[0].destination);
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex flex-col bg-slate-950/75 select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Select Mode"
    >
      <header className="flex h-9 sm:h-10 shrink-0 items-center">
        <button
          type="button"
          onClick={() => {
            if (onlineNoticeOpen) {
              setOnlineNoticeOpen(false);
              return;
            }
            onClose();
          }}
          aria-label="Go back"
          className="flex h-full w-10 sm:w-12 shrink-0 items-center justify-center bg-[#135b8d] text-white shadow-md transition-colors hover:bg-[#0f4a73] active:brightness-90"
        >
          <ChevronLeft className="h-5 w-5 stroke-[2.6]" />
        </button>

        <div className="flex h-full items-center gap-2 rounded-br-md bg-white px-3 sm:px-5 pr-4 sm:pr-7 text-slate-950 shadow-md">
          <img
            src="/icon.svg"
            alt=""
            className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 rounded"
          />
          <h2 className="font-display text-xs sm:text-sm md:text-base font-extrabold tracking-wide uppercase whitespace-nowrap">
            SELECT MODE
          </h2>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 items-center justify-center px-4 py-2 sm:px-8">
        <div className="grid w-full max-w-[380px] sm:max-w-[440px] grid-cols-2 gap-3 sm:gap-4">
          <button
            type="button"
            disabled={launching}
            onClick={() => void handleLaunchSinglePlayer()}
            className="group relative flex flex-col overflow-hidden rounded-sm border-2 border-white bg-slate-900 shadow-2xl transition-transform hover:-translate-y-0.5 hover:border-[#38bdf8] active:scale-[0.98] disabled:opacity-60"
          >
            <div className="flex h-[min(36dvh,180px)] w-full items-center justify-center bg-gradient-to-b from-slate-800 to-slate-950">
              {launching ? (
                <Loader2 className="h-8 w-8 animate-spin text-[#38bdf8]" />
              ) : (
                <SinglePlayerBadgeIcon className="h-12 w-12" />
              )}
            </div>
            <div className="flex h-9 sm:h-10 w-full items-center justify-center gap-1.5 bg-white px-2 text-slate-950">
              <span className="truncate font-display text-xs sm:text-sm font-extrabold tracking-tight uppercase">
                {launching ? 'STARTING...' : 'SINGLE PLAYER'}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setOnlineNoticeOpen(true)}
            className="group relative flex flex-col overflow-hidden rounded-sm border-2 border-white/90 bg-slate-900 shadow-2xl transition-transform hover:-translate-y-0.5 hover:border-[#38bdf8] active:scale-[0.98]"
          >
            <div className="relative flex h-[min(36dvh,180px)] w-full items-center justify-center bg-gradient-to-b from-slate-800 to-slate-950">
              <Globe className="h-12 w-12 text-[#38bdf8]" />
              <div className="pointer-events-none absolute top-1.5 left-1.5 rounded bg-slate-950/80 px-1.5 py-0.5 font-display text-[9px] sm:text-[10px] font-bold tracking-wide text-amber-300 uppercase">
                COMING SOON
              </div>
            </div>
            <div className="flex h-9 sm:h-10 w-full items-center justify-center gap-1.5 bg-white px-2 text-slate-950">
              <span className="truncate font-display text-xs sm:text-sm font-extrabold tracking-tight uppercase">
                ONLINE
              </span>
            </div>
          </button>
        </div>
      </main>

      {onlineNoticeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          onClick={() => setOnlineNoticeOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-lg border border-white/20 bg-slate-900 p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Globe className="h-5 w-5 text-sky-400" />
                <h3 className="font-display text-base font-bold uppercase tracking-wide">
                  Online Mode
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOnlineNoticeOpen(false)}
                aria-label="Close online notice"
                className="flex h-7 w-7 items-center justify-center rounded border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-sm text-slate-300">
              Online mode is not yet connected. Launch Single Player to drive outside the garage.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOnlineNoticeOpen(false)}
                className="rounded border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => {
                  setOnlineNoticeOpen(false);
                  void handleLaunchSinglePlayer();
                }}
                className="rounded bg-[#135b8d] px-4 py-2 font-display text-xs font-bold tracking-wide text-white uppercase hover:bg-[#0f4a73]"
              >
                Start Single Player
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
