import React, { useMemo, useState } from 'react';
import {
  Building2,
  ChevronLeft,
  Globe,
  Loader2,
  MapPin,
  Palmtree,
  Warehouse,
  Waves,
  X,
} from 'lucide-react';
import type { OpenWorldEngine } from '../world/OpenWorldEngine';
import {
  getAllStoredStreetPreviews,
  SPAWN_LOCATIONS,
  type SpawnDestination,
  type SpawnLocationSpec,
} from '../world/spawnCatalog';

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

function CityVisualMeta(id: string): {
  icon: React.ReactNode;
  gradient: string;
  tag: string;
} {
  switch (id) {
    case 'nyc':
      return {
        icon: <Building2 className="h-10 w-10 text-sky-200" />,
        gradient: 'from-slate-800 via-sky-950 to-slate-950',
        tag: 'CITY',
      };
    case 'miami':
      return {
        icon: <Palmtree className="h-10 w-10 text-emerald-200" />,
        gradient: 'from-teal-900 via-cyan-950 to-slate-950',
        tag: 'COAST',
      };
    case 'ocean-drive':
      return {
        icon: <Waves className="h-10 w-10 text-cyan-200" />,
        gradient: 'from-sky-900 via-blue-950 to-slate-950',
        tag: 'BEACH',
      };
    default:
      return {
        icon: <Warehouse className="h-10 w-10 text-amber-200" />,
        gradient: 'from-slate-700 via-slate-900 to-slate-950',
        tag: 'BASE',
      };
  }
}

export const GarageStartFlowModal: React.FC<GarageStartFlowModalProps> = ({
  initialScreen = 'mode',
  engineRef,
  onClose,
  onLaunchSpawn,
}) => {
  const [screen, setScreen] = useState<StartFlowScreen>(initialScreen);
  const [onlineNoticeOpen, setOnlineNoticeOpen] = useState(false);
  const [launchingId, setLaunchingId] = useState<string | null>(null);

  const cityLocations = useMemo<SpawnLocationSpec[]>(() => {
    const vantages = engineRef.current?.getOpenWorldMapData()?.allWorldMap?.districtVantages;
    if (!vantages || vantages.length === 0) {
      return [...SPAWN_LOCATIONS];
    }
    return SPAWN_LOCATIONS.map((loc) => {
      const match = vantages.find((v) => v.id === loc.id);
      if (!match || loc.destination.kind !== 'coords') return loc;
      return {
        ...loc,
        title: match.label || loc.title,
        destination: {
          ...loc.destination,
          x: match.x,
          z: match.z,
          areaLabel: match.label || loc.destination.areaLabel,
        },
      };
    });
  }, [engineRef]);

  const storedPreviews = useMemo(() => getAllStoredStreetPreviews(), []);

  const handleLaunchCity = async (loc: SpawnLocationSpec) => {
    if (launchingId) return;
    setLaunchingId(loc.id);
    try {
      await onLaunchSpawn(loc.destination);
    } finally {
      setLaunchingId(null);
    }
  };

  const handleBack = () => {
    if (onlineNoticeOpen) {
      setOnlineNoticeOpen(false);
      return;
    }
    if (screen === 'spawn' || screen === 'levels') {
      setScreen('mode');
      return;
    }
    onClose();
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex flex-col bg-slate-950/88 select-none"
      role="dialog"
      aria-modal="true"
      aria-label={screen === 'mode' ? 'Select Mode' : 'Select City'}
    >
      <header className="flex h-9 sm:h-10 shrink-0 items-center">
        <button
          type="button"
          onClick={handleBack}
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
            {screen === 'mode' ? 'SELECT MODE' : 'SELECT CITY'}
          </h2>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-4 py-4 sm:px-8">
        {screen === 'mode' ? (
          <div className="grid w-full max-w-[380px] sm:max-w-[440px] grid-cols-2 gap-3 sm:gap-4">
            <button
              type="button"
              onClick={() => setScreen('spawn')}
              className="group relative flex flex-col overflow-hidden rounded-sm border-2 border-white bg-slate-900 shadow-2xl transition-transform hover:-translate-y-0.5 hover:border-[#38bdf8] active:scale-[0.98]"
            >
              <div className="flex h-[min(36dvh,180px)] w-full items-center justify-center bg-gradient-to-b from-slate-800 to-slate-950">
                <SinglePlayerBadgeIcon className="h-12 w-12" />
              </div>
              <div className="flex h-9 sm:h-10 w-full items-center justify-center gap-1.5 bg-white px-2 text-slate-950">
                <span className="truncate font-display text-xs sm:text-sm font-extrabold tracking-tight uppercase">
                  SINGLE PLAYER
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
                <div className="pointer-events-none absolute top-1.5 left-1.5 rounded bg-slate-950/90 px-1.5 py-0.5 font-display text-[9px] sm:text-[10px] font-bold tracking-wide text-amber-300 uppercase">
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
        ) : (
          <div className="grid w-full max-w-[820px] grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
            {cityLocations.map((loc) => {
              const meta = CityVisualMeta(loc.id);
              const preview = storedPreviews[loc.id];
              const isBusy = launchingId === loc.id;
              return (
                <button
                  key={loc.id}
                  type="button"
                  disabled={launchingId !== null}
                  onClick={() => void handleLaunchCity(loc)}
                  className="group relative flex flex-col overflow-hidden rounded-sm border-2 border-white/90 bg-slate-900 text-left shadow-2xl transition-transform hover:-translate-y-0.5 hover:border-[#38bdf8] active:scale-[0.98] disabled:opacity-65"
                >
                  <div
                    className={`relative flex h-[min(34dvh,190px)] w-full items-center justify-center overflow-hidden bg-gradient-to-b ${meta.gradient}`}
                  >
                    {preview ? (
                      <img
                        src={preview}
                        alt={loc.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-2 px-3 text-center">
                        {meta.icon}
                        <span className="font-display text-[10px] font-bold tracking-widest text-white/70 uppercase">
                          {meta.tag}
                        </span>
                      </div>
                    )}
                    {isBusy && (
                      <div className="absolute inset-0 flex items-center justify-center bg-slate-950/75">
                        <Loader2 className="h-8 w-8 animate-spin text-[#38bdf8]" />
                      </div>
                    )}
                    <div className="pointer-events-none absolute top-1.5 right-1.5 flex items-center gap-1 rounded bg-slate-950/85 px-1.5 py-0.5 font-display text-[9px] font-bold tracking-wide text-sky-300 uppercase">
                      <MapPin className="h-2.5 w-2.5" />
                      {meta.tag}
                    </div>
                  </div>
                  <div className="flex flex-col justify-center bg-white px-2.5 py-2 text-slate-950">
                    <span className="truncate font-display text-xs sm:text-sm font-extrabold tracking-tight uppercase leading-tight">
                      {isBusy ? 'LOADING...' : loc.title}
                    </span>
                    <span className="truncate text-[10px] font-medium text-slate-600 leading-tight mt-0.5">
                      {loc.subtitle}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>

      {onlineNoticeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4"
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
              Online mode is not yet connected. Pick a city in Single Player to drive right away.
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
                  setScreen('spawn');
                }}
                className="rounded bg-[#135b8d] px-4 py-2 font-display text-xs font-bold tracking-wide text-white uppercase hover:bg-[#0f4a73]"
              >
                Choose City
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
