import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Building2, ChevronLeft, Globe, Loader2, X } from 'lucide-react';
import type { OpenWorldEngine } from '../world/OpenWorldEngine';
import {
  getAllStoredStreetPreviews,
  getCompletedLevelIds,
  LEVEL_CHALLENGES,
  markLevelCompleted,
  MODE_CARD_PREVIEWS,
  SPAWN_LOCATIONS,
  subscribeStreetPreviews,
  type LevelChallengeSpec,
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

function LevelsConeIcon({ className = 'h-6 w-6 sm:h-8 sm:w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <rect x="4" y="28.5" width="28" height="4" rx="1.6" fill="#1296db" />
      <path d="M14.2 6.5C14.6 5.2 15.6 4.5 16.9 4.5H19.1C20.4 4.5 21.4 5.2 21.8 6.5L23.1 11H12.9L14.2 6.5Z" fill="#1296db" />
      <path d="M11.6 15.2H24.4L26 20.6H10L11.6 15.2Z" fill="#1296db" />
      <path d="M8.8 24.4H27.2L28.4 28.5H7.6L8.8 24.4Z" fill="#1296db" />
    </svg>
  );
}

function SinglePlayerBadgeIcon({ className = 'h-6 w-6 sm:h-8 sm:w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <rect x="4" y="4" width="28" height="28" rx="4" stroke="#1296db" strokeWidth="3" />
      <path
        d="M14.5 13.8L18.8 10.5V25.5"
        stroke="#1296db"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function OnlineGlobeIcon({ className = 'h-6 w-6 sm:h-8 sm:w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <circle cx="18" cy="18" r="13.5" stroke="#1296db" strokeWidth="2.6" />
      <ellipse cx="18" cy="18" rx="6.6" ry="13.5" stroke="#1296db" strokeWidth="2.2" />
      <line x1="4.5" y1="18" x2="31.5" y2="18" stroke="#1296db" strokeWidth="2.2" />
      <path d="M6.8 11.4H29.2" stroke="#1296db" strokeWidth="2" />
      <path d="M6.8 24.6H29.2" stroke="#1296db" strokeWidth="2" />
    </svg>
  );
}

interface PreviewPhotoProps {
  src: string;
  alt: string;
  fallbackLabel: string;
}

const PreviewPhoto: React.FC<PreviewPhotoProps> = ({ src, alt, fallbackLabel }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed || !src) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#162738] via-[#0e1a28] to-[#081018] px-3 text-center">
        <Building2 className="h-9 w-9 text-sky-300/80" />
        <span className="font-display text-[10px] font-bold uppercase tracking-wider text-white/75">
          {fallbackLabel}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover object-center contrast-[1.06] saturate-[1.08] brightness-[0.97] transition-transform duration-200 group-hover:scale-[1.03]"
    />
  );
};

export const GarageStartFlowModal: React.FC<GarageStartFlowModalProps> = ({
  initialScreen = 'mode',
  engineRef,
  onClose,
  onLaunchSpawn,
}) => {
  const [screen, setScreen] = useState<StartFlowScreen>(initialScreen);
  const [onlineNoticeOpen, setOnlineNoticeOpen] = useState(false);
  const [selectedSpawnId, setSelectedSpawnId] = useState<string>(SPAWN_LOCATIONS[0].id);
  const [selectedLevelId, setSelectedLevelId] = useState<string>(LEVEL_CHALLENGES[0].id);
  const [completedLevelIds, setCompletedLevelIds] = useState<string[]>(() =>
    getCompletedLevelIds(),
  );
  const [launching, setLaunching] = useState(false);
  const [previewTick, setPreviewTick] = useState(0);

  const stripRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingTrackRef = useRef(false);
  const [scrollMetrics, setScrollMetrics] = useState<{ leftPct: number; widthPct: number }>({
    leftPct: 0,
    widthPct: 60,
  });

  useEffect(() => subscribeStreetPreviews(() => setPreviewTick((n) => n + 1)), []);

  const previews = useMemo(() => {
    void previewTick;
    return getAllStoredStreetPreviews();
  }, [previewTick]);

  const selectedSpawn: SpawnLocationSpec = useMemo(
    () => SPAWN_LOCATIONS.find((s) => s.id === selectedSpawnId) ?? SPAWN_LOCATIONS[0],
    [selectedSpawnId],
  );

  const selectedLevel: LevelChallengeSpec = useMemo(
    () => LEVEL_CHALLENGES.find((l) => l.id === selectedLevelId) ?? LEVEL_CHALLENGES[0],
    [selectedLevelId],
  );

  const updateScrollMetrics = useCallback(() => {
    const el = stripRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    if (scrollWidth <= clientWidth + 2) {
      setScrollMetrics({ leftPct: 0, widthPct: 100 });
      return;
    }
    const widthPct = Math.max(18, Math.min(92, (clientWidth / scrollWidth) * 100));
    const maxScroll = Math.max(1, scrollWidth - clientWidth);
    const leftPct = (scrollLeft / maxScroll) * (100 - widthPct);
    setScrollMetrics({ leftPct, widthPct });
  }, []);

  useEffect(() => {
    if (screen === 'mode') return;
    const el = stripRef.current;
    if (el) el.scrollLeft = 0;
    const raf = window.requestAnimationFrame(updateScrollMetrics);
    window.addEventListener('resize', updateScrollMetrics);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateScrollMetrics);
    };
  }, [screen, updateScrollMetrics]);

  const scrollStripFromPointer = useCallback((clientX: number) => {
    const track = trackRef.current;
    const strip = stripRef.current;
    if (!track || !strip) return;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    const maxScroll = Math.max(0, strip.scrollWidth - strip.clientWidth);
    if (maxScroll <= 0) return;
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    strip.scrollLeft = frac * maxScroll;
  }, []);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (draggingTrackRef.current) {
        scrollStripFromPointer(e.clientX);
      }
    };
    const onUp = () => {
      draggingTrackRef.current = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [scrollStripFromPointer]);

  const launchDestination = useCallback(
    async (dest: SpawnDestination) => {
      if (launching) return;
      setLaunching(true);
      engineRef.current?.unlockAudioOnGesture();
      try {
        await onLaunchSpawn(dest);
      } finally {
        setLaunching(false);
      }
    },
    [engineRef, launching, onLaunchSpawn],
  );

  const handleStartSelected = useCallback(() => {
    if (launching) return;
    if (screen === 'spawn') {
      void launchDestination(selectedSpawn.destination);
    } else if (screen === 'levels') {
      setCompletedLevelIds(markLevelCompleted(selectedLevel.id));
      void launchDestination(selectedLevel.destination);
    }
  }, [launchDestination, launching, screen, selectedLevel, selectedSpawn]);

  const handleBack = useCallback(() => {
    if (launching) return;
    if (onlineNoticeOpen) {
      setOnlineNoticeOpen(false);
      return;
    }
    if (screen === 'spawn' || screen === 'levels') {
      setScreen('mode');
      return;
    }
    onClose();
  }, [launching, onClose, onlineNoticeOpen, screen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleBack();
      } else if (e.key === 'Enter' && !onlineNoticeOpen && screen !== 'mode') {
        e.preventDefault();
        handleStartSelected();
      } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && screen === 'spawn') {
        e.preventDefault();
        const idx = SPAWN_LOCATIONS.findIndex((s) => s.id === selectedSpawnId);
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        const next = SPAWN_LOCATIONS[(idx + delta + SPAWN_LOCATIONS.length) % SPAWN_LOCATIONS.length];
        setSelectedSpawnId(next.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBack, handleStartSelected, onlineNoticeOpen, screen, selectedSpawnId]);

  const headerTitle =
    screen === 'mode'
      ? 'SELECT GAME MODE'
      : screen === 'levels'
        ? 'SELECT LEVEL'
        : 'SELECT SPAWN POINT';

  const scrollCardIntoView = (el: HTMLButtonElement | null) => {
    el?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex flex-col bg-[#060c14]/72 select-none"
      role="dialog"
      aria-modal="true"
      aria-label={headerTitle}
    >
      {/* Top-Left CPM Bar: Deep Steel-Blue Back Arrow + Crisp White Title */}
      <header className="flex h-10 sm:h-12 md:h-[52px] [@media(max-height:480px)]:h-9 shrink-0 items-center">
        <button
          type="button"
          onClick={handleBack}
          disabled={launching}
          aria-label="Go back"
          className="flex h-full w-12 sm:w-16 [@media(max-height:480px)]:w-11 shrink-0 items-center justify-center bg-[#0c628c] text-white shadow-md transition-colors hover:bg-[#0e74a5] active:brightness-90 disabled:opacity-60"
        >
          <ChevronLeft className="h-6 w-6 sm:h-7 sm:w-7 stroke-[2.8]" />
        </button>

        <div className="flex h-full min-w-[200px] sm:min-w-[290px] md:min-w-[350px] [@media(max-height:480px)]:min-w-[180px] items-center justify-center rounded-br-[4px] bg-white px-5 sm:px-8 text-[#0b1118] shadow-md">
          <h2 className="font-display text-sm sm:text-lg md:text-[21px] [@media(max-height:480px)]:text-sm font-bold tracking-tight uppercase whitespace-nowrap">
            {headerTitle}
          </h2>
        </div>
      </header>

      {/* Main Content */}
      {screen === 'mode' ? (
        <main className="flex min-h-0 flex-1 items-center justify-center px-3 sm:px-8 md:px-12 py-3 sm:py-6">
          <div className="grid w-full max-w-[960px] grid-cols-3 gap-2.5 sm:gap-5 md:gap-7">
            {/* 1. LEVELS */}
            <button
              type="button"
              onClick={() => setScreen('levels')}
              className="group relative flex h-[min(46dvh,290px)] sm:h-[min(70dvh,430px)] [@media(max-height:480px)]:h-[min(72dvh,275px)] flex-col overflow-hidden rounded-[4px] border-[3px] border-white bg-white shadow-[0_16px_38px_rgba(0,0,0,0.68)] transition-transform duration-150 hover:-translate-y-1 hover:border-[#0da3d6] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[#38bdf8]"
            >
              <div className="relative min-h-0 flex-1 w-full overflow-hidden bg-[#0c1622]">
                <PreviewPhoto
                  src={MODE_CARD_PREVIEWS.levels.previewImage}
                  alt="Levels mode preview inside the garage district"
                  fallbackLabel="LEVELS"
                />
                <div className="pointer-events-none absolute top-2 left-0 bg-[#0b5578]/90 px-1.5 sm:px-2.5 py-0.5 font-display text-[8px] sm:text-xs [@media(max-height:480px)]:text-[9px] font-bold tracking-wide text-white uppercase tabular-nums shadow">
                  COMPLETE {completedLevelIds.length}/{LEVEL_CHALLENGES.length}
                </div>
              </div>
              <div className="flex h-14 sm:h-14 md:h-16 [@media(max-height:480px)]:h-9 w-full shrink-0 flex-col sm:flex-row [@media(max-height:480px)]:flex-row items-center justify-center gap-0.5 sm:gap-2.5 bg-white px-1.5 sm:px-2 text-[#0b1118]">
                <LevelsConeIcon className="h-5 w-5 sm:h-7 sm:w-7 md:h-8 md:w-8 [@media(max-height:480px)]:h-5 [@media(max-height:480px)]:w-5 shrink-0" />
                <span className="text-center font-display text-[10px] leading-tight sm:text-base md:text-xl [@media(max-height:480px)]:text-xs font-bold tracking-tight uppercase sm:truncate">
                  LEVELS
                </span>
              </div>
            </button>

            {/* 2. SINGLE PLAYER (Middle primary card) */}
            <button
              type="button"
              onClick={() => setScreen('spawn')}
              className="group relative flex h-[min(46dvh,290px)] sm:h-[min(70dvh,430px)] [@media(max-height:480px)]:h-[min(72dvh,275px)] flex-col overflow-hidden rounded-[4px] border-[3px] border-white bg-white shadow-[0_16px_38px_rgba(0,0,0,0.68)] transition-transform duration-150 hover:-translate-y-1 hover:border-[#0da3d6] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[#38bdf8]"
            >
              <div className="relative min-h-0 flex-1 w-full overflow-hidden bg-[#0c1622]">
                <PreviewPhoto
                  src={MODE_CARD_PREVIEWS.single.previewImage}
                  alt="Single player preview showing Midtown skyscrapers"
                  fallbackLabel="SINGLE PLAYER"
                />
              </div>
              <div className="flex h-14 sm:h-14 md:h-16 [@media(max-height:480px)]:h-9 w-full shrink-0 flex-col sm:flex-row [@media(max-height:480px)]:flex-row items-center justify-center gap-0.5 sm:gap-2.5 bg-white px-1.5 sm:px-2 text-[#0b1118]">
                <SinglePlayerBadgeIcon className="h-5 w-5 sm:h-7 sm:w-7 md:h-8 md:w-8 [@media(max-height:480px)]:h-5 [@media(max-height:480px)]:w-5 shrink-0" />
                <span className="text-center font-display text-[10px] leading-tight sm:text-base md:text-xl [@media(max-height:480px)]:text-xs font-bold tracking-tight uppercase sm:truncate">
                  SINGLE PLAYER
                </span>
              </div>
            </button>

            {/* 3. ONLINE GAME */}
            <button
              type="button"
              onClick={() => setOnlineNoticeOpen(true)}
              className="group relative flex h-[min(46dvh,290px)] sm:h-[min(70dvh,430px)] [@media(max-height:480px)]:h-[min(72dvh,275px)] flex-col overflow-hidden rounded-[4px] border-[3px] border-white bg-white shadow-[0_16px_38px_rgba(0,0,0,0.68)] transition-transform duration-150 hover:-translate-y-1 hover:border-[#0da3d6] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[#38bdf8]"
            >
              <div className="relative min-h-0 flex-1 w-full overflow-hidden bg-[#0c1622]">
                <PreviewPhoto
                  src={MODE_CARD_PREVIEWS.online.previewImage}
                  alt="Online game preview showing Ocean Drive strip"
                  fallbackLabel="ONLINE GAME"
                />
                <div className="pointer-events-none absolute top-2 left-0 bg-[#0b5578]/90 px-1.5 sm:px-2.5 py-0.5 font-display text-[8px] sm:text-xs [@media(max-height:480px)]:text-[9px] font-bold tracking-wide text-white uppercase shadow">
                  COMING SOON
                </div>
              </div>
              <div className="flex h-14 sm:h-14 md:h-16 [@media(max-height:480px)]:h-9 w-full shrink-0 flex-col sm:flex-row [@media(max-height:480px)]:flex-row items-center justify-center gap-0.5 sm:gap-2.5 bg-white px-1.5 sm:px-2 text-[#0b1118]">
                <OnlineGlobeIcon className="h-5 w-5 sm:h-7 sm:w-7 md:h-8 md:w-8 [@media(max-height:480px)]:h-5 [@media(max-height:480px)]:w-5 shrink-0" />
                <span className="text-center font-display text-[10px] leading-tight sm:text-base md:text-xl [@media(max-height:480px)]:text-xs font-bold tracking-tight uppercase sm:truncate">
                  ONLINE GAME
                </span>
              </div>
            </button>
          </div>
        </main>
      ) : (
        <main className="flex min-h-0 flex-1 flex-col items-center justify-center px-3 sm:px-6 md:px-10 py-2 sm:py-4">
          {/* Top Synced Blue Horizontal Scrollbar Track (matching CPM) */}
          <div className="w-full max-w-[1220px] mb-2.5 sm:mb-4 [@media(max-height:480px)]:mb-2">
            <div
              ref={trackRef}
              role="scrollbar"
              aria-label="Scroll locations"
              aria-controls="spawn-card-strip"
              aria-valuenow={Math.round(scrollMetrics.leftPct)}
              aria-valuemin={0}
              aria-valuemax={100}
              tabIndex={0}
              onPointerDown={(e) => {
                draggingTrackRef.current = true;
                e.currentTarget.setPointerCapture?.(e.pointerId);
                scrollStripFromPointer(e.clientX);
              }}
              className="relative h-3 sm:h-3.5 [@media(max-height:480px)]:h-2.5 w-full cursor-pointer touch-none rounded-[2px] border border-white/55 bg-[#08111b]/78 overflow-hidden shadow-inner"
            >
              <div
                className="absolute top-0 bottom-0 bg-gradient-to-b from-[#1787b5] via-[#107099] to-[#0a5170] shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]"
                style={{
                  left: `${scrollMetrics.leftPct}%`,
                  width: `${scrollMetrics.widthPct}%`,
                }}
              />
            </div>
          </div>

          {/* Horizontal Row of Tall Portrait Spawn Point / Level Cards */}
          <div
            id="spawn-card-strip"
            ref={stripRef}
            onScroll={updateScrollMetrics}
            className="flex w-full max-w-[1220px] items-stretch gap-2 sm:gap-3 md:gap-3.5 overflow-x-auto no-scrollbar py-1"
          >
            {screen === 'spawn'
              ? SPAWN_LOCATIONS.map((loc) => {
                  const selected = loc.id === selectedSpawn.id;
                  const imgSrc = previews[loc.id] ?? loc.previewImage;
                  return (
                    <button
                      key={loc.id}
                      type="button"
                      disabled={launching}
                      aria-pressed={selected}
                      onClick={(e) => {
                        setSelectedSpawnId(loc.id);
                        scrollCardIntoView(e.currentTarget);
                      }}
                      onDoubleClick={() => void launchDestination(loc.destination)}
                      className={`group relative flex h-[min(56dvh,325px)] [@media(max-height:480px)]:h-[min(54dvh,205px)] w-[108px] sm:w-[128px] md:w-[144px] [@media(max-height:480px)]:w-[94px] shrink-0 flex-col overflow-hidden rounded-[4px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#38bdf8] disabled:opacity-70 ${
                        selected
                          ? 'border-[3px] border-[#0da3d6] bg-[#0da3d6] shadow-[0_0_22px_rgba(13,163,214,0.65),0_12px_26px_rgba(0,0,0,0.6)]'
                          : 'border-[2.5px] border-white bg-white shadow-[0_12px_26px_rgba(0,0,0,0.58)] hover:border-[#38bdf8]'
                      }`}
                    >
                      <div className="relative min-h-0 flex-1 w-full overflow-hidden bg-[#0c1622]">
                        <PreviewPhoto
                          src={imgSrc}
                          alt={`${loc.title} — ${loc.subtitle}`}
                          fallbackLabel={loc.shortTitle}
                        />
                      </div>
                      <div
                        className={`flex h-10 sm:h-12 [@media(max-height:480px)]:h-8 w-full shrink-0 items-center justify-center px-1.5 text-center transition-colors ${
                          selected ? 'bg-[#0da3d6] text-white' : 'bg-white text-[#0b1118]'
                        }`}
                      >
                        <span className="max-w-full truncate font-display text-xs sm:text-sm md:text-[15px] [@media(max-height:480px)]:text-[11px] font-bold tracking-tight uppercase">
                          {loc.shortTitle}
                        </span>
                      </div>
                    </button>
                  );
                })
              : LEVEL_CHALLENGES.map((lvl) => {
                  const selected = lvl.id === selectedLevel.id;
                  const done = completedLevelIds.includes(lvl.id);
                  const imgSrc = previews[lvl.spawnId] ?? lvl.previewImage;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      disabled={launching}
                      aria-pressed={selected}
                      onClick={(e) => {
                        setSelectedLevelId(lvl.id);
                        scrollCardIntoView(e.currentTarget);
                      }}
                      onDoubleClick={() => {
                        setCompletedLevelIds(markLevelCompleted(lvl.id));
                        void launchDestination(lvl.destination);
                      }}
                      className={`group relative flex h-[min(56dvh,325px)] [@media(max-height:480px)]:h-[min(54dvh,205px)] w-[114px] sm:w-[136px] md:w-[152px] [@media(max-height:480px)]:w-[100px] shrink-0 flex-col overflow-hidden rounded-[4px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#38bdf8] disabled:opacity-70 ${
                        selected
                          ? 'border-[3px] border-[#0da3d6] bg-[#0da3d6] shadow-[0_0_22px_rgba(13,163,214,0.65),0_12px_26px_rgba(0,0,0,0.6)]'
                          : 'border-[2.5px] border-white bg-white shadow-[0_12px_26px_rgba(0,0,0,0.58)] hover:border-[#38bdf8]'
                      }`}
                    >
                      <div className="relative min-h-0 flex-1 w-full overflow-hidden bg-[#0c1622]">
                        <PreviewPhoto
                          src={imgSrc}
                          alt={`Level ${lvl.index}: ${lvl.title}`}
                          fallbackLabel={`LV ${lvl.index}`}
                        />
                        <div className="pointer-events-none absolute top-1.5 left-0 bg-[#08131f]/88 px-2 py-0.5 font-display text-[10px] font-bold tracking-wider text-white tabular-nums uppercase">
                          {String(lvl.index).padStart(2, '0')}
                        </div>
                        {done && (
                          <div className="pointer-events-none absolute top-1.5 right-0 bg-[#0da3d6] px-1.5 py-0.5 font-display text-[9px] font-bold tracking-wider text-white uppercase">
                            DONE
                          </div>
                        )}
                      </div>
                      <div
                        className={`flex h-10 sm:h-12 [@media(max-height:480px)]:h-8 w-full shrink-0 items-center justify-center px-1.5 text-center transition-colors ${
                          selected ? 'bg-[#0da3d6] text-white' : 'bg-white text-[#0b1118]'
                        }`}
                      >
                        <span className="max-w-full truncate font-display text-[11px] sm:text-xs md:text-sm [@media(max-height:480px)]:text-[10px] font-bold tracking-tight uppercase">
                          {lvl.title}
                        </span>
                      </div>
                    </button>
                  );
                })}
          </div>

          {/* Quiet Active Location Line + Bottom Centered White START Button */}
          <div className="mt-2 sm:mt-4 [@media(max-height:480px)]:mt-1.5 flex flex-col items-center gap-1.5 sm:gap-2.5">
            <p className="[@media(max-height:420px)]:hidden max-w-[90vw] truncate text-center text-xs sm:text-sm font-medium text-white/85">
              {screen === 'spawn'
                ? `${selectedSpawn.title} · ${selectedSpawn.subtitle}`
                : `Level ${selectedLevel.index} · ${selectedLevel.objective}`}
            </p>

            <button
              type="button"
              disabled={launching}
              onClick={handleStartSelected}
              className="flex h-10 sm:h-12 [@media(max-height:480px)]:h-9 min-w-[162px] sm:min-w-[208px] items-center justify-center gap-2 rounded-[5px] border-2 border-[#0da3d6] bg-white px-8 font-display text-base sm:text-xl [@media(max-height:480px)]:text-base font-extrabold tracking-wider text-[#0b1118] uppercase shadow-[0_0_20px_rgba(13,163,214,0.45),0_8px_22px_rgba(0,0,0,0.55)] transition-transform duration-150 hover:scale-[1.03] hover:border-[#38bdf8] active:scale-[0.97] disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-white"
            >
              {launching ? (
                <>
                  <Loader2 className="h-4 w-4 sm:h-5 sm:w-5 animate-spin text-[#0da3d6]" />
                  <span>LOADING</span>
                </>
              ) : (
                <span>START</span>
              )}
            </button>
          </div>
        </main>
      )}

      {/* Honest Online Mode Notice Dialog */}
      {onlineNoticeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/82 p-4"
          onClick={() => setOnlineNoticeOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-md border border-white/25 bg-[#0c1622] p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Globe className="h-5 w-5 text-[#1296db]" />
                <h3 className="font-display text-base font-bold uppercase tracking-wide">
                  Online Game
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOnlineNoticeOpen(false)}
                aria-label="Close online notice"
                className="flex h-8 w-8 items-center justify-center rounded border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Online multiplayer is not connected yet. Choose Single Player to pick a city and drive right away.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOnlineNoticeOpen(false)}
                className="rounded border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => {
                  setOnlineNoticeOpen(false);
                  setScreen('spawn');
                }}
                className="rounded bg-[#0da3d6] px-4 py-2 font-display text-xs font-bold tracking-wide text-white uppercase hover:bg-[#0b8eb9]"
              >
                Single Player
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
