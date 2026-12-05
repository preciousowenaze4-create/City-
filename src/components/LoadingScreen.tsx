import React, { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import type { WorldStats } from '../world/OpenWorldEngine';

interface LoadingScreenProps {
  stats: WorldStats;
  onEnter: () => void;
}

/**
 * Ultra-crisp high-performance sports car wheel with:
 * - Glowing cyan halo ring with motorsport tricolor accent
 * - Perforated stainless steel brake rotor and red Brembo brake caliper
 * - High-speed spinning 10-spoke forged alloy rim & treaded tire
 */
const SpinningWheel: React.FC<{ progress: number; isReady: boolean }> = ({
  isReady,
}) => {
  return (
    <div className="relative flex items-center justify-center shrink-0">
      {/* Outer Cyan Ambient Glow Halo */}
      <div
        className={`absolute inset-[-10px] rounded-full blur-md transition-all duration-500 ${
          isReady
            ? 'bg-sky-400/40 shadow-[0_0_35px_rgba(56,189,248,0.7)]'
            : 'bg-sky-500/25 shadow-[0_0_20px_rgba(14,165,233,0.5)]'
        }`}
      />

      {/* SVG Tire & Rim Assembly */}
      <svg
        viewBox="0 0 120 120"
        className="relative h-20 w-20 sm:h-24 sm:w-24 md:h-28 md:w-28 drop-shadow-[0_0_16px_rgba(14,165,233,0.7)]"
      >
        <defs>
          {/* Cyan Glowing Outer Halo Gradient */}
          <radialGradient id="haloGlow" cx="50%" cy="50%" r="50%">
            <stop offset="70%" stopColor="#0284c7" stopOpacity="0" />
            <stop offset="90%" stopColor="#38bdf8" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#7dd3fc" stopOpacity="1" />
          </radialGradient>

          {/* Rubber Tire Gradient */}
          <radialGradient id="rubberGrad" cx="45%" cy="45%" r="50%">
            <stop offset="65%" stopColor="#1e2229" />
            <stop offset="85%" stopColor="#111317" />
            <stop offset="100%" stopColor="#090a0d" />
          </radialGradient>

          {/* Forged Alloy Spoke Gradient */}
          <linearGradient id="spokeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#94a3b8" />
            <stop offset="35%" stopColor="#475569" />
            <stop offset="70%" stopColor="#1e293b" />
            <stop offset="100%" stopColor="#0f172a" />
          </linearGradient>

          {/* Drilled Brake Disc Gradient */}
          <radialGradient id="rotorGrad" cx="50%" cy="50%" r="50%">
            <stop offset="40%" stopColor="#1e293b" />
            <stop offset="75%" stopColor="#475569" />
            <stop offset="95%" stopColor="#334155" />
            <stop offset="100%" stopColor="#1e293b" />
          </radialGradient>

          {/* Red Brembo Caliper Gradient */}
          <linearGradient id="caliperGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ef4444" />
            <stop offset="50%" stopColor="#dc2626" />
            <stop offset="100%" stopColor="#991b1b" />
          </linearGradient>
        </defs>

        {/* 1. STATIONARY OUTER CYAN NEON RING (Matches User Attachment #2) */}
        <circle
          cx="60"
          cy="60"
          r="57"
          fill="none"
          stroke="#0284c7"
          strokeWidth="3.2"
          className="opacity-75"
        />
        <circle
          cx="60"
          cy="60"
          r="55.5"
          fill="none"
          stroke="#38bdf8"
          strokeWidth="1.6"
        />

        {/* BMW M Motorsport Tricolor Accent Notch at the 12 o'clock position on the ring */}
        <path
          d="M 52.5 3.2 L 56 3.2"
          stroke="#00A3E0"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M 57.5 3.2 L 61 3.2"
          stroke="#00205B"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M 62.5 3.2 L 66 3.2"
          stroke="#E21A1A"
          strokeWidth="3.2"
          strokeLinecap="round"
        />

        {/* 2. STATIONARY BRAKE ROTOR & CALIPER BEHIND THE RIM */}
        <g id="stationary-brakes">
          {/* Drilled Brake Rotor Disc */}
          <circle cx="60" cy="60" r="38" fill="url(#rotorGrad)" />
          {/* Brake Rotor Grooves & Drill Holes */}
          <circle
            cx="60"
            cy="60"
            r="34"
            fill="none"
            stroke="#1e293b"
            strokeWidth="0.7"
            strokeDasharray="2, 4"
          />
          <circle
            cx="60"
            cy="60"
            r="30"
            fill="none"
            stroke="#1e293b"
            strokeWidth="0.7"
            strokeDasharray="1.5, 3"
          />
          <circle
            cx="60"
            cy="60"
            r="26"
            fill="none"
            stroke="#1e293b"
            strokeWidth="0.7"
            strokeDasharray="2, 5"
          />

          {/* Red Brembo Sport Brake Caliper at Top-Left (10 o'clock position) */}
          <path
            d="M 33 34 C 36 28, 44 23, 52 21 L 53 29 C 48 31, 42 35, 40 40 Z"
            fill="url(#caliperGrad)"
            stroke="#b91c1c"
            strokeWidth="0.6"
          />
          {/* Caliper Bleed Screws & Logo Line */}
          <circle cx="39" cy="33" r="1.1" fill="#f8fafc" />
          <line
            x1="43"
            y1="28"
            x2="48"
            y2="26"
            stroke="#f8fafc"
            strokeWidth="0.8"
            strokeLinecap="round"
          />
        </g>

        {/* 3. DYNAMIC SPINNING TIRE & ALLOY WHEEL ASSEMBLY */}
        <g
          style={{
            transformOrigin: '60px 60px',
            animation: isReady
              ? 'spin-tire 0.38s linear infinite'
              : 'spin-tire 0.72s linear infinite',
          }}
        >
          <animateTransform
            attributeName="transform"
            type="rotate"
            from="0 60 60"
            to="360 60 60"
            dur={isReady ? '0.38s' : '0.72s'}
            repeatCount="indefinite"
          />
          {/* Outer Performance Rubber Tire (295/35 R21) */}
          <circle cx="60" cy="60" r="51" fill="url(#rubberGrad)" />

          {/* Radial Tire Tread Grooves */}
          {[...Array(24)].map((_, i) => (
            <line
              key={i}
              x1="60"
              y1="9.5"
              x2="60"
              y2="14.5"
              stroke="#07080a"
              strokeWidth="1.8"
              strokeLinecap="round"
              transform={`rotate(${i * 15} 60 60)`}
            />
          ))}

          {/* Tire Sidewall Inner Bead & Spec Ring */}
          <circle
            cx="60"
            cy="60"
            r="44.5"
            fill="none"
            stroke="#0b0d11"
            strokeWidth="1.4"
          />
          <circle
            cx="60"
            cy="60"
            r="43"
            fill="none"
            stroke="#334155"
            strokeWidth="0.6"
          />

          {/* Forged Deep-Dish Rim Lip (Metallic Gloss Edge) */}
          <circle
            cx="60"
            cy="60"
            r="41.5"
            fill="none"
            stroke="#94a3b8"
            strokeWidth="1.3"
          />
          <circle cx="60" cy="60" r="40" fill="#0f172a" fillOpacity="0.85" />

          {/* 10-Spoke (5 Dual Split Y-Spokes) Forged Alloy Wheel */}
          {[...Array(5)].map((_, i) => (
            <g key={i} transform={`rotate(${i * 72} 60 60)`}>
              {/* Left spoke of Y-pair */}
              <polygon
                points="58,60 55,38 52,22 55,22 60,39 60,60"
                fill="url(#spokeGrad)"
                stroke="#64748b"
                strokeWidth="0.3"
              />
              {/* Right spoke of Y-pair */}
              <polygon
                points="62,60 65,38 68,22 65,22 60,39 60,60"
                fill="url(#spokeGrad)"
                stroke="#64748b"
                strokeWidth="0.3"
              />
              {/* Polished Machined Face Bevel */}
              <line
                x1="53.5"
                y1="22.5"
                x2="59.5"
                y2="58"
                stroke="#cbd5e1"
                strokeWidth="0.6"
              />
              <line
                x1="66.5"
                y1="22.5"
                x2="60.5"
                y2="58"
                stroke="#cbd5e1"
                strokeWidth="0.6"
              />
            </g>
          ))}

          {/* Center Hub Outer Ring with Chrome Lug Bolts */}
          <circle cx="60" cy="60" r="14.5" fill="#1e293b" stroke="#475569" strokeWidth="0.9" />
          {[...Array(5)].map((_, i) => (
            <circle
              key={i}
              cx={60 + 9.5 * Math.cos((i * 72 * Math.PI) / 180)}
              cy={60 + 9.5 * Math.sin((i * 72 * Math.PI) / 180)}
              r="1.4"
              fill="#cbd5e1"
              stroke="#0f172a"
              strokeWidth="0.4"
            />
          ))}

          {/* Center Wheel Cap with City Online Monogram */}
          <circle cx="60" cy="60" r="6.2" fill="#0284c7" stroke="#38bdf8" strokeWidth="0.8" />
          <circle cx="60" cy="60" r="4.8" fill="#090d16" />
          <path
            d="M 58 58 L 62 58 M 58 62 L 62 62"
            stroke="#38bdf8"
            strokeWidth="0.8"
            strokeLinecap="round"
          />
        </g>
      </svg>
    </div>
  );
};

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  stats,
  onEnter,
}) => {
  const [progress, setProgress] = useState(14);
  const [hasEntered, setHasEntered] = useState(false);
  const [statusText, setStatusText] = useState('INITIALIZING ENGINE...');

  // Smooth realistic progress animation reaching 100% when world assets are loaded
  useEffect(() => {
    let target = 25;
    if (stats.loaded) target = Math.max(target, 65);
    if (stats.circuitLoaded) target = Math.max(target, 82);
    if (stats.skyscrapersLoaded) target = 100;
    else if (stats.loaded && stats.circuitLoaded) target = 94;

    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= target) {
          return prev;
        }
        // Smooth logarithmic interpolation
        const delta = Math.max(1, Math.ceil((target - prev) * 0.22));
        const next = Math.min(target, prev + delta);

        if (next < 35) {
          setStatusText('INITIALIZING SIMULATION & ROADWAY GRIDS...');
        } else if (next < 65) {
          setStatusText('STREAMING 4 CITIES, GARAGES & ATMOSPHERE...');
        } else if (next < 85) {
          setStatusText('ALIGNING SEATTLE CIRCUIT RACING DISTRICT...');
        } else if (next < 100) {
          setStatusText('MOUNTING SKYSCRAPER PLAZAS & 2,500+ CITIZENS...');
        } else {
          setStatusText('OPEN WORLD ENGINE READY');
        }

        return next;
      });
    }, 45);

    return () => clearInterval(interval);
  }, [stats.loaded, stats.circuitLoaded, stats.skyscrapersLoaded]);

  const isReady = progress >= 100;

  const handleEnterClick = () => {
    if (hasEntered) return;
    setHasEntered(true);
    onEnter();
  };

  return (
    <div
      onClick={isReady ? handleEnterClick : undefined}
      className={`fixed inset-0 z-50 flex flex-col justify-between overflow-hidden bg-black select-none transition-all duration-700 ease-out ${
        hasEntered
          ? 'opacity-0 scale-105 pointer-events-none'
          : 'opacity-100 scale-100'
      } ${isReady ? 'cursor-pointer' : 'cursor-wait'}`}
    >
      {/* 1. HIGH-RES WORKSHOP BMW BACKGROUND IMAGE */}
      <img
        src="/assets/aistudio/IMG_6001_062a0fc4.jpeg"
        alt="City Online Garage"
        className="absolute inset-0 h-full w-full object-cover object-center"
      />

      {/* Subtle Cinematic Vignette Overlays to blend UI seamlessly with the garage */}
      <div className="absolute inset-0 bg-radial from-transparent via-black/20 to-black/75 pointer-events-none" />

      {/* 2. TOP-LEFT BRAND HEADER (PERFECTLY MASKS AND REPLACES "BMX6 RACE") */}
      <div className="absolute top-0 left-0 z-20 flex flex-col pt-4 pl-4 sm:pt-6 sm:pl-6 md:pt-8 md:pl-8 pr-12 pb-8 bg-gradient-to-r from-black via-black/90 to-transparent pointer-events-none">
        <div className="inline-flex items-center gap-3.5 rounded-2xl bg-slate-950/85 p-2.5 sm:p-3 pr-6 backdrop-blur-md shadow-2xl border-l-4 border-sky-400">
          {/* Custom Aggressive Automotive Emblem (Replaces BMW Roundel) */}
          <div className="relative flex h-11 w-11 sm:h-13 sm:w-13 items-center justify-center rounded-xl bg-gradient-to-br from-slate-900 via-slate-950 to-black p-0.5 shadow-lg ring-1 ring-sky-400/40">
            <div className="flex h-full w-full items-center justify-center rounded-[10px] bg-slate-950/90">
              <span className="font-display text-sm sm:text-base font-black italic tracking-tighter text-sky-400 drop-shadow-[0_0_8px_rgba(56,189,248,0.8)]">
                CO
              </span>
            </div>
            {/* Motorsport Tricolor Accent Tab */}
            <div className="absolute -bottom-1 flex gap-0.5">
              <div className="h-1 w-2 rounded-sm bg-[#00A3E0]" />
              <div className="h-1 w-2 rounded-sm bg-[#00205B]" />
              <div className="h-1 w-2 rounded-sm bg-[#E21A1A]" />
            </div>
          </div>

          {/* App Title & Subtitle (Replaces BMX6 RACE) */}
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <h1 className="font-display text-xl sm:text-2xl md:text-3xl font-black italic tracking-wider text-white uppercase drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)]">
                CITY ONLINE
              </h1>
            </div>
            <span className="font-display text-[10px] sm:text-xs font-bold tracking-[0.28em] text-sky-400 uppercase drop-shadow-[0_0_8px_rgba(56,189,248,0.7)]">
              OPEN WORLD · MULTIPLAYER
            </span>
          </div>
        </div>
      </div>

      {/* 3. BOTTOM LOADING CLUSTER WITH THE SPINNING TIRE & PROGRESS BAR */}
      <div className="absolute bottom-0 left-0 right-0 z-20 w-full p-4 sm:p-6 md:p-8 pb-safe bg-gradient-to-t from-black via-black/95 to-transparent">
        {/* Dark Ambient Gradient Shield behind the bottom controls */}
        <div className="mx-auto max-w-4xl rounded-3xl bg-gradient-to-r from-slate-950/95 via-slate-900/90 to-slate-950/95 p-3.5 sm:p-5 backdrop-blur-md border border-white/10 shadow-[0_12px_45px_rgba(0,0,0,0.85)]">
          <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
            {/* THE SPINNING TIRE (User requested loading tire) */}
            <SpinningWheel progress={progress} isReady={isReady} />

            {/* PROGRESS BAR & STAGE INFO */}
            <div className="flex flex-1 flex-col gap-2 w-full">
              {/* Top Row: Stage Tag & Live Percentage */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-display text-base sm:text-lg font-black italic text-sky-400">
                    //
                  </span>
                  <span className="font-display text-xs sm:text-sm font-black tracking-widest text-slate-100 uppercase">
                    056 · ONLINE ENGINE
                  </span>
                </div>
                <span className="font-display text-sm sm:text-base font-black tabular-nums text-white drop-shadow-[0_0_10px_rgba(56,189,248,0.6)]">
                  {progress}%
                </span>
              </div>

              {/* Glowing Cyan Progress Bar Track */}
              <div className="relative h-2 sm:h-2.5 w-full overflow-hidden rounded-full bg-slate-900 ring-1 ring-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-500 via-cyan-400 to-sky-300 shadow-[0_0_15px_rgba(56,189,248,0.9)] transition-all duration-300 ease-out"
                  style={{ width: `${progress}%` }}
                />
              </div>

              {/* Bottom Row: Dynamic Status Message / Tap to Enter Action */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[11px] sm:text-xs font-semibold tracking-wide text-slate-300 truncate">
                  {statusText}
                </span>

                {isReady ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleEnterClick();
                    }}
                    className="flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1 text-xs font-bold text-slate-950 shadow-[0_0_20px_rgba(56,189,248,0.8)] transition-all hover:bg-sky-400 active:scale-95 animate-pulse shrink-0"
                  >
                    <Play className="h-3 w-3 fill-slate-950" />
                    <span>START ENGINE</span>
                  </button>
                ) : (
                  <span className="text-[11px] font-medium text-slate-400 shrink-0">
                    4 Cities · Circuit · Skyscrapers
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Floating Tap to Enter Hint when ready */}
        {isReady && (
          <div className="mt-2 text-center text-xs font-semibold tracking-widest text-sky-300/85 animate-pulse uppercase">
            TAP ANYWHERE TO ENTER WORLD
          </div>
        )}
      </div>
    </div>
  );
};
