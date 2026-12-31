import React, { useEffect, useRef, useState } from 'react';
import {
  LOADING_WALLPAPERS,
  pickInitialWallpaperIndex,
} from '../lib/loadingWallpapers';
import type { WorldStats } from '../world/OpenWorldEngine';

interface LoadingScreenProps {
  stats: WorldStats;
  mode?: 'boot' | 'spawn';
  spawnReady?: boolean;
  onEnter: () => void;
  onUserTap?: () => void;
  onPrepareGarageAudio?: () => void;
  onCheckGarageAudioReady?: () => boolean;
  onOpenTvMode?: () => void;
}

/** Minimum time Stage 1 city wallpaper + CITY ONLINE stays visible before entering Stage 2. */
const MIN_WALLPAPER_SHOW_MS = 1150;
/** Minimum time on the black LOADING... screen while garage engine audio starts making sound. */
const MIN_BLACK_AUDIO_PREP_MS = 700;
/** Maximum time to wait on the black screen before entering automatically (prevents infinite lockups). */
const MAX_BLACK_AUDIO_PREP_MS = 2400;
/** Subtle wallpaper rotation cadence (every minute while on screen). */
const WALLPAPER_ROTATE_MS = 60_000;

interface InstantSplashWindow extends Window {
  __INSTANT_SPLASH_AT?: number;
  __hideInstantSplash?: () => void;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  stats,
  mode = 'boot',
  spawnReady = false,
  onEnter,
  onUserTap,
  onPrepareGarageAudio,
  onCheckGarageAudioReady,
  onOpenTvMode,
}) => {
  const [wallpaperIdx, setWallpaperIdx] = useState<number>(() => pickInitialWallpaperIndex());
  const [phase, setPhase] = useState<'wallpaper' | 'black_audio_prep'>('wallpaper');
  const [awaitingSoundTap, setAwaitingSoundTap] = useState(false);
  const [fadingOut, setFadingOut] = useState(false);
  const [showTvEscape, setShowTvEscape] = useState(false);
  const [activeImgLoaded, setActiveImgLoaded] = useState(false);
  const enteredRef = useRef(false);
  const audioPrepStartedRef = useRef(false);
  const prepStartedAtRef = useRef<number>(0);
  const stageOneStartedAtRef = useRef<number>(
    typeof window !== 'undefined' &&
      typeof (window as InstantSplashWindow).__INSTANT_SPLASH_AT === 'number'
      ? (window as InstantSplashWindow).__INSTANT_SPLASH_AT!
      : typeof performance !== 'undefined'
        ? performance.now()
        : Date.now(),
  );

  const isReadyToReveal = mode === 'boot' ? stats.loaded : spawnReady;
  const activeWallpaper = LOADING_WALLPAPERS[wallpaperIdx] ?? LOADING_WALLPAPERS[0];

  // Cleanly remove pre-React #instant-splash once React LoadingScreen has painted its image (or after a short failsafe)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (activeImgLoaded) {
      (window as InstantSplashWindow).__hideInstantSplash?.();
      return;
    }
    const failsafe = window.setTimeout(() => {
      (window as InstantSplashWindow).__hideInstantSplash?.();
    }, 220);
    return () => window.clearTimeout(failsafe);
  }, [activeImgLoaded]);

  // Preload next wallpaper only after active wallpaper finishes decoding (avoids competing at boot)
  useEffect(() => {
    if (typeof window === 'undefined' || LOADING_WALLPAPERS.length < 2) return;
    const delay = activeImgLoaded ? 350 : 1200;
    const timer = window.setTimeout(() => {
      const nextIdx = (wallpaperIdx + 1) % LOADING_WALLPAPERS.length;
      const img = new Image();
      img.src = LOADING_WALLPAPERS[nextIdx].url;
    }, delay);
    return () => window.clearTimeout(timer);
  }, [wallpaperIdx, activeImgLoaded]);

  // Rotate through our 6 city wallpapers every minute if still on the loading screen
  useEffect(() => {
    if (phase !== 'wallpaper' || LOADING_WALLPAPERS.length < 2) return;
    const id = window.setInterval(() => {
      setWallpaperIdx((prev) => (prev + 1) % LOADING_WALLPAPERS.length);
    }, WALLPAPER_ROTATE_MS);
    return () => window.clearInterval(id);
  }, [phase]);

  // Stage 1 -> Stage 2: switch to solid #121212 LOADING... screen after minimum wallpaper visibility hold
  useEffect(() => {
    if (!isReadyToReveal || audioPrepStartedRef.current) return;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const elapsed = Math.max(0, now - stageOneStartedAtRef.current);
    const waitMs = Math.max(0, MIN_WALLPAPER_SHOW_MS - elapsed);

    const startStage2 = () => {
      if (audioPrepStartedRef.current) return;
      audioPrepStartedRef.current = true;
      prepStartedAtRef.current =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
      (window as InstantSplashWindow).__hideInstantSplash?.();
      setPhase('black_audio_prep');
      onPrepareGarageAudio?.();
    };

    if (waitMs <= 16) {
      startStage2();
      return;
    }

    const timer = window.setTimeout(startStage2, waitMs);
    return () => window.clearTimeout(timer);
  }, [isReadyToReveal, onPrepareGarageAudio]);

  // Unlock audio cleanly and enter the Garage as soon as ready (with a firm failsafe timeout so it never hangs)
  useEffect(() => {
    if (phase !== 'black_audio_prep') return;

    const enterNow = () => {
      if (enteredRef.current) return;
      enteredRef.current = true;
      setAwaitingSoundTap(false);
      setFadingOut(true);
      onEnter();
    };

    const unlockFromGesture = () => {
      onUserTap?.();
      onPrepareGarageAudio?.();
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now - prepStartedAtRef.current >= 120) {
        enterNow();
      }
    };
    window.addEventListener('pointerdown', unlockFromGesture, { passive: true });
    window.addEventListener('touchstart', unlockFromGesture, { passive: true });
    window.addEventListener('keydown', unlockFromGesture, { passive: true });

    const checkId = window.setInterval(() => {
      if (enteredRef.current) return;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const elapsed = now - prepStartedAtRef.current;
      const audioReady = onCheckGarageAudioReady ? onCheckGarageAudioReady() : true;

      if (!audioReady && elapsed >= 350) {
        setAwaitingSoundTap(true);
      } else if (audioReady) {
        setAwaitingSoundTap(false);
      }

      if ((audioReady && elapsed >= MIN_BLACK_AUDIO_PREP_MS) || elapsed >= MAX_BLACK_AUDIO_PREP_MS) {
        enterNow();
      }
    }, 80);

    return () => {
      window.clearInterval(checkId);
      window.removeEventListener('pointerdown', unlockFromGesture);
      window.removeEventListener('touchstart', unlockFromGesture);
      window.removeEventListener('keydown', unlockFromGesture);
    };
  }, [phase, onEnter, onUserTap, onPrepareGarageAudio, onCheckGarageAudioReady]);

  // If a slow TV browser stalls during loading, surface a one-click escape to zero-3D TV QR pairing mode
  useEffect(() => {
    if (!onOpenTvMode || isReadyToReveal || mode !== 'boot') return;
    const timer = window.setTimeout(() => {
      if (!enteredRef.current) {
        setShowTvEscape(true);
      }
    }, 5500);
    return () => window.clearTimeout(timer);
  }, [onOpenTvMode, isReadyToReveal, mode]);

  const handlePointerDown = () => {
    onUserTap?.();
    onPrepareGarageAudio?.();
    if (phase === 'wallpaper' && isReadyToReveal && !audioPrepStartedRef.current) {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now - stageOneStartedAtRef.current >= 420) {
        audioPrepStartedRef.current = true;
        prepStartedAtRef.current = now;
        (window as InstantSplashWindow).__hideInstantSplash?.();
        setPhase('black_audio_prep');
      }
      return;
    }
    if (phase === 'black_audio_prep' && !enteredRef.current) {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now - prepStartedAtRef.current >= 120) {
        enteredRef.current = true;
        setAwaitingSoundTap(false);
        setFadingOut(true);
        onEnter();
      }
    }
  };

  const opacityClass = fadingOut
    ? 'opacity-0 pointer-events-none'
    : 'opacity-100 cursor-pointer';

  // Stage 2: Compact white "LOADING..." centered on #121212 while garage sound starts playing
  if (phase === 'black_audio_prep') {
    return (
      <div
        role="button"
        tabIndex={0}
        aria-live="polite"
        aria-label="Enter garage and enable sound"
        data-testid="loading-screen-black-prep"
        onPointerDown={handlePointerDown}
        onClick={handlePointerDown}
        className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#121212] select-none transition-opacity duration-300 ease-out ${opacityClass}`}
      >
        <span className="font-display text-[14px] sm:text-[16px] font-semibold uppercase tracking-[0.15em] text-white">
          LOADING...
        </span>
        {awaitingSoundTap && (
          <span className="mt-2.5 font-display text-[10px] font-medium uppercase tracking-[0.22em] text-white/75">
            TAP TO ENABLE ENGINE SOUND
          </span>
        )}
      </div>
    );
  }

  // Stage 1: Full-bleed landscape city wallpaper with compact bottom-center LOADING + CITY ONLINE
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading City Online"
      data-testid="loading-screen-wallpaper"
      onPointerDown={handlePointerDown}
      className={`fixed inset-0 z-50 overflow-hidden bg-[#121212] select-none transition-opacity duration-300 ease-out ${opacityClass}`}
    >
      {activeWallpaper && (
        <img
          key={activeWallpaper.id}
          src={activeWallpaper.url}
          alt={activeWallpaper.city}
          loading="eager"
          decoding="sync"
          draggable={false}
          onLoad={() => setActiveImgLoaded(true)}
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
      )}

      {/* Subtle bottom text legibility scrim without darkening the city artwork */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-20 sm:h-24"
        style={{
          background:
            'linear-gradient(to top, rgba(0, 0, 0, 0.34) 0%, rgba(0, 0, 0, 0) 100%)',
        }}
      />

      {/* Compact bottom-center loading title + own app icon & name */}
      <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex flex-col items-center justify-center pb-safe sm:bottom-6">
        <span
          className="font-display text-[17px] sm:text-[20px] font-bold uppercase tracking-[0.38em] text-white pl-[0.38em] leading-none"
          style={{ textShadow: '0 2px 10px rgba(0,0,0,0.85)' }}
        >
          LOADING
        </span>
        <div className="mt-1 flex items-center justify-center gap-1.5">
          <img
            src="/pwa-192x192.png"
            alt=""
            draggable={false}
            className="h-3.5 w-3.5 rounded-[3px] object-cover shadow"
          />
          <span
            className="font-display text-[8.5px] sm:text-[9.5px] font-semibold uppercase tracking-[0.32em] text-white/95 pl-[0.32em]"
            style={{ textShadow: '0 1px 8px rgba(0,0,0,0.9)' }}
          >
            CITY ONLINE
          </span>
        </div>

        {showTvEscape && onOpenTvMode && (
          <button
            type="button"
            data-testid="loading-open-tv-mode"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onOpenTvMode();
            }}
            className="pointer-events-auto mt-3 rounded-lg border border-sky-400/60 bg-sky-600/90 px-4 py-2 font-display text-xs font-bold uppercase tracking-wider text-white shadow-lg hover:bg-sky-500"
          >
            Open TV QR Code Mode
          </button>
        )}
      </div>
    </div>
  );
};
