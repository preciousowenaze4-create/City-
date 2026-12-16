import React, { useState } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  Compass,
  Crown,
  RotateCcw,
  Settings,
  Shield,
  ShoppingCart,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { carAudioEngine } from '../world/carAudioEngine';
import type { OpenWorldEngine, WorldStats } from '../world/OpenWorldEngine';
import type { SpawnDestination } from '../world/spawnCatalog';
import { GarageShowroomViews } from './GarageShowroomViews';
import { GarageStartFlowModal } from './GarageStartFlowModal';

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
}

function CashBillIcon({ className = 'h-4 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 18" fill="none" className={className} aria-hidden="true">
      <rect
        x="1.5"
        y="3"
        width="21"
        height="12"
        rx="1.5"
        stroke="#2f8f4e"
        strokeWidth="1.6"
        fill="#eaf7ee"
      />
      <rect
        x="5"
        y="1"
        width="21"
        height="12"
        rx="1.5"
        stroke="#257a40"
        strokeWidth="1.6"
        fill="#f3fbf5"
      />
      <circle cx="15.5" cy="7" r="2.6" stroke="#257a40" strokeWidth="1.4" />
      <path d="M8.5 4.2v5.6M22.5 4.2v5.6" stroke="#257a40" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function GoldCoinIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 22 22" fill="none" className={className} aria-hidden="true">
      <circle cx="11" cy="11" r="9.2" fill="#fde68a" stroke="#eab308" strokeWidth="1.8" />
      <circle cx="11" cy="11" r="5.6" stroke="#ca8a04" strokeWidth="1.2" />
    </svg>
  );
}

function HexRankBadge({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <polygon
        points="20,2 36,11 36,29 20,38 4,29 4,11"
        fill="#d1d5db"
        stroke="#9ca3af"
        strokeWidth="1.8"
      />
      <polygon
        points="20,7 31,13.5 31,26.5 20,33 9,26.5 9,13.5"
        fill="#f8fafc"
        stroke="#cbd5e1"
        strokeWidth="1.2"
      />
      <polygon
        points="20,12.5 26.5,20 20,27.5 13.5,20"
        fill="#f59e0b"
        stroke="#b45309"
        strokeWidth="1.2"
      />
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
}) => {
  const [activePanel, setActivePanel] = useState<LobbyPanelId>(null);
  const [startFlowOpen, setStartFlowOpen] = useState(false);
  const [lobbyView, setLobbyView] = useState<'main' | 'garage' | 'new_cars' | 'car_upgrade'>('main');
  const [exteriorWorkshopPhase, setExteriorWorkshopPhase] = useState<'closed' | 'loading' | 'open'>('closed');
  const [engineMuted, setEngineMuted] = useState(() => carAudioEngine.isMuted());

  const handleOpenExteriorWorkshop = async () => {
    if (exteriorWorkshopPhase !== 'closed') return;
    setActivePanel(null);
    setExteriorWorkshopPhase('loading');
    // Let the browser paint the solid LOADING... overlay before GLB parse & shader pre-warm
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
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
      {/* CPM Top White Navigation Bar (compact < | Cash | Coins in Exterior Workshop, full bar elsewhere) */}
      {!startFlowOpen && (
      <header
        className={`pointer-events-auto fixed top-0 left-0 z-30 flex h-10 sm:h-11 items-center bg-white text-slate-900 border-b border-slate-300 shadow-[0_2px_10px_rgba(0,0,0,0.28)] ${
          isWorkshopOpen ? 'w-fit border-r' : 'right-0'
        }`}
      >
        {/* Left Blue Square Settings / Back Button */}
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
          className="flex h-full w-11 sm:w-12 shrink-0 items-center justify-center bg-[#135b8d] text-white transition-colors hover:bg-[#0f4a73] active:brightness-90"
        >
          {lobbyView === 'main' ? (
            <Settings className="h-5 w-5 sm:h-6 sm:w-6 stroke-[2]" />
          ) : (
            <ChevronLeft className="h-6 w-6 sm:h-7 sm:w-7 stroke-[2.6]" />
          )}
        </button>

        {/* Scrollable horizontal bar content so portrait and landscape never wrap or clip */}
        <div className="flex h-full min-w-0 flex-1 items-center overflow-x-auto no-scrollbar">
          {/* Cash Counter (0 - no fake amounts) */}
          <div className="flex h-full shrink-0 items-center gap-2 border-r border-slate-300 px-2.5 sm:px-4">
            <CashBillIcon className="h-4 w-6 shrink-0" />
            <span className="font-display text-sm sm:text-base font-bold tabular-nums text-slate-900">
              0
            </span>
          </div>

          {/* Coin Counter (0 - no fake amounts) */}
          <div className="flex h-full shrink-0 items-center gap-2 border-r border-slate-300 px-2.5 sm:px-4">
            <GoldCoinIcon className="h-4 w-4 shrink-0" />
            <span className="font-display text-sm sm:text-base font-bold tabular-nums text-slate-900">
              0
            </span>
          </div>

          {!isWorkshopOpen && (
            <>
              {/* GET MONEY */}
              <button
                type="button"
                onClick={() => setActivePanel('money')}
                className="flex h-full shrink-0 items-center gap-1.5 border-r border-slate-300 px-2.5 sm:px-3.5 text-slate-900 transition-colors hover:bg-slate-100 active:bg-slate-200 whitespace-nowrap"
              >
                <span className="flex h-4 w-5 items-center justify-center rounded-[2px] border border-[#0f4a73] text-[10px] font-extrabold text-[#0f4a73]">
                  $
                </span>
                <span className="font-display text-xs sm:text-[13px] font-bold tracking-tight uppercase">
                  GET MONEY
                </span>
              </button>

              {/* SHOP */}
              <button
                type="button"
                onClick={() => setActivePanel('shop')}
                className="flex h-full shrink-0 items-center gap-1.5 border-r border-slate-300 px-2.5 sm:px-3.5 text-slate-900 transition-colors hover:bg-slate-100 active:bg-slate-200 whitespace-nowrap"
              >
                <ShoppingCart className="h-4 w-4 text-[#0f4a73] fill-[#0f4a73]" />
                <span className="font-display text-xs sm:text-[13px] font-bold tracking-tight uppercase">
                  SHOP
                </span>
              </button>

              {/* CLAN (shown in Main, Garage, and Car Upgrade) */}
              {lobbyView !== 'new_cars' && (
                <button
                  type="button"
                  onClick={() => setActivePanel('clan')}
                  className="flex h-full shrink-0 items-center gap-1.5 border-r border-slate-300 px-2.5 sm:px-3.5 text-slate-900 transition-colors hover:bg-slate-100 active:bg-slate-200 whitespace-nowrap"
                >
                  <Shield className="h-4 w-4 text-[#0f4a73] fill-[#0f4a73]" />
                  <span className="font-display text-xs sm:text-[13px] font-bold tracking-tight uppercase">
                    CLAN
                  </span>
                </button>
              )}

              {/* Flexible gap before BUY PREMIUM */}
              <div className="min-w-2 flex-1" />

              {/* Slanted Gold BUY PREMIUM CTA */}
              <button
                type="button"
                onClick={() => setActivePanel('premium')}
                style={{
                  clipPath: 'polygon(10px 0, 100% 0, calc(100% - 10px) 100%, 0 100%)',
                }}
                className="mx-1 flex h-8 sm:h-9 shrink-0 items-center gap-1.5 bg-gradient-to-b from-[#ffe23b] to-[#f2b700] px-4 sm:px-6 text-slate-950 shadow-sm transition-transform hover:brightness-105 active:scale-[0.98] whitespace-nowrap"
              >
                <Crown className="h-4 w-4 fill-slate-950 text-slate-950" />
                <span className="font-display text-xs sm:text-[13px] font-extrabold tracking-wide uppercase">
                  BUY PREMIUM
                </span>
              </button>
            </>
          )}
        </div>

        {/* Right Hexagon Rank Badge */}
        {!isWorkshopOpen && (
          <button
            type="button"
            onClick={() => setActivePanel('rank')}
            aria-label="Driver rank status"
            className="flex h-full shrink-0 items-center justify-center px-1.5 sm:px-2.5 transition-transform hover:scale-105 active:scale-95"
          >
            <HexRankBadge className="h-7 w-7 sm:h-8 sm:w-8" />
          </button>
        )}
      </header>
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
        />
      )}

      {/* Solid Black/Dark "LOADING..." Screen matching IMG_6270 with zero flicker */}
      {exteriorWorkshopPhase === 'loading' && (
        <div
          role="status"
          aria-live="polite"
          aria-label="Loading exterior workshop"
          className="pointer-events-auto fixed inset-0 z-[100] flex items-center justify-center bg-[#161616] text-white"
        >
          <span className="font-display text-lg sm:text-xl font-extrabold uppercase tracking-[0.14em] text-white">
            LOADING...
          </span>
        </div>
      )}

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
                </>
              )}

              {activePanel === 'driver' && (
                <div className="space-y-3">
                  <div className="rounded border border-white/10 bg-white/5 p-3.5">
                    <p className="text-xs uppercase tracking-wider text-slate-400">
                      Active Location
                    </p>
                    <p className="mt-0.5 font-display text-base font-bold text-white">
                      {stats.currentArea}
                    </p>
                    <p className="mt-1 text-xs text-slate-300">
                      Main bay door is animated and ready. Use GARAGE to inspect corners, or tap
                      START to explore the open city.
                    </p>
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
              )}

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
