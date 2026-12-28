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

/** Minimum time on the black LOADING... screen while garage engine audio starts making sound. */
const MIN_BLACK_AUDIO_PREP_MS = 1000;
/** Subtle wallpaper rotation cadence (every minute while on screen). */
const WALLPAPER_ROTATE_MS = 60_000;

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
  const enteredRef = useRef(false);
  const audioPrepStartedRef = useRef(false);
  const prepStartedAtRef = useRef<number>(0);

  const isReadyToReveal = mode === 'boot' ? stats.loaded : spawnReady;

  // Preload next wallpaper cleanly in the background so transitions never flash blank
  useEffect(() => {
    if (typeof window === 'undefined' || LOADING_WALLPAPERS.length < 2) return;
    const nextIdx = (wallpaperIdx + 1) % LOADING_WALLPAPERS.length;
    const img = new Image();
    img.src = LOADING_WALLPAPERS[nextIdx].url;
  }, [wallpaperIdx]);

  // Rotate through our 6 city wallpapers every minute if still on the loading screen
  useEffect(() => {
    if (phase !== 'wallpaper' || LOADING_WALLPAPERS.length < 2) return;
    const id = window.setInterval(() => {
      setWallpaperIdx((prev) => (prev + 1) % LOADING_WALLPAPERS.length);
    }, WALLPAPER_ROTATE_MS);
    return () => window.clearInterval(id);
  }, [phase]);

  // Stage 1 -> Stage 2: switch to solid #121212 LOADING... screen when world is loaded
  useEffect(() => {
    if (!isReadyToReveal || audioPrepStartedRef.current) return;
    audioPrepStartedRef.current = true;
    prepStartedAtRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
    setPhase('black_audio_prep');
    onPrepareGarageAudio?.();
  }, [isReadyToReveal, onPrepareGarageAudio]);

  // Gate garage entry on real garage audio actually running and making noise
  useEffect(() => {
    if (phase !== 'black_audio_prep') return;

    const unlockFromGesture = () => {
      onUserTap?.();
      onPrepareGarageAudio?.();
    };
    window.addEventListener('pointerdown', unlockFromGesture, { passive: true });
    window.addEventListener('touchstart', unlockFromGesture, { passive: true });
    window.addEventListener('keydown', unlockFromGesture, { passive: true });

    const checkId = window.setInterval(() => {
      if (enteredRef.current) return;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const elapsed = now - prepStartedAtRef.current;
      const audioReady = onCheckGarageAudioReady ? onCheckGarageAudioReady() : true;

      if (!audioReady && elapsed >= 650) {
        setAwaitingSoundTap(true);
      } else if (audioReady) {
        setAwaitingSoundTap(false);
      }

      if (audioReady && elapsed >= MIN_BLACK_AUDIO_PREP_MS) {
        enteredRef.current = true;
        setFadingOut(true);
        onEnter();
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
    if (phase === 'black_audio_prep' && isReadyToReveal && !enteredRef.current) {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const elapsed = now - prepStartedAtRef.current;
      const audioReady = onCheckGarageAudioReady ? onCheckGarageAudioReady() : true;
      if (audioReady && elapsed >= 550) {
        enteredRef.current = true;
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
        role="status"
        aria-live="polite"
        aria-label="Loading garage"
        data-testid="loading-screen-black-prep"
        onPointerDown={handlePointerDown}
        className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#121212] select-none transition-opacity duration-300 ease-out ${opacityClass}`}
      >
        <span className="font-display text-[14px] sm:text-[16px] font-semibold uppercase tracking-[0.15em] text-white">
          LOADING...
        </span>
        {awaitingSoundTap && (
          <span className="mt-2.5 font-display text-[10px] font-medium uppercase tracking-[0.22em] text-white/60">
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
      {LOADING_WALLPAPERS.map((wp, idx) => {
        const active = idx === wallpaperIdx;
        return (
          <img
            key={wp.id}
            src={wp.url}
            alt={wp.city}
            referrerPolicy="no-referrer"
            decoding="sync"
            draggable={false}
            className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700 ease-in-out ${
              active ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          />
        );
      })}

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
