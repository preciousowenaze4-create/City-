import React, { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  Compass,
  Crown,
  LogIn,
  LogOut,
  RotateCcw,
  Settings,
  Shield,
  ShoppingCart,
  UserRound,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { carAudioEngine } from '../world/carAudioEngine';
import {
  getAvatarPresetById,
  getDriverProfile,
  subscribeDriverProfile,
} from '../world/driverAvatars';
import type { OpenWorldEngine, WorldStats } from '../world/OpenWorldEngine';
import type { SpawnDestination } from '../world/spawnCatalog';
import type { AuthSessionState } from '../world/supabaseAuth';
import { GarageShowroomViews } from './GarageShowroomViews';
import { GarageStartFlowModal } from './GarageStartFlowModal';
import { ReusableLoadingOverlay } from './ReusableLoadingOverlay';

export type LobbyPanelId =
  | 'settings'
  | 'money'
  | 'shop'
  | 'clan'
  | 'premium'
  | 'rank'
  | 'driver'
  | null;

interface GarageLobbyHudProps {
  engineRef: React.RefObject<OpenWorldEngine | null>;
  stats: WorldStats;
  onStartExplore: () => void;
  onLaunchSpawn: (dest: SpawnDestination) => Promise<void> | void;
  onCycleGarageView: () => void;
  onResetGarageCamera: () => void;
  onToggleVoices: () => void;
  authSession: AuthSessionState;
  onOpenCharacterScreen: (mode?: 'select' | 'auth') => void;
  onSignOut: () => Promise<void> | void;
}

function CashBillIcon({ className = 'h-3.5 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 18" fill="none" className={className} aria-hidden="true">
      <rect
        x="1.5"
        y="3.5"
        width="20.5"
        height="11.5"
        rx="1.5"
        stroke="#4ade80"
        strokeWidth="1.5"
        fill="#14532d"
      />
      <rect
        x="5"
        y="1.5"
        width="20.5"
        height="11.5"
        rx="1.5"
        stroke="#86efac"
        strokeWidth="1.5"
        fill="#166534"
      />
      <circle cx="15.2" cy="7.2" r="2.4" stroke="#bbf7d0" strokeWidth="1.35" />
      <path d="M8.5 4.4v5.6M22 4.4v5.6" stroke="#bbf7d0" strokeWidth="1.25" strokeLinecap="round" />
    </svg>
  );
}

function GoldCoinIcon({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 22 22" fill="none" className={className} aria-hidden="true">
      <circle cx="11" cy="11" r="9.2" fill="#facc15" stroke="#fde047" strokeWidth="1.6" />
      <circle cx="11" cy="11" r="6" fill="#eab308" stroke="#fef08a" strokeWidth="1.1" />
      <path d="M8.2 7.5L13.5 7.5" stroke="#fef9c3" strokeWidth="1.1" strokeLinecap="round" />
    </svg>
  );
}

function HexRankBadge({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={`${className} drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]`} aria-hidden="true">
      <polygon
        points="20,2 36,11 36,29 20,38 4,29 4,11"
        fill="#1e293b"
        stroke="#94a3b8"
        strokeWidth="1.8"
      />
      <polygon
        points="20,6.5 31.8,13.2 31.8,26.8 20,33.5 8.2,26.8 8.2,13.2"
        fill="#0f172a"
        stroke="#475569"
        strokeWidth="1.2"
      />
      <polygon
        points="20,11.8 27,20 20,28.2 13,20"
        fill="#f59e0b"
        stroke="#fde68a"
        strokeWidth="1.2"
      />
      <polygon points="20,14.5 23.6,20 20,18.2 16.4,20" fill="#fef3c7" fillOpacity="0.55" />
    </svg>
  );
}

function CheckeredFlagIcon({ className = 'h-9 w-9 sm:h-11 sm:w-11' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      className={`${className} drop-shadow-[0_2px_4px_rgba(0,0,0,0.92)]`}
      aria-hidden="true"
    >
      <path d="M11 8L19 42" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" />
      <path
        d="M12 10C18 7 24 13 31 10C34 8.8 36.5 9.2 38 10L41 25C39 24.2 36.5 24.2 33.5 25.5C27 28.2 21 22.5 15 25.5L12 10Z"
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeLinejoin="round"
        fill="rgba(15, 23, 42, 0.35)"
      />
      {/* Checkered pattern squares */}
      <path
        d="M13.2 11.4L18.4 10.2L19.5 15.2L14.3 16.4Z M23.8 11.2L29.1 11.4L30.2 16.4L24.9 16.2Z M34.2 10.6L38.1 10.8L39.2 15.6L35.3 15.4Z M19.5 15.2L24.9 16.2L26.0 21.2L20.6 20.2Z M30.2 16.4L35.3 15.4L36.4 20.4L31.3 21.4Z M15.3 20.8L20.6 20.2L21.6 24.4L16.3 25.0Z M26.0 21.2L31.3 21.4L32.3 25.6L27.0 25.4Z"
        fill="#ffffff"
      />
    </svg>
  );
}

function GarageBayIcon({ className = 'h-9 w-9 sm:h-11 sm:w-11' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      className={`${className} drop-shadow-[0_2px_4px_rgba(0,0,0,0.92)]`}
      aria-hidden="true"
    >
      <path
        d="M6 19L24 9L42 19V39H36V22H12V39H6V19Z"
        stroke="#ffffff"
        strokeWidth="2.4"
        strokeLinejoin="round"
        fill="rgba(15, 23, 42, 0.32)"
      />
      <rect x="15" y="25" width="18" height="14" stroke="#ffffff" strokeWidth="2.1" />
      <path d="M15 30H33M15 34.5H33" stroke="#ffffff" strokeWidth="1.9" />
    </svg>
  );
}

function DriverHelmetIcon({ className = 'h-9 w-9 sm:h-11 sm:w-11' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      className={`${className} drop-shadow-[0_2px_4px_rgba(0,0,0,0.92)]`}
      aria-hidden="true"
    >
      <path
        d="M11 26C11 16.6 17.8 10 26.2 10C33.4 10 38 15.2 38 22.8V29.5C38 33.8 34.2 36.5 29.4 36.5H17.6C13.6 36.5 11 33.5 11 29.4V26Z"
        stroke="#ffffff"
        strokeWidth="2.4"
        strokeLinejoin="round"
        fill="rgba(15, 23, 42, 0.32)"
      />
      <path
        d="M11.5 22.5H27.5C29.4 22.5 30.8 23.9 30.8 25.8V27.6C30.8 29.3 29.4 30.5 27.6 30.5H12.5"
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="29.5" cy="30.5" r="1.8" fill="#ffffff" />
    </svg>
  );
}

export const GarageLobbyHud: React.FC<GarageLobbyHudProps> = ({
  engineRef,
  stats,
  onStartExplore: _onStartExplore,
  onLaunchSpawn,
  onCycleGarageView,
  onResetGarageCamera,
  onToggleVoices: _onToggleVoices,
  authSession,
  onOpenCharacterScreen,
  onSignOut,
}) => {
  const [activePanel, setActivePanel] = useState<LobbyPanelId>(null);
  const [startFlowOpen, setStartFlowOpen] = useState(false);
  const [lobbyView, setLobbyView] = useState<'main' | 'garage' | 'new_cars' | 'car_upgrade'>('main');
  const [exteriorWorkshopPhase, setExteriorWorkshopPhase] = useState<'closed' | 'loading' | 'open'>('closed');
  const [tuningOverlayActive, setTuningOverlayActive] = useState(false);
  const [engineMuted, setEngineMuted] = useState(() => carAudioEngine.isMuted());
  const [driverProfile, setDriverProfileState] = useState(() => getDriverProfile());

  useEffect(() => {
    return subscribeDriverProfile(setDriverProfileState);
  }, []);

  const handleOpenExteriorWorkshop = async () => {
    if (exteriorWorkshopPhase !== 'closed') return;
    setActivePanel(null);
    setExteriorWorkshopPhase('loading');
    // Ensure solid LOADING... overlay is painted with zero blinking before GLB parse & shader pre-warm
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    try {
      const ok = await engineRef.current?.enterExteriorWorkshop();
      setExteriorWorkshopPhase(ok ? 'open' : 'closed');
    } catch {
      setExteriorWorkshopPhase('closed');
    }
  };

  const handleTopLeftClick = () => {
    if (exteriorWorkshopPhase === 'loading') return;
    if (lobbyView === 'car_upgrade' && exteriorWorkshopPhase === 'open') {
      engineRef.current?.exitExteriorWorkshop(true);
      setExteriorWorkshopPhase('closed');
      return;
    }
    if (lobbyView === 'car_upgrade') {
      engineRef.current?.exitCarUpgradeBay();
      setExteriorWorkshopPhase('closed');
      setLobbyView('garage');
      return;
    }
    if (lobbyView === 'new_cars') {
      setLobbyView('garage');
      return;
    }
    if (lobbyView === 'garage') {
      onResetGarageCamera();
      setLobbyView('main');
      return;
    }
    setActivePanel((p) => (p === 'settings' ? null : 'settings'));
  };

  const isWorkshopOpen = lobbyView === 'car_upgrade' && exteriorWorkshopPhase === 'open';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Slim Dark Charcoal Top Navigation Bar (hidden during Start Flow and full-screen Performance Tuning) */}
      {!startFlowOpen && !tuningOverlayActive && (
        <>
          <header className="pointer-events-auto fixed top-0 left-0 z-30 flex h-8 sm:h-9 [@media(max-height:460px)]:h-7 w-fit max-w-[calc(100vw-42px)] sm:max-w-[calc(100vw-54px)] items-center bg-[#0a111a]/94 text-white border-b border-r border-white/15 shadow-[0_3px_14px_rgba(0,0,0,0.55)]">
            {/* Left Deep Teal-Blue Square Settings / Back Button */}
            <button
              type="button"
              onClick={handleTopLeftClick}
              aria-label={
                isWorkshopOpen
                  ? 'Exit exterior workshop'
                  : lobbyView === 'new_cars' || lobbyView === 'car_upgrade'
                    ? 'Back to garage'
                    : lobbyView === 'garage'
                      ? 'Back to lobby'
                      : 'Garage settings'
              }
              className="flex h-full w-9 sm:w-10 [@media(max-height:460px)]:w-8 shrink-0 items-center justify-center bg-[#0d5879] text-white transition-colors hover:bg-[#106c95] active:brightness-90"
            >
              {lobbyView === 'main' ? (
                <Settings className="h-4 w-4 sm:h-[18px] sm:w-[18px] stroke-[2]" />
              ) : (
                <ChevronLeft className="h-5 w-5 sm:h-6 sm:w-6 stroke-[2.8]" />
              )}
            </button>

            {/* Scrollable horizontal bar content so portrait and landscape never wrap or clip */}
            <div className="flex h-full min-w-0 items-center overflow-x-auto no-scrollbar">
              {/* Cash Counter (0 - no fake amounts) */}
              <div className="flex h-full shrink-0 items-center gap-1.5 border-r border-white/15 px-2.5 sm:px-3.5">
                <CashBillIcon className="h-3.5 w-5 shrink-0" />
                <span className="font-display text-xs sm:text-[13px] font-bold tabular-nums text-[#dcfce7]">
                  0
                </span>
              </div>

              {/* Coin Counter (0 - no fake amounts) */}
              <div className="flex h-full shrink-0 items-center gap-1.5 border-r border-white/15 px-2.5 sm:px-3.5">
                <GoldCoinIcon className="h-3.5 w-3.5 shrink-0" />
                <span className="font-display text-xs sm:text-[13px] font-bold tabular-nums text-[#fef3c7]">
                  0
                </span>
              </div>

              {!isWorkshopOpen && (
                <>
                  {/* GET MONEY */}
                  <button
                    type="button"
                    onClick={() => setActivePanel('money')}
                    className="flex h-full shrink-0 items-center gap-1.5 border-r border-white/15 px-2 sm:px-3 text-white transition-colors hover:bg-white/10 active:bg-white/15 whitespace-nowrap"
                  >
                    <span className="flex h-3.5 w-4.5 items-center justify-center rounded-[2px] border border-white/80 text-[9px] font-extrabold text-white">
                      $
                    </span>
                    <span className="font-display text-[10.5px] sm:text-xs font-bold tracking-[0.03em] uppercase">
                      GET MONEY
                    </span>
                  </button>

                  {/* SHOP */}
                  <button
                    type="button"
                    onClick={() => setActivePanel('shop')}
                    className="flex h-full shrink-0 items-center gap-1.5 border-r border-white/15 px-2 sm:px-3 text-white transition-colors hover:bg-white/10 active:bg-white/15 whitespace-nowrap"
                  >
                    <ShoppingCart className="h-3.5 w-3.5 text-white fill-white" />
                    <span className="font-display text-[10.5px] sm:text-xs font-bold tracking-[0.03em] uppercase">
                      SHOP
                    </span>
                  </button>

                  {/* CLAN (shown in Main, Garage, and Car Upgrade) */}
                  {lobbyView !== 'new_cars' && (
                    <button
                      type="button"
                      onClick={() => setActivePanel('clan')}
                      className="flex h-full shrink-0 items-center gap-1.5 border-r border-white/15 px-2 sm:px-3 text-white transition-colors hover:bg-white/10 active:bg-white/15 whitespace-nowrap"
                    >
                      <Shield className="h-3.5 w-3.5 text-white fill-white" />
                      <span className="font-display text-[10.5px] sm:text-xs font-bold tracking-[0.03em] uppercase">
                        CLAN
                      </span>
                    </button>
                  )}

                  {/* Compact Flush Gold BUY PREMIUM CTA */}
                  <button
                    type="button"
                    onClick={() => setActivePanel('premium')}
                    className="flex h-full shrink-0 items-center gap-1.5 bg-gradient-to-b from-[#ffe23b] to-[#f0b400] px-2.5 sm:px-4 text-slate-950 transition-all hover:brightness-105 active:brightness-95 whitespace-nowrap"
                  >
                    <Crown className="h-3.5 w-3.5 fill-slate-950 text-slate-950 shrink-0" />
                    <span className="font-display text-[10px] sm:text-[11.5px] font-black tracking-[0.04em] uppercase leading-none">
                      BUY PREMIUM
                    </span>
                  </button>
                </>
              )}
            </div>
          </header>

          {/* Far-Right Floating Metallic Hexagon Rank Badge */}
          {!isWorkshopOpen && (
            <button
              type="button"
              onClick={() => setActivePanel('rank')}
              aria-label="Driver rank status"
              className="pointer-events-auto fixed top-1 right-2 sm:right-3.5 z-30 flex items-center justify-center transition-transform hover:scale-105 active:scale-95"
            >
              <HexRankBadge className="h-7 w-7 sm:h-8 sm:w-8 [@media(max-height:460px)]:h-6 [@media(max-height:460px)]:w-6" />
            </button>
          )}
        </>
      )}

      {/* Left Curved 3-Button Arc floating over the 3D Garage Bay (Main Lobby) */}
      {!startFlowOpen && lobbyView === 'main' && (
      <nav
        aria-label="Garage navigation"
        className="pointer-events-none fixed inset-y-0 left-0 z-20 flex flex-col justify-center pt-10"
      >
        <div className="flex flex-col items-start gap-2.5 sm:gap-5">
          {/* 1. START (top, opens Select Game Mode -> Select Spawn Point flow) */}
          <button
            type="button"
            onClick={() => {
              setActivePanel(null);
              setStartFlowOpen(true);
            }}
            className="pointer-events-auto ml-4 sm:ml-8 md:ml-10 flex flex-col items-center gap-0.5 transition-transform hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-white"
          >
            <CheckeredFlagIcon />
            <span className="font-display text-xs sm:text-sm font-extrabold tracking-wider text-white uppercase [text-shadow:0_2px_4px_rgba(0,0,0,0.95)]">
              START
            </span>
          </button>

          {/* 2. GARAGE (middle, opens Owned Cars / New Cars / World Sale / Car Upgrade view) */}
          <button
            type="button"
            onClick={() => {
              setActivePanel(null);
              setLobbyView('garage');
            }}
            className="pointer-events-auto ml-11 sm:ml-16 md:ml-20 flex flex-col items-center gap-0.5 transition-transform hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-white"
          >
            <GarageBayIcon />
            <span className="font-display text-xs sm:text-sm font-extrabold tracking-wider text-white uppercase [text-shadow:0_2px_4px_rgba(0,0,0,0.95)]">
              GARAGE
            </span>
          </button>

          {/* 3. DRIVER (bottom, curved back left -> opens Garage & Driver bay details) */}
          <button
            type="button"
            onClick={() => setActivePanel('driver')}
            className="pointer-events-auto ml-5 sm:ml-10 md:ml-12 flex flex-col items-center gap-0.5 transition-transform hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-white"
          >
            <DriverHelmetIcon />
            <span className="font-display text-xs sm:text-sm font-extrabold tracking-wider text-white uppercase [text-shadow:0_2px_4px_rgba(0,0,0,0.95)]">
              DRIVER
            </span>
          </button>
        </div>
      </nav>
      )}

      {/* Garage, New Cars & Car Upgrade Showroom Sub-Views */}
      {!startFlowOpen && lobbyView !== 'main' && (
        <GarageShowroomViews
          mode={lobbyView}
          carUpgradePhase={stats.carUpgradePhase}
          exteriorWorkshopPhase={exteriorWorkshopPhase}
          engineRef={engineRef}
          onOpenNewCars={() => {
            setExteriorWorkshopPhase('closed');
            setLobbyView('new_cars');
          }}
          onOpenCarUpgrade={() => {
            setExteriorWorkshopPhase('closed');
            engineRef.current?.enterCarUpgradeBay();
            setLobbyView('car_upgrade');
          }}
          onOpenExteriorWorkshop={() => {
            void handleOpenExteriorWorkshop();
          }}
          onBackToGarage={() => {
            if (lobbyView === 'car_upgrade') {
              engineRef.current?.exitExteriorWorkshop(false);
              engineRef.current?.exitCarUpgradeBay();
            }
            setExteriorWorkshopPhase('closed');
            setLobbyView('garage');
          }}
          onCycleGarageView={onCycleGarageView}
          onTuningActiveChange={setTuningOverlayActive}
          onOpenTopAction={(action) => setActivePanel(action)}
        />
      )}

      {/* Solid Black/Dark "LOADING..." Screen matching IMG_6270 with zero flicker */}
      <ReusableLoadingOverlay
        visible={exteriorWorkshopPhase === 'loading'}
        label="Loading exterior workshop"
      />

      {/* CPM-Style Two-Step Start Flow: Select Game Mode -> Select Spawn Point */}
      {startFlowOpen && (
        <GarageStartFlowModal
          engineRef={engineRef}
          onClose={() => setStartFlowOpen(false)}
          onLaunchSpawn={async (dest) => {
            engineRef.current?.exitExteriorWorkshop(false);
            setExteriorWorkshopPhase('closed');
            setStartFlowOpen(false);
            await onLaunchSpawn(dest);
          }}
        />
      )}

      {/* Interactive Modal for Settings / Driver / Top Bar Actions */}
      {activePanel && (
        <div
          className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4"
          onClick={() => setActivePanel(null)}
        >
          <div
            className="w-full max-w-md max-h-[82dvh] overflow-y-auto rounded-lg border border-white/15 bg-slate-900/95 p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="font-display text-lg font-bold tracking-wide uppercase text-white">
                {activePanel === 'settings' && 'Garage & Audio Settings'}
                {activePanel === 'money' && 'Earnings & Balance'}
                {activePanel === 'shop' && 'Garage Vehicle Shop'}
                {activePanel === 'clan' && 'Driver Crew & Clan'}
                {activePanel === 'premium' && 'Premium Garage Membership'}
                {activePanel === 'rank' && 'Driver Rank Overview'}
                {activePanel === 'driver' && 'Driver & Garage Bay'}
              </h2>
              <button
                type="button"
                onClick={() => setActivePanel(null)}
                aria-label="Close panel"
                className="flex h-8 w-8 items-center justify-center rounded border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm text-slate-200">
              {activePanel === 'settings' && (
                <>
                  <div className="flex items-center justify-between rounded border border-white/10 bg-white/5 px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5">
                      {!engineMuted ? (
                        <Volume2 className="h-4 w-4 text-sky-400" />
                      ) : (
                        <VolumeX className="h-4 w-4 text-slate-400" />
                      )}
                      <span>Car Engine Audio</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        engineRef.current?.unlockAudioOnGesture();
                        const next = !engineMuted;
                        setEngineMuted(next);
                        carAudioEngine.setMuted(next);
                      }}
                      className={`rounded px-3 py-1 text-xs font-bold uppercase ${
                        !engineMuted
                          ? 'bg-sky-500 text-slate-950'
                          : 'bg-slate-700 text-slate-200'
                      }`}
                    >
                      {!engineMuted ? 'On' : 'Muted'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between rounded border border-white/10 bg-white/5 px-3.5 py-2.5">
                    <div>
                      <p className="font-semibold text-white">Camera Lock</p>
                      <p className="text-xs text-slate-400">
                        Locked to Garage courtyard corners until Start
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onResetGarageCamera();
                        setActivePanel(null);
                      }}
                      className="flex items-center gap-1.5 rounded bg-slate-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-600"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset Angle
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded border border-white/10 bg-white/5 px-3.5 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-white">
                        {authSession.userId ? authSession.email ?? 'Signed In' : 'Account'}
                      </p>
                      <p className="text-xs text-slate-400">
                        {authSession.userId
                          ? 'Cloud save active for your cars & driver'
                          : 'Sign in to save your progress across devices'}
                      </p>
                    </div>
                    {authSession.userId ? (
                      <button
                        type="button"
                        onClick={() => {
                          setActivePanel(null);
                          void onSignOut();
                        }}
                        className="flex shrink-0 items-center gap-1.5 rounded border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Log Out
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setActivePanel(null);
                          onOpenCharacterScreen('auth');
                        }}
                        className="flex shrink-0 items-center gap-1.5 rounded bg-[#f5d90a] px-3 py-1.5 font-display text-xs font-bold uppercase text-[#0c0c0e] hover:bg-[#ffe424]"
                      >
                        <LogIn className="h-3.5 w-3.5" />
                        Log In
                      </button>
                    )}
                  </div>
                </>
              )}

              {activePanel === 'driver' && (() => {
                const preset = getAvatarPresetById(driverProfile.avatarId);
                return (
                  <div className="space-y-3">
                    <div className="flex items-center gap-3 rounded border border-white/10 bg-white/5 p-3">
                      <img
                        src={preset.thumbnailUrl}
                        alt={preset.label}
                        className="h-14 w-14 shrink-0 border border-[#f5d90a] bg-[#241d17] object-cover object-[50%_14%]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-base font-bold text-white">
                          {driverProfile.displayName}
                        </p>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#f5d90a]">
                          {preset.label} · {preset.role}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-slate-300">
                          {authSession.userId ? authSession.email ?? 'Signed in' : 'Guest Mode (saved on this device)'}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setActivePanel(null);
                          onOpenCharacterScreen('select');
                        }}
                        className="flex items-center justify-center gap-2 rounded bg-[#f5d90a] py-2.5 font-display text-xs font-bold uppercase tracking-wide text-[#0c0c0e] hover:bg-[#ffe424]"
                      >
                        <UserRound className="h-4 w-4" />
                        Change Driver
                      </button>
                      {authSession.userId ? (
                        <button
                          type="button"
                          onClick={() => {
                            void onSignOut();
                          }}
                          className="flex items-center justify-center gap-2 rounded border border-white/15 bg-white/10 py-2.5 font-display text-xs font-bold uppercase tracking-wide text-white hover:bg-white/15"
                        >
                          <LogOut className="h-4 w-4" />
                          Log Out
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setActivePanel(null);
                            onOpenCharacterScreen('auth');
                          }}
                          className="flex items-center justify-center gap-2 rounded border border-[#f5d90a]/60 bg-[#f5d90a]/12 py-2.5 font-display text-xs font-bold uppercase tracking-wide text-[#f5d90a] hover:bg-[#f5d90a]/20"
                        >
                          <LogIn className="h-4 w-4" />
                          Log In / Sign Up
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          onCycleGarageView();
                          setActivePanel(null);
                        }}
                        className="flex items-center justify-center gap-2 rounded border border-white/15 bg-white/10 py-2.5 font-display text-xs font-bold uppercase tracking-wide hover:bg-white/15"
                      >
                        <Camera className="h-4 w-4" />
                        Corner View
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onResetGarageCamera();
                          setActivePanel(null);
                        }}
                        className="flex items-center justify-center gap-2 rounded border border-white/15 bg-white/10 py-2.5 font-display text-xs font-bold uppercase tracking-wide hover:bg-white/15"
                      >
                        <RotateCcw className="h-4 w-4" />
                        Default Angle
                      </button>
                    </div>
                  </div>
                );
              })()}

              {activePanel === 'money' && (
                <div className="space-y-2.5 rounded border border-white/10 bg-white/5 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300">Cash Balance</span>
                    <span className="font-display font-bold tabular-nums text-white">$0</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300">Coins Balance</span>
                    <span className="font-display font-bold tabular-nums text-amber-300">0</span>
                  </div>
                  <p className="pt-1 text-xs text-slate-400">
                    Balances start at zero until vehicles and jobs are added.
                  </p>
                </div>
              )}

              {activePanel === 'shop' && (
                <div className="rounded border border-white/10 bg-white/5 p-3.5 space-y-2">
                  <p className="font-semibold text-white">Garage Showroom & Shop</p>
                  <p className="text-xs text-slate-300">
                    Open GARAGE to view your active vehicles ({stats.vehicleLabel}) or browse NEW CARS
                    to inspect uploaded rides parked on the bay apron.
                  </p>
                </div>
              )}

              {activePanel === 'clan' && (
                <div className="rounded border border-white/10 bg-white/5 p-3.5 space-y-2">
                  <p className="font-semibold text-white">No Clan Joined</p>
                  <p className="text-xs text-slate-300">
                    Crew lobbies unlock once multiplayer driving and car uploads are connected.
                  </p>
                </div>
              )}

              {activePanel === 'premium' && (
                <div className="rounded border border-amber-400/30 bg-amber-400/10 p-3.5 space-y-2">
                  <div className="flex items-center gap-2 text-amber-300 font-semibold">
                    <Crown className="h-4 w-4" />
                    <span>Garage Showcase Mode</span>
                  </div>
                  <p className="text-xs text-slate-200">
                    All cities, tire-road districts, and the animated garage bay are unlocked in
                    free explore right now.
                  </p>
                </div>
              )}

              {activePanel === 'rank' && (
                <div className="flex items-center gap-3.5 rounded border border-white/10 bg-white/5 p-3.5">
                  <HexRankBadge className="h-11 w-11 shrink-0" />
                  <div>
                    <p className="font-display font-bold text-white uppercase">Rookie Driver</p>
                    <p className="text-xs text-slate-300">
                      Explore districts and circuits to build driver progress.
                    </p>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  className="flex items-center gap-1.5 rounded border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
                >
                  <Check className="h-3.5 w-3.5" />
                  Stay in Garage
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePanel(null);
                    setStartFlowOpen(true);
                  }}
                  className="flex items-center gap-1.5 rounded bg-sky-500 px-4 py-2 font-display text-xs font-bold uppercase tracking-wide text-slate-950 hover:bg-sky-400"
                >
                  <Compass className="h-3.5 w-3.5" />
                  Select Map & Start
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
