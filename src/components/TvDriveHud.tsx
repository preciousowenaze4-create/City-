import React, { useEffect, useState } from 'react';
import { Gamepad2, LogOut, Volume2, VolumeX } from 'lucide-react';
import type { OpenWorldEngine, WorldStats } from '../world/OpenWorldEngine';
import type { TvRemoteState } from '../world/tvRemoteSession';

interface TvDriveHudProps {
  engineRef?: React.RefObject<OpenWorldEngine | null>;
  stats: WorldStats;
  remoteState: TvRemoteState;
  boostReserve: number;
  driverName?: string;
  playerId?: string;
  audioUnlocked: boolean;
  audioMuted: boolean;
  onUnlockAudio: () => void;
  onToggleMute: () => void;
  onDisconnectTv: () => void;
}

function polarToCartesian(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
): string {
  const [x0, y0] = polarToCartesian(cx, cy, r, startDeg);
  const [x1, y1] = polarToCartesian(cx, cy, r, endDeg);
  const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

export const TvDriveHud: React.FC<TvDriveHudProps> = ({
  engineRef,
  stats,
  remoteState,
  boostReserve,
  driverName,
  playerId,
  audioUnlocked,
  audioMuted,
  onUnlockAudio,
  onToggleMute,
  onDisconnectTv,
}) => {
  const [liveGauge, setLiveGauge] = useState({
    speedKmh: stats.speedKmh,
    rpm: stats.rpm,
    redlineRpm: 7600,
    gearLabel: stats.gearLabel,
  });

  useEffect(() => {
    setLiveGauge((prev) => ({
      ...prev,
      speedKmh: stats.speedKmh,
      rpm: stats.rpm,
      gearLabel: stats.gearLabel,
    }));
  }, [stats.speedKmh, stats.rpm, stats.gearLabel]);

  useEffect(() => {
    if (!engineRef) return;
    const id = window.setInterval(() => {
      const tel = engineRef.current?.getDriveTelemetry();
      if (!tel) return;
      setLiveGauge((prev) => {
        if (
          Math.abs(prev.speedKmh - tel.speedKmh) < 0.4 &&
          Math.abs(prev.rpm - tel.rpm) < 25 &&
          prev.gearLabel === tel.gearLabel &&
          prev.redlineRpm === tel.redlineRpm
        ) {
          return prev;
        }
        return {
          speedKmh: tel.speedKmh,
          rpm: tel.rpm,
          redlineRpm: tel.redlineRpm,
          gearLabel: tel.gearLabel,
        };
      });
    }, 45);
    return () => window.clearInterval(id);
  }, [engineRef]);

  const speedDisplay = Math.max(0, Math.round(liveGauge.speedKmh));
  const maxRpm = Math.max(8000, Math.ceil(liveGauge.redlineRpm / 1000) * 1000 + 2000);
  const clampedRpm = Math.max(0, Math.min(maxRpm, liveGauge.rpm));
  const rpmFraction = clampedRpm / maxRpm;

  const startDeg = -135;
  const endDeg = 135;
  const redlineFrac = Math.min(0.9, Math.max(0.6, liveGauge.redlineRpm / maxRpm));
  const redlineStartDeg = startDeg + redlineFrac * (endDeg - startDeg);
  const activeEndDeg = startDeg + rpmFraction * (endDeg - startDeg);

  const cx = 112;
  const cy = 112;
  const rMain = 84;
  const [needleTipX, needleTipY] = polarToCartesian(cx, cy, 72, activeEndDeg);
  const [needleBaseX, needleBaseY] = polarToCartesian(cx, cy, 18, activeEndDeg + 180);

  const signalBars =
    !remoteState.peerConnected
      ? 0
      : remoteState.p2pActive
        ? 4
        : remoteState.latencyMs !== null && remoteState.latencyMs > 120
          ? 2
          : 3;

  const boostPct = Math.max(0, Math.min(1, boostReserve));
  const boostArcEnd = -140 + boostPct * 88;

  return (
    <div
      data-testid="tv-drive-hud"
      className="pointer-events-none fixed inset-0 z-20 select-none overflow-hidden font-sans"
    >
      {/* Top-Left: PLAYER 1 · PHONE CONNECTED Badge (matches reference image 3) */}
      <div className="pointer-events-auto fixed top-5 left-6 flex items-center gap-3 rounded-xl border border-white/20 bg-[#080d16]/85 px-4 py-2.5 shadow-[0_8px_28px_rgba(0,0,0,0.6)]">
        <div className="flex h-9 w-11 items-center justify-center rounded-lg border border-emerald-400/50 bg-emerald-500/20 text-emerald-400">
          <Gamepad2 className="h-5 w-5" />
        </div>

        <div className="flex flex-col leading-tight">
          <div className="flex items-center gap-2">
            <span className="font-display text-sm font-black tracking-wider text-white uppercase">
              {driverName ? `${driverName} · P1` : 'PLAYER 1'}
            </span>
            {playerId && (
              <span className="rounded bg-sky-500/20 border border-sky-400/35 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-200">
                ID {playerId}
              </span>
            )}
            <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-300">
              {remoteState.p2pActive ? 'WI-FI P2P' : 'RELAY'}
              {remoteState.latencyMs !== null ? ` · ${remoteState.latencyMs}ms` : ''}
            </span>
          </div>
          <span className="text-[11px] font-extrabold tracking-widest text-emerald-300 uppercase">
            {remoteState.peerConnected ? 'PHONE CONNECTED' : 'RECONNECTING PHONE...'}
          </span>
        </div>

        {/* Live Signal Bars */}
        <div className="ml-1 flex items-end gap-0.5 h-5" aria-label={`Signal bars ${signalBars} of 4`}>
          {[1, 2, 3, 4].map((bar) => (
            <span
              key={bar}
              className={`w-1.5 rounded-sm ${
                bar <= signalBars ? 'bg-emerald-400' : 'bg-white/20'
              }`}
              style={{ height: `${bar * 4 + 2}px` }}
            />
          ))}
        </div>
      </div>

      {/* Top-Right: Vehicle / District chip + TV Audio & Exit Controls */}
      <div className="pointer-events-auto fixed top-5 right-6 flex items-center gap-2">
        <div className="hidden sm:flex items-center gap-2 rounded-xl border border-white/20 bg-[#080d16]/94 px-3.5 py-2 text-xs font-bold text-slate-200 shadow-xl">
          <span className="text-white font-extrabold">{stats.vehicleLabel}</span>
          <span className="h-3 w-px bg-white/20" />
          <span className="text-sky-300 uppercase tracking-wide">{stats.currentArea}</span>
        </div>

        {!audioUnlocked && (
          <button
            type="button"
            onClick={onUnlockAudio}
            className="flex items-center gap-1.5 rounded-xl border border-amber-400 bg-[#1a1306]/95 px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-amber-300 shadow-xl transition-colors hover:bg-[#2a1f09]"
          >
            <Volume2 className="h-4 w-4 shrink-0" />
            <span>Enable TV Sound</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={audioMuted ? 'Unmute TV sound' : 'Mute TV sound'}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/20 bg-[#080d16]/94 text-white shadow-xl transition-colors hover:bg-slate-800 active:scale-95"
        >
          {audioMuted ? <VolumeX className="h-4 w-4 text-red-400" /> : <Volume2 className="h-4 w-4 text-sky-300" />}
        </button>

        <button
          type="button"
          onClick={onDisconnectTv}
          aria-label="Disconnect phone controller"
          className="flex items-center gap-1.5 rounded-xl border border-white/20 bg-[#080d16]/94 px-3 py-2 text-xs font-bold uppercase tracking-wider text-slate-100 shadow-xl transition-colors hover:border-red-400/60 hover:text-red-300 active:scale-95"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span className="hidden md:inline">Exit TV</span>
        </button>
      </div>

      {/* Bottom-Right: Sharp Circular Speedometer + RPM Redline Ring + Gear + Nitro Gauge (Reference Image 3) */}
      <div className="pointer-events-none fixed bottom-5 right-6 flex items-end gap-2">
        {/* NITRO curved side gauge */}
        <div className="mb-3 flex flex-col items-center">
          <svg viewBox="0 0 88 96" className="h-22 w-20 drop-shadow-[0_4px_14px_rgba(0,0,0,0.85)]">
            <path
              d={describeArc(64, 52, 42, -140, -52)}
              fill="none"
              stroke="rgba(15,23,42,0.85)"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <path
              d={describeArc(64, 52, 42, -140, -52)}
              fill="none"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="8"
              strokeLinecap="round"
            />
            {boostPct > 0.02 && (
              <path
                d={describeArc(64, 52, 42, -140, boostArcEnd)}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="8"
                strokeLinecap="round"
              />
            )}
            <circle cx="52" cy="52" r="16" fill="#09111e" stroke="#38bdf8" strokeWidth="2.2" />
            <path
              d="M52 43 L48 53 H53 L50 61 L58 50 H53 Z"
              fill="#7dd3fc"
            />
            <text
              x="52"
              y="84"
              textAnchor="middle"
              fill="#e0f2fe"
              stroke="#060a12"
              strokeWidth="3.5"
              paintOrder="stroke"
              fontSize="10.5"
              fontWeight="900"
              letterSpacing="1.2"
            >
              NITRO
            </text>
          </svg>
        </div>

        {/* Main Circular Speedometer + Tachometer Cluster */}
        <div className="relative h-[184px] w-[184px] sm:h-[214px] sm:w-[214px]">
          <svg
            viewBox="0 0 224 224"
            className="h-full w-full drop-shadow-[0_10px_28px_rgba(0,0,0,0.85)]"
          >
            {/* Dark dial backdrop */}
            <circle
              cx={cx}
              cy={cy}
              r={102}
              fill="rgba(7,12,22,0.84)"
              stroke="rgba(255,255,255,0.18)"
              strokeWidth="2"
            />

            {/* Base Track Arc */}
            <path
              d={describeArc(cx, cy, rMain, startDeg, endDeg)}
              fill="none"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="12"
              strokeLinecap="round"
            />

            {/* Redline Zone Accent */}
            <path
              d={describeArc(cx, cy, rMain + 8, redlineStartDeg, endDeg)}
              fill="none"
              stroke="rgba(239,68,68,0.85)"
              strokeWidth="4"
              strokeLinecap="round"
            />

            {/* Active Glowing RPM Fill */}
            {rpmFraction > 0.01 && (
              <path
                d={describeArc(
                  cx,
                  cy,
                  rMain,
                  startDeg,
                  Math.min(redlineStartDeg, activeEndDeg),
                )}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="11"
                strokeLinecap="round"
              />
            )}
            {activeEndDeg > redlineStartDeg && (
              <path
                d={describeArc(cx, cy, rMain, redlineStartDeg, activeEndDeg)}
                fill="none"
                stroke="#ef4444"
                strokeWidth="11"
                strokeLinecap="round"
              />
            )}

            {/* Tick Marks + Numerals 0..10 */}
            {Array.from({ length: 11 }).map((_, idx) => {
              const deg = startDeg + (idx / 10) * (endDeg - startDeg);
              const isRed = idx >= 8;
              const [tx0, ty0] = polarToCartesian(cx, cy, rMain - 7, deg);
              const [tx1, ty1] = polarToCartesian(cx, cy, rMain + 3, deg);
              const [lx, ly] = polarToCartesian(cx, cy, rMain - 21, deg);
              return (
                <g key={idx}>
                  <line
                    x1={tx0}
                    y1={ty0}
                    x2={tx1}
                    y2={ty1}
                    stroke={isRed ? '#fca5a5' : '#e2e8f0'}
                    strokeWidth="2.2"
                  />
                  <text
                    x={lx}
                    y={ly + 3}
                    textAnchor="middle"
                    fill={isRed ? '#f87171' : '#e2e8f0'}
                    fontSize="11"
                    fontWeight="800"
                  >
                    {idx}
                  </text>
                </g>
              );
            })}

            {/* Live Needle */}
            <line
              x1={needleBaseX}
              y1={needleBaseY}
              x2={needleTipX}
              y2={needleTipY}
              stroke="#fb7185"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          </svg>

          {/* Center Digital Speed + Gear Readout */}
          <div className="absolute inset-0 flex flex-col items-center justify-center pt-3">
            <span
              data-testid="tv-speed-readout"
              className="font-display text-4xl sm:text-5xl font-black leading-none text-white tabular-nums [text-shadow:0_2px_10px_rgba(0,0,0,0.9)]"
            >
              {speedDisplay}
            </span>
            <span className="mt-0.5 text-[10px] font-extrabold tracking-[0.22em] text-sky-300 uppercase">
              KM/H
            </span>
            <div className="mt-2 flex items-center gap-1.5 rounded-md bg-black/55 px-2.5 py-0.5 border border-white/15">
              <span className="text-[10px] font-bold tracking-wider text-slate-300 uppercase">
                GEAR:
              </span>
              <span
                data-testid="tv-gear-readout"
                className="font-display text-base font-black text-white tabular-nums"
              >
                {liveGauge.gearLabel}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
