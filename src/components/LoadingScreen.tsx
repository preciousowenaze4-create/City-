import React, { useEffect, useRef, useState } from 'react';
import type { WorldStats } from '../world/OpenWorldEngine';

interface TireArtwork {
  brakeUrl: string;
  tireUrl: string;
}

let cachedTireArtwork: TireArtwork | null = null;

/**
 * Generates a high-detail 2D canvas realistic sports tire with carved directional
 * rubber tread grip, brushed multi-spoke alloy rim, and stationary drilled brake rotor.
 * Pre-rendered once and rotated purely on the GPU compositor thread for zero lag.
 */
function getTireArtwork(): TireArtwork {
  if (cachedTireArtwork) return cachedTireArtwork;

  const size = 256;
  const cx = size * 0.5;
  const cy = size * 0.5;

  // 1. Stationary Inner Layer: Wheel Barrel Shadow + Drilled Brake Disc + Red Caliper
  const brakeCanvas = document.createElement('canvas');
  brakeCanvas.width = size;
  brakeCanvas.height = size;
  const bctx = brakeCanvas.getContext('2d');
  if (bctx) {
    // Deep wheel-well shadow
    bctx.beginPath();
    bctx.arc(cx, cy, 80, 0, Math.PI * 2);
    bctx.fillStyle = '#07090d';
    bctx.fill();

    // Ventilated steel brake disc
    const rotorGrad = bctx.createRadialGradient(cx, cy, 24, cx, cy, 68);
    rotorGrad.addColorStop(0, '#1e242e');
    rotorGrad.addColorStop(0.35, '#475161');
    rotorGrad.addColorStop(0.65, '#687487');
    rotorGrad.addColorStop(0.88, '#394250');
    rotorGrad.addColorStop(1, '#1a2029');
    bctx.beginPath();
    bctx.arc(cx, cy, 68, 0, Math.PI * 2);
    bctx.fillStyle = rotorGrad;
    bctx.fill();

    // Machined rotor friction rings & cross-drilled cooling holes
    bctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    bctx.lineWidth = 1;
    [42, 50, 58].forEach((r) => {
      bctx.beginPath();
      bctx.arc(cx, cy, r, 0, Math.PI * 2);
      bctx.stroke();
    });

    bctx.fillStyle = '#0c1017';
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      [41, 49, 57].forEach((r, idx) => {
        const ang = a + idx * 0.09;
        bctx.beginPath();
        bctx.arc(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, 1.35, 0, Math.PI * 2);
        bctx.fill();
      });
    }

    // 6-Piston Red Performance Brake Caliper (stationary at 10 o'clock)
    bctx.save();
    bctx.translate(cx, cy);
    bctx.rotate(-Math.PI * 0.72);
    bctx.beginPath();
    bctx.arc(0, 0, 71, -0.42, 0.42, false);
    bctx.arc(0, 0, 44, 0.42, -0.42, true);
    bctx.closePath();
    const calGrad = bctx.createLinearGradient(44, -26, 71, 26);
    calGrad.addColorStop(0, '#ef4444');
    calGrad.addColorStop(0.5, '#b91c1c');
    calGrad.addColorStop(1, '#7f1d1d');
    bctx.fillStyle = calGrad;
    bctx.fill();
    bctx.strokeStyle = 'rgba(255,255,255,0.22)';
    bctx.lineWidth = 1;
    bctx.stroke();
    bctx.restore();
  }

  // 2. Spinning Layer: High-Grip Treaded Rubber Tire + Machined 10-Spoke Forged Rim
  const tireCanvas = document.createElement('canvas');
  tireCanvas.width = size;
  tireCanvas.height = size;
  const ctx = tireCanvas.getContext('2d');
  if (ctx) {
    const outerR = 122;
    const shoulderR = 103;
    const sidewallInnerR = 82;
    const lugCount = 36;

    // Outer vulcanized rubber carcass base (underneath tread grooves)
    ctx.beginPath();
    ctx.arc(cx, cy, outerR - 2.5, 0, Math.PI * 2);
    ctx.fillStyle = '#07080a';
    ctx.fill();

    // Punch transparent cutout inside the rim barrel so stationary brakes show through spokes
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(cx, cy, sidewallInnerR - 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Real Carved Outer Rubber Grip Lugs & Directional Shoulder Sipes (36 real tread blocks)
    for (let i = 0; i < lugCount; i++) {
      const a0 = (i / lugCount) * Math.PI * 2;
      const a1 = a0 + (Math.PI * 2) / lugCount - 0.042;
      const skew = 0.055;

      // Raised outer grip lug (extends out to full outerR so rotation visibly grips)
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a0) * (shoulderR + 1), cy + Math.sin(a0) * (shoulderR + 1));
      ctx.lineTo(cx + Math.cos(a0 + skew) * outerR, cy + Math.sin(a0 + skew) * outerR);
      ctx.lineTo(cx + Math.cos(a1 + skew) * outerR, cy + Math.sin(a1 + skew) * outerR);
      ctx.lineTo(cx + Math.cos(a1) * (shoulderR + 1), cy + Math.sin(a1) * (shoulderR + 1));
      ctx.closePath();

      const lugShade = 26 + Math.round(Math.sin(a0 + 0.8) * 7);
      ctx.fillStyle = `rgb(${lugShade}, ${lugShade + 2}, ${lugShade + 5})`;
      ctx.fill();

      // Grip edge highlight on leading face of each rubber block
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a0) * (shoulderR + 2), cy + Math.sin(a0) * (shoulderR + 2));
      ctx.lineTo(cx + Math.cos(a0 + skew) * outerR, cy + Math.sin(a0 + skew) * outerR);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Secondary inner sipe cut on each tread block
      const am = (a0 + a1) * 0.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(am) * (shoulderR + 4), cy + Math.sin(am) * (shoulderR + 4));
      ctx.lineTo(cx + Math.cos(am + skew * 0.7) * (outerR - 3), cy + Math.sin(am + skew * 0.7) * (outerR - 3));
      ctx.strokeStyle = '#050608';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Circumferential wet-weather water evacuation grooves
    [outerR - 7, outerR - 14].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = '#050608';
      ctx.lineWidth = 2.1;
      ctx.stroke();
    });

    // Molded Rubber Sidewall Contour & Subtle Grain
    const swGrad = ctx.createRadialGradient(cx - 18, cy - 18, sidewallInnerR, cx, cy, shoulderR + 2);
    swGrad.addColorStop(0, '#14171d');
    swGrad.addColorStop(0.45, '#262b34');
    swGrad.addColorStop(0.85, '#191c22');
    swGrad.addColorStop(1, '#0d0f13');

    ctx.beginPath();
    ctx.arc(cx, cy, shoulderR + 2, 0, Math.PI * 2);
    ctx.arc(cx, cy, sidewallInnerR, 0, Math.PI * 2, true);
    ctx.fillStyle = swGrad;
    ctx.fill();

    // Subtle vulcanized rubber texture specks on sidewall
    for (let g = 0; g < 180; g++) {
      const ang = g * 2.39996;
      const rad = sidewallInnerR + 3 + ((g * 7.13) % (shoulderR - sidewallInnerR - 4));
      ctx.fillStyle = g % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.28)';
      ctx.fillRect(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad, 1.4, 1.4);
    }

    // Sidewall rim-protector ridge
    ctx.beginPath();
    ctx.arc(cx, cy, shoulderR - 2, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, sidewallInnerR + 3, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Brushed Forged Outer Rim Lip
    const lipGrad = ctx.createLinearGradient(cx - 80, cy - 80, cx + 80, cy + 80);
    lipGrad.addColorStop(0, '#cbd5e1');
    lipGrad.addColorStop(0.35, '#475569');
    lipGrad.addColorStop(0.7, '#94a3b8');
    lipGrad.addColorStop(1, '#1e293b');
    ctx.beginPath();
    ctx.arc(cx, cy, sidewallInnerR, 0, Math.PI * 2);
    ctx.arc(cx, cy, sidewallInnerR - 5.5, 0, Math.PI * 2, true);
    ctx.fillStyle = lipGrad;
    ctx.fill();

    // 5 Split-Y Forged Motorsport Spokes (leaving open spaces for brakes behind)
    for (let s = 0; s < 5; s++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((s * Math.PI * 2) / 5);

      [-1, 1].forEach((side) => {
        ctx.beginPath();
        ctx.moveTo(side * 4, -18);
        ctx.lineTo(side * 16, -75);
        ctx.lineTo(side * 22, -75);
        ctx.lineTo(side * 10, -18);
        ctx.closePath();

        const spokeGrad = ctx.createLinearGradient(side * 4, -18, side * 22, -75);
        spokeGrad.addColorStop(0, '#64748b');
        spokeGrad.addColorStop(0.5, '#cbd5e1');
        spokeGrad.addColorStop(1, '#475569');
        ctx.fillStyle = spokeGrad;
        ctx.fill();

        // Dark machined spoke recess edge
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1;
        ctx.stroke();
      });

      ctx.restore();
    }

    // Center Forged Hub + 5 Chrome Lug Bolts
    const hubGrad = ctx.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, 22);
    hubGrad.addColorStop(0, '#334155');
    hubGrad.addColorStop(0.7, '#1e293b');
    hubGrad.addColorStop(1, '#0f172a');
    ctx.beginPath();
    ctx.arc(cx, cy, 21, 0, Math.PI * 2);
    ctx.fillStyle = hubGrad;
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    for (let b = 0; b < 5; b++) {
      const a = (b * Math.PI * 2) / 5;
      const bx = cx + Math.cos(a) * 14.5;
      const by = cy + Math.sin(a) * 14.5;
      ctx.beginPath();
      ctx.arc(bx, by, 2.3, 0, Math.PI * 2);
      ctx.fillStyle = '#e2e8f0';
      ctx.fill();
      ctx.strokeStyle = '#090d14';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    // Center Cap
    ctx.beginPath();
    ctx.arc(cx, cy, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = '#0b101b';
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  cachedTireArtwork = {
    brakeUrl: brakeCanvas.toDataURL('image/png'),
    tireUrl: tireCanvas.toDataURL('image/png'),
  };
  return cachedTireArtwork;
}

interface LoadingScreenProps {
  stats: WorldStats;
  mode?: 'boot' | 'spawn';
  spawnReady?: boolean;
  onEnter: () => void;
  onUserTap?: () => void;
  onOpenTvMode?: () => void;
}

const LOADING_BG_URL = '/assets/aistudio/IMG_6001_062a0fc4.jpeg';
if (typeof window !== 'undefined') {
  const preload = new Image();
  preload.src = LOADING_BG_URL;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  stats,
  mode = 'boot',
  spawnReady = false,
  onEnter,
  onUserTap,
  onOpenTvMode,
}) => {
  const artwork = useRef<TireArtwork | null>(null);
  if (!artwork.current) {
    artwork.current = getTireArtwork();
  }

  const [displayProgress, setDisplayProgress] = useState(1);
  const [fadingOut, setFadingOut] = useState(false);
  const [showTvEscape, setShowTvEscape] = useState(false);
  const enteredRef = useRef(false);
  const targetRef = useRef(1);
  const loadedRef = useRef(false);

  if (mode === 'boot') {
    const nextTarget = stats.loaded ? 100 : Math.max(1, stats.loadProgress);
    if (nextTarget > targetRef.current) {
      targetRef.current = nextTarget;
    }
    loadedRef.current = stats.loaded;
  } else {
    targetRef.current = spawnReady ? 100 : 88;
    loadedRef.current = spawnReady;
  }

  // Smooth ~12.5 Hz 1 -> 100 numeric counter synced via ref (avoids 60fps React re-render storm during GLB boot)
  useEffect(() => {
    let timerId = 0;
    let active = true;

    const step = () => {
      if (!active) return;
      let done = false;

      setDisplayProgress((prev) => {
        const target = targetRef.current;
        if (prev >= 100 && loadedRef.current) {
          done = true;
          return 100;
        }
        if (prev >= target) return prev;
        if (loadedRef.current && target >= 100) {
          done = true;
          return 100;
        }
        const factor = mode === 'spawn' ? 0.34 : 0.42;
        const jump = Math.max(2, Math.ceil((target - prev) * factor));
        const next = Math.min(target, prev + jump);
        if (next >= 100 && loadedRef.current) {
          done = true;
        }
        return next;
      });

      if (!done) {
        timerId = window.setTimeout(step, 80);
      }
    };

    timerId = window.setTimeout(step, 60);
    return () => {
      active = false;
      window.clearTimeout(timerId);
    };
  }, [mode]);

  // Smoothly fade out the normal first loading screen once 100% is reached
  const isReadyToReveal = mode === 'boot' ? stats.loaded : spawnReady;
  useEffect(() => {
    if (isReadyToReveal && displayProgress >= 100 && !enteredRef.current) {
      enteredRef.current = true;
      const t = window.setTimeout(() => {
        setFadingOut(true);
        onEnter();
      }, 60);
      return () => window.clearTimeout(t);
    }
  }, [isReadyToReveal, displayProgress, onEnter]);

  // Auto-enter watchdog: once engine finishes loading, guarantee transition into dashboard
  useEffect(() => {
    if (!isReadyToReveal || enteredRef.current) return;
    const watchdog = window.setTimeout(() => {
      if (!enteredRef.current) {
        setDisplayProgress(100);
        enteredRef.current = true;
        setFadingOut(true);
        onEnter();
      }
    }, 350);
    return () => window.clearTimeout(watchdog);
  }, [isReadyToReveal, onEnter]);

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
    if (isReadyToReveal && !enteredRef.current) {
      setDisplayProgress(100);
      enteredRef.current = true;
      setFadingOut(true);
      onEnter();
    }
  };

  const opacityClass = fadingOut
    ? 'opacity-0 pointer-events-none'
    : 'opacity-100 cursor-pointer';

  return (
    <div
      onPointerDown={handlePointerDown}
      className={`fixed inset-0 z-50 overflow-hidden bg-[#0b101b] select-none transition-opacity duration-300 ease-out ${opacityClass}`}
    >
      {/* 1. BMW Workshop Background Image */}
      <img
        src={LOADING_BG_URL}
        alt="Garage"
        decoding="sync"
        className="absolute inset-0 h-full w-full object-cover object-center"
      />

      {/* 3. Subtle Bottom Floor Fade covering only the lower floor edge below the car */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[36%]"
        style={{
          background:
            'linear-gradient(to top, rgba(4, 6, 10, 0.995) 0%, rgba(4, 6, 10, 0.98) 64%, rgba(4, 6, 10, 0.85) 80%, rgba(4, 6, 10, 0) 100%)',
        }}
      />

      {/* 4. Centered Real-Grip Spinning Tire + Sleek Progress Track */}
      <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex flex-col items-center justify-center pb-safe sm:bottom-6">
        <div className="relative h-16 w-16 sm:h-20 sm:w-20">
          {/* Floor contact shadow */}
          <div className="absolute -bottom-1.5 left-1/2 h-2.5 w-14 -translate-x-1/2 rounded-full bg-black/90" />

          {/* Stationary Brake Rotor & Red Caliper */}
          <img
            src={artwork.current.brakeUrl}
            alt=""
            className="absolute inset-0 h-full w-full"
          />

          {/* GPU-Accelerated Spinning Real-Grip Tire & Alloy Rim */}
          <img
            src={artwork.current.tireUrl}
            alt="Loading tire"
            className="relative h-full w-full"
            style={{
              willChange: 'transform',
              animation: 'spin-tire 0.72s linear infinite',
            }}
          />
        </div>

        {/* Sleek Physical Motorsport Progress Track */}
        <div className="mt-2.5 h-1.5 w-40 overflow-hidden rounded-full bg-white/15 sm:w-48">
          <div
            className="h-full rounded-full bg-gradient-to-r from-red-600 via-red-500 to-amber-300 transition-[width] duration-200 ease-out"
            style={{ width: `${displayProgress}%` }}
          />
        </div>

        {/* Clean 1 -> 100 Real-Time Counter */}
        <span className="mt-1.5 font-display text-xs sm:text-sm font-bold tabular-nums tracking-[0.2em] text-slate-100">
          {displayProgress}%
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
            className="pointer-events-auto mt-3 rounded-lg border border-sky-400/60 bg-sky-600/90 px-4 py-2 font-display text-xs font-bold uppercase tracking-wider text-white shadow-lg hover:bg-sky-500"
          >
            Open TV QR Code Mode
          </button>
        )}
      </div>
    </div>
  );
};

