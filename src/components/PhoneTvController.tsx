import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Car,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  Droplets,
  Eye,
  Flame,
  Gamepad2,
  Globe,
  Home,
  KeyRound,
  Lightbulb,
  LogOut,
  MapPin,
  Maximize2,
  Play,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Square,
  Sun,
  Triangle,
  Users,
  Volume2,
  Warehouse,
  Wifi,
  X,
} from 'lucide-react';
import { isPortraitViewport, requestFullscreenAndLockLandscape } from '../lib/pwaEnvironment';
import {
  computeSteerFromArcPointer,
  createDefaultTvControllerInput,
  TV_CITY_SHORTCUTS,
  type TvConsoleTab,
  type TvControllerAction,
  type TvControllerInputPacket,
  type TvMenuNavCommand,
  type TvProfileSyncPayload,
  type TvScreenMode,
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

const CONSOLE_TAB_STRIP: ReadonlyArray<{ id: TvConsoleTab; label: string }> = [
  { id: 'home', label: 'GARAGE' },
  { id: 'cars', label: 'CARS' },
  { id: 'world', label: 'WORLD' },
  { id: 'friends', label: 'FRIENDS' },
  { id: 'drive', label: 'DRIVE' },
];

interface DualSenseThumbstickProps {
  label: string;
  onDirection: (dir: 'up' | 'down' | 'left' | 'right') => void;
  onTap?: () => void;
}

const DualSenseThumbstick: React.FC<DualSenseThumbstickProps> = ({
  label,
  onDirection,
  onTap,
}) => {
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; ptrId: number; fired: boolean } | null>(
    null,
  );

  const resetStick = () => {
    dragRef.current = null;
    setOffset({ x: 0, y: 0 });
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture errors
        }
        dragRef.current = {
          startX: e.clientX,
          startY: e.clientY,
          ptrId: e.pointerId,
          fired: false,
        };
      }}
      onPointerMove={(e) => {
        const d = dragRef.current;
        if (!d || d.ptrId !== e.pointerId) return;
        const dx = e.clientX - d.startX;
        const dy = e.clientY - d.startY;
        const maxR = 14;
        const dist = Math.hypot(dx, dy);
        const clamped = dist > maxR ? maxR / dist : 1;
        setOffset({ x: dx * clamped, y: dy * clamped });
        if (!d.fired && dist >= 18) {
          d.fired = true;
          if (Math.abs(dx) > Math.abs(dy)) {
            onDirection(dx > 0 ? 'right' : 'left');
          } else {
            onDirection(dy > 0 ? 'down' : 'up');
          }
        }
      }}
      onPointerUp={(e) => {
        const d = dragRef.current;
        if (d && d.ptrId === e.pointerId && !d.fired && onTap) {
          onTap();
        }
        resetStick();
      }}
      onPointerCancel={resetStick}
      onLostPointerCapture={resetStick}
      className="relative flex h-16 w-16 sm:h-20 sm:w-20 items-center justify-center rounded-full border border-white/15 bg-[radial-gradient(circle_at_35%_30%,#2a313d,#0d1016_70%,#050608)] shadow-[inset_0_4px_10px_rgba(0,0,0,0.9),0_6px_14px_rgba(0,0,0,0.65)] touch-none cursor-grab active:cursor-grabbing"
    >
      <div
        className="flex h-11 w-11 sm:h-14 sm:w-14 items-center justify-center rounded-full border border-slate-500/45 bg-[radial-gradient(circle_at_38%_32%,#3c4452,#1a1f28_62%,#090b0f)] shadow-[0_6px_12px_rgba(0,0,0,0.85),inset_0_2px_4px_rgba(255,255,255,0.22)] transition-transform duration-75"
        style={{ transform: `translate(${Math.round(offset.x)}px, ${Math.round(offset.y)}px)` }}
      >
        <div className="h-7 w-7 sm:h-9 sm:w-9 rounded-full border border-white/15 bg-[radial-gradient(circle_at_45%_45%,#12161d,#232934)] shadow-[inset_0_2px_6px_rgba(0,0,0,0.9)]" />
      </div>
    </div>
  );
};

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

  // Dynamic TV console / showroom pad state
  const [selectedCarId, setSelectedCarId] = useState<string>(
    () => syncedProfile?.selectedCarId || syncedProfile?.ownedCars[0]?.carId || '',
  );
  const [garageTimeMode, setGarageTimeMode] = useState<'day' | 'golden' | 'sunset' | 'night'>('day');
  const [friendIdDraft, setFriendIdDraft] = useState('');
  const [lastNavPulse, setLastNavPulse] = useState<string | null>(null);
  const [forceDrivePadOverride, setForceDrivePadOverride] = useState(false);
  const [onFootRun, setOnFootRun] = useState(false);
  const [footStick, setFootStick] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const footMovePtrRef = useRef<number | null>(null);
  const footLookPtrRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const prevOnFootRef = useRef<boolean>(false);
  const swipeOriginRef = useRef<{ x: number; y: number; fired: boolean } | null>(null);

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
    if (syncedProfile?.selectedCarId) {
      setSelectedCarId(syncedProfile.selectedCarId);
    }
  }, [syncedProfile?.selectedCarId]);

  const tvScreenMode: TvScreenMode =
    telemetry?.tvScreenMode ?? (telemetry && !telemetry.inGarage ? 'driving' : 'menu');
  const isDrivingMode = tvScreenMode === 'driving';
  const isOnFootLive = Boolean(telemetry?.onFoot);
  const activeConsoleTab: TvConsoleTab = telemetry?.tvMenuTab ?? 'home';
  const promptFriendId = telemetry?.tvMenuPrompt === 'friend_id';

  useEffect(() => {
    if (isOnFootLive !== prevOnFootRef.current) {
      prevOnFootRef.current = isOnFootLive;
      setForceDrivePadOverride(false);
      if (!isOnFootLive) {
        setFootStick({ x: 0, y: 0 });
        onSendAction({ type: 'on_foot_move', x: 0, y: 0, run: false, ts: Date.now() });
      }
    }
  }, [isOnFootLive, onSendAction]);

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
    if (!isDrivingMode) return;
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
  }, [onSendInput, isDrivingMode]);

  const triggerLandscapeLock = useCallback(() => {
    void requestFullscreenAndLockLandscape();
  }, []);

  const hapticTap = useCallback((ms = 12) => {
    try {
      navigator.vibrate?.(ms);
    } catch {
      // Ignore unsupported devices
    }
  }, []);

  const sendMenuNav = useCallback(
    (cmd: TvMenuNavCommand) => {
      hapticTap(cmd === 'confirm' ? 18 : 12);
      setLastNavPulse(cmd);
      onSendAction({ type: 'menu_nav', cmd, ts: Date.now() });
      window.setTimeout(() => {
        setLastNavPulse((prev) => (prev === cmd ? null : prev));
      }, 180);
    },
    [hapticTap, onSendAction],
  );

  const handleSwipeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    swipeOriginRef.current = { x: e.clientX, y: e.clientY, fired: false };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors
    }
  };

  const handleSwipeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = swipeOriginRef.current;
    if (!start || start.fired) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const threshold = 34;
    if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return;
    start.fired = true;
    if (Math.abs(dx) > Math.abs(dy)) {
      sendMenuNav(dx > 0 ? 'right' : 'left');
    } else {
      sendMenuNav(dy > 0 ? 'down' : 'up');
    }
  };

  const handleSwipeEnd = () => {
    swipeOriginRef.current = null;
  };

  const handleSubmitFriendId = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = friendIdDraft.trim();
    if (!clean) return;
    hapticTap(18);
    onSendAction({
      type: 'tv_request_text_submit',
      field: 'friend_id',
      value: clean,
      ts: Date.now(),
    });
    setFriendIdDraft('');
  };

  const computeVerticalPressure = (clientY: number, el: HTMLElement): number => {
    const rect = el.getBoundingClientRect();
    if (rect.height <= 4) return 1;
    const frac = 1 - (clientY - rect.top) / rect.height;
    return Math.max(0.25, Math.min(1, frac));
  };

  const steerClamped = Math.max(-1, Math.min(1, input.steer));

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
    hapticTap(14);
    setSelectedCarId(chosen.carId);
    onSendAction({
      type: 'select_garage_car',
      vehicle: chosen.vehicle,
      ts: Date.now(),
    });
  };

  // ============================================================================
  // MODE A1: SCULPTED PS5 DUALSENSE MENU PAD (active when TV is on console menus)
  // ============================================================================
  if (tvScreenMode === 'menu') {
    const driverName = syncedProfile?.displayName || 'Player 1';

    return (
      <div
        data-testid="phone-tv-menu-pad"
        onPointerDown={triggerLandscapeLock}
        className="fixed inset-0 z-40 flex flex-col justify-between overflow-hidden bg-[radial-gradient(circle_at_50%_30%,#1b2333_0%,#0b0f18_55%,#04060a_100%)] text-white select-none touch-manipulation"
      >
        {/* Slim Status Bar */}
        <header className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#070b13]/95 px-3 sm:px-5 py-1.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-sky-400/50 bg-sky-500/20 text-sky-300">
              <Gamepad2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate font-display text-xs font-black uppercase tracking-wider text-white">
                  {driverName}
                </span>
                <div className="flex items-end gap-0.5 h-3 shrink-0">
                  {[1, 2, 3, 4, 5].map((b) => (
                    <span
                      key={b}
                      className={`w-1 rounded-xs ${b <= signalBars ? 'bg-emerald-400' : 'bg-white/20'}`}
                      style={{ height: `${b * 2 + 2}px` }}
                    />
                  ))}
                </div>
                <span className="text-[10px] font-bold uppercase text-emerald-300">
                  TV LIVE{remoteState.latencyMs !== null ? ` · ${remoteState.latencyMs}ms` : ''}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-label="Disconnect TV controller"
            onClick={onDisconnect}
            className="flex h-8 items-center gap-1 rounded-lg border border-red-400/45 bg-red-500/20 px-2.5 text-[10px] font-extrabold uppercase text-red-200 active:scale-95"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Exit TV</span>
          </button>
        </header>

        {/* Synced TV Tab Strip */}
        <div className="flex items-center justify-center gap-1.5 border-b border-white/10 bg-[#05080f] px-2 py-1 overflow-x-auto shrink-0">
          {CONSOLE_TAB_STRIP.map((tab) => {
            const active = activeConsoleTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`pad-tab-${tab.id}`}
                onClick={() => {
                  hapticTap(10);
                  onSendAction({ type: 'menu_set_tab', tab: tab.id, ts: Date.now() });
                }}
                className={`flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 font-display text-[10px] font-black uppercase tracking-wider transition-all active:scale-95 ${
                  active
                    ? 'bg-sky-400 text-slate-950 shadow-[0_0_16px_rgba(56,189,248,0.5)]'
                    : 'bg-white/8 text-slate-300'
                }`}
              >
                {tab.id === 'home' && <Home className="h-3 w-3" />}
                {tab.id === 'cars' && <Car className="h-3 w-3" />}
                {tab.id === 'world' && <Globe className="h-3 w-3" />}
                {tab.id === 'friends' && <Users className="h-3 w-3" />}
                {tab.id === 'drive' && <Play className="h-3 w-3" />}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Optional TV Notice Strip */}
        {telemetry?.tvNotice && (
          <div className="mx-3 mt-1 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-center text-[11px] font-bold text-emerald-100 shrink-0">
            {telemetry.tvNotice}
          </div>
        )}

        {/* SCULPTED PS5 DUALSENSE BODY */}
        <main className="relative flex flex-1 items-center justify-center p-2 sm:p-4 min-h-0">
          <div className="relative w-full max-w-[740px] h-full max-h-[340px] sm:max-h-[370px] flex flex-col justify-between">
            {/* Curved Top Shoulders (L1 / R1) peeking above the white shell */}
            <div className="relative z-10 flex items-end justify-between px-10 sm:px-16 -mb-3 shrink-0">
              <button
                type="button"
                data-testid="pad-btn-l1"
                onClick={() => sendMenuNav('l1')}
                className={`flex h-10 sm:h-11 w-28 sm:w-36 items-center justify-center rounded-t-[26px] rounded-b-lg border border-white/25 bg-[linear-gradient(180deg,#2d333d_0%,#111419_58%,#06080a_100%)] font-display text-xs sm:text-sm font-black uppercase tracking-widest text-slate-100 shadow-[0_-4px_14px_rgba(0,0,0,0.5),inset_0_2px_3px_rgba(255,255,255,0.22)] transition-transform active:translate-y-0.5 ${
                  lastNavPulse === 'l1' ? 'border-sky-400 text-sky-200 shadow-[0_0_18px_rgba(56,189,248,0.65)]' : ''
                }`}
              >
                L1 · Prev
              </button>

              <button
                type="button"
                data-testid="pad-btn-r1"
                onClick={() => sendMenuNav('r1')}
                className={`flex h-10 sm:h-11 w-28 sm:w-36 items-center justify-center rounded-t-[26px] rounded-b-lg border border-white/25 bg-[linear-gradient(180deg,#2d333d_0%,#111419_58%,#06080a_100%)] font-display text-xs sm:text-sm font-black uppercase tracking-widest text-slate-100 shadow-[0_-4px_14px_rgba(0,0,0,0.5),inset_0_2px_3px_rgba(255,255,255,0.22)] transition-transform active:translate-y-0.5 ${
                  lastNavPulse === 'r1' ? 'border-sky-400 text-sky-200 shadow-[0_0_18px_rgba(56,189,248,0.65)]' : ''
                }`}
              >
                R1 · Next
              </button>
            </div>

            {/* Curved White DualSense Shell */}
            <div className="relative flex-1 min-h-0 overflow-hidden rounded-[44px] sm:rounded-[64px] border border-white/40 bg-[linear-gradient(160deg,#f5f7fb_0%,#dce2ec_46%,#bcc6d6_100%)] shadow-[0_20px_50px_rgba(0,0,0,0.85),inset_0_4px_16px_rgba(255,255,255,0.9),inset_0_-12px_28px_rgba(15,23,42,0.35)]">
              {/* Sculpted Lower Matte-Black Grip Core + Curved Bridge */}
              <svg
                viewBox="0 0 740 320"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                <defs>
                  <linearGradient id="dsCoreGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1b2029" />
                    <stop offset="55%" stopColor="#0e1117" />
                    <stop offset="100%" stopColor="#05070a" />
                  </linearGradient>
                  <pattern
                    id="dsMicroGrip"
                    width="10"
                    height="10"
                    patternUnits="userSpaceOnUse"
                  >
                    <circle cx="2.5" cy="2.5" r="0.85" fill="rgba(255,255,255,0.14)" />
                    <circle cx="7.5" cy="7.5" r="0.7" fill="rgba(255,255,255,0.1)" />
                  </pattern>
                </defs>
                {/* Center lower bridge curving around the two sticks */}
                <path
                  d="M 162 128 C 202 182, 238 200, 370 200 C 502 200, 538 182, 578 128 L 598 320 L 142 320 Z"
                  fill="url(#dsCoreGrad)"
                />
                {/* Outer left textured grip */}
                <path
                  d="M 0 148 C 46 184, 70 242, 96 320 L 0 320 Z"
                  fill="#0b0e14"
                />
                <path
                  d="M 0 148 C 46 184, 70 242, 96 320 L 0 320 Z"
                  fill="url(#dsMicroGrip)"
                />
                {/* Outer right textured grip */}
                <path
                  d="M 740 148 C 694 184, 670 242, 644 320 L 740 320 Z"
                  fill="#0b0e14"
                />
                <path
                  d="M 740 148 C 694 184, 670 242, 644 320 L 740 320 Z"
                  fill="url(#dsMicroGrip)"
                />
                {/* Soft inner wing rim shading */}
                <path
                  d="M 192 2 Q 212 96 226 142 Q 370 162 514 142 Q 528 96 548 2"
                  fill="none"
                  stroke="rgba(15,23,42,0.28)"
                  strokeWidth="3"
                />
              </svg>

              {/* Shell Foreground Grid: Left Wing | Center Touchpad & Sticks | Right Wing */}
              <div className="relative z-10 grid h-full grid-cols-[1fr_1.3fr_1fr] items-stretch px-3 sm:px-7 py-2 sm:py-3">
                {/* LEFT WHITE WING: Sculpted Matte-Black D-Pad */}
                <div className="flex flex-col items-center justify-center">
                  <div className="relative grid h-36 w-36 sm:h-44 sm:w-44 grid-cols-3 grid-rows-3 gap-1 rounded-full bg-[radial-gradient(circle_at_50%_50%,rgba(15,23,42,0.14)_0%,transparent_72%)] p-1.5">
                    <div />
                    <button
                      type="button"
                      aria-label="Up"
                      data-testid="pad-btn-up"
                      onClick={() => sendMenuNav('up')}
                      className={`flex items-center justify-center rounded-t-xl rounded-b-md border border-slate-600/80 bg-[linear-gradient(180deg,#303744_0%,#11151d_100%)] text-slate-100 shadow-[0_6px_10px_rgba(0,0,0,0.45),inset_0_1px_2px_rgba(255,255,255,0.28)] active:scale-95 ${
                        lastNavPulse === 'up' ? 'border-sky-400 text-sky-300 shadow-[0_0_14px_rgba(56,189,248,0.8)]' : ''
                      }`}
                    >
                      <ChevronUp className="h-6 w-6 stroke-[2.8]" />
                    </button>
                    <div />

                    <button
                      type="button"
                      aria-label="Left"
                      data-testid="pad-btn-left"
                      onClick={() => sendMenuNav('left')}
                      className={`flex items-center justify-center rounded-l-xl rounded-r-md border border-slate-600/80 bg-[linear-gradient(180deg,#303744_0%,#11151d_100%)] text-slate-100 shadow-[0_6px_10px_rgba(0,0,0,0.45),inset_0_1px_2px_rgba(255,255,255,0.28)] active:scale-95 ${
                        lastNavPulse === 'left' ? 'border-sky-400 text-sky-300 shadow-[0_0_14px_rgba(56,189,248,0.8)]' : ''
                      }`}
                    >
                      <ChevronLeft className="h-6 w-6 stroke-[2.8]" />
                    </button>
                    <div className="flex items-center justify-center rounded-md bg-slate-900/20">
                      <span className="h-2.5 w-2.5 rounded-full bg-slate-700/60" />
                    </div>
                    <button
                      type="button"
                      aria-label="Right"
                      data-testid="pad-btn-right"
                      onClick={() => sendMenuNav('right')}
                      className={`flex items-center justify-center rounded-r-xl rounded-l-md border border-slate-600/80 bg-[linear-gradient(180deg,#303744_0%,#11151d_100%)] text-slate-100 shadow-[0_6px_10px_rgba(0,0,0,0.45),inset_0_1px_2px_rgba(255,255,255,0.28)] active:scale-95 ${
                        lastNavPulse === 'right' ? 'border-sky-400 text-sky-300 shadow-[0_0_14px_rgba(56,189,248,0.8)]' : ''
                      }`}
                    >
                      <ChevronRight className="h-6 w-6 stroke-[2.8]" />
                    </button>

                    <div />
                    <button
                      type="button"
                      aria-label="Down"
                      data-testid="pad-btn-down"
                      onClick={() => sendMenuNav('down')}
                      className={`flex items-center justify-center rounded-b-xl rounded-t-md border border-slate-600/80 bg-[linear-gradient(180deg,#303744_0%,#11151d_100%)] text-slate-100 shadow-[0_6px_10px_rgba(0,0,0,0.45),inset_0_1px_2px_rgba(255,255,255,0.28)] active:scale-95 ${
                        lastNavPulse === 'down' ? 'border-sky-400 text-sky-300 shadow-[0_0_14px_rgba(56,189,248,0.8)]' : ''
                      }`}
                    >
                      <ChevronDown className="h-6 w-6 stroke-[2.8]" />
                    </button>
                    <div />
                  </div>
                </div>

                {/* CENTER: Glowing Light-Bar Swipe Touchpad + Speaker Grille + Dual Analog Sticks */}
                <div className="flex flex-col items-center justify-between gap-2 pb-1">
                  <div className="flex w-full items-start justify-center gap-2 pt-0.5">
                    {/* Tiny Create pill */}
                    <button
                      type="button"
                      aria-label="Cycle TV tab back"
                      onClick={() => sendMenuNav('l1')}
                      className="mt-2 h-6 w-2.5 rounded-full border border-slate-400/80 bg-gradient-to-b from-white to-slate-300 shadow-sm active:scale-90"
                    />

                    {/* Sculpted White Swipe Touchpad with Electric Blue Side Light Bars */}
                    <div
                      onPointerDown={handleSwipeStart}
                      onPointerMove={handleSwipeMove}
                      onPointerUp={handleSwipeEnd}
                      onPointerCancel={handleSwipeEnd}
                      className="relative flex h-24 sm:h-28 flex-1 max-w-[235px] flex-col items-center justify-center rounded-b-[26px] rounded-t-lg border border-slate-300/90 bg-[linear-gradient(180deg,#f7f9fc_0%,#e4eaf2_76%,#cdd6e3_100%)] shadow-[inset_0_2px_4px_rgba(255,255,255,0.95),0_8px_18px_rgba(0,0,0,0.4),0_0_16px_rgba(37,99,235,0.55)] touch-none cursor-grab active:cursor-grabbing"
                    >
                      {/* Blue Glowing Light-Bar Strips */}
                      <span className="pointer-events-none absolute left-0 top-1 bottom-4 w-1.5 rounded-full bg-blue-500 shadow-[0_0_12px_3px_rgba(59,130,246,0.95)]" />
                      <span className="pointer-events-none absolute right-0 top-1 bottom-4 w-1.5 rounded-full bg-blue-500 shadow-[0_0_12px_3px_rgba(59,130,246,0.95)]" />
                      <span className="pointer-events-none absolute bottom-0 left-1/2 h-1 w-14 -translate-x-1/2 rounded-full bg-sky-300 shadow-[0_0_14px_3px_rgba(56,189,248,0.95)]" />

                      <span className="pointer-events-none font-display text-[10px] sm:text-xs font-black uppercase tracking-[0.2em] text-slate-600/90">
                        SWIPE PAD
                      </span>
                      <span className="pointer-events-none mt-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-400">
                        Slide to move on TV
                      </span>
                    </div>

                    {/* Tiny Options pill */}
                    <button
                      type="button"
                      aria-label="Cycle TV tab forward"
                      onClick={() => sendMenuNav('r1')}
                      className="mt-2 h-6 w-2.5 rounded-full border border-slate-400/80 bg-gradient-to-b from-white to-slate-300 shadow-sm active:scale-90"
                    />
                  </div>

                  {/* Speaker Dot Grille */}
                  <div className="flex flex-col items-center gap-1 -mt-0.5">
                    <div className="flex gap-1.5">
                      {[0, 1, 2, 3, 4].map((d) => (
                        <span key={`sr1-${d}`} className="h-1.5 w-1.5 rounded-full bg-black/85 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18)]" />
                      ))}
                    </div>
                    <div className="flex gap-1.5">
                      {[0, 1, 2, 3, 4].map((d) => (
                        <span key={`sr2-${d}`} className="h-1.5 w-1.5 rounded-full bg-black/85 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18)]" />
                      ))}
                    </div>
                  </div>

                  {/* Dual Textured Analog Thumbsticks */}
                  <div className="flex w-full items-center justify-around px-1 sm:px-3 pt-1">
                    <DualSenseThumbstick
                      label="Left navigation stick"
                      onDirection={(dir) => sendMenuNav(dir)}
                      onTap={() => sendMenuNav('confirm')}
                    />
                    <DualSenseThumbstick
                      label="Right tab stick"
                      onDirection={(dir) => {
                        if (dir === 'left') sendMenuNav('l1');
                        else if (dir === 'right') sendMenuNav('r1');
                        else sendMenuNav(dir);
                      }}
                      onTap={() => {
                        hapticTap(16);
                        onSendAction({ type: 'tv_start_drive', ts: Date.now() });
                      }}
                    />
                  </div>
                </div>

                {/* RIGHT WHITE WING: Glossy Matte-Black Diamond Face Buttons */}
                <div className="flex flex-col items-center justify-center">
                  <div className="relative grid h-36 w-36 sm:h-44 sm:w-44 grid-cols-3 grid-rows-3 gap-1">
                    <div />
                    <button
                      type="button"
                      data-testid="pad-btn-3d"
                      onClick={() => {
                        hapticTap(16);
                        onSendAction({ type: 'tv_view_3d', ts: Date.now() });
                      }}
                      className="flex flex-col items-center justify-center rounded-full border border-slate-500/80 bg-[radial-gradient(circle_at_35%_28%,#3b4351,#14181f_70%,#06080b)] text-emerald-300 shadow-[0_6px_12px_rgba(0,0,0,0.6),inset_0_1px_2px_rgba(255,255,255,0.3)] active:scale-90"
                    >
                      <Triangle className="h-5 w-5 stroke-[2.2]" />
                      <span className="text-[8px] font-black uppercase leading-none text-slate-200">
                        3D
                      </span>
                    </button>
                    <div />

                    <button
                      type="button"
                      data-testid="pad-btn-drive"
                      onClick={() => {
                        hapticTap(20);
                        onSendAction({ type: 'tv_start_drive', ts: Date.now() });
                      }}
                      className="flex flex-col items-center justify-center rounded-full border border-emerald-400/75 bg-[radial-gradient(circle_at_35%_28%,#1d4b3c,#0e241d_72%,#060d0b)] text-emerald-200 shadow-[0_6px_12px_rgba(0,0,0,0.6),0_0_14px_rgba(16,185,129,0.4),inset_0_1px_2px_rgba(255,255,255,0.3)] active:scale-90"
                    >
                      <Square className="h-4 w-4 stroke-[2.4]" />
                      <span className="text-[8px] font-black uppercase leading-none mt-0.5 text-emerald-100">
                        DRIVE
                      </span>
                    </button>
                    <div />
                    <button
                      type="button"
                      data-testid="pad-btn-back"
                      onClick={() => sendMenuNav('back')}
                      className={`flex flex-col items-center justify-center rounded-full border border-slate-500/80 bg-[radial-gradient(circle_at_35%_28%,#3b4351,#14181f_70%,#06080b)] text-rose-300 shadow-[0_6px_12px_rgba(0,0,0,0.6),inset_0_1px_2px_rgba(255,255,255,0.3)] active:scale-90 ${
                        lastNavPulse === 'back' ? 'border-rose-400 shadow-[0_0_16px_rgba(244,63,94,0.85)]' : ''
                      }`}
                    >
                      <Circle className="h-4 w-4 stroke-[2.4]" />
                      <span className="text-[8px] font-black uppercase leading-none mt-0.5 text-slate-200">
                        BACK
                      </span>
                    </button>

                    <div />
                    <button
                      type="button"
                      data-testid="pad-btn-select"
                      onClick={() => sendMenuNav('confirm')}
                      className={`flex flex-col items-center justify-center rounded-full border border-sky-300/90 bg-[radial-gradient(circle_at_35%_28%,#2b5876,#10253a_72%,#060c14)] text-sky-200 shadow-[0_6px_12px_rgba(0,0,0,0.6),0_0_18px_rgba(56,189,248,0.5),inset_0_1px_2px_rgba(255,255,255,0.35)] active:scale-90 ${
                        lastNavPulse === 'confirm' ? 'border-white shadow-[0_0_24px_rgba(56,189,248,0.95)]' : ''
                      }`}
                    >
                      <X className="h-5 w-5 stroke-[2.8]" />
                      <span className="text-[8px] font-black uppercase leading-none text-white">
                        OK
                      </span>
                    </button>
                    <div />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </main>

        <div className="pb-1.5 text-center text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
          Pick cars, maps &amp; friends on TV · Auto-switches to Steering &amp; Pedals when you Drive
        </div>

        {/* Automatic Phone Keyboard Sheet (ONLY appears when TV asks for a Friend ID) */}
        {promptFriendId && (
          <div
            data-testid="phone-friend-id-sheet"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          >
            <form
              onSubmit={handleSubmitFriendId}
              className="w-full max-w-sm rounded-3xl border border-sky-400/60 bg-[#0c1628] p-5 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-black uppercase tracking-wide text-white">
                  Type Friend’s Player ID
                </h2>
                <button
                  type="button"
                  onClick={() => sendMenuNav('back')}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-1 text-xs font-bold text-slate-300">
                Enter the ID shown on your friend’s screen and send it straight to your TV.
              </p>
              <input
                type="text"
                autoFocus
                value={friendIdDraft}
                onChange={(e) => setFriendIdDraft(e.target.value.toUpperCase())}
                placeholder="e.g. AB12CD34"
                maxLength={24}
                className="mt-4 h-12 w-full rounded-xl border border-sky-400/50 bg-[#050b16] px-4 font-mono text-base font-black uppercase tracking-widest text-white placeholder:text-slate-500 focus:border-sky-300 focus:outline-none"
              />
              <div className="mt-4 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => sendMenuNav('back')}
                  className="h-11 flex-1 rounded-xl border border-white/20 bg-white/10 text-xs font-extrabold uppercase text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-500 text-xs font-black uppercase text-slate-950"
                >
                  <Send className="h-4 w-4" />
                  <span>Send to TV</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // MODE A2: 3D SHOWROOM PAD (active while TV is showing the light 3D showroom)
  // ============================================================================
  if (tvScreenMode === 'view3d') {
    return (
      <div
        data-testid="phone-tv-showroom-pad"
        onPointerDown={triggerLandscapeLock}
        className="fixed inset-0 z-40 flex flex-col justify-between overflow-hidden bg-gradient-to-b from-[#0b1322] via-[#080e18] to-[#05080f] text-white select-none"
      >
        <header className="flex items-center justify-between gap-2 border-b border-sky-400/20 bg-[#0d172a] px-4 py-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              hapticTap(14);
              onSendAction({ type: 'tv_return_console_home', ts: Date.now() });
            }}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-black uppercase text-white active:scale-95"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Back to Menu</span>
          </button>

          <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-sky-300">
            <Eye className="h-4 w-4" />
            <span>3D Showroom Pad</span>
          </div>

          <button
            type="button"
            onClick={onDisconnect}
            className="flex h-9 items-center gap-1 rounded-xl border border-red-400/50 bg-red-500/20 px-3 text-[11px] font-extrabold uppercase text-red-200"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </header>

        <main className="flex flex-1 flex-col justify-center gap-4 p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/15 bg-[#0d1729] p-4">
            <button
              type="button"
              aria-label="Previous car"
              onClick={() => handleSelectCarByIndex(activeCarIdx - 1)}
              className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white active:scale-95"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <div className="text-center min-w-0">
              <div className="text-[10px] font-black uppercase tracking-widest text-sky-300">
                Active Showroom Car
              </div>
              <div className="truncate font-display text-lg font-black uppercase text-white">
                {activeCar?.name || telemetry?.vehicleLabel || 'Active Car'}
              </div>
            </div>
            <button
              type="button"
              aria-label="Next car"
              onClick={() => handleSelectCarByIndex(activeCarIdx + 1)}
              className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white active:scale-95"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                hapticTap(12);
                onSendAction({ type: 'cycle_garage_camera', ts: Date.now() });
              }}
              className="flex h-14 items-center justify-center gap-2 rounded-2xl border border-white/20 bg-[#10203a] font-display text-sm font-black uppercase text-white active:scale-95"
            >
              <Camera className="h-5 w-5 text-sky-300" />
              <span>Rotate Angle</span>
            </button>
            <button
              type="button"
              onClick={() => {
                hapticTap(12);
                onSendAction({ type: 'reset_garage_camera', ts: Date.now() });
              }}
              className="flex h-14 items-center justify-center gap-2 rounded-2xl border border-white/20 bg-[#10203a] font-display text-sm font-black uppercase text-white active:scale-95"
            >
              <RotateCcw className="h-5 w-5 text-amber-300" />
              <span>Reset View</span>
            </button>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {TIME_MODES.map((tm) => (
              <button
                key={tm.id}
                type="button"
                onClick={() => {
                  hapticTap(10);
                  setGarageTimeMode(tm.id);
                  onSendAction({ type: 'set_garage_time', mode: tm.id, ts: Date.now() });
                }}
                className={`flex h-11 items-center justify-center gap-1 rounded-xl border text-xs font-extrabold uppercase ${
                  garageTimeMode === tm.id
                    ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                    : 'border-white/15 bg-white/5 text-slate-300'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                <span>{tm.label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              hapticTap(20);
              onSendAction({ type: 'tv_start_drive', ts: Date.now() });
            }}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 font-display text-base font-black uppercase tracking-wider text-slate-950 shadow-xl active:scale-[0.98]"
          >
            <Play className="h-5 w-5 fill-slate-950" />
            <span>Drive Now on TV</span>
          </button>
        </main>
      </div>
    );
  }

  // ============================================================================
  // MODE B: SCULPTED CURVED COCKPIT DRIVING CONTROLLER
  // ============================================================================
  const speedDisplay = telemetry ? Math.round(telemetry.speedKmh) : 0;
  const activeGearLabel = telemetry?.gearLabel || input.gear;
  const gaugeLitCount = Math.max(
    1,
    Math.min(
      26,
      Math.round(
        (Math.min(1, speedDisplay / 180) * 0.72 +
          input.throttle * 0.28 +
          (input.boost ? 0.22 : 0)) *
          26,
      ),
    ),
  );
  // Arc puck position along SVG curve (center 42, 160, radius 124)
  const puckAngleDeg = steerClamped * 44;
  const puckAngleRad = (puckAngleDeg * Math.PI) / 180;
  const svgPuckX = 42 + Math.cos(puckAngleRad) * 124;
  const svgPuckY = 160 + Math.sin(puckAngleRad) * 124;

  const arcRibIndices = Array.from({ length: 18 }, (_, i) => i);
  const rpmSegments = Array.from({ length: 26 }, (_, i) => {
    const t = i / 25; // 0 bottom (red) -> 1 top (cyan)
    const deg = 46 - t * 92;
    const rad = (deg * Math.PI) / 180;
    const x1 = 42 + Math.cos(rad) * 184;
    const y1 = 160 + Math.sin(rad) * 184;
    const x2 = 42 + Math.cos(rad) * 204;
    const y2 = 160 + Math.sin(rad) * 204;
    const color =
      t < 0.24
        ? '#f97316'
        : t < 0.45
          ? '#facc15'
          : t < 0.68
            ? '#4ade80'
            : '#22d3ee';
    return { i, x1, y1, x2, y2, color, lit: i < gaugeLitCount };
  });

  if (isDrivingMode && isOnFootLive && !forceDrivePadOverride) {
    const updateFootStick = (clientX: number, clientY: number, el: HTMLDivElement) => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width * 0.5;
      const cy = r.top + r.height * 0.5;
      const maxR = Math.max(24, Math.min(r.width, r.height) * 0.42);
      const dx = Math.max(-1, Math.min(1, (clientX - cx) / maxR));
      const dy = Math.max(-1, Math.min(1, (clientY - cy) / maxR));
      setFootStick({ x: dx, y: dy });
      onSendAction({ type: 'on_foot_move', x: dx, y: -dy, run: onFootRun, ts: Date.now() });
    };
    const resetFootStick = () => {
      footMovePtrRef.current = null;
      setFootStick({ x: 0, y: 0 });
      onSendAction({ type: 'on_foot_move', x: 0, y: 0, run: false, ts: Date.now() });
    };

    return (
      <div
        data-testid="phone-tv-onfoot-pad"
        onPointerDown={triggerLandscapeLock}
        className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-[#060c18] text-white select-none touch-none"
      >
        {/* Top bar */}
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-white/15 bg-[#091324] px-3">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-sky-300">
            <Gamepad2 className="h-4 w-4" />
            <span>On-Foot PC Pad</span>
            <span className="rounded bg-emerald-500/20 border border-emerald-400/40 px-1.5 py-0.5 text-[9px] text-emerald-300">
              LIVE
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setForceDrivePadOverride(true)}
              className="rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-[10px] font-black uppercase text-slate-200"
            >
              Car Pad
            </button>
            <button
              type="button"
              onClick={() => onSendAction({ type: 'return_garage', ts: Date.now() })}
              className="rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-[10px] font-black uppercase text-slate-200"
            >
              Garage
            </button>
          </div>
        </div>

        {/* Main PC Controller Surface */}
        <div className="grid flex-1 grid-cols-[1fr_auto_1fr] items-center gap-3 p-4">
          {/* Left: Walk / Run Analog Stick */}
          <div className="flex flex-col items-center justify-center gap-2">
            <div
              role="application"
              aria-label="Walk joystick"
              onPointerDown={(e) => {
                e.preventDefault();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
                footMovePtrRef.current = e.pointerId;
                updateFootStick(e.clientX, e.clientY, e.currentTarget);
              }}
              onPointerMove={(e) => {
                if (footMovePtrRef.current !== e.pointerId) return;
                updateFootStick(e.clientX, e.clientY, e.currentTarget);
              }}
              onPointerUp={resetFootStick}
              onPointerCancel={resetFootStick}
              className="relative flex h-44 w-44 items-center justify-center rounded-full border-2 border-sky-400/45 bg-[#0b182c]"
            >
              <div
                className="h-16 w-16 rounded-full border-2 border-sky-300 bg-sky-500/35"
                style={{
                  transform: `translate(${footStick.x * 52}px, ${footStick.y * 52}px)`,
                }}
              />
            </div>
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-300">
              Move · Drag
            </span>
          </div>

          {/* Center Actions: Enter Car + Sprint + Doors */}
          <div className="flex flex-col items-center gap-2.5">
            <button
              type="button"
              data-testid="onfoot-enter-car-btn"
              onClick={() => {
                hapticTap(16);
                onSendAction({ type: 'toggle_enter_exit_car', ts: Date.now() });
              }}
              className="flex items-center gap-1.5 rounded-xl border border-emerald-400 bg-emerald-500 px-5 py-3 text-xs font-black uppercase tracking-wider text-slate-950 active:scale-95"
            >
              <Car className="h-4 w-4" />
              <span>{telemetry?.nearDriverDoor ? 'Enter Car' : 'Car'}</span>
            </button>

            <button
              type="button"
              aria-pressed={onFootRun}
              onClick={() => {
                hapticTap(10);
                setOnFootRun((r) => !r);
              }}
              className={`rounded-xl border px-4 py-2 text-[11px] font-black uppercase tracking-wider active:scale-95 ${
                onFootRun
                  ? 'border-amber-400 bg-amber-500/35 text-amber-100'
                  : 'border-white/20 bg-[#0d1a2d] text-slate-300'
              }`}
            >
              {onFootRun ? 'Sprint: ON' : 'Sprint'}
            </button>

            <button
              type="button"
              onClick={() => commitInput({ doorsOpen: !input.doorsOpen })}
              className={`rounded-xl border px-4 py-2 text-[11px] font-black uppercase tracking-wider active:scale-95 ${
                input.doorsOpen
                  ? 'border-sky-400 bg-sky-500/30 text-sky-100'
                  : 'border-white/20 bg-[#0d1a2d] text-slate-300'
              }`}
            >
              {input.doorsOpen ? 'Close Doors' : 'Open Doors'}
            </button>
          </div>

          {/* Right: Camera Look Swipe Trackpad */}
          <div className="flex flex-col items-center justify-center gap-2">
            <div
              role="application"
              aria-label="Camera look pad"
              onPointerDown={(e) => {
                e.preventDefault();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
                footLookPtrRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
              }}
              onPointerMove={(e) => {
                const cur = footLookPtrRef.current;
                if (!cur || cur.id !== e.pointerId) return;
                const dx = e.clientX - cur.x;
                const dy = e.clientY - cur.y;
                cur.x = e.clientX;
                cur.y = e.clientY;
                onSendAction({ type: 'on_foot_orbit', dx, dy, ts: Date.now() });
              }}
              onPointerUp={() => {
                footLookPtrRef.current = null;
              }}
              onPointerCancel={() => {
                footLookPtrRef.current = null;
              }}
              className="flex h-44 w-44 flex-col items-center justify-center rounded-2xl border-2 border-white/20 bg-[#0b182c]"
            >
              <Eye className="h-8 w-8 text-sky-300/75" />
              <span className="mt-1 text-[10px] font-black uppercase tracking-widest text-slate-300">
                Look · Swipe
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="phone-tv-controller"
      onPointerDown={triggerLandscapeLock}
      className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-[radial-gradient(ellipse_at_18%_52%,#112a40_0%,#07111e_44%,#03070e_100%)] text-white select-none touch-none"
    >
      {/* Subtle Ambient Right-Pedal Glow */}
      <div className="pointer-events-none fixed -bottom-16 right-8 h-64 w-80 rounded-full bg-emerald-500/10 blur-3xl" />
      <div className="pointer-events-none fixed bottom-4 right-44 h-44 w-56 rounded-full bg-red-500/10 blur-3xl" />

      {portraitWarn && (
        <div className="relative z-30 flex items-center justify-between gap-2 border-b border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[10px] font-bold text-amber-200 shrink-0">
          <span>Turn phone sideways (landscape) for wider steering &amp; pedals</span>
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

      {/* CITY JUMP DRAWER */}
      {cityPickerOpen && (
        <div className="absolute top-16 left-1/2 z-40 -translate-x-1/2 flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-sky-400/50 bg-[#081526]/95 px-3 py-2 shadow-2xl">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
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
              className="rounded-lg border border-sky-400/40 bg-sky-500/20 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-500/35 active:scale-95"
            >
              {city.label}
            </button>
          ))}
        </div>
      )}

      {/* MAIN SCULPTED COCKPIT STAGE */}
      <div className="relative flex flex-1 items-stretch justify-between gap-1 px-1 sm:px-3 py-1 min-h-0">
        {/* ================= LEFT WING: SCULPTED METALLIC STEER ARC ================= */}
        <section
          aria-label="Steering arc"
          className="relative flex h-full w-[40%] max-w-[330px] shrink-0 items-center justify-start"
        >
          {/* Steer Mode Toggle */}
          <button
            type="button"
            aria-label={steerStyle === 'arc' ? 'Switch to steer arrows' : 'Switch to steer arc'}
            onClick={() => {
              commitInput({ steer: 0 });
              setSteerStyle((s) => (s === 'arc' ? 'arrows' : 'arc'));
            }}
            className="absolute top-1.5 left-2 z-30 flex items-center gap-1 rounded-full border border-sky-400/45 bg-[#091829]/90 px-2.5 py-1 text-[9px] font-black uppercase tracking-wider text-sky-200 active:scale-95"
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
              className="relative h-full w-full touch-none cursor-grab active:cursor-grabbing"
            >
              <svg
                viewBox="0 0 280 320"
                preserveAspectRatio="xMinYMid meet"
                className="pointer-events-none h-full w-full"
              >
                <defs>
                  <linearGradient id="arcMetalGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#465363" />
                    <stop offset="35%" stopColor="#1e2733" />
                    <stop offset="70%" stopColor="#35404f" />
                    <stop offset="100%" stopColor="#0f151f" />
                  </linearGradient>
                  <linearGradient id="arcTrackGlow" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#22d3ee" />
                    <stop offset="50%" stopColor="#60a5fa" />
                    <stop offset="100%" stopColor="#818cf8" />
                  </linearGradient>
                  <radialGradient id="puckGlow" cx="45%" cy="40%" r="58%">
                    <stop offset="0%" stopColor="#ecfeff" />
                    <stop offset="35%" stopColor="#22d3ee" />
                    <stop offset="78%" stopColor="#0284c7" />
                    <stop offset="100%" stopColor="#1d4ed8" />
                  </radialGradient>
                  <filter id="cyanBlur" x="-40%" y="-40%" width="180%" height="180%">
                    <feGaussianBlur stdDeviation="5" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                {/* Outer Machined Gunmetal Housing Arc */}
                <path
                  d="M 0 12 A 168 168 0 0 1 0 308 L 0 270 A 130 130 0 0 0 0 50 Z"
                  fill="url(#arcMetalGrad)"
                  stroke="rgba(148,163,184,0.45)"
                  strokeWidth="1.5"
                />

                {/* Top & Bottom Radial Grip Ribs */}
                {arcRibIndices.map((idx) => {
                  const isTop = idx < 9;
                  const local = isTop ? idx : idx - 9;
                  const deg = isTop ? -72 + local * 5.6 : 26 + local * 5.6;
                  const rad = (deg * Math.PI) / 180;
                  const rx1 = 42 + Math.cos(rad) * 140;
                  const ry1 = 160 + Math.sin(rad) * 140;
                  const rx2 = 42 + Math.cos(rad) * 165;
                  const ry2 = 160 + Math.sin(rad) * 165;
                  return (
                    <line
                      key={`rib-${idx}`}
                      x1={rx1}
                      y1={ry1}
                      x2={rx2}
                      y2={ry2}
                      stroke="rgba(9,13,20,0.75)"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                    />
                  );
                })}

                {/* Glowing Track Backplate */}
                <path
                  d="M 102 44 A 132 132 0 0 1 102 276"
                  fill="none"
                  stroke="rgba(14,165,233,0.18)"
                  strokeWidth="34"
                  strokeLinecap="round"
                />

                {/* Outer Glowing Indigo/Cyan Ring */}
                <path
                  d="M 118 32 A 150 150 0 0 1 118 288"
                  fill="none"
                  stroke="url(#arcTrackGlow)"
                  strokeWidth="3.2"
                  filter="url(#cyanBlur)"
                />

                {/* Main Inner Glowing Steer Guide Rail */}
                <path
                  d="M 96 50 A 124 124 0 0 1 96 270"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="5"
                  strokeLinecap="round"
                  filter="url(#cyanBlur)"
                />

                {/* Fine Radial Tick Scale inside channel */}
                {Array.from({ length: 32 }, (_, k) => {
                  const deg = -54 + (k / 31) * 108;
                  const rad = (deg * Math.PI) / 180;
                  const tx1 = 42 + Math.cos(rad) * 108;
                  const ty1 = 160 + Math.sin(rad) * 108;
                  const tx2 = 42 + Math.cos(rad) * 138;
                  const ty2 = 160 + Math.sin(rad) * 138;
                  return (
                    <line
                      key={`tick-${k}`}
                      x1={tx1}
                      y1={ty1}
                      x2={tx2}
                      y2={ty2}
                      stroke="rgba(186,230,253,0.28)"
                      strokeWidth="1.2"
                    />
                  );
                })}

                {/* Top & Bottom Bidirectional Curved Arrow Tips */}
                <polygon points="103,44 114,58 95,59" fill="#bae6fd" />
                <polygon points="103,276 114,262 95,261" fill="#bae6fd" />

                {/* Curved Segmented RPM / Speed / Boost Gauge */}
                <path
                  d="M 164 46 A 208 208 0 0 1 164 274"
                  fill="none"
                  stroke="rgba(15,23,42,0.8)"
                  strokeWidth="14"
                  strokeLinecap="round"
                />
                {rpmSegments.map((seg) => (
                  <line
                    key={`rpm-${seg.i}`}
                    x1={seg.x1}
                    y1={seg.y1}
                    x2={seg.x2}
                    y2={seg.y2}
                    stroke={seg.lit ? seg.color : 'rgba(148,163,184,0.16)'}
                    strokeWidth="4.2"
                    strokeLinecap="round"
                  />
                ))}

                {/* Labels tucked inside the left dark bowl */}
                <text
                  x="16"
                  y="108"
                  fill="#cbd5e1"
                  fontSize="10"
                  fontWeight="800"
                  letterSpacing="0.8"
                >
                  ◀ STEER
                </text>
                <text
                  x="26"
                  y="120"
                  fill="#94a3b8"
                  fontSize="9"
                  fontWeight="700"
                >
                  LEFT
                </text>
                <text
                  x="16"
                  y="164"
                  fill="#f8fafc"
                  fontSize="13"
                  fontWeight="900"
                  letterSpacing="1.2"
                >
                  STEER ARC
                </text>
                <text
                  x="16"
                  y="214"
                  fill="#cbd5e1"
                  fontSize="10"
                  fontWeight="800"
                  letterSpacing="0.8"
                >
                  STEER ▶
                </text>
                <text
                  x="26"
                  y="226"
                  fill="#94a3b8"
                  fontSize="9"
                  fontWeight="700"
                >
                  RIGHT
                </text>

                {/* Draggable Glowing Cyan Thumb Puck */}
                <g
                  transform={`translate(${svgPuckX.toFixed(1)}, ${svgPuckY.toFixed(1)})`}
                  filter="url(#cyanBlur)"
                >
                  <circle r="30" fill="rgba(34,211,238,0.28)" stroke="#a5f3fc" strokeWidth="2.5" />
                  <circle r="22" fill="url(#puckGlow)" stroke="#e0f2fe" strokeWidth="2" />
                  <circle r="11" fill="rgba(255,255,255,0.22)" />
                </g>
              </svg>
            </div>
          ) : (
            <div className="flex w-full items-center justify-center gap-2.5 pl-2 pt-4">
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
                className={`flex h-28 flex-1 flex-col items-center justify-center rounded-2xl border-2 font-display font-black transition-all touch-none ${
                  input.steer < -0.2
                    ? 'scale-95 border-cyan-300 bg-cyan-500/35 text-white shadow-[0_0_24px_rgba(34,211,238,0.75)]'
                    : 'border-sky-400/45 bg-[#0c1d33] text-sky-200'
                }`}
              >
                <span className="text-3xl leading-none">◀</span>
                <span className="mt-1 text-[10px] uppercase tracking-wider">Left</span>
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
                className={`flex h-28 flex-1 flex-col items-center justify-center rounded-2xl border-2 font-display font-black transition-all touch-none ${
                  input.steer > 0.2
                    ? 'scale-95 border-cyan-300 bg-cyan-500/35 text-white shadow-[0_0_24px_rgba(34,211,238,0.75)]'
                    : 'border-sky-400/45 bg-[#0c1d33] text-sky-200'
                }`}
              >
                <span className="text-3xl leading-none">▶</span>
                <span className="mt-1 text-[10px] uppercase tracking-wider">Right</span>
              </button>
            </div>
          )}
        </section>

        {/* ================= CENTER COLUMN: ANGLED HUD + COCKPIT DOCK ================= */}
        <section className="flex flex-1 min-w-0 flex-col items-center justify-between py-0.5 gap-1.5 z-20">
          {/* Sculpted Angled Trapezoid Status HUD */}
          <div className="w-full max-w-[330px] flex flex-col items-center gap-1.5">
            <div
              className="relative w-full border-b-2 border-cyan-300/80 bg-[linear-gradient(180deg,rgba(14,38,62,0.92)_0%,rgba(6,17,30,0.94)_100%)] px-4 sm:px-6 py-1.5 text-center shadow-[0_6px_26px_rgba(34,211,238,0.35)]"
              style={{ clipPath: 'polygon(0 0, 100% 0, 91% 100%, 9% 100%)' }}
            >
              <div className="flex items-center justify-center gap-1.5">
                <Wifi className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                <span className="truncate font-display text-[11px] sm:text-xs font-black uppercase tracking-wider text-white">
                  TV CONNECTED · {syncedProfile?.displayName || 'PLAYER 1'}
                </span>
              </div>
              <div className="mt-0.5 flex items-center justify-center gap-2 text-[10px] font-bold text-slate-200 tabular-nums">
                <div className="flex items-end gap-0.5 h-3 shrink-0">
                  {[1, 2, 3, 4, 5].map((b) => (
                    <span
                      key={b}
                      className={`w-1 rounded-xs ${b <= signalBars ? 'bg-emerald-400' : 'bg-white/20'}`}
                      style={{ height: `${b * 2 + 2}px` }}
                    />
                  ))}
                </div>
                <span>
                  GEAR: <strong className="text-white">{activeGearLabel}</strong>
                </span>
                <span className="text-cyan-300 font-black">{speedDisplay} KM/H</span>
                <span className="text-emerald-300">
                  {remoteState.latencyMs !== null
                    ? `${remoteState.latencyMs}ms`
                    : remoteState.p2pActive
                      ? 'P2P'
                      : 'LIVE'}
                </span>
              </div>
            </div>

            {/* Compact Quick Action Chips */}
            <div className="flex flex-wrap items-center justify-center gap-1">
              <button
                type="button"
                aria-label="Toggle engine ignition"
                onClick={() => onSendAction({ type: 'toggle_ignition', ts: Date.now() })}
                className={`flex h-7 items-center gap-1 rounded-lg border px-2 text-[9px] font-black uppercase active:scale-95 ${
                  telemetry?.engineState === 'running'
                    ? 'border-emerald-400/80 bg-emerald-500/25 text-emerald-100'
                    : 'border-amber-400/70 bg-amber-500/20 text-amber-100'
                }`}
              >
                <KeyRound className="h-3 w-3" />
                <span>{telemetry?.engineState === 'running' ? 'ON' : 'ENG'}</span>
              </button>

              <button
                type="button"
                aria-label="Cycle TV camera view"
                onClick={() => {
                  const nextCam = (input.driveCameraIdx + 1) % 3;
                  commitInput({ driveCameraIdx: nextCam });
                }}
                className="flex h-7 items-center gap-1 rounded-lg border border-white/20 bg-[#0d1c30]/90 px-2 text-[9px] font-black uppercase text-slate-200 active:scale-95"
              >
                <Camera className="h-3 w-3 text-sky-300" />
                <span>Cam {input.driveCameraIdx + 1}</span>
              </button>

              <button
                type="button"
                aria-label="Change city on TV"
                onClick={() => setCityPickerOpen((prev) => !prev)}
                className="flex h-7 items-center gap-1 rounded-lg border border-white/20 bg-[#0d1c30]/90 px-2 text-[9px] font-black uppercase text-slate-200 active:scale-95"
              >
                <MapPin className="h-3 w-3 text-amber-300" />
                <span>City</span>
              </button>

              <button
                type="button"
                aria-label="Return to TV Garage"
                onClick={() => onSendAction({ type: 'return_garage', ts: Date.now() })}
                className="flex h-7 items-center gap-1 rounded-lg border border-sky-400/45 bg-sky-500/15 px-2 text-[9px] font-black uppercase text-sky-200 active:scale-95"
              >
                <Warehouse className="h-3 w-3" />
                <span>Garage</span>
              </button>

              {telemetry?.isFlipped && (
                <button
                  type="button"
                  aria-label="Unflip car"
                  onClick={() => onSendAction({ type: 'unflip_vehicle', ts: Date.now() })}
                  className="flex h-7 items-center gap-1 rounded-lg border border-amber-400 bg-amber-500/25 px-2 text-[9px] font-black uppercase text-amber-100 active:scale-95"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Flip</span>
                </button>
              )}

              <button
                type="button"
                aria-label="Disconnect TV controller"
                onClick={onDisconnect}
                className="flex h-7 items-center gap-1 rounded-lg border border-red-400/50 bg-red-500/20 px-2 text-[9px] font-black uppercase text-red-200 active:scale-95"
              >
                <LogOut className="h-3 w-3" />
              </button>
            </div>
          </div>

          {/* Lower Center Dock: Gears + P-Brake + Lights + Hazard + Horn */}
          <div className="flex flex-col items-center gap-1.5 w-full max-w-[300px] pb-1">
            <div className="flex items-center justify-center gap-1 rounded-xl border border-slate-500/40 bg-[#071222]/90 p-1 shadow-lg">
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
                    className={`flex h-8 w-8 items-center justify-center rounded-lg font-display text-xs font-black transition-colors active:scale-95 ${
                      active
                        ? g === 'R'
                          ? 'bg-red-600 text-white shadow-[0_0_12px_rgba(239,68,68,0.65)]'
                          : 'bg-cyan-400 text-slate-950 shadow-[0_0_12px_rgba(34,211,238,0.65)]'
                        : 'bg-white/8 text-slate-300'
                    }`}
                  >
                    {g}
                  </button>
                );
              })}

              {input.gear === 'M' && (
                <div className="flex items-center gap-0.5 pl-1 border-l border-white/15">
                  <button
                    type="button"
                    aria-label="Shift down"
                    onClick={() =>
                      commitInput({ manualGear: Math.max(1, input.manualGear - 1) })
                    }
                    className="flex h-7 w-6 items-center justify-center rounded bg-white/12 text-xs font-black"
                  >
                    -
                  </button>
                  <span className="w-4 text-center font-mono text-[11px] font-black text-cyan-300">
                    {input.manualGear}
                  </span>
                  <button
                    type="button"
                    aria-label="Shift up"
                    onClick={() =>
                      commitInput({ manualGear: Math.min(8, input.manualGear + 1) })
                    }
                    className="flex h-7 w-6 items-center justify-center rounded bg-white/12 text-xs font-black"
                  >
                    +
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1">
              <button
                type="button"
                aria-label="Handbrake"
                aria-pressed={input.handbrake}
                onClick={() => commitInput({ handbrake: !input.handbrake })}
                className={`h-7 rounded-lg border px-2 text-[9px] font-black uppercase active:scale-95 ${
                  input.handbrake
                    ? 'border-red-400 bg-red-500/35 text-red-100 shadow-[0_0_12px_rgba(248,113,113,0.55)]'
                    : 'border-white/20 bg-[#0d1a2d] text-slate-300'
                }`}
              >
                P-BRAKE
              </button>
              <button
                type="button"
                aria-label="Low beam headlights"
                aria-pressed={input.lowBeam}
                onClick={() => commitInput({ lowBeam: !input.lowBeam })}
                className={`flex h-7 items-center gap-0.5 rounded-lg border px-2 text-[9px] font-black uppercase active:scale-95 ${
                  input.lowBeam
                    ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                    : 'border-white/20 bg-[#0d1a2d] text-slate-300'
                }`}
              >
                <Lightbulb className="h-3 w-3" />
                <span>LOW</span>
              </button>
              <button
                type="button"
                aria-label="High beam headlights"
                aria-pressed={input.highBeam}
                onClick={() => commitInput({ highBeam: !input.highBeam })}
                className={`flex h-7 items-center gap-0.5 rounded-lg border px-2 text-[9px] font-black uppercase active:scale-95 ${
                  input.highBeam
                    ? 'border-sky-400 bg-sky-500/25 text-sky-100'
                    : 'border-white/20 bg-[#0d1a2d] text-slate-300'
                }`}
              >
                <Lightbulb className="h-3 w-3" />
                <span>HIGH</span>
              </button>
              <button
                type="button"
                aria-label="Left turn signal"
                aria-pressed={input.leftSignal}
                onClick={() =>
                  commitInput({ leftSignal: !input.leftSignal, rightSignal: false })
                }
                className={`h-7 rounded-lg border px-1.5 text-[9px] font-black uppercase active:scale-95 ${
                  input.leftSignal
                    ? 'border-amber-400 bg-amber-500/35 text-amber-100'
                    : 'border-white/20 bg-[#0d1a2d] text-slate-300'
                }`}
              >
                L◀
              </button>
              <button
                type="button"
                aria-label="Right turn signal"
                aria-pressed={input.rightSignal}
                onClick={() =>
                  commitInput({ rightSignal: !input.rightSignal, leftSignal: false })
                }
                className={`h-7 rounded-lg border px-1.5 text-[9px] font-black uppercase active:scale-95 ${
                  input.rightSignal
                    ? 'border-amber-400 bg-amber-500/35 text-amber-100'
                    : 'border-white/20 bg-[#0d1a2d] text-slate-300'
                }`}
              >
                ▶R
              </button>
              <button
                type="button"
                aria-label="Hazard lights"
                aria-pressed={input.hazard}
                onClick={() => commitInput({ hazard: !input.hazard })}
                className={`h-7 rounded-lg border px-2 text-[9px] font-black uppercase active:scale-95 ${
                  input.hazard
                    ? 'border-red-400 bg-red-500/35 text-red-100'
                    : 'border-white/20 bg-[#0d1a2d] text-slate-300'
                }`}
              >
                HAZ
              </button>
              <button
                type="button"
                aria-label={input.doorsOpen ? 'Close car doors' : 'Open car doors'}
                aria-pressed={input.doorsOpen}
                onClick={() => commitInput({ doorsOpen: !input.doorsOpen })}
                className={`h-7 rounded-lg border px-2 text-[9px] font-black uppercase active:scale-95 ${
                  input.doorsOpen
                    ? 'border-sky-400 bg-sky-500/30 text-sky-100'
                    : 'border-white/20 bg-[#0d1a2d] text-slate-300'
                }`}
              >
                DOORS
              </button>
              <button
                type="button"
                data-testid="cockpit-exit-car-btn"
                aria-label={isOnFootLive ? 'Enter car' : 'Exit car'}
                onClick={() => {
                  hapticTap(14);
                  setForceDrivePadOverride(false);
                  onSendAction({ type: 'toggle_enter_exit_car', ts: Date.now() });
                }}
                className={`flex h-7 items-center gap-0.5 rounded-lg border px-2 text-[9px] font-black uppercase active:scale-95 ${
                  isOnFootLive
                    ? 'border-emerald-400 bg-emerald-500/35 text-emerald-100'
                    : 'border-white/25 bg-[#12243d] text-white'
                }`}
              >
                <LogOut className="h-3 w-3" />
                <span>{isOnFootLive ? 'IN' : 'EXIT'}</span>
              </button>
              {(telemetry?.nearCarWash || telemetry?.isWashing || (telemetry?.dirtLevel ?? 0) >= 20) && (
                <button
                  type="button"
                  aria-label={telemetry?.isWashing ? 'Washing car on TV' : 'Wash car on TV'}
                  onClick={() => {
                    if (!telemetry?.isWashing && telemetry?.nearCarWash) {
                      hapticTap(16);
                      onSendAction({ type: 'trigger_car_wash', ts: Date.now() });
                    }
                  }}
                  className={`flex h-7 items-center gap-0.5 rounded-lg border px-2 text-[9px] font-black uppercase active:scale-95 ${
                    telemetry?.isWashing
                      ? 'border-cyan-300 bg-sky-500/80 text-white animate-pulse'
                      : telemetry?.nearCarWash
                        ? 'border-cyan-300 bg-cyan-400 text-slate-950 shadow-[0_0_12px_rgba(34,211,238,0.75)]'
                        : 'border-amber-400/55 bg-amber-950/75 text-amber-200'
                  }`}
                >
                  <Droplets className="h-3 w-3" />
                  <span>
                    {telemetry?.isWashing
                      ? `${Math.round((telemetry.carWashProgress ?? 0) * 100)}%`
                      : telemetry?.nearCarWash
                        ? 'WASH'
                        : `${Math.round(telemetry?.dirtLevel ?? 0)}%`}
                  </span>
                </button>
              )}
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
                className={`flex h-7 items-center justify-center rounded-lg border px-2 text-[9px] font-black uppercase touch-none ${
                  input.horn
                    ? 'border-amber-300 bg-amber-500/35 text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.7)]'
                    : 'border-white/20 bg-[#0d1a2d] text-slate-200'
                }`}
              >
                <Volume2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* ================= RIGHT WING: L/R PADDLES, NITRO, BRAKE & WAISTED GAS ================= */}
        <section
          aria-label="Quick-switch paddles, nitro, brake, and accelerator pedals"
          className="relative flex h-full w-[42%] max-w-[360px] shrink-0 flex-col justify-between gap-2 py-1 pr-1"
        >
          {/* Top Row: Angled Sculpted L / R QUICK-SWITCH Paddles */}
          <div className="grid grid-cols-2 gap-2.5 h-[62px] sm:h-[70px] shrink-0">
            <button
              type="button"
              aria-label={input.gear === 'M' ? 'Shift down' : 'Left turn signal quick switch'}
              onClick={() => {
                hapticTap(10);
                if (input.gear === 'M') {
                  commitInput({ manualGear: Math.max(1, input.manualGear - 1) });
                } else {
                  commitInput({ leftSignal: !input.leftSignal, rightSignal: false });
                }
              }}
              className={`relative flex flex-col items-center justify-center bg-[linear-gradient(180deg,rgba(49,64,86,0.9)_0%,rgba(19,29,43,0.95)_100%)] text-white transition-transform active:scale-95 ${
                input.leftSignal && input.gear !== 'M' ? 'drop-shadow-[0_0_10px_rgba(251,191,36,0.8)]' : ''
              }`}
              style={{
                clipPath: 'polygon(22% 4%, 84% 4%, 98% 96%, 2% 96%)',
                borderTop: input.leftSignal && input.gear !== 'M' ? '2px solid #fbbf24' : '1.5px solid rgba(148,163,184,0.6)',
                boxShadow: 'inset 0 2px 12px rgba(255,255,255,0.16)',
              }}
            >
              <span className="font-display text-lg sm:text-xl font-black leading-none">L</span>
              <span className="mt-0.5 text-[8px] font-extrabold uppercase tracking-wider text-slate-300">
                {input.gear === 'M' ? 'SHIFT -' : 'QUICK-SWITCH'}
              </span>
            </button>

            <button
              type="button"
              aria-label={input.gear === 'M' ? 'Shift up' : 'Right turn signal quick switch'}
              onClick={() => {
                hapticTap(10);
                if (input.gear === 'M') {
                  commitInput({ manualGear: Math.min(8, input.manualGear + 1) });
                } else {
                  commitInput({ rightSignal: !input.rightSignal, leftSignal: false });
                }
              }}
              className={`relative flex flex-col items-center justify-center bg-[linear-gradient(180deg,rgba(49,64,86,0.9)_0%,rgba(19,29,43,0.95)_100%)] text-white transition-transform active:scale-95 ${
                input.rightSignal && input.gear !== 'M' ? 'drop-shadow-[0_0_10px_rgba(251,191,36,0.8)]' : ''
              }`}
              style={{
                clipPath: 'polygon(6% 4%, 84% 4%, 98% 96%, 6% 96%)',
                borderTop: input.rightSignal && input.gear !== 'M' ? '2px solid #fbbf24' : '1.5px solid rgba(148,163,184,0.6)',
                boxShadow: 'inset 0 2px 12px rgba(255,255,255,0.16)',
              }}
            >
              <span className="font-display text-lg sm:text-xl font-black leading-none">R</span>
              <span className="mt-0.5 text-[8px] font-extrabold uppercase tracking-wider text-slate-300">
                {input.gear === 'M' ? 'SHIFT +' : 'QUICK-SWITCH'}
              </span>
            </button>
          </div>

          {/* Bottom Sculpted Pedal Cluster: Nitro + Red Brake/Drift | Waisted Green Accel/Gas */}
          <div className="relative grid flex-1 grid-cols-[1.06fr_0.94fr] gap-2 min-h-0">
            {/* LEFT SUB-COLUMN: Blue Trapezoid NITRO/BOOST + Red Glowing BRAKE/DRIFT */}
            <div className="flex flex-col gap-2 min-h-0">
              {/* NITRO / BOOST Sculpted Blue Trapezoid */}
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
                className={`relative h-[62px] sm:h-[68px] w-full shrink-0 touch-none transition-transform ${
                  input.boost ? 'scale-[0.96]' : ''
                }`}
              >
                <svg
                  viewBox="0 0 180 74"
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  <defs>
                    <linearGradient id="nitroFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={input.boost ? '#0ea5e9' : '#1d4f80'} />
                      <stop offset="100%" stopColor={input.boost ? '#0369a1' : '#0b223d'} />
                    </linearGradient>
                  </defs>
                  <path
                    d="M 28 5 Q 32 3 38 3 L 142 3 Q 148 3 152 5 L 174 56 Q 177 69 162 69 L 18 69 Q 3 69 6 56 Z"
                    fill="url(#nitroFill)"
                    stroke={input.boost ? '#bae6fd' : '#60a5fa'}
                    strokeWidth={input.boost ? '3.5' : '2.6'}
                  />
                  <path
                    d="M 35 11 L 145 11 L 164 57 Q 166 62 159 62 L 21 62 Q 14 62 16 57 Z"
                    fill="none"
                    stroke="rgba(186,230,253,0.35)"
                    strokeWidth="1.2"
                  />
                </svg>
                <span className="relative z-10 flex h-full w-full flex-col items-center justify-center font-display text-xs sm:text-sm font-black uppercase leading-tight tracking-wider text-sky-50">
                  <span className="flex items-center gap-1">
                    <Flame className="h-3.5 w-3.5 text-sky-300" />
                    NITRO /
                  </span>
                  <span>BOOST</span>
                </span>
              </button>

              {/* BRAKE / DRIFT Sculpted Red Angled Pedal */}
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
                className={`relative flex-1 min-h-0 w-full touch-none transition-transform ${
                  input.brake ? 'scale-[0.96]' : ''
                }`}
              >
                <svg
                  viewBox="0 0 185 155"
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  <defs>
                    <linearGradient id="brakeFill" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor={input.brake ? '#ef4444' : '#991b1b'} />
                      <stop offset="55%" stopColor={input.brake ? '#dc2626' : '#631317'} />
                      <stop offset="100%" stopColor={input.brake ? '#991b1b' : '#3a0a0d'} />
                    </linearGradient>
                    <pattern id="brakeDots" width="8" height="8" patternUnits="userSpaceOnUse">
                      <circle cx="4" cy="4" r="1" fill="rgba(254,202,202,0.22)" />
                    </pattern>
                  </defs>
                  {/* Angled Red Trapezoid Silhouette */}
                  <path
                    d="M 42 7 Q 48 4 56 4 L 146 6 Q 158 6 164 20 L 179 66 Q 182 78 176 92 L 156 142 Q 151 151 139 151 L 22 151 Q 6 151 8 134 L 28 24 Q 31 11 42 7 Z"
                    fill="url(#brakeFill)"
                    stroke={input.brake ? '#fecaca' : '#f87171'}
                    strokeWidth={input.brake ? '4' : '3'}
                  />
                  {/* Micro Dot-Grid Grip Texture */}
                  <path
                    d="M 46 16 L 146 17 L 166 73 L 146 140 L 24 140 Z"
                    fill="url(#brakeDots)"
                  />
                  {/* Inner Beveled Rim */}
                  <path
                    d="M 48 14 L 146 16 Q 152 16 156 26 L 169 68 Q 171 78 166 89 L 148 136 Q 145 142 136 142 L 26 142 Q 16 142 18 130 L 36 28 Q 39 16 48 14 Z"
                    fill="none"
                    stroke="rgba(254,202,202,0.42)"
                    strokeWidth="1.4"
                  />
                </svg>
                <span className="relative z-10 flex h-full w-full flex-col items-center justify-center font-display text-lg sm:text-xl font-black uppercase leading-tight tracking-wider text-red-50 drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]">
                  <span>BRAKE /</span>
                  <span>DRIFT</span>
                </span>
              </button>
            </div>

            {/* RIGHT SUB-COLUMN: Signature Curved Waisted Glowing Green ACCEL / GAS Pedal */}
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
              className={`relative h-full min-h-0 w-full touch-none transition-transform ${
                input.throttle > 0.05 ? 'scale-[0.97]' : ''
              }`}
            >
              <svg
                viewBox="0 0 155 235"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                <defs>
                  <linearGradient id="gasFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={input.throttle > 0.05 ? '#34d399' : '#158059'} />
                    <stop offset="52%" stopColor={input.throttle > 0.05 ? '#059669' : '#0b4a34'} />
                    <stop offset="100%" stopColor={input.throttle > 0.05 ? '#047857' : '#062b1f'} />
                  </linearGradient>
                  <pattern id="gasDots" width="7" height="7" patternUnits="userSpaceOnUse">
                    <circle cx="3.5" cy="3.5" r="1" fill="rgba(167,243,208,0.22)" />
                  </pattern>
                  <clipPath id="gasClip">
                    <path d="M 18 6 L 136 6 Q 150 6 150 22 L 150 212 Q 150 229 132 229 L 28 229 Q 12 229 15 210 L 34 114 Q 37 96 28 76 L 6 28 Q -1 6 18 6 Z" />
                  </clipPath>
                </defs>

                {/* Base Waisted Pedal Body */}
                <path
                  d="M 18 6 L 136 6 Q 150 6 150 22 L 150 212 Q 150 229 132 229 L 28 229 Q 12 229 15 210 L 34 114 Q 37 96 28 76 L 6 28 Q -1 6 18 6 Z"
                  fill="url(#gasFill)"
                  stroke={input.throttle > 0.05 ? '#a7f3d0' : '#4ade80'}
                  strokeWidth={input.throttle > 0.05 ? '4' : '3'}
                />

                {/* Clipped Live Throttle Level Fill + Top Dot Grip + Bottom Chevron Tread */}
                <g clipPath="url(#gasClip)">
                  {input.throttle > 0.02 && (
                    <rect
                      x="0"
                      y={235 - Math.round(input.throttle * 235)}
                      width="155"
                      height={Math.round(input.throttle * 235)}
                      fill="rgba(52,211,153,0.42)"
                    />
                  )}
                  <rect x="0" y="0" width="155" height="92" fill="url(#gasDots)" />
                  {/* Diagonal Chevron Tread Grooves (matching Image 2) */}
                  {[0, 1, 2, 3].map((row) => {
                    const yy = 160 + row * 15;
                    return (
                      <g key={`chev-${row}`} stroke="rgba(167,243,208,0.28)" strokeWidth="4.2" strokeLinecap="round">
                        <line x1="20" y1={yy + 6} x2="72" y2={yy} />
                        <line x1="84" y1={yy} x2="140" y2={yy + 6} />
                      </g>
                    );
                  })}
                </g>

                {/* Inner Bevel Outline */}
                <path
                  d="M 22 14 L 134 14 Q 142 14 142 24 L 142 210 Q 142 220 130 220 L 32 220 Q 22 220 24 206 L 42 114 Q 46 95 36 74 L 16 30 Q 11 14 22 14 Z"
                  fill="none"
                  stroke="rgba(167,243,208,0.42)"
                  strokeWidth="1.4"
                />
              </svg>

              <span className="relative z-10 flex h-full w-full flex-col items-center justify-center pl-2 pb-4 font-display text-lg sm:text-xl font-black uppercase leading-tight tracking-wider text-emerald-50 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
                <span>ACCEL /</span>
                <span>GAS</span>
              </span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
