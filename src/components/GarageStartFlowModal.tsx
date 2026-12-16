import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Globe, Loader2, X } from 'lucide-react';
import type { OpenWorldEngine } from '../world/OpenWorldEngine';
import {
  getAllStoredStreetPreviews,
  getStoredStreetPreview,
  setStoredStreetPreview,
  SPAWN_LOCATIONS,
  subscribeStreetPreviews,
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

function ConeLevelIcon({ className = 'h-5 w-5 sm:h-6 sm:w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <path d="M14.5 6h7l5.5 22H9L14.5 6Z" fill="#135b8d" />
      <path d="M12.4 14.5h11.2l1 4H11.4l1-4Z" fill="#ffffff" />
      <path d="M10.4 22.5h15.2l.8 3.2H9.6l.8-3.2Z" fill="#ffffff" />
      <rect x="6" y="28" width="24" height="3.2" rx="1.2" fill="#135b8d" />
    </svg>
  );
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
  initialScreen = 'mode',
  engineRef,
  onClose,
  onLaunchSpawn,
}) => {
  const [screen, setScreen] = useState<StartFlowScreen>(initialScreen);
  const [selectedId, setSelectedId] = useState<string>('davis_city');
  const [previews, setPreviews] = useState<Record<string, string>>(() =>
    getAllStoredStreetPreviews(),
  );
  const [onlineNoticeOpen, setOnlineNoticeOpen] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [scrollRatio, setScrollRatio] = useState(0.28);

  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const filteredSpawns = useMemo<readonly SpawnLocationSpec[]>(() => {
    if (screen === 'levels') {
      return SPAWN_LOCATIONS.filter(
        (loc) => loc.category === 'levels' || loc.category === 'both',
      );
    }
    return SPAWN_LOCATIONS;
  }, [screen]);

  const selectedSpec = useMemo(() => {
    return (
      filteredSpawns.find((loc) => loc.id === selectedId) ?? filteredSpawns[0]
    );
  }, [filteredSpawns, selectedId]);

  useEffect(() => {
    if (
      filteredSpawns.length > 0 &&
      !filteredSpawns.some((loc) => loc.id === selectedId)
    ) {
      setSelectedId(filteredSpawns[0].id);
    }
  }, [filteredSpawns, selectedId]);

  // Stay synced with pre-warmed offline & live 3D engine captures; backfill any uncaptured slot immediately
  useEffect(() => {
    setPreviews(getAllStoredStreetPreviews());
    const unsub = subscribeStreetPreviews(() => {
      setPreviews(getAllStoredStreetPreviews());
    });

    const engine = engineRef.current;
    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    if (engine) {
      let idx = 0;
      const captureNext = () => {
        if (cancelled) return;
        while (idx < SPAWN_LOCATIONS.length) {
          const loc = SPAWN_LOCATIONS[idx++];
          if (getStoredStreetPreview(loc.id)) continue;
          if (!engine.canCaptureLivePreview(loc.previewCam.zoneId)) continue;
          const snap = engine.captureStreetPreview(
            { x: loc.previewCam.x, y: loc.previewCam.y, z: loc.previewCam.z },
            {
              x: loc.previewCam.tx,
              y: loc.previewCam.ty,
              z: loc.previewCam.tz,
            },
            loc.previewCam.zoneId,
          );
          if (snap) {
            setStoredStreetPreview(loc.id, snap);
          }
          // Yield to browser main thread before processing the next location
          timerId = setTimeout(captureNext, 90);
          return;
        }
      };
      // Defer start until after modal enter transition has painted
      timerId = setTimeout(captureNext, 120);
    }

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
      unsub();
    };
  }, [engineRef]);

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

  const handleScrollStrip = () => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = Math.max(1, el.scrollWidth - el.clientWidth);
    const ratio = 0.28 + (el.scrollLeft / maxScroll) * 0.72;
    setScrollRatio(Math.min(1, Math.max(0.28, ratio)));
  };

  const scrollByOffset = (delta: number) => {
    scrollerRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const handleConfirmStart = async () => {
    if (!selectedSpec || launching) return;
    setLaunching(true);
    try {
      await onLaunchSpawn(selectedSpec.destination);
    } finally {
      setLaunching(false);
    }
  };

  const modeCardLevel =
    SPAWN_LOCATIONS.find((s) => s.id === 'old_parking_cpm') ??
    SPAWN_LOCATIONS[0];
  const modeCardSingle =
    SPAWN_LOCATIONS.find((s) => s.id === 'davis_city') ?? SPAWN_LOCATIONS[0];
  const modeCardOnline =
    SPAWN_LOCATIONS.find((s) => s.id === 'pacific_bay_bridge') ??
    SPAWN_LOCATIONS[0];

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex flex-col bg-slate-950/75 select-none"
      role="dialog"
      aria-modal="true"
      aria-label={
        screen === 'mode'
          ? 'Select Game Mode'
          : screen === 'levels'
            ? 'Select Park & Track Level'
            : 'Select Spawn Point'
      }
    >
      {/* Top CPM-Style Back + Header Bar matched to Garage HUD colors */}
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
            alt="City Online"
            className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 rounded"
          />
          <h2 className="font-display text-xs sm:text-sm md:text-base font-extrabold tracking-wide uppercase whitespace-nowrap">
            {screen === 'mode'
              ? 'SELECT GAME MODE'
              : screen === 'levels'
                ? 'LEVELS · PARK & TRACKS'
                : 'SELECT SPAWN POINT'}
          </h2>
        </div>
      </header>

      {/* SCREEN 1: SELECT GAME MODE (compact, balanced proportions around Garage backdrop) */}
      {screen === 'mode' && (
        <main className="flex min-h-0 flex-1 items-center justify-center px-4 py-2 sm:px-8">
          <div className="grid w-full max-w-[500px] sm:max-w-[580px] grid-cols-3 gap-2.5 sm:gap-4">
            {/* Card 1: LEVELS */}
            <button
              type="button"
              onClick={() => {
                setOnlineNoticeOpen(false);
                setScreen('levels');
              }}
              className="group relative flex flex-col overflow-hidden rounded-sm border-2 border-white/90 bg-slate-900 shadow-2xl transition-transform hover:-translate-y-0.5 hover:border-[#38bdf8] active:scale-[0.98]"
            >
              <div className="relative h-[min(41dvh,205px)] w-full overflow-hidden bg-slate-900">
                {previews[modeCardLevel.id] && (
                  <img
                    src={previews[modeCardLevel.id]}
                    alt="Parking and driving track challenges"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                )}
                <div className="pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-slate-950/70 to-transparent" />
                <div className="pointer-events-none absolute top-1.5 left-1.5 rounded bg-slate-950/80 px-1.5 py-0.5 font-display text-[9px] sm:text-[10px] font-bold tracking-wide text-white uppercase">
                  PARK & TRACKS
                </div>
              </div>
              <div className="flex h-8 sm:h-10 w-full items-center justify-center gap-1 sm:gap-2 bg-white px-1.5 text-slate-950">
                <ConeLevelIcon className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" />
                <span className="truncate font-display text-[10px] sm:text-sm font-extrabold tracking-tight uppercase">
                  LEVELS
                </span>
              </div>
            </button>

            {/* Card 2: SINGLE PLAYER */}
            <button
              type="button"
              onClick={() => {
                setOnlineNoticeOpen(false);
                setScreen('spawn');
              }}
              className="group relative flex flex-col overflow-hidden rounded-sm border-2 border-white bg-slate-900 shadow-2xl transition-transform hover:-translate-y-0.5 hover:border-[#38bdf8] active:scale-[0.98]"
            >
              <div className="relative h-[min(41dvh,205px)] w-full overflow-hidden bg-slate-900">
                {previews[modeCardSingle.id] && (
                  <img
                    src={previews[modeCardSingle.id]}
                    alt="Single player open world streets"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                )}
                <div className="pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-slate-950/70 to-transparent" />
                <div className="pointer-events-none absolute top-1.5 left-1.5 rounded bg-[#135b8d]/95 px-1.5 py-0.5 font-display text-[9px] sm:text-[10px] font-bold tracking-wide text-white uppercase">
                  OPEN WORLD
                </div>
              </div>
              <div className="flex h-8 sm:h-10 w-full items-center justify-center gap-1 sm:gap-2 bg-white px-1.5 text-slate-950">
                <SinglePlayerBadgeIcon className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" />
                <span className="truncate font-display text-[10px] sm:text-sm font-extrabold tracking-tight uppercase">
                  SINGLE PLAYER
                </span>
              </div>
            </button>

            {/* Card 3: ONLINE GAME */}
            <button
              type="button"
              onClick={() => setOnlineNoticeOpen(true)}
              className="group relative flex flex-col overflow-hidden rounded-sm border-2 border-white/90 bg-slate-900 shadow-2xl transition-transform hover:-translate-y-0.5 hover:border-[#38bdf8] active:scale-[0.98]"
            >
              <div className="relative h-[min(41dvh,205px)] w-full overflow-hidden bg-slate-900">
                {previews[modeCardOnline.id] && (
                  <img
                    src={previews[modeCardOnline.id]}
                    alt="Online world bridge preview"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                )}
                <div className="pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-slate-950/70 to-transparent" />
                <div className="pointer-events-none absolute top-1.5 left-1.5 rounded bg-slate-950/80 px-1.5 py-0.5 font-display text-[9px] sm:text-[10px] font-bold tracking-wide text-amber-300 uppercase">
                  COMING SOON
                </div>
              </div>
              <div className="flex h-8 sm:h-10 w-full items-center justify-center gap-1 sm:gap-2 bg-white px-1.5 text-slate-950">
                <Globe className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 text-[#135b8d]" />
                <span className="truncate font-display text-[10px] sm:text-sm font-extrabold tracking-tight uppercase">
                  ONLINE GAME
                </span>
              </div>
            </button>
          </div>
        </main>
      )}

      {/* SCREEN 2: SELECT SPAWN POINT / LEVELS (Strictly up to 6 compact cards) */}
      {(screen === 'spawn' || screen === 'levels') && (
        <main className="flex min-h-0 flex-1 flex-col justify-between px-4 pt-2 pb-3 pb-safe sm:px-8 sm:pt-3 sm:pb-4">
          {/* Sleek Map Progress Bar */}
          <div className="mx-auto w-full max-w-[740px]">
            <div className="flex items-center justify-between text-[10px] font-display font-bold tracking-wider text-slate-200 uppercase mb-1">
              <span>{filteredSpawns.length} LOCATIONS</span>
              {selectedSpec && (
                <span className="text-sky-300 truncate max-w-[65%]">
                  {selectedSpec.title} · {selectedSpec.subtitle}
                </span>
              )}
            </div>
            <div className="h-2 w-full overflow-hidden rounded-xs border border-white/25 bg-slate-900/80">
              <div
                className="h-full bg-[#135b8d] transition-[width] duration-150"
                style={{ width: `${Math.round(scrollRatio * 100)}%` }}
              />
            </div>
          </div>

          {/* Compact Centered Carousel of up to 6 Real 3D World Cards */}
          <div className="relative mx-auto my-auto flex w-full max-w-[740px] items-center justify-center">
            <button
              type="button"
              onClick={() => scrollByOffset(-240)}
              aria-label="Scroll cities left"
              className="hidden sm:flex absolute -left-8 z-10 h-9 w-7 items-center justify-center rounded border border-white/25 bg-slate-950/85 text-white shadow-lg hover:bg-[#135b8d]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div
              ref={scrollerRef}
              onScroll={handleScrollStrip}
              className="flex items-stretch justify-start sm:justify-center gap-2 sm:gap-2.5 overflow-x-auto px-1 py-1 no-scrollbar snap-x snap-mandatory w-full"
            >
              {filteredSpawns.map((loc) => {
                const isSelected = selectedSpec?.id === loc.id;
                const imgSrc = previews[loc.id];
                return (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => setSelectedId(loc.id)}
                    onDoubleClick={handleConfirmStart}
                    className={`group relative flex w-[92px] sm:w-[106px] md:w-[114px] shrink-0 snap-start flex-col overflow-hidden rounded-sm border-2 transition-all active:scale-[0.98] ${
                      isSelected
                        ? 'border-[#38bdf8] shadow-[0_0_0_2px_rgba(56,189,248,0.45),0_8px_20px_rgba(0,0,0,0.65)] scale-[1.03]'
                        : 'border-white/90 opacity-95 hover:opacity-100 hover:border-white shadow-xl'
                    }`}
                  >
                    <div className="relative h-[min(37dvh,178px)] w-full overflow-hidden bg-slate-900">
                      {imgSrc && (
                        <img
                          src={imgSrc}
                          alt={loc.title}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      )}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent" />
                      <span className="pointer-events-none absolute inset-x-1.5 bottom-1 truncate text-left text-[8px] sm:text-[9px] font-medium text-slate-100">
                        {loc.subtitle}
                      </span>
                    </div>

                    <div
                      className={`flex h-7 sm:h-8 w-full items-center justify-center px-1 transition-colors ${
                        isSelected
                          ? 'bg-[#135b8d] text-white'
                          : 'bg-white text-slate-950'
                      }`}
                    >
                      <span className="truncate font-display text-[10px] sm:text-xs font-extrabold tracking-wide uppercase">
                        {loc.title}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => scrollByOffset(240)}
              aria-label="Scroll cities right"
              className="hidden sm:flex absolute -right-8 z-10 h-9 w-7 items-center justify-center rounded border border-white/25 bg-slate-950/85 text-white shadow-lg hover:bg-[#135b8d]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Compact Bottom Centered START Button */}
          <div className="flex justify-center pt-1">
            <button
              type="button"
              disabled={!selectedSpec || launching}
              onClick={handleConfirmStart}
              className="flex h-9 sm:h-11 min-w-[152px] sm:min-w-[186px] items-center justify-center gap-2 rounded-sm border-2 border-[#135b8d] bg-white px-6 font-display text-sm sm:text-lg font-extrabold tracking-wider text-slate-950 uppercase shadow-[0_8px_20px_rgba(0,0,0,0.55)] transition-transform hover:brightness-95 active:scale-95 disabled:opacity-60"
            >
              {launching ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-[#135b8d]" />
                  <span>LOADING...</span>
                </>
              ) : (
                <span>START</span>
              )}
            </button>
          </div>
        </main>
      )}

      {/* Clean Non-Blocking Online Notice */}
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
                  Online Multiplayer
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
              Online mode will connect as soon as multiplayer and custom vehicles are uploaded.
              Jump into Single Player right now to explore all connected cities and streets.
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
                Open Single Player
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
