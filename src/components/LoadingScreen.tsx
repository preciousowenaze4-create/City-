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
  onOpenTvMode?: () => void;
}

/** How long the solid black "LOADING..." transition holds while the garage engine sound wakes up. */
const BLACK_AUDIO_PREP_MS = 1250;
/** Smooth cross-fade rotation across the 6 real-city wallpapers while loading. */
const WALLPAPER_ROTATE_MS = 4500;

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  stats,
  mode = 'boot',
  spawnReady = false,
  onEnter,
  onUserTap,
  onPrepareGarageAudio,
  onOpenTvMode,
}) => {
  const [wallpaperIdx, setWallpaperIdx] = useState<number>(() => pickInitialWallpaperIndex());
  const [phase, setPhase] = useState<'wallpaper' | 'black_audio_prep'>('wallpaper');
  const [fadingOut, setFadingOut] = useState(false);
  const [showTvEscape, setShowTvEscape] = useState(false);
  const enteredRef = useRef(false);
  const audioPrepStartedRef = useRef(false);

  const isReadyToReveal = mode === 'boot' ? stats.loaded : spawnReady;

  // Preload next wallpaper cleanly in the background so cross-fades never flash blank
  useEffect(() => {
    if (typeof window === 'undefined' || LOADING_WALLPAPERS.length < 2) return;
    const nextIdx = (wallpaperIdx + 1) % LOADING_WALLPAPERS.length;
    const img = new Image();
    img.src = LOADING_WALLPAPERS[nextIdx].url;
  }, [wallpaperIdx]);

  // Rotate through the 6 real-city wallpapers smoothly while booting
  useEffect(() => {
    if (phase !== 'wallpaper' || LOADING_WALLPAPERS.length < 2) return;
    const id = window.setInterval(() => {
      setWallpaperIdx((prev) => (prev + 1) % LOADING_WALLPAPERS.length);
    }, WALLPAPER_ROTATE_MS);
    return () => window.clearInterval(id);
  }, [phase]);

  // Stage 1 -> Stage 2: once city/world finishes loading, show the solid dark "LOADING..." screen
  // while starting/preparing the real car engine sound in the garage, then reveal smoothly.
  useEffect(() => {
    if (!isReadyToReveal || audioPrepStartedRef.current) return;
    audioPrepStartedRef.current = true;
    setPhase('black_audio_prep');
    onPrepareGarageAudio?.();

    const finishTimer = window.setTimeout(() => {
      if (!enteredRef.current) {
        enteredRef.current = true;
        setFadingOut(true);
        onEnter();
      }
    }, BLACK_AUDIO_PREP_MS);

    return () => window.clearTimeout(finishTimer);
  }, [isReadyToReveal, onPrepareGarageAudio, onEnter]);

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
      enteredRef.current = true;
      setFadingOut(true);
      onEnter();
    }
  };

  const opacityClass = fadingOut
    ? 'opacity-0 pointer-events-none'
    : 'opacity-100 cursor-pointer';

  // Stage 2: Solid dark #121212 transition screen with centered white "LOADING..." while garage car sounds ready
  if (phase === 'black_audio_prep') {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label="Loading garage"
        data-testid="loading-screen-black-prep"
        onPointerDown={handlePointerDown}
        className={`fixed inset-0 z-50 flex items-center justify-center bg-[#121212] select-none transition-opacity duration-300 ease-out ${opacityClass}`}
      >
        <span className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-[0.14em] text-white">
          LOADING...
        </span>
      </div>
    );
  }

  // Stage 1: Rotating 6-city full-bleed wallpaper with clean bottom-center CPM typography (zero numbers/wheels/BMW logo)
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Car Parking Multiplayer"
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

      {/* Subtle bottom vignette purely so the white LOADING typography stays crisp on sunlit roads */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[34%]"
        style={{
          background:
            'linear-gradient(to top, rgba(0, 0, 0, 0.62) 0%, rgba(0, 0, 0, 0.28) 52%, rgba(0, 0, 0, 0) 100%)',
        }}
      />

      {/* Minimal bottom-center title matching CPM loading screens (no progress numbers or bars) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-6 z-10 flex flex-col items-center justify-center pb-safe sm:bottom-9">
        <span
          className="font-display text-3xl sm:text-4xl md:text-[42px] font-bold uppercase tracking-[0.34em] text-white pl-[0.34em]"
          style={{ textShadow: '0 2px 14px rgba(0,0,0,0.85)' }}
        >
          LOADING
        </span>
        <span
          className="mt-1 font-display text-[10px] sm:text-xs font-semibold uppercase tracking-[0.38em] text-white/95 pl-[0.38em]"
          style={{ textShadow: '0 1px 10px rgba(0,0,0,0.9)' }}
        >
          CAR PARKING MULTIPLAYER
        </span>

        {showTvEscape && onOpenTvMode && (
          <button
            type="button"
            data-testid="loading-open-tv-mode"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onOpenTvMode();
            }}
            className="pointer-events-auto mt-4 rounded-lg border border-sky-400/60 bg-sky-600/90 px-4 py-2 font-display text-xs font-bold uppercase tracking-wider text-white shadow-lg hover:bg-sky-500"
          >
            Open TV QR Code Mode
          </button>
        )}
      </div>
    </div>
  );
};
