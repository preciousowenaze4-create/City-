import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Flame,
  KeyRound,
  Lightbulb,
  LogOut,
  MapPin,
  Maximize2,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  Wifi,
} from 'lucide-react';
import { isPortraitViewport, requestFullscreenAndLockLandscape } from '../lib/pwaEnvironment';
import {
  computeSteerFromArcPointer,
  createDefaultTvControllerInput,
  TV_CITY_SHORTCUTS,
  type TvControllerAction,
  type TvControllerInputPacket,
  type TvSteerStyle,
  type TvTelemetryPacket,
} from '../world/tvRemoteProtocol';
import type { TvRemoteState } from '../world/tvRemoteSession';
import type { GearMode } from '../world/vehicleCapabilities';

interface PhoneTvControllerProps {
  remoteState: TvRemoteState;
  telemetry: TvTelemetryPacket | null;
  onSendInput: (packet: TvControllerInputPacket) => void;
  onSendAction: (action: TvControllerAction) => void;
  onDisconnect: () => void;
}

const GEAR_OPTIONS: readonly GearMode[] = ['P', 'R', 'N', 'D', 'M'];

export const PhoneTvController: React.FC<PhoneTvControllerProps> = ({
  remoteState,
  telemetry,
  onSendInput,
  onSendAction,
  onDisconnect,
}) => {
  const [input, setInput] = useState<TvControllerInputPacket>(() =>
    createDefaultTvControllerInput(),
  );
  const inputRef = useRef<TvControllerInputPacket>(input);
  const seqRef = useRef(0);

  const [steerStyle, setSteerStyle] = useState<TvSteerStyle>('arc');
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [portraitWarn, setPortraitWarn] = useState<boolean>(() => isPortraitViewport());

  const arcTrackRef = useRef<HTMLDivElement | null>(null);
  const steerPtrRef = useRef<number | null>(null);
  const gasPtrRef = useRef<number | null>(null);
  const brakePtrRef = useRef<number | null>(null);
  const boostPtrRef = useRef<number | null>(null);
  const hornPtrRef = useRef<number | null>(null);

  useEffect(() => {
    const syncOrient = () => setPortraitWarn(isPortraitViewport());
    window.addEventListener('resize', syncOrient);
    window.addEventListener('orientationchange', syncOrient);
    return () => {
      window.removeEventListener('resize', syncOrient);
      window.removeEventListener('orientationchange', syncOrient);
    };
  }, []);

  const commitInput = useCallback(
    (patch: Partial<TvControllerInputPacket>) => {
      seqRef.current += 1;
      const next: TvControllerInputPacket = {
        ...inputRef.current,
        ...patch,
        seq: seqRef.current,
        ts: Date.now(),
      };
      inputRef.current = next;
      setInput(next);
      onSendInput(next);
    },
    [onSendInput],
  );

  // Heartbeat loop while gas/steer/brake/boost/horn are held so TV stays silky smooth
  useEffect(() => {
    const id = window.setInterval(() => {
      const cur = inputRef.current;
      if (
        cur.throttle > 0.01 ||
        Math.abs(cur.steer) > 0.01 ||
        cur.brake ||
        cur.boost ||
        cur.horn
      ) {
        seqRef.current += 1;
        onSendInput({ ...cur, seq: seqRef.current, ts: Date.now() });
      }
    }, 33);
    return () => window.clearInterval(id);
  }, [onSendInput]);

  // Keep screen awake / request landscape fullscreen on first controller interaction
  const triggerLandscapeLock = useCallback(() => {
    void requestFullscreenAndLockLandscape();
  }, []);

  const computeVerticalPressure = (clientY: number, el: HTMLElement): number => {
    const rect = el.getBoundingClientRect();
    if (rect.height <= 4) return 1;
    const frac = 1 - (clientY - rect.top) / rect.height;
    return Math.max(0.25, Math.min(1, frac));
  };

  // Arc steering thumb visual geometry (x/y offset inside arc track)
  const steerClamped = Math.max(-1, Math.min(1, input.steer));
  const arcAngleRad = steerClamped * 0.92; // -0.92 rad (top/left) .. +0.92 rad (bottom/right)
  const puckOffsetX = Math.cos(arcAngleRad) * 52;
  const puckOffsetY = Math.sin(arcAngleRad) * 78;

  const signalBars = !remoteState.peerConnected
    ? 1
    : remoteState.p2pActive
      ? 5
      : remoteState.latencyMs !== null && remoteState.latencyMs > 120
        ? 3
        : 4;

  const speedDisplay = telemetry ? Math.round(telemetry.speedKmh) : 0;
  const activeGearLabel = telemetry?.gearLabel || input.gear;

  return (
    <div
      data-testid="phone-tv-controller"
      onPointerDown={triggerLandscapeLock}
      className="fixed inset-0 z-40 flex flex-col justify-between overflow-hidden bg-gradient-to-b from-[#0b1322] via-[#080e18] to-[#05080f] text-white select-none touch-none"
    >
      {/* Portrait gentle nudge banner (never blocks controls if browser ignores orientation lock) */}
      {portraitWarn && (
        <div className="flex items-center justify-between gap-2 border-b border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-[11px] font-bold text-amber-200">
          <span>Turn your phone sideways (landscape) for wider steering &amp; pedals</span>
          <button
            type="button"
            onClick={triggerLandscapeLock}
            className="flex shrink-0 items-center gap-1 rounded-md border border-amber-300/60 bg-amber-500/25 px-2 py-0.5 text-[10px] font-black uppercase text-white"
          >
            <Maximize2 className="h-3 w-3" />
            <span>Fullscreen</span>
          </button>
        </div>
      )}

      {/* TOP BAR: TV CONNECTED · PLAYER 1 | GEAR | LATENCY | QUICK ACTIONS */}
      <header className="flex items-center justify-between gap-2 border-b border-sky-400/20 bg-[#0d172a]/90 px-3 sm:px-5 py-2 shadow-lg">
        {/* Left: Status + Latency */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-400/40 bg-sky-500/15 text-sky-300">
            <Wifi className="h-4.5 w-4.5" />
          </div>
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate font-display text-xs sm:text-sm font-black tracking-wider text-sky-200 uppercase">
                TV CONNECTED · PLAYER 1
              </span>
              <div className="flex items-end gap-0.5 h-3.5 shrink-0">
                {[1, 2, 3, 4, 5].map((b) => (
                  <span
                    key={b}
                    className={`w-1 rounded-xs ${b <= signalBars ? 'bg-emerald-400' : 'bg-white/20'}`}
                    style={{ height: `${b * 2.5 + 2}px` }}
                  />
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2.5 text-[11px] font-bold text-slate-300 tabular-nums">
              <span>
                GEAR: <strong className="text-white">{activeGearLabel}</strong>
              </span>
              <span>·</span>
              <span>
                SPEED: <strong className="text-sky-300">{speedDisplay} KM/H</strong>
              </span>
              <span>·</span>
              <span>
                LATENCY:{' '}
                <strong className="text-emerald-300">
                  {remoteState.latencyMs !== null ? `${remoteState.latencyMs}ms` : remoteState.p2pActive ? 'P2P' : 'LIVE'}
                </strong>
              </span>
            </div>
          </div>
        </div>

        {/* Right: Quick Vehicle / Camera / City / Disconnect Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            aria-label="Toggle engine ignition"
            onClick={() => onSendAction({ type: 'toggle_ignition', ts: Date.now() })}
            className={`flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-extrabold uppercase transition-colors active:scale-95 ${
              telemetry?.engineState === 'running'
                ? 'border-emerald-400 bg-emerald-600/30 text-emerald-200'
                : telemetry?.engineState === 'cranking'
                  ? 'border-amber-400 bg-amber-600/30 text-amber-200'
                  : 'border-amber-400/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">
              {telemetry?.engineState === 'running' ? 'Engine On' : 'Start Eng'}
            </span>
          </button>

          <button
            type="button"
            aria-label="Cycle TV camera view"
            onClick={() => {
              const nextCam = (input.driveCameraIdx + 1) % 3;
              commitInput({ driveCameraIdx: nextCam });
            }}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-white/20 bg-white/8 px-2.5 text-[11px] font-extrabold uppercase text-slate-200 transition-colors hover:bg-white/15 active:scale-95"
          >
            <Camera className="h-3.5 w-3.5 text-sky-300" />
            <span className="hidden sm:inline">Cam {input.driveCameraIdx + 1}</span>
          </button>

          <button
            type="button"
            aria-label="Change city on TV"
            onClick={() => setCityPickerOpen((prev) => !prev)}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-white/20 bg-white/8 px-2.5 text-[11px] font-extrabold uppercase text-slate-200 transition-colors hover:bg-white/15 active:scale-95"
          >
            <MapPin className="h-3.5 w-3.5 text-amber-300" />
            <span className="hidden md:inline">City</span>
          </button>

          {telemetry?.isFlipped && (
            <button
              type="button"
              aria-label="Unflip car"
              onClick={() => onSendAction({ type: 'unflip_vehicle', ts: Date.now() })}
              className="flex h-9 items-center gap-1 rounded-xl border border-amber-400 bg-amber-500/25 px-2.5 text-[11px] font-black uppercase text-amber-200 active:scale-95"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Flip</span>
            </button>
          )}

          <button
            type="button"
            aria-label="Disconnect TV controller"
            onClick={onDisconnect}
            className="flex h-9 items-center gap-1 rounded-xl border border-red-400/50 bg-red-500/20 px-2.5 text-[11px] font-extrabold uppercase text-red-200 transition-colors hover:bg-red-500/30 active:scale-95"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Exit</span>
          </button>
        </div>
      </header>

      {/* Optional Quick City Switch Drawer */}
      {cityPickerOpen && (
        <div className="flex flex-wrap items-center justify-center gap-2 border-b border-white/10 bg-[#0d1729] px-3 py-2">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Jump TV To:
          </span>
          {TV_CITY_SHORTCUTS.map((city) => (
            <button
              key={city.id}
              type="button"
              onClick={() => {
                setCityPickerOpen(false);
                onSendAction({ type: 'launch_city', cityId: city.id, ts: Date.now() });
              }}
              className="rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 py-1 text-xs font-bold text-white hover:bg-sky-500/30 active:scale-95"
            >
              {city.label}
            </button>
          ))}
        </div>
      )}

      {/* MAIN DUAL-THUMB GAMEPAD STAGE (matches reference images 1 & 2) */}
      <main className="relative flex flex-1 items-center justify-between gap-2 px-3 sm:px-6 py-2 overflow-hidden">
        {/* LEFT SIDE: STEER ARC (or ARROWS) + LIGHTS & SIGNALS */}
        <section
          aria-label="Steering and car lights"
          className="relative flex h-full max-h-[340px] flex-1 max-w-[440px] items-center gap-3"
        >
          {/* Steer Area: Glowing Semicircle STEER ARC OR Large L/R Arrows */}
          <div className="relative flex h-full flex-1 items-center justify-center">
            {/* Switch ARC / ARROWS mode toggle */}
            <button
              type="button"
              aria-label={steerStyle === 'arc' ? 'Switch to steer arrows' : 'Switch to steer arc'}
              onClick={() => {
                commitInput({ steer: 0 });
                setSteerStyle((s) => (s === 'arc' ? 'arrows' : 'arc'));
              }}
              className="absolute top-1 left-0 z-20 flex items-center gap-1 rounded-lg border border-sky-400/45 bg-slate-900/90 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-sky-200 hover:bg-slate-800 active:scale-95"
            >
              <SlidersHorizontal className="h-3 w-3" />
              <span>{steerStyle === 'arc' ? 'Arc' : 'Arrows'}</span>
            </button>

            {steerStyle === 'arc' ? (
              <div
                ref={arcTrackRef}
                role="slider"
                aria-label="Steer Arc"
                aria-valuemin={-100}
                aria-valuemax={100}
                aria-valuenow={Math.round(steerClamped * 100)}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // Ignore
                  }
                  steerPtrRef.current = e.pointerId;
                  const rect = e.currentTarget.getBoundingClientRect();
                  commitInput({
                    steer: computeSteerFromArcPointer(e.clientX, e.clientY, rect),
                  });
                }}
                onPointerMove={(e) => {
                  if (steerPtrRef.current !== e.pointerId) return;
                  e.stopPropagation();
                  const rect = e.currentTarget.getBoundingClientRect();
                  commitInput({
                    steer: computeSteerFromArcPointer(e.clientX, e.clientY, rect),
                  });
                }}
                onPointerUp={(e) => {
                  if (steerPtrRef.current !== e.pointerId) return;
                  e.stopPropagation();
                  steerPtrRef.current = null;
                  commitInput({ steer: 0 });
                }}
                onPointerCancel={(e) => {
                  if (steerPtrRef.current !== e.pointerId) return;
                  steerPtrRef.current = null;
                  commitInput({ steer: 0 });
                }}
                onLostPointerCapture={(e) => {
                  if (steerPtrRef.current !== e.pointerId) return;
                  steerPtrRef.current = null;
                  commitInput({ steer: 0 });
                }}
                className="relative flex h-[220px] w-[220px] sm:h-[268px] sm:w-[268px] items-center justify-center rounded-full border-2 border-sky-400/35 bg-gradient-to-r from-[#0e1726] via-[#132238] to-[#0a1322] shadow-[0_0_32px_rgba(56,189,248,0.22)] touch-none cursor-grab active:cursor-grabbing"
              >
                {/* Illuminated Arc SVG Ring */}
                <svg viewBox="0 0 220 220" className="pointer-events-none absolute inset-0 h-full w-full">
                  <path
                    d="M 105 22 A 92 92 0 0 1 105 198"
                    fill="none"
                    stroke="rgba(56,189,248,0.25)"
                    strokeWidth="22"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 105 28 A 86 86 0 0 1 105 192"
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                  />
                  {/* Outer color scale gauge (cyan -> amber -> red) */}
                  <path
                    d="M 122 26 A 96 96 0 0 1 174 110"
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth="5"
                    strokeDasharray="3 5"
                  />
                  <path
                    d="M 174 110 A 96 96 0 0 1 122 194"
                    fill="none"
                    stroke="#fb923c"
                    strokeWidth="5"
                    strokeDasharray="3 5"
                  />
                </svg>

                {/* Labels matching Reference Image 2 */}
                <span className="pointer-events-none absolute top-4 left-6 text-[10px] font-black tracking-wider text-sky-200 uppercase">
                  ◀ Steer Left
                </span>
                <span className="pointer-events-none absolute left-5 text-xs font-black tracking-widest text-white/90 uppercase">
                  STEER ARC
                </span>
                <span className="pointer-events-none absolute bottom-4 left-6 text-[10px] font-black tracking-wider text-sky-200 uppercase">
                  Steer Right ▶
                </span>

                {/* Glowing Cyan Thumb Puck */}
                <div
                  className="pointer-events-none flex h-16 w-16 sm:h-20 sm:w-20 items-center justify-center rounded-full border-2 border-sky-200 bg-gradient-to-br from-sky-300/75 via-cyan-500/55 to-blue-700/70 shadow-[0_0_24px_rgba(56,189,248,0.8)] transition-transform duration-75"
                  style={{
                    transform: `translate(${Math.round(puckOffsetX)}px, ${Math.round(puckOffsetY)}px)`,
                  }}
                >
                  <div className="h-7 w-7 rounded-full border border-white/60 bg-white/25" />
                </div>
              </div>
            ) : (
              /* BIG ARROW STEERING PADS (Alternative option) */
              <div className="flex w-full items-center justify-center gap-3 sm:gap-4 pt-4">
                <button
                  type="button"
                  aria-label="Steer Left"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // Ignore
                    }
                    steerPtrRef.current = e.pointerId;
                    commitInput({ steer: -1 });
                  }}
                  onPointerUp={() => {
                    steerPtrRef.current = null;
                    commitInput({ steer: 0 });
                  }}
                  onPointerCancel={() => {
                    steerPtrRef.current = null;
                    commitInput({ steer: 0 });
                  }}
                  onLostPointerCapture={() => {
                    steerPtrRef.current = null;
                    commitInput({ steer: 0 });
                  }}
                  className={`flex h-28 w-24 sm:h-34 sm:w-28 flex-col items-center justify-center rounded-2xl border-2 font-display font-black transition-all touch-none ${
                    input.steer < -0.2
                      ? 'scale-95 border-sky-300 bg-sky-500/35 text-white shadow-[0_0_22px_rgba(56,189,248,0.75)]'
                      : 'border-sky-400/45 bg-[#101a2e] text-sky-200'
                  }`}
                >
                  <span className="text-3xl leading-none">◀</span>
                  <span className="mt-1 text-[11px] uppercase tracking-wider">Left</span>
                </button>
                <button
                  type="button"
                  aria-label="Steer Right"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // Ignore
                    }
                    steerPtrRef.current = e.pointerId;
                    commitInput({ steer: 1 });
                  }}
                  onPointerUp={() => {
                    steerPtrRef.current = null;
                    commitInput({ steer: 0 });
                  }}
                  onPointerCancel={() => {
                    steerPtrRef.current = null;
                    commitInput({ steer: 0 });
                  }}
                  onLostPointerCapture={() => {
                    steerPtrRef.current = null;
                    commitInput({ steer: 0 });
                  }}
                  className={`flex h-28 w-24 sm:h-34 sm:w-28 flex-col items-center justify-center rounded-2xl border-2 font-display font-black transition-all touch-none ${
                    input.steer > 0.2
                      ? 'scale-95 border-sky-300 bg-sky-500/35 text-white shadow-[0_0_22px_rgba(56,189,248,0.75)]'
                      : 'border-sky-400/45 bg-[#101a2e] text-sky-200'
                  }`}
                >
                  <span className="text-3xl leading-none">▶</span>
                  <span className="mt-1 text-[11px] uppercase tracking-wider">Right</span>
                </button>
              </div>
            )}
          </div>

          {/* Lights & Turn Signals Stack beside Steering */}
          <div className="flex flex-col gap-1.5 shrink-0">
            <button
              type="button"
              aria-label="Low beam headlights"
              aria-pressed={input.lowBeam}
              onClick={() => commitInput({ lowBeam: !input.lowBeam })}
              className={`flex h-10 w-12 flex-col items-center justify-center rounded-xl border text-[9px] font-black uppercase transition-colors active:scale-95 ${
                input.lowBeam
                  ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                  : 'border-white/20 bg-white/8 text-slate-300'
              }`}
            >
              <Lightbulb className="h-3.5 w-3.5" />
              <span>LOW</span>
            </button>
            <button
              type="button"
              aria-label="High beam headlights"
              aria-pressed={input.highBeam}
              onClick={() => commitInput({ highBeam: !input.highBeam })}
              className={`flex h-10 w-12 flex-col items-center justify-center rounded-xl border text-[9px] font-black uppercase transition-colors active:scale-95 ${
                input.highBeam
                  ? 'border-sky-400 bg-sky-500/25 text-sky-200'
                  : 'border-white/20 bg-white/8 text-slate-300'
              }`}
            >
              <Lightbulb className="h-3.5 w-3.5" />
              <span>HIGH</span>
            </button>
            <div className="grid grid-cols-1 gap-1 pt-0.5">
              <button
                type="button"
                aria-label="Left turn signal"
                aria-pressed={input.leftSignal}
                onClick={() =>
                  commitInput({ leftSignal: !input.leftSignal, rightSignal: false })
                }
                className={`h-8 w-12 rounded-lg border text-[11px] font-black transition-colors active:scale-95 ${
                  input.leftSignal
                    ? 'border-amber-400 bg-amber-500/30 text-amber-200'
                    : 'border-white/20 bg-white/8 text-slate-300'
                }`}
              >
                ◀ SIG
              </button>
              <button
                type="button"
                aria-label="Hazard lights"
                aria-pressed={input.hazard}
                onClick={() => commitInput({ hazard: !input.hazard })}
                className={`h-8 w-12 rounded-lg border text-[10px] font-black transition-colors active:scale-95 ${
                  input.hazard
                    ? 'border-red-400 bg-red-500/30 text-red-200'
                    : 'border-white/20 bg-white/8 text-slate-300'
                }`}
              >
                HAZ
              </button>
              <button
                type="button"
                aria-label="Right turn signal"
                aria-pressed={input.rightSignal}
                onClick={() =>
                  commitInput({ rightSignal: !input.rightSignal, leftSignal: false })
                }
                className={`h-8 w-12 rounded-lg border text-[11px] font-black transition-colors active:scale-95 ${
                  input.rightSignal
                    ? 'border-amber-400 bg-amber-500/30 text-amber-200'
                    : 'border-white/20 bg-white/8 text-slate-300'
                }`}
              >
                SIG ▶
              </button>
            </div>
          </div>
        </section>

        {/* RIGHT SIDE: GEAR STRIP + NITRO / HORN + BIG BRAKE/DRIFT & ACCEL/GAS PADS */}
        <section
          aria-label="Gears, boost, brake, and accelerator pedals"
          className="flex h-full max-h-[340px] flex-1 max-w-[440px] flex-col justify-between gap-2"
        >
          {/* Top Row: Quick P / R / N / D / M Shifter + Handbrake */}
          <div className="flex items-center justify-end gap-1.5">
            <div className="flex items-center rounded-xl border border-white/20 bg-[#0d1628] p-1 gap-1">
              {GEAR_OPTIONS.map((g) => {
                const active = input.gear === g;
                return (
                  <button
                    key={g}
                    type="button"
                    aria-label={`Gear ${g}`}
                    aria-pressed={active}
                    onClick={() =>
                      commitInput({
                        gear: g,
                        sportMode: g === 'M' ? true : input.sportMode,
                        handbrake: g === 'P' ? true : false,
                      })
                    }
                    className={`flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg font-display text-sm font-black transition-colors active:scale-95 ${
                      active
                        ? g === 'R'
                          ? 'bg-red-600 text-white shadow-[0_0_12px_rgba(239,68,68,0.6)]'
                          : 'bg-sky-500 text-slate-950 shadow-[0_0_12px_rgba(56,189,248,0.6)]'
                        : 'bg-white/6 text-slate-300 hover:bg-white/14'
                    }`}
                  >
                    {g}
                  </button>
                );
              })}
            </div>

            {input.gear === 'M' && (
              <div className="flex items-center gap-1 rounded-xl border border-sky-400/40 bg-sky-500/15 p-1">
                <button
                  type="button"
                  aria-label="Shift down"
                  onClick={() =>
                    commitInput({ manualGear: Math.max(1, input.manualGear - 1) })
                  }
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 font-black text-white active:scale-95"
                >
                  -
                </button>
                <span className="w-5 text-center font-mono text-xs font-black text-sky-200">
                  {input.manualGear}
                </span>
                <button
                  type="button"
                  aria-label="Shift up"
                  onClick={() =>
                    commitInput({ manualGear: Math.min(8, input.manualGear + 1) })
                  }
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 font-black text-white active:scale-95"
                >
                  +
                </button>
              </div>
            )}

            <button
              type="button"
              aria-label="Handbrake"
              aria-pressed={input.handbrake}
              onClick={() => commitInput({ handbrake: !input.handbrake })}
              className={`h-10 rounded-xl border px-3 text-[11px] font-black uppercase tracking-wider transition-colors active:scale-95 ${
                input.handbrake
                  ? 'border-red-400 bg-red-500/35 text-red-100 shadow-[0_0_14px_rgba(248,113,113,0.55)]'
                  : 'border-white/20 bg-white/8 text-slate-200'
              }`}
            >
              P-BRAKE
            </button>
          </div>

          {/* Bottom Pedals Grid: Left stack (NITRO + HORN + BRAKE/DRIFT) | Right Tall Pad (ACCEL/GAS) */}
          <div className="grid flex-1 grid-cols-[1.15fr_0.95fr] gap-2.5 sm:gap-3">
            {/* Left Pedals Column: NITRO/BOOST + HORN row above large BRAKE/DRIFT pad */}
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-[minmax(0,1fr)_58px] sm:grid-cols-[minmax(0,1fr)_68px] gap-2">
                <button
                  type="button"
                  aria-label="Nitro boost"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // Ignore
                    }
                    boostPtrRef.current = e.pointerId;
                    commitInput({ boost: true });
                  }}
                  onPointerUp={() => {
                    boostPtrRef.current = null;
                    commitInput({ boost: false });
                  }}
                  onPointerCancel={() => {
                    boostPtrRef.current = null;
                    commitInput({ boost: false });
                  }}
                  onLostPointerCapture={() => {
                    boostPtrRef.current = null;
                    commitInput({ boost: false });
                  }}
                  className={`flex h-14 sm:h-16 min-w-0 items-center justify-center gap-1.5 rounded-2xl border-2 px-2 font-display text-[11px] sm:text-xs font-black uppercase leading-tight tracking-wider transition-all touch-none ${
                    input.boost
                      ? 'scale-95 border-sky-200 bg-[#0ea5e9]/65 text-white shadow-[0_0_24px_rgba(56,189,248,0.85)]'
                      : 'border-sky-400/70 bg-[#0c2340] text-sky-100'
                  }`}
                >
                  <Flame className="h-4 w-4 shrink-0 text-sky-300" />
                  <span className="flex flex-col items-center leading-tight">
                    <span>NITRO /</span>
                    <span>BOOST</span>
                  </span>
                </button>

                <button
                  type="button"
                  aria-label="Car horn"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // Ignore
                    }
                    hornPtrRef.current = e.pointerId;
                    commitInput({ horn: true });
                  }}
                  onPointerUp={() => {
                    hornPtrRef.current = null;
                    commitInput({ horn: false });
                  }}
                  onPointerCancel={() => {
                    hornPtrRef.current = null;
                    commitInput({ horn: false });
                  }}
                  onLostPointerCapture={() => {
                    hornPtrRef.current = null;
                    commitInput({ horn: false });
                  }}
                  className={`flex h-14 sm:h-16 items-center justify-center rounded-2xl border-2 font-display text-xs font-black uppercase transition-all touch-none ${
                    input.horn
                      ? 'scale-95 border-amber-300 bg-amber-500/35 text-amber-100 shadow-[0_0_18px_rgba(251,191,36,0.75)]'
                      : 'border-white/25 bg-[#121c2e] text-slate-200'
                  }`}
                >
                  <Volume2 className="h-5 w-5" />
                </button>
              </div>

              {/* Bold Red BRAKE / DRIFT Pad */}
              <button
                type="button"
                aria-label="Brake and drift pedal"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // Ignore
                  }
                  brakePtrRef.current = e.pointerId;
                  const pressure = computeVerticalPressure(e.clientY, e.currentTarget);
                  commitInput({ brake: true, brakePressure: pressure });
                }}
                onPointerMove={(e) => {
                  if (brakePtrRef.current !== e.pointerId) return;
                  const pressure = computeVerticalPressure(e.clientY, e.currentTarget);
                  commitInput({ brake: true, brakePressure: pressure });
                }}
                onPointerUp={() => {
                  brakePtrRef.current = null;
                  commitInput({ brake: false, brakePressure: 0 });
                }}
                onPointerCancel={() => {
                  brakePtrRef.current = null;
                  commitInput({ brake: false, brakePressure: 0 });
                }}
                onLostPointerCapture={() => {
                  brakePtrRef.current = null;
                  commitInput({ brake: false, brakePressure: 0 });
                }}
                className={`relative flex flex-1 flex-col items-center justify-center overflow-hidden rounded-2xl border-2 font-display transition-all touch-none ${
                  input.brake
                    ? 'scale-[0.97] border-red-300 bg-[#dc2626] text-white shadow-[0_0_28px_rgba(239,68,68,0.85)]'
                    : 'border-red-500/85 bg-[#450e14] text-red-50'
                }`}
              >
                <span className="text-lg sm:text-xl font-black tracking-wider uppercase leading-tight">
                  BRAKE /
                </span>
                <span className="text-lg sm:text-xl font-black tracking-wider uppercase leading-tight">
                  DRIFT
                </span>
              </button>
            </div>

            {/* Tall Emerald Green ACCEL / GAS Pad */}
            <button
              type="button"
              aria-label="Accelerator gas pedal"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
                gasPtrRef.current = e.pointerId;
                const lvl = computeVerticalPressure(e.clientY, e.currentTarget);
                commitInput({ throttle: lvl });
              }}
              onPointerMove={(e) => {
                if (gasPtrRef.current !== e.pointerId) return;
                const lvl = computeVerticalPressure(e.clientY, e.currentTarget);
                commitInput({ throttle: lvl });
              }}
              onPointerUp={() => {
                gasPtrRef.current = null;
                commitInput({ throttle: 0 });
              }}
              onPointerCancel={() => {
                gasPtrRef.current = null;
                commitInput({ throttle: 0 });
              }}
              onLostPointerCapture={() => {
                gasPtrRef.current = null;
                commitInput({ throttle: 0 });
              }}
              className={`relative flex h-full flex-col items-center justify-center overflow-hidden rounded-2xl border-2 font-display transition-all touch-none ${
                input.throttle > 0.05
                  ? 'scale-[0.98] border-emerald-200 bg-[#05523a] text-white shadow-[0_0_30px_rgba(16,185,129,0.85)]'
                  : 'border-emerald-400/80 bg-[#082e23] text-emerald-50'
              }`}
            >
              {input.throttle > 0.02 && (
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 bg-emerald-500/40"
                  style={{ height: `${Math.round(input.throttle * 100)}%` }}
                />
              )}
              <span className="relative z-10 text-lg sm:text-xl font-black tracking-wider uppercase leading-tight">
                ACCEL /
              </span>
              <span className="relative z-10 text-lg sm:text-xl font-black tracking-wider uppercase leading-tight">
                GAS
              </span>
            </button>
          </div>
        </section>
      </main>
    </div>
  );
};
