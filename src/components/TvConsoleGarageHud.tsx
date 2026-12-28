import React from 'react';
import {
  ArrowLeft,
  Car,
  Check,
  Eye,
  Gamepad2,
  Globe,
  Home,
  Lock,
  LogOut,
  MapPin,
  Play,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { getAvatarPresetById } from '../world/driverAvatars';
import type { WorldStats } from '../world/OpenWorldEngine';
import {
  getServerRegionByCode,
  ONLINE_SERVERS,
  onlineMultiplayer,
  type OnlineSnapshot,
} from '../world/onlineMultiplayer';
import { SPAWN_LOCATIONS } from '../world/spawnCatalog';
import type {
  TvCatalogCarSummary,
  TvConsoleTab,
  TvOwnedCarSummary,
  TvProfileSyncPayload,
  TvScreenMode,
} from '../world/tvRemoteProtocol';
import type { TvRemoteState } from '../world/tvRemoteSession';

export const TV_CONSOLE_TABS: ReadonlyArray<{ id: TvConsoleTab; label: string }> = [
  { id: 'home', label: 'GARAGE' },
  { id: 'cars', label: 'CARS' },
  { id: 'world', label: 'WORLD' },
  { id: 'friends', label: 'FRIENDS' },
  { id: 'drive', label: 'DRIVE' },
];

export function resolveTvCarThumbnail(car: TvOwnedCarSummary | null | undefined): string | null {
  if (!car) return null;
  if (car.vehicle.thumbnailUrl) return car.vehicle.thumbnailUrl;
  const key = `${car.carId} ${car.brand} ${car.name} ${car.vehicle.modelUrl}`.toLowerCase();
  if (/bmw|m2/.test(key)) return '/models/vehicles/thumb_bmw_m2_cs.jpg';
  if (/librecorsa|lc26|f1|formula/.test(key)) return '/models/vehicles/thumb_librecorsa_lc26.webp';
  if (/civic|honda|fd2|type[\s_-]*r/.test(key)) return '/models/vehicles/thumb_civic_fd2.jpg';
  return null;
}

interface TvConsoleGarageHudProps {
  stats: WorldStats;
  remoteState: TvRemoteState;
  profile: TvProfileSyncPayload | null;
  screenMode: Extract<TvScreenMode, 'menu' | 'view3d'>;
  activeTab: TvConsoleTab;
  focusIndex: number;
  selectedCountry: string;
  selectedCityId: string;
  driveMode: 'solo' | 'online';
  friendsOnly: boolean;
  onlineSnap: OnlineSnapshot;
  tvNotice?: string;
  tvMenuPrompt?: 'friend_id';
  audioUnlocked: boolean;
  audioMuted: boolean;
  onUnlockAudio: () => void;
  onToggleMute: () => void;
  onDisconnectTv: () => void;
  onSelectTab: (tab: TvConsoleTab) => void;
  onSelectCar: (car: TvOwnedCarSummary) => void;
  onBuyCar?: (car: TvCatalogCarSummary) => void;
  onSelectCountry: (countryCode: string) => void;
  onSelectCity: (cityId: string) => void;
  onSetDriveMode: (mode: 'solo' | 'online') => void;
  onSetFriendsOnly: (friendsOnly: boolean) => void;
  onPromptFriendId: () => void;
  onRemoveFriend: (friendId: string) => void;
  onJoinFriend: (friendId: string, country: string, cityId: string, cityLabel: string) => void;
  onLaunchDrive: (override?: { mode?: 'solo' | 'online'; friendsOnly?: boolean }) => void;
  onEnterView3d: () => void;
  onReturnHome: () => void;
}

const FOCUS_RING =
  'ring-4 ring-sky-400 border-sky-300 shadow-[0_0_28px_rgba(56,189,248,0.45)]';

export const TvConsoleGarageHud: React.FC<TvConsoleGarageHudProps> = ({
  stats,
  remoteState,
  profile,
  screenMode,
  activeTab,
  focusIndex,
  selectedCountry,
  selectedCityId,
  driveMode,
  friendsOnly,
  onlineSnap,
  tvNotice,
  tvMenuPrompt,
  audioUnlocked,
  audioMuted,
  onUnlockAudio,
  onToggleMute,
  onDisconnectTv,
  onSelectTab,
  onSelectCar,
  onBuyCar,
  onSelectCountry,
  onSelectCity,
  onSetDriveMode,
  onSetFriendsOnly,
  onPromptFriendId,
  onRemoveFriend,
  onJoinFriend,
  onLaunchDrive,
  onEnterView3d,
  onReturnHome,
}) => {
  const avatar = getAvatarPresetById(profile?.avatarId);
  const ownedCars = profile?.ownedCars ?? [];
  const catalogCars = profile?.catalogCars ?? [];
  const displayCars: Array<TvOwnedCarSummary | TvCatalogCarSummary> =
    catalogCars.length > 0 ? catalogCars : ownedCars;
  const activeCarIdx = Math.max(
    0,
    ownedCars.findIndex((c) => c.carId === profile?.selectedCarId),
  );
  const activeCar = ownedCars[activeCarIdx] ?? ownedCars[0] ?? null;
  const activeCarThumb = resolveTvCarThumbnail(activeCar);

  const selectedCity =
    SPAWN_LOCATIONS.find((loc) => loc.id === selectedCityId) ?? SPAWN_LOCATIONS[0];
  const selectedRegion = getServerRegionByCode(selectedCountry);
  const myPlayerId = profile?.playerId || onlineSnap.myPlayerId || '---';

  const accountBadge =
    profile?.authProvider === 'google'
      ? 'Google'
      : profile?.signedInEmail
        ? 'Cloud'
        : 'Local';

  const signalBars = !remoteState.peerConnected
    ? 0
    : remoteState.p2pActive
      ? 4
      : remoteState.latencyMs !== null && remoteState.latencyMs > 120
        ? 2
        : 3;

  const friendsList = React.useMemo(() => {
    void onlineSnap.onlinePlayers;
    void onlineSnap.savedFriends;
    return onlineMultiplayer.getFriendStatuses().sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      return b.addedAt - a.addedAt;
    });
  }, [onlineSnap.onlinePlayers, onlineSnap.savedFriends]);

  const onlineFriendsCount = friendsList.filter((f) => f.online).length;

  // ==========================================================================
  // COMPACT OVERLAY FOR 3D SHOWROOM MODE (screenMode === 'view3d')
  // ==========================================================================
  if (screenMode === 'view3d') {
    return (
      <div
        data-testid="tv-console-view3d-hud"
        className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-7 text-white select-none font-sans"
      >
        <header className="pointer-events-auto flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onReturnHome}
            className="flex h-11 items-center gap-2 rounded-xl border border-white/25 bg-[#070d18]/92 px-4 text-xs font-extrabold uppercase tracking-wider text-white shadow-xl hover:border-sky-400"
          >
            <ArrowLeft className="h-4 w-4 text-sky-300" />
            <span>Back to Console</span>
          </button>

          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-[#070d18]/92 px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider text-emerald-300">
              <Eye className="h-4 w-4" />
              <span>3D Showroom</span>
            </div>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={audioMuted ? 'Unmute TV sound' : 'Mute TV sound'}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/20 bg-[#070d18]/92 text-white shadow-xl"
            >
              {audioMuted ? (
                <VolumeX className="h-4 w-4 text-red-400" />
              ) : (
                <Volume2 className="h-4 w-4 text-sky-300" />
              )}
            </button>
          </div>
        </header>

        {!stats.loaded && (
          <div className="mx-auto flex items-center gap-3 rounded-2xl border border-sky-400/40 bg-[#070d18]/92 px-5 py-3 shadow-2xl">
            <Sparkles className="h-5 w-5 animate-pulse text-sky-400" />
            <span className="font-display text-sm font-extrabold uppercase tracking-wider text-sky-100">
              Loading Light 3D Showroom...
            </span>
          </div>
        )}

        <footer className="pointer-events-auto flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-center gap-4 rounded-2xl border border-white/20 bg-[#070d18]/92 px-5 py-3.5 shadow-2xl">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-sky-400/40 bg-sky-500/15 text-sky-300">
              <Car className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                {activeCar?.paintHex && (
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/50"
                    style={{ backgroundColor: activeCar.paintHex }}
                  />
                )}
                <span className="font-display text-lg sm:text-xl font-black uppercase tracking-wide text-white">
                  {activeCar?.name || stats.vehicleLabel}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-2.5 text-xs font-bold text-slate-300">
                <span>{activeCar?.horsepower ? `${activeCar.horsepower} HP` : 'Stock Spec'}</span>
                <span>·</span>
                <span>{activeCar?.drivetrain || stats.driveTrain}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1 uppercase text-amber-300">
                  <Sun className="h-3.5 w-3.5" />
                  {stats.timeMode}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onLaunchDrive()}
            className="flex h-12 items-center gap-2 rounded-xl bg-emerald-500 px-6 font-display text-sm font-black uppercase tracking-wider text-slate-950 shadow-xl hover:bg-emerald-400"
          >
            <Play className="h-4 w-4 fill-slate-950" />
            <span>Drive {selectedCity.shortTitle}</span>
          </button>
        </footer>
      </div>
    );
  }

  // ==========================================================================
  // ZERO-WEBGL PS5-STYLE CONSOLE DASHBOARD (screenMode === 'menu')
  // Uses ONLY lightweight HTML/CSS + KB JPG/WebP thumbnails -> 0 MB GPU VRAM
  // ==========================================================================
  return (
    <div
      data-testid="tv-console-garage-hud"
      className="fixed inset-0 z-30 flex flex-col justify-between overflow-hidden bg-[#060c18] text-white select-none font-sans"
      style={{
        backgroundImage:
          'radial-gradient(ellipse at 20% 10%, #102446 0%, #071020 55%, #040812 100%)',
      }}
    >
      {/* TOP CONSOLE BAR: Driver Profile · Tab Navigation · Remote Signal & Controls */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#050a14] px-4 py-3 sm:px-7">
        {/* Driver Profile */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl border-2 border-sky-400/70 bg-slate-900">
            <img
              src={avatar.thumbnailUrl}
              alt={profile?.displayName || 'Driver'}
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                data-testid="tv-profile-name"
                className="truncate font-display text-base sm:text-lg font-black uppercase tracking-wide text-white"
              >
                {profile?.displayName || 'Player 1'}
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                {accountBadge}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
              <span
                data-testid="tv-profile-player-id"
                className="font-mono font-extrabold tracking-wider text-sky-300"
              >
                ID: {myPlayerId}
              </span>
              <span className="text-white/25">·</span>
              <span className="text-emerald-300 tabular-nums">
                ${(profile?.cash ?? 0).toLocaleString()}
              </span>
              <span className="text-amber-300 tabular-nums">
                {(profile?.coins ?? 0).toLocaleString()}c
              </span>
            </div>
          </div>
        </div>

        {/* PS5-style Bold Tab Strip */}
        <nav
          aria-label="TV Console Navigation"
          className="flex flex-wrap items-center gap-1 sm:gap-2"
        >
          {TV_CONSOLE_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`tv-tab-${tab.id}`}
                onClick={() => onSelectTab(tab.id)}
                className={`relative rounded-xl px-3.5 py-2 font-display text-xs sm:text-sm font-black uppercase tracking-widest transition-colors ${
                  isActive
                    ? 'bg-sky-500/25 text-white ring-2 ring-sky-400'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {tab.id === 'home' && <Home className="h-3.5 w-3.5" />}
                  {tab.id === 'cars' && <Car className="h-3.5 w-3.5" />}
                  {tab.id === 'world' && <Globe className="h-3.5 w-3.5" />}
                  {tab.id === 'friends' && <Users className="h-3.5 w-3.5" />}
                  {tab.id === 'drive' && <Play className="h-3.5 w-3.5" />}
                  <span>{tab.label}</span>
                  {tab.id === 'friends' && onlineFriendsCount > 0 && (
                    <span className="ml-0.5 rounded-full bg-emerald-400 px-1.5 py-0.2 text-[10px] font-black text-slate-950">
                      {onlineFriendsCount}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Remote Signal + Audio + Exit */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-[#0c1628] px-3 py-2">
            <Gamepad2 className="h-4 w-4 text-emerald-300" />
            <div className="hidden sm:flex flex-col leading-tight">
              <span className="text-[10px] font-black uppercase tracking-wider text-white">
                P1 PAD
              </span>
              <span className="text-[10px] font-bold uppercase text-emerald-300">
                {remoteState.p2pActive ? 'DIRECT' : 'READY'}
                {remoteState.latencyMs !== null ? ` · ${remoteState.latencyMs}ms` : ''}
              </span>
            </div>
            <div className="flex items-end gap-0.5 h-3.5">
              {[1, 2, 3, 4].map((bar) => (
                <span
                  key={bar}
                  className={`w-1 rounded-xs ${bar <= signalBars ? 'bg-emerald-400' : 'bg-white/20'}`}
                  style={{ height: `${bar * 3 + 2}px` }}
                />
              ))}
            </div>
          </div>

          {!audioUnlocked && (
            <button
              type="button"
              onClick={onUnlockAudio}
              className="flex h-10 items-center gap-1 rounded-xl border border-amber-400 bg-[#1a1306] px-3 text-[11px] font-extrabold uppercase text-amber-300"
            >
              <Volume2 className="h-3.5 w-3.5" />
              <span>Sound</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={audioMuted ? 'Unmute TV sound' : 'Mute TV sound'}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-[#0c1628] text-white"
          >
            {audioMuted ? (
              <VolumeX className="h-4 w-4 text-red-400" />
            ) : (
              <Volume2 className="h-4 w-4 text-sky-300" />
            )}
          </button>

          <button
            type="button"
            onClick={onDisconnectTv}
            aria-label="Exit TV mode"
            className="flex h-10 items-center gap-1 rounded-xl border border-white/15 bg-[#0c1628] px-3 text-xs font-bold uppercase text-slate-100 hover:border-red-400 hover:text-red-300"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Exit</span>
          </button>
        </div>
      </header>

      {/* Notice Banner (e.g., Friend added / Phone typing prompt) */}
      {(tvNotice || tvMenuPrompt === 'friend_id') && (
        <div
          data-testid="tv-console-notice"
          className={`mx-4 mt-3 sm:mx-7 flex items-center justify-between gap-3 rounded-xl border px-4 py-2 text-xs sm:text-sm font-extrabold ${
            tvMenuPrompt === 'friend_id'
              ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
              : 'border-emerald-400/50 bg-emerald-500/15 text-emerald-100'
          }`}
        >
          <span>
            {tvMenuPrompt === 'friend_id'
              ? 'Type your friend’s Player ID on your phone keyboard, then press Send to TV.'
              : tvNotice}
          </span>
        </div>
      )}

      {/* MAIN CONSOLE STAGE */}
      <main className="flex-1 overflow-y-auto px-4 py-4 sm:px-7 sm:py-5">
        {/* ---------------- TAB 1: HOME / GARAGE ---------------- */}
        {activeTab === 'home' && (
          <div className="grid h-full grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Hero Active Car Card */}
            <section className="relative flex flex-col justify-between overflow-hidden rounded-3xl border border-white/15 bg-[#0b1526] lg:col-span-7 shadow-2xl">
              <div className="relative h-56 sm:h-72 lg:h-full min-h-[240px] w-full overflow-hidden bg-[#060c18]">
                {activeCarThumb ? (
                  <img
                    src={activeCarThumb}
                    alt={activeCar?.name || 'Active car'}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-[#0c1a30]">
                    <Car className="h-24 w-24 text-sky-400/60" />
                  </div>
                )}
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(6,12,24,0.12) 0%, rgba(6,12,24,0.88) 88%)',
                  }}
                />
                <div className="absolute top-4 left-4 flex items-center gap-2">
                  <span className="rounded-lg border border-sky-400/50 bg-[#050b16]/90 px-3 py-1 text-[11px] font-black uppercase tracking-widest text-sky-300">
                    Active Ride · {ownedCars.length > 0 ? `${activeCarIdx + 1}/${ownedCars.length}` : '1/1'}
                  </span>
                  <span className="rounded-lg border border-emerald-400/40 bg-[#050b16]/90 px-3 py-1 text-[11px] font-black uppercase tracking-widest text-emerald-300">
                    Lite Zero-Lag Menu
                  </span>
                </div>
                <div className="absolute right-5 bottom-5 left-5 flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2.5">
                      {activeCar?.paintHex && (
                        <span
                          className="h-4 w-4 rounded-full border-2 border-white/70"
                          style={{ backgroundColor: activeCar.paintHex }}
                        />
                      )}
                      <span className="text-xs font-extrabold uppercase tracking-[0.2em] text-sky-300">
                        {activeCar?.brand || 'Garage'}
                      </span>
                    </div>
                    <h1 className="mt-1 font-display text-3xl sm:text-5xl font-black uppercase tracking-tight text-white">
                      {activeCar?.name || stats.vehicleLabel}
                    </h1>
                  </div>
                  <div className="flex items-center gap-3 text-sm sm:text-base font-black">
                    <span className="rounded-xl border border-white/20 bg-[#071122]/90 px-3.5 py-2 text-sky-200 tabular-nums">
                      {activeCar?.horsepower ? `${activeCar.horsepower} HP` : 'STOCK'}
                    </span>
                    <span className="rounded-xl border border-white/20 bg-[#071122]/90 px-3.5 py-2 text-emerald-200">
                      {activeCar?.drivetrain || stats.driveTrain}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* Right Column: 4 Big PS5 Action Tiles + Selected World Strip */}
            <section className="flex flex-col justify-between gap-4 lg:col-span-5">
              <div className="grid grid-cols-2 gap-3.5">
                {[
                  {
                    label: 'DRIVE NOW',
                    sub: `${selectedCity.shortTitle} · ${driveMode === 'online' ? (friendsOnly ? 'PRIVATE' : 'ONLINE') : 'SOLO'}`,
                    icon: Play,
                    accent: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200',
                    action: () => onLaunchDrive(),
                  },
                  {
                    label: 'VIEW IN 3D',
                    sub: 'Light showroom preview',
                    icon: Eye,
                    accent: 'bg-sky-500/20 border-sky-400/50 text-sky-200',
                    action: () => onEnterView3d(),
                  },
                  {
                    label: 'MY CARS',
                    sub: `${ownedCars.length || 1} cars synced`,
                    icon: Car,
                    accent: 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200',
                    action: () => onSelectTab('cars'),
                  },
                  {
                    label: 'FRIENDS & ID',
                    sub: `${onlineFriendsCount} online now`,
                    icon: Users,
                    accent: 'bg-amber-500/20 border-amber-400/50 text-amber-200',
                    action: () => onSelectTab('friends'),
                  },
                ].map((tile, idx) => {
                  const Icon = tile.icon;
                  const focused = focusIndex === idx;
                  return (
                    <button
                      key={tile.label}
                      type="button"
                      onClick={tile.action}
                      className={`flex flex-col items-start justify-between gap-4 rounded-2xl border p-4 sm:p-5 text-left transition-all ${
                        tile.accent
                      } ${focused ? FOCUS_RING : 'hover:border-white/50'}`}
                    >
                      <Icon className="h-7 w-7" />
                      <div>
                        <div className="font-display text-lg sm:text-xl font-black uppercase tracking-wide text-white">
                          {tile.label}
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-slate-200">
                          {tile.sub}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Selected World / Country Summary Card */}
              <div className="flex items-center gap-4 overflow-hidden rounded-2xl border border-white/15 bg-[#0b1526] p-3">
                <img
                  src={selectedCity.previewImage}
                  alt={selectedCity.title}
                  className="h-20 w-32 shrink-0 rounded-xl object-cover border border-white/15"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-black uppercase tracking-[0.2em] text-sky-300">
                    Next Destination
                  </div>
                  <div className="truncate font-display text-lg font-black uppercase text-white">
                    {selectedCity.title}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs font-bold text-slate-300">
                    <span className="inline-flex items-center gap-1">
                      <Globe className="h-3.5 w-3.5 text-sky-300" />
                      {selectedRegion.label}
                    </span>
                    <span>·</span>
                    <span className="uppercase text-emerald-300">
                      {driveMode === 'online'
                        ? friendsOnly
                          ? 'Private Room'
                          : 'Public Online'
                        : 'Solo Drive'}
                    </span>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ---------------- TAB 2: CARS & STORE (₦0 FREE) ---------------- */}
        {activeTab === 'cars' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-black uppercase tracking-wide text-white">
                  Garage & Store ({ownedCars.length} Owned · {displayCars.length} Total)
                </h2>
                <p className="text-xs sm:text-sm font-bold text-slate-300">
                  Browse with D-Pad · Press X to select owned cars or buy new cars for ₦0 (Free).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 font-mono text-xs font-black text-amber-200">
                  COINS: {profile?.coins ?? 0} · ₦0 MODE
                </div>
                <button
                  type="button"
                  onClick={onEnterView3d}
                  className="flex items-center gap-2 rounded-xl border border-sky-400/50 bg-sky-500/20 px-4 py-2 text-xs font-black uppercase tracking-wider text-sky-100"
                >
                  <Eye className="h-4 w-4" />
                  <span>Inspect in 3D</span>
                </button>
              </div>
            </div>

            {displayCars.length === 0 ? (
              <div className="flex h-56 flex-col items-center justify-center rounded-3xl border border-white/15 bg-[#0b1526] text-center p-6">
                <Car className="h-12 w-12 text-sky-400/60" />
                <p className="mt-3 font-display text-lg font-black uppercase text-white">
                  Syncing your cars from phone...
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {displayCars.map((car, idx) => {
                  const isOwned = 'owned' in car ? car.owned : true;
                  const isSelected = isOwned && car.carId === activeCar?.carId;
                  const isFocused = focusIndex === idx;
                  const thumb = resolveTvCarThumbnail(car);
                  return (
                    <button
                      key={car.carId}
                      type="button"
                      data-testid={`tv-car-card-${car.carId}`}
                      onClick={() => {
                        if (!isOwned && 'owned' in car) {
                          onBuyCar?.(car);
                        } else {
                          onSelectCar(car);
                        }
                      }}
                      className={`group flex flex-col overflow-hidden rounded-2xl border bg-[#0b1526] text-left transition-all ${
                        isFocused
                          ? FOCUS_RING
                          : isSelected
                            ? 'border-emerald-400/80 ring-2 ring-emerald-400/50'
                            : !isOwned
                              ? 'border-amber-400/45 hover:border-amber-300'
                              : 'border-white/15 hover:border-white/40'
                      }`}
                    >
                      <div className="relative h-40 w-full overflow-hidden bg-[#060c18]">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={car.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-[#0c1a30]">
                            <Car className="h-14 w-14 text-sky-400/60" />
                          </div>
                        )}
                        {isSelected ? (
                          <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-lg bg-emerald-400 px-2.5 py-1 text-[10px] font-black uppercase text-slate-950">
                            <Check className="h-3 w-3" />
                            Selected
                          </span>
                        ) : !isOwned ? (
                          <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[10px] font-black uppercase text-slate-950">
                            BUY · ₦0 FREE
                          </span>
                        ) : (
                          <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-lg bg-slate-900/90 border border-white/25 px-2.5 py-1 text-[10px] font-black uppercase text-emerald-300">
                            Owned
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 p-4">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-3 w-3 shrink-0 rounded-full border border-white/60"
                              style={{ backgroundColor: car.paintHex }}
                            />
                            <span className="truncate font-display text-lg font-black uppercase text-white">
                              {car.name}
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs font-bold uppercase text-slate-300">
                            {car.brand}
                          </div>
                        </div>
                        <div className="shrink-0 text-right font-mono text-xs font-extrabold text-sky-300">
                          <div>{car.horsepower} HP</div>
                          <div className="text-slate-300">{car.drivetrain}</div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ---------------- TAB 3: WORLD (Countries & Real Cities) ---------------- */}
        {activeTab === 'world' && (
          <div className="space-y-5">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-black uppercase tracking-[0.2em] text-sky-300">
                <Globe className="h-4 w-4" />
                <span>Select Country / Server Region</span>
              </div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-12">
                {ONLINE_SERVERS.map((srv, idx) => {
                  const isSel = srv.code === selectedCountry;
                  const isFocused = focusIndex === idx;
                  return (
                    <button
                      key={srv.code}
                      type="button"
                      data-testid={`tv-country-${srv.code}`}
                      onClick={() => onSelectCountry(srv.code)}
                      className={`rounded-xl border px-2 py-2.5 text-center transition-all ${
                        isFocused
                          ? FOCUS_RING
                          : isSel
                            ? 'border-sky-400 bg-sky-500/25 text-white'
                            : 'border-white/15 bg-[#0b1526] text-slate-300 hover:border-white/40'
                      }`}
                    >
                      <div className="font-mono text-xs font-black text-sky-300">{srv.tag}</div>
                      <div className="truncate text-[10px] font-bold uppercase mt-0.5">
                        {srv.shortLabel}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
                <MapPin className="h-4 w-4" />
                <span>Select City or Circuit</span>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {SPAWN_LOCATIONS.map((loc, idx) => {
                  const isSel = loc.id === selectedCityId;
                  const isFocused = focusIndex === ONLINE_SERVERS.length + idx;
                  return (
                    <button
                      key={loc.id}
                      type="button"
                      data-testid={`tv-city-${loc.id}`}
                      onClick={() => onSelectCity(loc.id)}
                      className={`group overflow-hidden rounded-2xl border bg-[#0b1526] text-left transition-all ${
                        isFocused
                          ? FOCUS_RING
                          : isSel
                            ? 'border-emerald-400 ring-2 ring-emerald-400/60'
                            : 'border-white/15 hover:border-white/40'
                      }`}
                    >
                      <div className="relative h-36 w-full overflow-hidden bg-[#060c18]">
                        <img
                          src={loc.previewImage}
                          alt={loc.title}
                          className="h-full w-full object-cover"
                        />
                        {isSel && (
                          <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-lg bg-emerald-400 px-2.5 py-1 text-[10px] font-black uppercase text-slate-950">
                            <Check className="h-3 w-3" />
                            Active Map
                          </span>
                        )}
                      </div>
                      <div className="p-3.5">
                        <div className="font-display text-lg font-black uppercase text-white">
                          {loc.title}
                        </div>
                        <div className="text-xs font-bold text-slate-300">{loc.subtitle}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ---------------- TAB 4: FRIENDS & MULTIPLAYER ---------------- */}
        {activeTab === 'friends' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left: Player ID & Room Actions */}
            <section className="flex flex-col gap-4 rounded-3xl border border-white/15 bg-[#0b1526] p-5 lg:col-span-5">
              <div>
                <div className="text-[11px] font-black uppercase tracking-[0.2em] text-sky-300">
                  Your Console Player ID
                </div>
                <div
                  data-testid="tv-friends-my-id"
                  className="mt-1 font-mono text-3xl sm:text-4xl font-black tracking-widest text-white"
                >
                  {myPlayerId}
                </div>
                <p className="mt-2 text-xs font-bold leading-relaxed text-slate-300">
                  Sitting in the same room? Your friend opens the game on their phone or device, adds this ID, and joins your Private Room so you see each other’s cars live.
                </p>
              </div>

              <button
                type="button"
                data-testid="tv-add-friend-btn"
                onClick={onPromptFriendId}
                className={`flex items-center justify-center gap-2 rounded-2xl border border-sky-400/70 bg-sky-500/20 px-4 py-3.5 font-display text-sm font-black uppercase tracking-wider text-white ${
                  focusIndex === 0 ? FOCUS_RING : ''
                }`}
              >
                <UserPlus className="h-5 w-5 text-sky-300" />
                <span>Add Friend by ID (Phone Keyboard)</span>
              </button>

              <button
                type="button"
                onClick={() => onLaunchDrive({ mode: 'online', friendsOnly: true })}
                className={`flex items-center justify-center gap-2 rounded-2xl border border-amber-400/60 bg-amber-500/20 px-4 py-3.5 font-display text-sm font-black uppercase tracking-wider text-amber-100 ${
                  focusIndex === 1 ? FOCUS_RING : ''
                }`}
              >
                <Lock className="h-5 w-5 text-amber-300" />
                <span>Host Private Friends Room</span>
              </button>

              <button
                type="button"
                onClick={() => onLaunchDrive({ mode: 'online', friendsOnly: false })}
                className={`flex items-center justify-center gap-2 rounded-2xl border border-emerald-400/60 bg-emerald-500/20 px-4 py-3.5 font-display text-sm font-black uppercase tracking-wider text-emerald-100 ${
                  focusIndex === 2 ? FOCUS_RING : ''
                }`}
              >
                <Wifi className="h-5 w-5 text-emerald-300" />
                <span>Join Public {selectedRegion.shortLabel} Room</span>
              </button>
            </section>

            {/* Right: Saved Friends List */}
            <section className="flex flex-col gap-3 rounded-3xl border border-white/15 bg-[#0b1526] p-5 lg:col-span-7">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-xl sm:text-2xl font-black uppercase text-white">
                  Friends ({friendsList.length})
                </h2>
                <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                  {onlineFriendsCount} Online
                </span>
              </div>

              {friendsList.length === 0 ? (
                <div className="flex flex-1 min-h-[200px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-[#070f1d] p-6 text-center">
                  <Users className="h-10 w-10 text-slate-500" />
                  <p className="mt-3 font-display text-base font-black uppercase text-slate-200">
                    No friends added yet
                  </p>
                  <p className="mt-1 text-xs font-bold text-slate-400">
                    Press “Add Friend by ID” and your phone keyboard will pop up automatically.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 overflow-y-auto max-h-[360px] pr-1">
                  {friendsList.map((friend, idx) => {
                    const isFocused = focusIndex === 3 + idx;
                    const live = friend.live;
                    return (
                      <div
                        key={friend.id}
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-[#071020] p-3.5 ${
                          isFocused ? FOCUS_RING : 'border-white/15'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`h-3 w-3 shrink-0 rounded-full ${
                              friend.online ? 'bg-emerald-400' : 'bg-slate-600'
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="truncate font-display text-base font-black uppercase text-white">
                              {live?.name || friend.lastKnownName || friend.id}
                            </div>
                            <div className="text-xs font-bold text-slate-400">
                              <span className="font-mono text-sky-300">{friend.id}</span>
                              {friend.online && live
                                ? ` · ${live.cityLabel} (${getServerRegionByCode(live.country).shortLabel})`
                                : ' · Offline'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {friend.online && live && (
                            <button
                              type="button"
                              onClick={() =>
                                onJoinFriend(
                                  friend.id,
                                  live.country || selectedCountry,
                                  live.cityId || selectedCityId,
                                  live.cityLabel || selectedCity.title,
                                )
                              }
                              className="rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-black uppercase text-slate-950"
                            >
                              Join
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Remove ${friend.id}`}
                            onClick={() => onRemoveFriend(friend.id)}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-slate-300 hover:border-red-400 hover:text-red-300"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ---------------- TAB 5: DRIVE LAUNCH DECK ---------------- */}
        {activeTab === 'drive' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Summary Visuals */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
              <div className="overflow-hidden rounded-3xl border border-white/15 bg-[#0b1526]">
                <div className="h-44 w-full overflow-hidden bg-[#060c18]">
                  {activeCarThumb ? (
                    <img
                      src={activeCarThumb}
                      alt={activeCar?.name || 'Car'}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center">
                      <Car className="h-14 w-14 text-sky-400/60" />
                    </div>
                  )}
                </div>
                <div className="p-4">
                  <div className="text-[10px] font-black uppercase tracking-widest text-sky-300">
                    Selected Car
                  </div>
                  <div className="font-display text-xl font-black uppercase text-white">
                    {activeCar?.name || stats.vehicleLabel}
                  </div>
                  <div className="text-xs font-bold text-slate-300">
                    {activeCar?.horsepower ? `${activeCar.horsepower} HP · ${activeCar.drivetrain}` : stats.driveTrain}
                  </div>
                </div>
              </div>

              <div className="overflow-hidden rounded-3xl border border-white/15 bg-[#0b1526]">
                <img
                  src={selectedCity.previewImage}
                  alt={selectedCity.title}
                  className="h-44 w-full object-cover"
                />
                <div className="p-4">
                  <div className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
                    Destination · {selectedRegion.shortLabel}
                  </div>
                  <div className="font-display text-xl font-black uppercase text-white">
                    {selectedCity.title}
                  </div>
                  <div className="text-xs font-bold text-slate-300">{selectedCity.subtitle}</div>
                </div>
              </div>
            </section>

            {/* Launch Mode Controls */}
            <section className="flex flex-col justify-between gap-4 rounded-3xl border border-white/15 bg-[#0b1526] p-5 lg:col-span-5">
              <div className="space-y-3">
                <div className="text-xs font-black uppercase tracking-[0.2em] text-sky-300">
                  Session Mode
                </div>
                <div className="grid grid-cols-1 gap-2.5">
                  {[
                    {
                      label: 'Solo Free Roam',
                      sub: 'Drive alone with zero online overhead',
                      active: driveMode === 'solo',
                      action: () => {
                        onSetDriveMode('solo');
                        onSetFriendsOnly(false);
                      },
                    },
                    {
                      label: `Public Online (${selectedRegion.shortLabel})`,
                      sub: 'See real players in the same country server',
                      active: driveMode === 'online' && !friendsOnly,
                      action: () => {
                        onSetDriveMode('online');
                        onSetFriendsOnly(false);
                      },
                    },
                    {
                      label: 'Host Private Friends Room',
                      sub: 'Only friends with your Player ID can join',
                      active: driveMode === 'online' && friendsOnly,
                      action: () => {
                        onSetDriveMode('online');
                        onSetFriendsOnly(true);
                      },
                    },
                  ].map((opt, idx) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={opt.action}
                      className={`rounded-2xl border p-3.5 text-left transition-all ${
                        focusIndex === idx
                          ? FOCUS_RING
                          : opt.active
                            ? 'border-emerald-400 bg-emerald-500/20 text-white'
                            : 'border-white/15 bg-[#071020] text-slate-200'
                      }`}
                    >
                      <div className="font-display text-base font-black uppercase">{opt.label}</div>
                      <div className="text-xs font-bold text-slate-300">{opt.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  data-testid="tv-start-driving-btn"
                  onClick={() => onLaunchDrive()}
                  className={`flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 font-display text-lg font-black uppercase tracking-wider text-slate-950 shadow-xl hover:bg-emerald-400 ${
                    focusIndex === 3 ? FOCUS_RING : ''
                  }`}
                >
                  <Play className="h-5 w-5 fill-slate-950" />
                  <span>Start Driving on TV</span>
                </button>
                <button
                  type="button"
                  onClick={onEnterView3d}
                  className={`flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-sky-400/50 bg-sky-500/15 font-display text-xs font-black uppercase tracking-wider text-sky-100 ${
                    focusIndex === 4 ? FOCUS_RING : ''
                  }`}
                >
                  <Eye className="h-4 w-4" />
                  <span>View Car in 3D Showroom</span>
                </button>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* BOTTOM PS5 REMOTE LEGEND BAR */}
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#050a14] px-4 py-2.5 sm:px-7 text-xs font-extrabold uppercase tracking-wider text-slate-300">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>
            <strong className="text-white">L1 / R1</strong> Tabs
          </span>
          <span>
            <strong className="text-white">D-Pad / Swipe</strong> Move
          </span>
          <span>
            <strong className="text-sky-300">X</strong> Select
          </span>
          <span>
            <strong className="text-rose-300">O</strong> Back
          </span>
          <span>
            <strong className="text-amber-300">▲</strong> 3D View
          </span>
          <span>
            <strong className="text-emerald-300">■</strong> Drive
          </span>
        </div>
        <div className="text-[11px] font-bold text-slate-400">
          TV Console · Ultra-Light Menu (3D loads only when you Drive or View 3D)
        </div>
      </footer>
    </div>
  );
};
