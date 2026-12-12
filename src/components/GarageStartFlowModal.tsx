import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Globe, Loader2, X } from 'lucide-react';
import type { OpenWorldEngine } from '../world/OpenWorldEngine';
import {
  getInstantStreetPreview,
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

function ConeLevelIcon({ className = 'h-7 w-7 sm:h-8 sm:w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <path
        d="M14.5 6h7l5.5 22H9L14.5 6Z"
        fill="#135b8d"
      />
      <path d="M12.4 14.5h11.2l1 4H11.4l1-4Z" fill="#ffffff" />
      <path d="M10.4 22.5h15.2l.8 3.2H9.6l.8-3.2Z" fill="#ffffff" />
      <rect x="6" y="28" width="24" height="3.2" rx="1.2" fill="#135b8d" />
    </svg>
  );
}

function SinglePlayerBadgeIcon({ className = 'h-7 w-7 sm:h-8 sm:w-8' }: { className?: string }) {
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
  const [livePreviews, setLivePreviews] = useState<Record<string, string>>({});
  const [onlineNoticeOpen, setOnlineNoticeOpen] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [scrollRatio, setScrollRatio] = useState(0.18);

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const capturedIdsRef = useRef<Set<string>>(new Set());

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

  // Capture crisp offscreen WebGL 3D street views cleanly in small staggered slices
  useEffect(() => {
    let cancelled = false;
    const candidates = SPAWN_LOCATIONS.filter(
      (loc) =>
        loc.supportsLiveCapture && !capturedIdsRef.current.has(loc.id),
    );
    if (candidates.length === 0) return;

    let idx = 0;
    let timerId = 0;

    const stepCapture = () => {
      if (cancelled || idx >= candidates.length) return;
      const spec = candidates[idx++];
      const engine = engineRef.current;
      if (
        engine &&
        engine.canCaptureLivePreview(spec.previewCam.zoneId)
      ) {
        const snap = engine.captureStreetPreview(
          { x: spec.previewCam.x, y: spec.previewCam.y, z: spec.previewCam.z },
          {
            x: spec.previewCam.tx,
            y: spec.previewCam.ty,
            z: spec.previewCam.tz,
          },
          spec.previewCam.zoneId,
        );
        if (snap && !cancelled) {
          capturedIdsRef.current.add(spec.id);
          setLivePreviews((prev) => ({ ...prev, [spec.id]: snap }));
        }
      }
      if (!cancelled && idx < candidates.length) {
        timerId = window.setTimeout(stepCapture, 110);
      }
    };

    timerId = window.setTimeout(stepCapture, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [engineRef, screen]);

  const getCardPreview = (spec: SpawnLocationSpec): string => {
    return livePreviews[spec.id] ?? getInstantStreetPreview(spec);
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

  const handleScrollStrip = () => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = Math.max(1, el.scrollWidth - el.clientWidth);
    const ratio = 0.18 + (el.scrollLeft / maxScroll) * 0.82;
    setScrollRatio(Math.min(1, Math.max(0.18, ratio)));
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

  // Pick 3 signature street previews from our real world for the Mode Select cards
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
      className="pointer-events-auto fixed inset-0 z-40 flex flex-col bg-slate-950/60 backdrop-blur-[2px] select-none"
      role="dialog"
      aria-modal="true"
      aria-label={
        screen === 'mode'
          ? 'Select Game Mode'
          : screen === 'levels'
            ? 'Select Park & Circuit Level'
            : 'Select Spawn Point'
      }
    >
      {/* Top CPM-Style Back + Header Bar matched to Garage HUD colors */}
      <header className="flex h-10 sm:h-11 shrink-0 items-center">
        <button
          type="button"
          onClick={handleBack}
          aria-label="Go back"
          className="flex h-full w-11 sm:w-13 shrink-0 items-center justify-center bg-[#135b8d] text-white shadow-md transition-colors hover:bg-[#0f4a73] active:brightness-90"
        >
          <ChevronLeft className="h-5 w-5 sm:h-6 sm:w-6 stroke-[2.6]" />
        </button>

        <div className="flex h-full items-center gap-2 rounded-br-md bg-white px-3.5 sm:px-6 pr-4 sm:pr-9 text-slate-950 shadow-md">
          <img
            src="/icon.svg"
            alt="City Online"
            className="h-5 w-5 sm:h-6 sm:w-6 shrink-0 rounded"
          />
          <h2 className="font-display text-xs sm:text-base md:text-lg font-extrabold tracking-wide uppercase whitespace-nowrap">
            {screen === 'mode'
              ? 'SELECT GAME MODE'
              : screen === 'levels'
                ? 'LEVELS · PARK & TRACKS'
                : 'SELECT SPAWN POINT'}
          </h2>
        </div>
      </header>

      {/* SCREEN 1: SELECT GAME MODE */}
      {screen === 'mode' && (
        <main className="flex min-h-0 flex-1 items-center justify-center px-3 py-2 sm:px-8 sm:py-4">
          <div className="grid w-full max-w-3xl grid-cols-3 gap-2 sm:gap-4 md:gap-6">
            {/* Card 1: LEVELS (Parking & Driving Challenges) */}
            <button
              type="button"
              onClick={() => {
                setOnlineNoticeOpen(false);
                setScreen('levels');
              }}
              className="group relative flex flex-col overflow-hidden rounded-md border-2 border-white/85 bg-slate-900 shadow-2xl transition-transform hover:-translate-y-0.5 hover:border-[#38bdf8] active:scale-[0.98]"
            >
              <div className="relative h-[min(52dvh,300px)] w-full overflow-hidden bg-slate-800">
                <img
                  src={getCardPreview(modeCardLevel)}
                  alt="Parking and driving track challenges"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <div className="pointer-events-none absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-slate-950/75 to-transparent" />
                <div className="pointer-events-none absolute top-1.5 left-1.5 rounded bg-slate-950/80 px-1.5 py-0.5 font-display text-[9px] sm:text-[11px] font-bold tracking-wide text-white uppercase">
                  PARK & TRACKS
                </div>
              </div>
              <div className="flex h-10 sm:h-13 w-full items-center justify-center gap-1 sm:gap-2.5 bg-white px-1.5 text-slate-950">
                <ConeLevelIcon className="h-4 w-4 sm:h-7 sm:w-7 shrink-0" />
                <span className="truncate font-display text-[11px] sm:text-base md:text-lg font-extrabold tracking-tight uppercase">
                  LEVELS
                </span>
              </div>
            </button>

            {/* Card 2: SINGLE PLAYER (Opens Full City / Spawn Selector) */}
            <button
              type="button"
              onClick={() => {
                setOnlineNoticeOpen(false);
                setScreen('spawn');
              }}
              className="group relative flex flex-col overflow-hidden rounded-md border-2 border-white bg-slate-900 shadow-2xl transition-transform hover:-translate-y-0.5 hover:border-[#38bdf8] active:scale-[0.98]"
            >
              <div className="relative h-[min(52dvh,300px)] w-full overflow-hidden bg-slate-800">
                <img
                  src={getCardPreview(modeCardSingle)}
                  alt="Single player open world streets"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <div className="pointer-events-none absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-slate-950/75 to-transparent" />
                <div className="pointer-events-none absolute top-1.5 left-1.5 rounded bg-[#135b8d]/95 px-1.5 py-0.5 font-display text-[9px] sm:text-[11px] font-bold tracking-wide text-white uppercase">
                  OPEN WORLD
                </div>
              </div>
              <div className="flex h-10 sm:h-13 w-full items-center justify-center gap-1 sm:gap-2.5 bg-white px-1.5 text-slate-950">
                <SinglePlayerBadgeIcon className="h-4 w-4 sm:h-7 sm:w-7 shrink-0" />
                <span className="truncate font-display text-[10px] sm:text-base md:text-lg font-extrabold tracking-tight uppercase">
                  SINGLE PLAYER
                </span>
              </div>
            </button>

            {/* Card 3: ONLINE GAME (Ready to connect when uploaded later) */}
            <button
              type="button"
              onClick={() => setOnlineNoticeOpen(true)}
              className="group relative flex flex-col overflow-hidden rounded-md border-2 border-white/85 bg-slate-900 shadow-2xl transition-transform hover:-translate-y-0.5 hover:border-[#38bdf8] active:scale-[0.98]"
            >
              <div className="relative h-[min(52dvh,300px)] w-full overflow-hidden bg-slate-800">
                <img
                  src={getCardPreview(modeCardOnline)}
                  alt="Online world bridge preview"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <div className="pointer-events-none absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-slate-950/75 to-transparent" />
                <div className="pointer-events-none absolute top-1.5 left-1.5 rounded bg-slate-950/80 px-1.5 py-0.5 font-display text-[9px] sm:text-[11px] font-bold tracking-wide text-amber-300 uppercase">
                  COMING SOON
                </div>
              </div>
              <div className="flex h-10 sm:h-13 w-full items-center justify-center gap-1 sm:gap-2.5 bg-white px-1.5 text-slate-950">
                <Globe className="h-4 w-4 sm:h-7 sm:w-7 shrink-0 text-[#135b8d]" />
                <span className="truncate font-display text-[10px] sm:text-base md:text-lg font-extrabold tracking-tight uppercase">
                  ONLINE GAME
                </span>
              </div>
            </button>
          </div>
        </main>
      )}

      {/* SCREEN 2: SELECT SPAWN POINT / LEVELS */}
      {(screen === 'spawn' || screen === 'levels') && (
        <main className="flex min-h-0 flex-1 flex-col justify-between px-3 pt-2 pb-2.5 pb-safe sm:px-6 sm:pt-3 sm:pb-4">
          {/* Top Unified Map Scroll Bar (mirroring CPM connected map strip) */}
          <div className="mx-auto w-full max-w-6xl">
            <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-display font-bold tracking-wider text-slate-200 uppercase mb-1">
              <span>{filteredSpawns.length} CONNECTED LOCATIONS</span>
              {selectedSpec && (
                <span className="text-sky-300 truncate max-w-[60%]">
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

          {/* Horizontal Scrollable Vertical City / Street Cards */}
          <div className="relative mx-auto my-auto flex w-full max-w-6xl items-center">
            <button
              type="button"
              onClick={() => scrollByOffset(-320)}
              aria-label="Scroll cities left"
              className="hidden sm:flex absolute -left-3 z-10 h-10 w-8 items-center justify-center rounded border border-white/25 bg-slate-950/85 text-white shadow-lg hover:bg-[#135b8d]"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>

            <div
              ref={scrollerRef}
              onScroll={handleScrollStrip}
              className="flex w-full items-stretch gap-2 sm:gap-3 overflow-x-auto px-1 py-1 no-scrollbar snap-x snap-mandatory"
            >
              {filteredSpawns.map((loc) => {
                const isSelected = selectedSpec?.id === loc.id;
                return (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => setSelectedId(loc.id)}
                    onDoubleClick={handleConfirmStart}
                    className={`group relative flex w-28 sm:w-36 md:w-40 shrink-0 snap-start flex-col overflow-hidden rounded-sm border-2 transition-all active:scale-[0.98] ${
                      isSelected
                        ? 'border-[#38bdf8] shadow-[0_0_0_2px_rgba(56,189,248,0.45),0_10px_24px_rgba(0,0,0,0.65)] scale-[1.02]'
                        : 'border-white/90 opacity-95 hover:opacity-100 hover:border-white shadow-xl'
                    }`}
                  >
                    <div className="relative h-[min(46dvh,240px)] w-full overflow-hidden bg-slate-900">
                      <img
                        src={getCardPreview(loc)}
                        alt={loc.title}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      {/* Bottom scrim for crisp readable subtitle */}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent" />
                      <span className="pointer-events-none absolute inset-x-1.5 bottom-1 truncate text-left text-[9px] sm:text-[10px] font-medium text-slate-100">
                        {loc.subtitle}
                      </span>
                    </div>

                    {/* Footer Plate matching CPM & Garage HUD Blue / White styling */}
                    <div
                      className={`flex h-8 sm:h-10 w-full items-center justify-center px-1.5 transition-colors ${
                        isSelected
                          ? 'bg-[#135b8d] text-white'
                          : 'bg-white text-slate-950'
                      }`}
                    >
                      <span className="truncate font-display text-[11px] sm:text-xs md:text-sm font-extrabold tracking-wide uppercase">
                        {loc.title}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => scrollByOffset(320)}
              aria-label="Scroll cities right"
              className="hidden sm:flex absolute -right-3 z-10 h-10 w-8 items-center justify-center rounded border border-white/25 bg-slate-950/85 text-white shadow-lg hover:bg-[#135b8d]"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          {/* Bottom Centered START Button */}
          <div className="flex justify-center pt-1">
            <button
              type="button"
              disabled={!selectedSpec || launching}
              onClick={handleConfirmStart}
              className="flex h-10 sm:h-12 min-w-[180px] sm:min-w-[230px] items-center justify-center gap-2 rounded-sm border-2 border-[#135b8d] bg-white px-7 font-display text-base sm:text-xl font-extrabold tracking-wider text-slate-950 uppercase shadow-[0_8px_24px_rgba(0,0,0,0.55)] transition-transform hover:brightness-95 active:scale-95 disabled:opacity-60"
            >
              {launching ? (
                <>
                  <Loader2 className="h-4 w-4 sm:h-5 sm:w-5 animate-spin text-[#135b8d]" />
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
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
