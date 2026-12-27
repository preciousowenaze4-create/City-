import React from 'react';
import {
  Car,
  Gamepad2,
  Globe,
  LogOut,
  ShieldCheck,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getAvatarPresetById } from '../world/driverAvatars';
import type { WorldStats } from '../world/OpenWorldEngine';
import type { TvProfileSyncPayload } from '../world/tvRemoteProtocol';
import type { TvRemoteState } from '../world/tvRemoteSession';

interface TvConsoleGarageHudProps {
  stats: WorldStats;
  remoteState: TvRemoteState;
  profile: TvProfileSyncPayload | null;
  audioUnlocked: boolean;
  audioMuted: boolean;
  onUnlockAudio: () => void;
  onToggleMute: () => void;
  onDisconnectTv: () => void;
}

export const TvConsoleGarageHud: React.FC<TvConsoleGarageHudProps> = ({
  stats,
  remoteState,
  profile,
  audioUnlocked,
  audioMuted,
  onUnlockAudio,
  onToggleMute,
  onDisconnectTv,
}) => {
  const avatar = getAvatarPresetById(profile?.avatarId);
  const ownedCars = profile?.ownedCars ?? [];
  const activeCarIdx = Math.max(
    0,
    ownedCars.findIndex((c) => c.carId === profile?.selectedCarId),
  );
  const activeCar = ownedCars[activeCarIdx] ?? ownedCars[0] ?? null;

  const accountBadge =
    profile?.authProvider === 'google'
      ? 'Google Account'
      : profile?.signedInEmail
        ? 'Cloud Account'
        : 'Local Driver';

  const signalBars = !remoteState.peerConnected
    ? 0
    : remoteState.p2pActive
      ? 4
      : remoteState.latencyMs !== null && remoteState.latencyMs > 120
        ? 2
        : 3;

  return (
    <div
      data-testid="tv-console-garage-hud"
      className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-7 text-white select-none font-sans"
    >
      {/* Top PS Console Bar: Driver Profile + Connected Controller + TV Controls */}
      <header className="pointer-events-auto flex flex-wrap items-center justify-between gap-3">
        {/* Left: Synced Phone Driver Card */}
        <div className="flex items-center gap-3.5 rounded-2xl border border-sky-400/35 bg-[#070d18]/92 px-4 py-2.5 shadow-[0_14px_38px_rgba(0,0,0,0.72)]">
          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border-2 border-sky-400/60 bg-slate-900">
            <img
              src={avatar.thumbnailUrl}
              alt={profile?.displayName || 'Driver'}
              className="h-full w-full object-cover"
            />
          </div>

          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2">
              <span
                data-testid="tv-profile-name"
                className="truncate font-display text-base sm:text-lg font-black tracking-wide text-white uppercase"
              >
                {profile?.displayName || 'Syncing Driver...'}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                <span>{accountBadge}</span>
              </span>
            </div>

            <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs font-bold text-slate-300">
              <span
                data-testid="tv-profile-player-id"
                className="font-mono font-extrabold text-sky-300 tracking-wider"
              >
                ID: {profile?.playerId || '---'}
              </span>
              <span className="text-white/25">·</span>
              <span className="text-emerald-300 tabular-nums">
                CASH: {(profile?.cash ?? 0).toLocaleString()}
              </span>
              <span className="text-amber-300 tabular-nums">
                COINS: {(profile?.coins ?? 0).toLocaleString()}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Controller Signal + Sound + Exit */}
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2.5 rounded-2xl border border-white/20 bg-[#070d18]/92 px-3.5 py-2 shadow-xl">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/50 bg-emerald-500/20 text-emerald-300">
              <Gamepad2 className="h-4.5 w-4.5" />
            </div>
            <div className="flex flex-col leading-tight">
              <span className="font-display text-xs font-black tracking-wider text-white uppercase">
                PLAYER 1 REMOTE
              </span>
              <span className="text-[10px] font-extrabold tracking-widest text-emerald-300 uppercase">
                {remoteState.p2pActive ? 'WI-FI DIRECT' : 'CONNECTED'}
                {remoteState.latencyMs !== null ? ` · ${remoteState.latencyMs}ms` : ''}
              </span>
            </div>
            <div className="ml-1 flex items-end gap-0.5 h-4">
              {[1, 2, 3, 4].map((bar) => (
                <span
                  key={bar}
                  className={`w-1.5 rounded-sm ${bar <= signalBars ? 'bg-emerald-400' : 'bg-white/20'}`}
                  style={{ height: `${bar * 3.5 + 2}px` }}
                />
              ))}
            </div>
          </div>

          {!audioUnlocked && (
            <button
              type="button"
              onClick={onUnlockAudio}
              className="flex h-11 items-center gap-1.5 rounded-xl border border-amber-400 bg-[#1a1306]/95 px-3.5 text-xs font-extrabold uppercase tracking-wider text-amber-300 shadow-xl transition-colors hover:bg-[#2a1f09]"
            >
              <Volume2 className="h-4 w-4 shrink-0" />
              <span>Enable Sound</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={audioMuted ? 'Unmute TV sound' : 'Mute TV sound'}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/20 bg-[#070d18]/92 text-white shadow-xl transition-colors hover:bg-slate-800 active:scale-95"
          >
            {audioMuted ? (
              <VolumeX className="h-4.5 w-4.5 text-red-400" />
            ) : (
              <Volume2 className="h-4.5 w-4.5 text-sky-300" />
            )}
          </button>

          <button
            type="button"
            onClick={onDisconnectTv}
            aria-label="Disconnect phone controller"
            className="flex h-11 items-center gap-1.5 rounded-xl border border-white/20 bg-[#070d18]/92 px-3.5 text-xs font-bold uppercase tracking-wider text-slate-100 shadow-xl transition-colors hover:border-red-400/60 hover:text-red-300 active:scale-95"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Exit TV</span>
          </button>
        </div>
      </header>

      {/* Center subtle showroom boot banner while 3D garage finishes warming up */}
      {!stats.loaded && (
        <div className="mx-auto flex items-center gap-3 rounded-2xl border border-sky-400/35 bg-[#070d18]/88 px-5 py-3 shadow-2xl">
          <Sparkles className="h-5 w-5 animate-pulse text-sky-400" />
          <span className="font-display text-sm font-extrabold tracking-wider text-sky-100 uppercase">
            Loading Your 3D Console Garage...
          </span>
        </div>
      )}

      {/* Bottom Console Showroom Dock: Active Car Showcase + Phone Remote Prompts */}
      <footer className="pointer-events-auto flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-4 rounded-2xl border border-white/20 bg-[#070d18]/92 px-5 py-3.5 shadow-[0_18px_48px_rgba(0,0,0,0.8)]">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-sky-400/40 bg-sky-500/15 text-sky-300">
            <Car className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-sky-300">
                CONSOLE GARAGE SHOWROOM
              </span>
              {ownedCars.length > 0 && (
                <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-200">
                  CAR {activeCarIdx + 1} OF {ownedCars.length}
                </span>
              )}
            </div>
            <div className="mt-0.5 flex items-center gap-2.5">
              {activeCar?.paintHex && (
                <span
                  className="h-3.5 w-3.5 rounded-full border border-white/50 shrink-0"
                  style={{ backgroundColor: activeCar.paintHex }}
                />
              )}
              <span className="font-display text-lg sm:text-xl font-black tracking-wide text-white uppercase">
                {activeCar?.name || stats.vehicleLabel}
              </span>
            </div>
            <div className="mt-0.5 flex items-center gap-2.5 text-xs font-bold text-slate-300">
              <span>{activeCar?.horsepower ? `${activeCar.horsepower} HP` : 'Stock Spec'}</span>
              <span className="text-white/25">·</span>
              <span>{activeCar?.drivetrain || stats.driveTrain}</span>
              <span className="text-white/25">·</span>
              <span className="inline-flex items-center gap-1 uppercase text-amber-300">
                <Sun className="h-3.5 w-3.5" />
                {stats.timeMode}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-sky-400/30 bg-[#081222]/90 px-4 py-3 text-xs font-bold text-slate-200 shadow-xl">
          <Globe className="h-4.5 w-4.5 shrink-0 text-sky-400" />
          <span>
            Use your <strong className="text-sky-300">Phone</strong> to switch cars, rotate camera, invite friends, or <strong className="text-emerald-300">Launch to City</strong>
          </span>
        </div>
      </footer>
    </div>
  );
};
