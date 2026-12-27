import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Car,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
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
  const activeConsoleTab: TvConsoleTab = telemetry?.tvMenuTab ?? 'home';
  const promptFriendId = telemetry?.tvMenuPrompt === 'friend_id';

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
    hapticTap(14);
    setSelectedCarId(chosen.carId);
    onSendAction({
      type: 'select_garage_car',
      vehicle: chosen.vehicle,
      ts: Date.now(),
    });
  };

  // ============================================================================
  // MODE A1: PS5 DUALSENSE-STYLE MENU PAD (active when TV is on console menus)
  // ============================================================================
  if (tvScreenMode === 'menu') {
    const driverName = syncedProfile?.displayName || 'Player 1';

    return (
      <div
        data-testid="phone-tv-menu-pad"
        onPointerDown={triggerLandscapeLock}
        className="fixed inset-0 z-40 flex flex-col justify-between overflow-hidden bg-gradient-to-b from-[#0c1426] via-[#080f1d] to-[#04070e] text-white select-none touch-manipulation"
      >
        {/* Slim Status Bar */}
        <header className="flex items-center justify-between gap-2 border-b border-sky-400/20 bg-[#0b1528] px-3 sm:px-5 py-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-sky-400/50 bg-sky-500/20 text-sky-300">
              <Gamepad2 className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate font-display text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                  MENU PAD · {driverName}
                </span>
                <div className="flex items-end gap-0.5 h-3 shrink-0">
                  {[1, 2, 3, 4, 5].map((b) => (
                    <span
                      key={b}
                      className={`w-1 rounded-xs ${b <= signalBars ? 'bg-emerald-400' : 'bg-white/20'}`}
                      style={{ height: `${b * 2.2 + 2}px` }}
                    />
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-emerald-300">
                <span>TV LIVE</span>
                {remoteState.latencyMs !== null && <span>· {remoteState.latencyMs}ms</span>}
                <span className="text-slate-400">· Look at your TV screen</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-label="Disconnect TV controller"
            onClick={onDisconnect}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-red-400/50 bg-red-500/20 px-3 text-[11px] font-extrabold uppercase text-red-200 active:scale-95"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Exit TV</span>
          </button>
        </header>

        {/* Synced TV Tab Strip */}
        <div className="flex items-center justify-center gap-1.5 border-b border-white/10 bg-[#070d19] px-2 py-1.5 overflow-x-auto shrink-0">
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
                className={`flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 font-display text-[11px] font-black uppercase tracking-wider transition-all active:scale-95 ${
                  active
                    ? 'bg-sky-500 text-slate-950 shadow-[0_0_16px_rgba(56,189,248,0.45)]'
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
          <div className="mx-3 mt-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-center text-xs font-bold text-emerald-100">
            {telemetry.tvNotice}
          </div>
        )}

        {/* DualSense-Style Main Pad Area */}
        <main className="flex flex-1 flex-col justify-between gap-2 p-3 sm:p-5 min-h-0">
          {/* L1 / R1 Shoulders */}
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              data-testid="pad-btn-l1"
              onClick={() => sendMenuNav('l1')}
              className={`flex h-11 flex-1 max-w-[160px] items-center justify-center rounded-2xl border-2 font-display text-sm font-black uppercase tracking-widest transition-transform active:scale-95 ${
                lastNavPulse === 'l1'
                  ? 'border-sky-300 bg-sky-500/40 text-white'
                  : 'border-white/25 bg-[#121f38] text-slate-100'
              }`}
            >
              L1 · Prev Tab
            </button>

            <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              <span>Swipe or Tap D-Pad</span>
            </div>

            <button
              type="button"
              data-testid="pad-btn-r1"
              onClick={() => sendMenuNav('r1')}
              className={`flex h-11 flex-1 max-w-[160px] items-center justify-center rounded-2xl border-2 font-display text-sm font-black uppercase tracking-widest transition-transform active:scale-95 ${
                lastNavPulse === 'r1'
                  ? 'border-sky-300 bg-sky-500/40 text-white'
                  : 'border-white/25 bg-[#121f38] text-slate-100'
              }`}
            >
              R1 · Next Tab
            </button>
          </div>

          {/* Left: Tactile D-Pad + Swipe Touch Zone | Right: PS5 Face Diamond */}
          <div className="grid flex-1 grid-cols-2 items-center gap-3 sm:gap-8">
            {/* LEFT: D-Pad + Swipe Pad */}
            <div className="flex flex-col items-center justify-center gap-2">
              <div
                onPointerDown={handleSwipeStart}
                onPointerMove={handleSwipeMove}
                onPointerUp={handleSwipeEnd}
                onPointerCancel={handleSwipeEnd}
                className="relative grid h-44 w-44 sm:h-56 sm:w-56 grid-cols-3 grid-rows-3 gap-1.5 rounded-full border-2 border-white/15 bg-[#0c1629] p-2.5 shadow-[inset_0_4px_18px_rgba(0,0,0,0.7)] touch-none"
              >
                <div />
                <button
                  type="button"
                  aria-label="Up"
                  data-testid="pad-btn-up"
                  onClick={() => sendMenuNav('up')}
                  className={`flex items-center justify-center rounded-2xl border-2 active:scale-95 ${
                    lastNavPulse === 'up'
                      ? 'border-sky-300 bg-sky-500/50 text-white'
                      : 'border-white/20 bg-[#172845] text-white'
                  }`}
                >
                  <ChevronUp className="h-7 w-7" />
                </button>
                <div />

                <button
                  type="button"
                  aria-label="Left"
                  data-testid="pad-btn-left"
                  onClick={() => sendMenuNav('left')}
                  className={`flex items-center justify-center rounded-2xl border-2 active:scale-95 ${
                    lastNavPulse === 'left'
                      ? 'border-sky-300 bg-sky-500/50 text-white'
                      : 'border-white/20 bg-[#172845] text-white'
                  }`}
                >
                  <ChevronLeft className="h-7 w-7" />
                </button>
                <div className="flex items-center justify-center rounded-xl bg-black/40 text-[9px] font-black uppercase tracking-widest text-slate-400">
                  SWIPE
                </div>
                <button
                  type="button"
                  aria-label="Right"
                  data-testid="pad-btn-right"
                  onClick={() => sendMenuNav('right')}
                  className={`flex items-center justify-center rounded-2xl border-2 active:scale-95 ${
                    lastNavPulse === 'right'
                      ? 'border-sky-300 bg-sky-500/50 text-white'
                      : 'border-white/20 bg-[#172845] text-white'
                  }`}
                >
                  <ChevronRight className="h-7 w-7" />
                </button>

                <div />
                <button
                  type="button"
                  aria-label="Down"
                  data-testid="pad-btn-down"
                  onClick={() => sendMenuNav('down')}
                  className={`flex items-center justify-center rounded-2xl border-2 active:scale-95 ${
                    lastNavPulse === 'down'
                      ? 'border-sky-300 bg-sky-500/50 text-white'
                      : 'border-white/20 bg-[#172845] text-white'
                  }`}
                >
                  <ChevronDown className="h-7 w-7" />
                </button>
                <div />
              </div>
            </div>

            {/* RIGHT: Iconic Face Button Diamond */}
            <div className="flex flex-col items-center justify-center gap-2">
              <div className="grid h-44 w-44 sm:h-56 sm:w-56 grid-cols-3 grid-rows-3 gap-1.5 rounded-full border-2 border-white/15 bg-[#0c1629] p-2.5 shadow-[inset_0_4px_18px_rgba(0,0,0,0.7)]">
                <div />
                <button
                  type="button"
                  data-testid="pad-btn-3d"
                  onClick={() => {
                    hapticTap(16);
                    onSendAction({ type: 'tv_view_3d', ts: Date.now() });
                  }}
                  className="flex flex-col items-center justify-center gap-0.5 rounded-full border-2 border-amber-400/70 bg-amber-500/20 text-amber-200 active:scale-90"
                >
                  <Triangle className="h-5 w-5" />
                  <span className="text-[9px] font-black uppercase">3D</span>
                </button>
                <div />

                <button
                  type="button"
                  data-testid="pad-btn-drive"
                  onClick={() => {
                    hapticTap(20);
                    onSendAction({ type: 'tv_start_drive', ts: Date.now() });
                  }}
                  className="flex flex-col items-center justify-center gap-0.5 rounded-full border-2 border-emerald-400/80 bg-emerald-500/25 text-emerald-100 active:scale-90"
                >
                  <Square className="h-5 w-5" />
                  <span className="text-[9px] font-black uppercase">DRIVE</span>
                </button>
                <div />
                <button
                  type="button"
                  data-testid="pad-btn-back"
                  onClick={() => sendMenuNav('back')}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-full border-2 active:scale-90 ${
                    lastNavPulse === 'back'
                      ? 'border-rose-300 bg-rose-500/50 text-white'
                      : 'border-rose-400/70 bg-rose-500/20 text-rose-200'
                  }`}
                >
                  <Circle className="h-5 w-5" />
                  <span className="text-[9px] font-black uppercase">BACK</span>
                </button>

                <div />
                <button
                  type="button"
                  data-testid="pad-btn-select"
                  onClick={() => sendMenuNav('confirm')}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-full border-2 shadow-[0_0_22px_rgba(56,189,248,0.45)] active:scale-90 ${
                    lastNavPulse === 'confirm'
                      ? 'border-white bg-sky-400 text-slate-950'
                      : 'border-sky-300 bg-sky-500/35 text-white'
                  }`}
                >
                  <X className="h-6 w-6 stroke-[3]" />
                  <span className="text-[9px] font-black uppercase">OK</span>
                </button>
                <div />
              </div>
            </div>
          </div>

          <div className="text-center text-[11px] font-bold text-slate-400">
            Select cars, maps &amp; friends directly on your TV · Controls auto-switch to Steering &amp; Pedals when you Drive
          </div>
        </main>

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
