import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Car,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Flame,
  Globe,
  KeyRound,
  Lightbulb,
  Lock,
  LogOut,
  MapPin,
  Maximize2,
  Play,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sun,
  UserPlus,
  Users,
  Volume2,
  Warehouse,
  Wifi,
} from 'lucide-react';
import { isPortraitViewport, requestFullscreenAndLockLandscape } from '../lib/pwaEnvironment';
import {
  ONLINE_SERVERS,
  onlineMultiplayer,
  type OnlineSnapshot,
} from '../world/onlineMultiplayer';
import {
  computeSteerFromArcPointer,
  createDefaultTvControllerInput,
  TV_CITY_SHORTCUTS,
  type TvControllerAction,
  type TvControllerInputPacket,
  type TvProfileSyncPayload,
  type TvSteerStyle,
  type TvTelemetryPacket,
} from '../world/tvRemoteProtocol';
import type { TvRemoteState } from '../world/tvRemoteSession';
import type { GearMode } from '../world/vehicleCapabilities';

interface PhoneTvControllerProps {
  remoteState: TvRemoteState;
  telemetry: TvTelemetryPacket | null;
  syncedProfile: TvProfileSyncPayload | null;
  onSendInput: (packet: TvControllerInputPacket) => void;
  onSendAction: (action: TvControllerAction) => void;
  onDisconnect: () => void;
}

const GEAR_OPTIONS: readonly GearMode[] = ['P', 'R', 'N', 'D', 'M'];
const TIME_MODES: ReadonlyArray<{ id: 'day' | 'golden' | 'sunset' | 'night'; label: string }> = [
  { id: 'day', label: 'Day' },
  { id: 'golden', label: 'Golden' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'night', label: 'Night' },
];

export const PhoneTvController: React.FC<PhoneTvControllerProps> = ({
  remoteState,
  telemetry,
  syncedProfile,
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

  // Garage Console Remote state
  const [selectedCarId, setSelectedCarId] = useState<string>(
    () => syncedProfile?.selectedCarId || syncedProfile?.ownedCars[0]?.carId || '',
  );
  const [garageTimeMode, setGarageTimeMode] = useState<'day' | 'golden' | 'sunset' | 'night'>('day');
  const [driveMode, setDriveMode] = useState<'solo' | 'online'>('solo');
  const [selectedCityId, setSelectedCityId] = useState<string>('nyc');
  const [selectedCountry, setSelectedCountry] = useState<string>(() =>
    onlineMultiplayer.getSnapshot().myCountry || 'GLOBAL',
  );
  const [friendsOnly, setFriendsOnly] = useState(false);
  const [friendQuery, setFriendQuery] = useState('');
  const [friendBusy, setFriendBusy] = useState(false);
  const [friendNotice, setFriendNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [launchingCity, setLaunchingCity] = useState<string | null>(null);
  const [onlineSnap, setOnlineSnap] = useState<OnlineSnapshot>(() =>
    onlineMultiplayer.getSnapshot(),
  );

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

  useEffect(() => {
    const unsub = onlineMultiplayer.subscribe(setOnlineSnap);
    return () => unsub();
  }, []);

  useEffect(() => {
    if (syncedProfile?.selectedCarId) {
      setSelectedCarId(syncedProfile.selectedCarId);
    }
  }, [syncedProfile?.selectedCarId]);

  useEffect(() => {
    if (telemetry && (!telemetry.inGarage || telemetry.launchError)) {
      setLaunchingCity(null);
    }
  }, [telemetry]);

  const isGarageMode = telemetry ? telemetry.inGarage : true;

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

  // Heartbeat loop while driving inputs are held so TV stays silky smooth
  useEffect(() => {
    if (isGarageMode) return;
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
  }, [onSendInput, isGarageMode]);

  const triggerLandscapeLock = useCallback(() => {
    void requestFullscreenAndLockLandscape();
  }, []);

  const computeVerticalPressure = (clientY: number, el: HTMLElement): number => {
    const rect = el.getBoundingClientRect();
    if (rect.height <= 4) return 1;
    const frac = 1 - (clientY - rect.top) / rect.height;
    return Math.max(0.25, Math.min(1, frac));
  };

  const steerClamped = Math.max(-1, Math.min(1, input.steer));
  const arcAngleRad = steerClamped * 0.92;
  const puckOffsetX = Math.cos(arcAngleRad) * 52;
  const puckOffsetY = Math.sin(arcAngleRad) * 78;

  const signalBars = !remoteState.peerConnected
    ? 1
    : remoteState.p2pActive
      ? 5
      : remoteState.latencyMs !== null && remoteState.latencyMs > 120
        ? 3
        : 4;

  const ownedCars = syncedProfile?.ownedCars ?? [];
  const activeCarIdx = Math.max(
    0,
    ownedCars.findIndex((c) => c.carId === selectedCarId),
  );
  const activeCar = ownedCars[activeCarIdx] ?? ownedCars[0] ?? null;

  const handleSelectCarByIndex = (idx: number) => {
    if (ownedCars.length === 0) return;
    const wrapped = (idx + ownedCars.length) % ownedCars.length;
    const chosen = ownedCars[wrapped];
    if (!chosen) return;
    setSelectedCarId(chosen.carId);
    onSendAction({
      type: 'select_garage_car',
      vehicle: chosen.vehicle,
      ts: Date.now(),
    });
  };

  const selectedCityObj =
    TV_CITY_SHORTCUTS.find((c) => c.id === selectedCityId) ?? TV_CITY_SHORTCUTS[0];

  const friendsList = useMemo(() => {
    void onlineSnap.onlinePlayers;
    void onlineSnap.savedFriends;
    return onlineMultiplayer.getFriendStatuses().sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      return b.addedAt - a.addedAt;
    });
  }, [onlineSnap.onlinePlayers, onlineSnap.savedFriends]);

  const handleFindFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = friendQuery.trim();
    if (!q || friendBusy) return;
    setFriendBusy(true);
    setFriendNotice(null);
    try {
      const res = await onlineMultiplayer.lookupAndAddFriendById(q);
      setFriendNotice(res.message);
      if (res.ok) setFriendQuery('');
    } finally {
      setFriendBusy(false);
    }
  };

  const handleCopyMyId = () => {
    const pid = syncedProfile?.playerId || onlineSnap.myPlayerId;
    if (!pid) return;
    void navigator.clipboard?.writeText(pid).catch(() => {});
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 1800);
  };

  const handleLaunchFromGarage = (followFriendId?: string, overrideCityId?: string, overrideCountry?: string) => {
    const cityId = overrideCityId || selectedCityObj.id;
    const cityObj = TV_CITY_SHORTCUTS.find((c) => c.id === cityId) ?? selectedCityObj;
    setLaunchingCity(cityObj.label);
    if (driveMode === 'online' || followFriendId) {
      onSendAction({
        type: 'launch_online_tv',
        country: overrideCountry || selectedCountry || 'GLOBAL',
        cityId: cityObj.id,
        cityLabel: cityObj.label,
        friendsOnly,
        followFriendId,
        ts: Date.now(),
      });
    } else {
      onSendAction({
        type: 'launch_city',
        cityId: cityObj.id,
        ts: Date.now(),
      });
    }
  };

  // ============================================================================
  // MODE A: CONSOLE GARAGE REMOTE (active while TV is inside the 3D Showroom)
  // ============================================================================
  if (isGarageMode) {
    const driverName = syncedProfile?.displayName || 'Driver';
    const playerId = syncedProfile?.playerId || onlineSnap.myPlayerId;

    return (
      <div
        data-testid="phone-tv-garage-remote"
        onPointerDown={triggerLandscapeLock}
        className="fixed inset-0 z-40 flex flex-col justify-between overflow-hidden bg-gradient-to-b from-[#0b1322] via-[#080e18] to-[#05080f] text-white select-none"
      >
        {portraitWarn && (
          <div className="flex items-center justify-between gap-2 border-b border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-200">
            <span>Turn phone sideways for dual-panel Console Remote</span>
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

        {/* Top Header */}
        <header className="flex items-center justify-between gap-2 border-b border-sky-400/20 bg-[#0d172a]/92 px-3 sm:px-5 py-2 shadow-lg shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-400/40 bg-sky-500/15 text-sky-300">
              <Warehouse className="h-4.5 w-4.5" />
            </div>
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate font-display text-xs sm:text-sm font-black tracking-wider text-sky-200 uppercase">
                  TV CONSOLE · {driverName}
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
              <div className="flex items-center gap-2 text-[11px] font-bold text-slate-300">
                <span className="font-mono text-sky-300">ID: {playerId}</span>
                <span>·</span>
                <span className="text-emerald-300">
                  {remoteState.latencyMs !== null ? `${remoteState.latencyMs}ms` : remoteState.p2pActive ? 'WI-FI P2P' : 'LIVE'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-label="Disconnect TV controller"
            onClick={onDisconnect}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-red-400/50 bg-red-500/20 px-3 text-[11px] font-extrabold uppercase text-red-200 transition-colors hover:bg-red-500/30 active:scale-95"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Exit TV</span>
          </button>
        </header>

        {/* Main 2-Column Console Remote */}
        <main className="grid flex-1 grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4 overflow-y-auto min-h-0">
          {/* LEFT PANEL: Car Picker + Camera & Showroom Controls */}
          <section className="flex flex-col justify-between gap-2.5 rounded-2xl border border-white/15 bg-[#0d1729]/90 p-3 shadow-xl">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-sky-300">
                  <Car className="h-3.5 w-3.5" />
                  <span>My Garage ({ownedCars.length})</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Previous car"
                    onClick={() => handleSelectCarByIndex(activeCarIdx - 1)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/8 text-white hover:bg-white/15 active:scale-95"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next car"
                    onClick={() => handleSelectCarByIndex(activeCarIdx + 1)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/8 text-white hover:bg-white/15 active:scale-95"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Active Car Highlight */}
              <div className="mt-2 rounded-xl border border-sky-400/35 bg-black/45 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {activeCar?.paintHex && (
                      <span
                        className="h-3 w-3 shrink-0 rounded-full border border-white/50"
                        style={{ backgroundColor: activeCar.paintHex }}
                      />
                    )}
                    <span className="truncate font-display text-sm font-black text-white uppercase">
                      {activeCar?.name || telemetry?.vehicleLabel || 'Active Car'}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] font-bold text-sky-300">
                    {activeCar ? `${activeCar.horsepower} HP · ${activeCar.drivetrain}` : ''}
                  </span>
                </div>
              </div>

              {/* Horizontal Owned Cars Strip OR Spec Summary */}
              {ownedCars.length > 1 ? (
                <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  {ownedCars.map((car, idx) => {
                    const isSel = car.carId === activeCar?.carId;
                    return (
                      <button
                        key={car.carId}
                        type="button"
                        onClick={() => handleSelectCarByIndex(idx)}
                        className={`shrink-0 rounded-xl border px-2.5 py-1.5 text-left transition-all active:scale-95 ${
                          isSel
                            ? 'border-sky-400 bg-sky-500/25 text-white'
                            : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        <div className="text-[11px] font-extrabold uppercase whitespace-nowrap">
                          {car.name}
                        </div>
                        <div className="text-[10px] text-slate-400">{car.horsepower} HP</div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                activeCar && (
                  <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
                    <div className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5">
                      <div className="text-[9px] font-bold uppercase text-slate-400">Brand</div>
                      <div className="text-[11px] font-extrabold text-white truncate">{activeCar.brand}</div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5">
                      <div className="text-[9px] font-bold uppercase text-slate-400">Weight</div>
                      <div className="text-[11px] font-extrabold text-white">{activeCar.vehicle.weightKg} kg</div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5">
                      <div className="text-[9px] font-bold uppercase text-slate-400">Finish</div>
                      <div className="text-[11px] font-extrabold text-white truncate">{activeCar.vehicle.exteriorFinish || 'Metallic'}</div>
                    </div>
                  </div>
                )
              )}
            </div>

            {/* Camera, Engine & Lighting Controls */}
            <div className="space-y-2 border-t border-white/10 pt-2">
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'cycle_garage_camera', ts: Date.now() })}
                  className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/8 text-[11px] font-extrabold uppercase text-slate-100 hover:bg-white/15 active:scale-95"
                >
                  <Camera className="h-3.5 w-3.5 text-sky-300" />
                  <span>Rotate</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'reset_garage_camera', ts: Date.now() })}
                  className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/8 text-[11px] font-extrabold uppercase text-slate-100 hover:bg-white/15 active:scale-95"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-slate-300" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'toggle_ignition', ts: Date.now() })}
                  className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border text-[11px] font-extrabold uppercase active:scale-95 ${
                    telemetry?.engineState === 'running'
                      ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                      : 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>{telemetry?.engineState === 'running' ? 'Eng On' : 'Start'}</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-1.5">
                <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <Sun className="h-3 w-3 text-amber-300" />
                  <span>Lighting</span>
                </span>
                <div className="flex items-center gap-1">
                  {TIME_MODES.map((tm) => (
                    <button
                      key={tm.id}
                      type="button"
                      onClick={() => {
                        setGarageTimeMode(tm.id);
                        onSendAction({ type: 'set_garage_time', mode: tm.id, ts: Date.now() });
                      }}
                      className={`rounded-lg border px-2 py-1 text-[10px] font-extrabold uppercase transition-colors ${
                        garageTimeMode === tm.id
                          ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                          : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {tm.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* RIGHT PANEL: Solo vs Online + Friends + City Launch */}
          <section className="flex flex-col justify-between gap-2.5 rounded-2xl border border-white/15 bg-[#0d1729]/90 p-3 shadow-xl">
            <div className="space-y-2">
              {/* Solo vs Online + Friends Switch */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/15 bg-black/40 p-1">
                <button
                  type="button"
                  onClick={() => setDriveMode('solo')}
                  className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-black uppercase transition-colors ${
                    driveMode === 'solo'
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <MapPin className="h-3.5 w-3.5" />
                  <span>Solo Drive</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDriveMode('online')}
                  className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-black uppercase transition-colors ${
                    driveMode === 'online'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>Online + Friends</span>
                </button>
              </div>

              {/* City Pills */}
              <div className="flex flex-wrap gap-1.5">
                {TV_CITY_SHORTCUTS.map((city) => (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => setSelectedCityId(city.id)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold uppercase transition-colors active:scale-95 ${
                      selectedCityId === city.id
                        ? 'border-sky-400 bg-sky-500/25 text-white'
                        : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {city.label}
                  </button>
                ))}
              </div>

              {/* Online & Friends Section */}
              {driveMode === 'online' && (
                <div className="space-y-2 rounded-xl border border-emerald-400/25 bg-black/35 p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <Globe className="h-3.5 w-3.5 text-emerald-300" />
                      <select
                        aria-label="Online server region"
                        value={selectedCountry}
                        onChange={(e) => {
                          setSelectedCountry(e.target.value);
                          onlineMultiplayer.setCountry(e.target.value);
                        }}
                        className="rounded-md border border-white/20 bg-slate-900 px-2 py-1 text-[11px] font-bold text-white outline-none"
                      >
                        {ONLINE_SERVERS.map((srv) => (
                          <option key={srv.code} value={srv.code}>
                            {srv.label}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => setFriendsOnly((f) => !f)}
                        className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-extrabold uppercase ${
                          friendsOnly
                            ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                            : 'border-white/20 bg-white/8 text-slate-300'
                        }`}
                      >
                        <Lock className="h-3 w-3" />
                        <span>{friendsOnly ? 'Friends Only' : 'Public'}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleCopyMyId}
                      className="flex items-center gap-1 rounded-md border border-sky-400/40 bg-sky-500/15 px-2 py-1 font-mono text-[10px] font-bold text-sky-200 hover:bg-sky-500/25"
                    >
                      {copiedId ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedId ? 'Copied!' : `ID: ${playerId}`}</span>
                    </button>
                  </div>

                  {/* Find / Add Friend ID Form */}
                  <form onSubmit={handleFindFriend} className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={friendQuery}
                        onChange={(e) => setFriendQuery(e.target.value)}
                        placeholder="Friend ID or Name to add / join"
                        className="h-8 w-full rounded-lg border border-white/20 bg-slate-950/80 pl-8 pr-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={friendBusy || friendQuery.trim().length < 2}
                      className="flex h-8 items-center gap-1 rounded-lg bg-emerald-500 px-2.5 text-[11px] font-black uppercase text-slate-950 disabled:opacity-50"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>{friendBusy ? '...' : 'Find'}</span>
                    </button>
                  </form>

                  {friendNotice && (
                    <p className="text-[11px] font-semibold text-sky-200 leading-snug">
                      {friendNotice}
                    </p>
                  )}

                  {friendsList.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                      {friendsList.slice(0, 6).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            if (f.live) {
                              handleLaunchFromGarage(
                                f.id,
                                f.live.cityId,
                                f.live.country,
                              );
                            } else {
                              setFriendNotice(`${f.lastKnownName || f.id} is offline right now.`);
                            }
                          }}
                          className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-bold ${
                            f.online
                              ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
                              : 'border-white/15 bg-white/5 text-slate-400'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              f.online ? 'bg-emerald-400' : 'bg-slate-500'
                            }`}
                          />
                          <span>{f.live?.name || f.lastKnownName || f.id}</span>
                          {f.online && <span className="text-emerald-300 font-black">· JOIN</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {telemetry?.launchError && !launchingCity && (
              <p className="rounded-lg border border-red-400/40 bg-red-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-red-200">
                {telemetry.launchError}
              </p>
            )}

            {/* Primary Launch CTA */}
            <button
              type="button"
              data-testid="phone-launch-on-tv-btn"
              disabled={Boolean(launchingCity)}
              onClick={() => handleLaunchFromGarage()}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-sky-500 font-display text-sm font-black uppercase tracking-wider text-slate-950 shadow-[0_8px_24px_rgba(16,185,129,0.4)] transition-transform active:scale-[0.98] disabled:opacity-75"
            >
              <Play className="h-4.5 w-4.5 fill-slate-950" />
              <span>
                {launchingCity
                  ? `Launching ${launchingCity} on TV...`
                  : driveMode === 'online'
                    ? `Launch Online (${selectedCityObj.label})`
                    : `Launch ${selectedCityObj.label} on TV`}
              </span>
            </button>
          </section>
        </main>
      </div>
    );
  }

  // ============================================================================
  // MODE B: FULL DRIVING CONTROLLER (active once TV launches into a city)
  // ============================================================================
  const speedDisplay = telemetry ? Math.round(telemetry.speedKmh) : 0;
  const activeGearLabel = telemetry?.gearLabel || input.gear;

  return (
    <div
      data-testid="phone-tv-controller"
      onPointerDown={triggerLandscapeLock}
      className="fixed inset-0 z-40 flex flex-col justify-between overflow-hidden bg-gradient-to-b from-[#0b1322] via-[#080e18] to-[#05080f] text-white select-none touch-none"
    >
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

      {/* TOP BAR: TV CONNECTED · PLAYER 1 | GEAR | SPEED | LATENCY | GARAGE & QUICK ACTIONS */}
      <header className="flex items-center justify-between gap-2 border-b border-sky-400/20 bg-[#0d172a]/90 px-3 sm:px-5 py-2 shadow-lg">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-400/40 bg-sky-500/15 text-sky-300">
            <Wifi className="h-4.5 w-4.5" />
          </div>
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate font-display text-xs sm:text-sm font-black tracking-wider text-sky-200 uppercase">
                TV CONNECTED · {syncedProfile?.displayName || 'PLAYER 1'}
              </span>
              {telemetry?.inOnlineRoom && (
                <span className="rounded bg-emerald-500/25 border border-emerald-400/50 px-1.5 py-0.5 text-[9px] font-black uppercase text-emerald-200">
                  ONLINE · {Math.max(1, telemetry.onlineRoomCount ?? 1)}
                </span>
              )}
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
            aria-label="Return to TV Garage"
            onClick={() => onSendAction({ type: 'return_garage', ts: Date.now() })}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-2.5 text-[11px] font-extrabold uppercase text-sky-200 transition-colors hover:bg-sky-500/25 active:scale-95"
          >
            <Warehouse className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Garage</span>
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

      {/* MAIN DUAL-THUMB GAMEPAD STAGE */}
      <main className="relative flex flex-1 items-center justify-between gap-2 px-3 sm:px-6 py-2 overflow-hidden">
        <section
          aria-label="Steering and car lights"
          className="relative flex h-full max-h-[340px] flex-1 max-w-[440px] items-center gap-3"
        >
          <div className="relative flex h-full flex-1 items-center justify-center">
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

                <span className="pointer-events-none absolute top-4 left-6 text-[10px] font-black tracking-wider text-sky-200 uppercase">
                  ◀ Steer Left
                </span>
                <span className="pointer-events-none absolute left-5 text-xs font-black tracking-widest text-white/90 uppercase">
                  STEER ARC
                </span>
                <span className="pointer-events-none absolute bottom-4 left-6 text-[10px] font-black tracking-wider text-sky-200 uppercase">
                  Steer Right ▶
                </span>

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

        <section
          aria-label="Gears, boost, brake, and accelerator pedals"
          className="flex h-full max-h-[340px] flex-1 max-w-[440px] flex-col justify-between gap-2"
        >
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

          <div className="grid flex-1 grid-cols-[1.15fr_0.95fr] gap-2.5 sm:gap-3">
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
