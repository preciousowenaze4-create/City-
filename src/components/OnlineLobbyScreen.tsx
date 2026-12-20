import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  Globe,
  Loader2,
  RefreshCw,
  UserPlus,
  WifiOff,
  X,
} from 'lucide-react';
import {
  getAvatarPresetById,
  getDriverProfile,
  subscribeDriverProfile,
} from '../world/driverAvatars';
import {
  getRoomCountKey,
  getServerRegionByCode,
  makePrivateRoomId,
  makePublicRoomId,
  ONLINE_SERVERS,
  onlineMultiplayer,
  type ActiveOnlineRoom,
  type FriendWithLiveStatus,
  type OnlineSnapshot,
} from '../world/onlineMultiplayer';
import {
  getAllStoredStreetPreviews,
  SPAWN_LOCATIONS,
  subscribeStreetPreviews,
  type SpawnDestination,
  type SpawnLocationSpec,
} from '../world/spawnCatalog';

export interface OnlineLaunchPayload {
  room: ActiveOnlineRoom;
  dest: SpawnDestination;
  followFriendId?: string;
}

interface OnlineLobbyScreenProps {
  onBack: () => void;
  onLaunchOnline: (payload: OnlineLaunchPayload) => Promise<void> | void;
}

function ServerFlagBadge({
  code,
  className = 'h-3.5 w-5',
}: {
  code: string;
  className?: string;
}) {
  const region = getServerRegionByCode(code);
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-[2px] text-[8px] font-black tracking-tight text-white shadow-inner ${className}`}
      style={{ backgroundColor: region.accentHex }}
      aria-hidden="true"
    >
      {region.tag}
    </span>
  );
}

function SpawnPreviewImg({
  src,
  alt,
  fallback,
}: {
  src: string;
  alt: string;
  fallback: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (failed || !src) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-b from-[#162738] to-[#081018] px-2 text-center">
        <Building2 className="h-7 w-7 text-sky-300/80" />
        <span className="font-display text-[9px] font-bold uppercase tracking-wider text-white/75">
          {fallback}
        </span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover object-center contrast-[1.05] saturate-[1.06]"
    />
  );
}

export const OnlineLobbyScreen: React.FC<OnlineLobbyScreenProps> = ({
  onBack,
  onLaunchOnline,
}) => {
  const [snap, setSnap] = useState<OnlineSnapshot>(() => onlineMultiplayer.getSnapshot());
  const [driverProfile, setDriverProfileState] = useState(() => getDriverProfile());
  const [selectedSpawnId, setSelectedSpawnId] = useState<string>(SPAWN_LOCATIONS[0].id);
  const [onlyForFriends, setOnlyForFriends] = useState(false);
  const [showCustomBody, setShowCustomBody] = useState(true);
  const [serverMenuOpen, setServerMenuOpen] = useState(false);
  const [friendIdInput, setFriendIdInput] = useState('');
  const [searchingFriend, setSearchingFriend] = useState(false);
  const [friendNotice, setFriendNotice] = useState<{
    kind: 'ok' | 'err';
    text: string;
    joinFriendId?: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [launchingLabel, setLaunchingLabel] = useState('JOINING...');
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [previewTick, setPreviewTick] = useState(0);

  const stripRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingTrackRef = useRef(false);
  const serverMenuRef = useRef<HTMLDivElement>(null);
  const [scrollMetrics, setScrollMetrics] = useState<{ leftPct: number; widthPct: number }>({
    leftPct: 0,
    widthPct: 50,
  });

  useEffect(() => {
    const unsubNet = onlineMultiplayer.subscribe(setSnap);
    const unsubDriver = subscribeDriverProfile(setDriverProfileState);
    const unsubPreviews = subscribeStreetPreviews(() => setPreviewTick((n) => n + 1));
    void onlineMultiplayer.acquireLobby();
    return () => {
      unsubNet();
      unsubDriver();
      unsubPreviews();
      onlineMultiplayer.releaseLobby();
    };
  }, []);

  useEffect(() => {
    if (!serverMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!serverMenuRef.current?.contains(e.target as Node)) {
        setServerMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [serverMenuOpen]);

  const previews = useMemo(() => {
    void previewTick;
    return getAllStoredStreetPreviews();
  }, [previewTick]);

  const avatarPreset = useMemo(
    () => getAvatarPresetById(driverProfile.avatarId),
    [driverProfile.avatarId],
  );

  const selectedServer = useMemo(
    () => getServerRegionByCode(snap.myCountry),
    [snap.myCountry],
  );

  const selectedSpawn: SpawnLocationSpec = useMemo(
    () => SPAWN_LOCATIONS.find((s) => s.id === selectedSpawnId) ?? SPAWN_LOCATIONS[0],
    [selectedSpawnId],
  );

  const friends: FriendWithLiveStatus[] = useMemo(() => {
    void snap.onlinePlayers;
    void snap.savedFriends;
    return onlineMultiplayer.getFriendStatuses().sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      return b.addedAt - a.addedAt;
    });
  }, [snap.onlinePlayers, snap.savedFriends]);

  const updateScrollMetrics = useCallback(() => {
    const el = stripRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    if (scrollWidth <= clientWidth + 2) {
      setScrollMetrics({ leftPct: 0, widthPct: 100 });
      return;
    }
    const widthPct = Math.max(18, Math.min(92, (clientWidth / scrollWidth) * 100));
    const maxScroll = Math.max(1, scrollWidth - clientWidth);
    const leftPct = (scrollLeft / maxScroll) * (100 - widthPct);
    setScrollMetrics({ leftPct, widthPct });
  }, []);

  useEffect(() => {
    const raf = window.requestAnimationFrame(updateScrollMetrics);
    window.addEventListener('resize', updateScrollMetrics);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateScrollMetrics);
    };
  }, [updateScrollMetrics]);

  const scrollStripFromPointer = useCallback((clientX: number) => {
    const track = trackRef.current;
    const strip = stripRef.current;
    if (!track || !strip) return;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    const maxScroll = Math.max(0, strip.scrollWidth - strip.clientWidth);
    if (maxScroll <= 0) return;
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    strip.scrollLeft = frac * maxScroll;
  }, []);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (draggingTrackRef.current) scrollStripFromPointer(e.clientX);
    };
    const onUp = () => {
      draggingTrackRef.current = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [scrollStripFromPointer]);

  const isConnected = snap.status === 'connected';
  const isConnecting = snap.status === 'connecting' || snap.status === 'idle';
  const isOfflineLike =
    snap.status === 'offline' || snap.status === 'error' || snap.status === 'unavailable';

  const handleCopyMyId = async () => {
    try {
      await navigator.clipboard?.writeText(snap.myPlayerId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      setCopiedId(false);
    }
  };

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchingFriend) return;
    setLaunchError(null);
    setFriendNotice(null);
    setSearchingFriend(true);
    try {
      const res = await onlineMultiplayer.lookupAndAddFriendById(friendIdInput);
      setFriendNotice({
        kind: res.ok ? 'ok' : 'err',
        text: res.message,
        joinFriendId: res.liveStatus === 'playing' && res.live ? res.live.playerId : undefined,
      });
      if (res.ok) {
        setFriendIdInput('');
      }
    } finally {
      setSearchingFriend(false);
    }
  };

  const handleStartOwnRoom = async () => {
    if (launching) return;
    setLaunchError(null);
    if (!isConnected) {
      setLaunchError('Internet connection is required to play online. Tap Retry to connect.');
      return;
    }
    setLaunching(true);
    setLaunchingLabel('CONNECTING...');
    try {
      const roomId = onlyForFriends
        ? makePrivateRoomId(snap.myPlayerId)
        : makePublicRoomId(snap.myCountry, selectedSpawn.id);

      await onLaunchOnline({
        room: {
          roomId,
          country: snap.myCountry,
          cityId: selectedSpawn.id,
          cityLabel: selectedSpawn.title,
          friendsOnly: onlyForFriends,
          showCustomBody,
        },
        dest: selectedSpawn.destination,
      });
    } catch (err) {
      setLaunchError(err instanceof Error ? err.message : 'Could not join online room.');
    } finally {
      setLaunching(false);
    }
  };

  const handleJoinFriend = async (friend: FriendWithLiveStatus) => {
    if (launching) return;
    setLaunchError(null);
    if (!isConnected) {
      setLaunchError('Internet connection is required to join your friend.');
      return;
    }
    if (!friend.online || !friend.live) {
      setFriendNotice({
        kind: 'err',
        text: `${friend.lastKnownName ?? friend.id} is offline right now.`,
      });
      return;
    }
    if (friend.live.status !== 'playing' || !friend.live.roomId) {
      setFriendNotice({
        kind: 'ok',
        text: `${friend.live.name} is ONLINE right now — waiting for them to enter a city room.`,
      });
      return;
    }

    const spawnSpec =
      SPAWN_LOCATIONS.find((s) => s.id === friend.live?.cityId) ?? SPAWN_LOCATIONS[0];
    setLaunching(true);
    setLaunchingLabel(`JOINING ${friend.live.name.toUpperCase()}...`);
    try {
      await onLaunchOnline({
        room: {
          roomId: friend.live.roomId,
          country: friend.live.country,
          cityId: spawnSpec.id,
          cityLabel: friend.live.cityLabel || spawnSpec.title,
          friendsOnly: friend.live.friendsOnly,
          showCustomBody,
          hostFriendId: friend.id,
        },
        dest: spawnSpec.destination,
        followFriendId: friend.id,
      });
    } catch (err) {
      setLaunchError(err instanceof Error ? err.message : 'Could not join your friend room.');
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex flex-col bg-[#060c14]/78 text-white select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Online Multiplayer Lobby"
    >
      {/* Top Bar — matching IMG_6450 / IMG_6451 */}
      <header className="flex shrink-0 items-stretch gap-1.5 sm:gap-2 px-0 pt-0 pr-2 sm:pr-3">
        {/* Back button */}
        <button
          type="button"
          onClick={onBack}
          disabled={launching}
          aria-label="Back to mode select"
          className="flex h-11 sm:h-13 [@media(max-height:460px)]:h-10 w-11 sm:w-14 [@media(max-height:460px)]:w-10 shrink-0 items-center justify-center bg-[#0c628c] text-white shadow-md transition-colors hover:bg-[#0e74a5] active:brightness-90 disabled:opacity-60"
        >
          <ChevronLeft className="h-6 w-6 stroke-[2.8]" />
        </button>

        {/* Player Card: Avatar + Name + Copyable Real ID */}
        <div className="flex min-w-0 flex-1 items-center justify-between gap-2 bg-[#0b121c]/88 border-b border-r border-white/15 px-2 sm:px-3 py-1 shadow-md">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <img
              src={avatarPreset.thumbnailUrl}
              alt={driverProfile.displayName}
              className="h-8 w-8 sm:h-10 sm:w-10 [@media(max-height:460px)]:h-7 [@media(max-height:460px)]:w-7 shrink-0 rounded-[3px] border border-white/45 bg-[#1b222c] object-cover object-[50%_14%]"
            />
            <div className="min-w-0">
              <p className="truncate font-display text-[11px] sm:text-sm [@media(max-height:460px)]:text-[10.5px] font-bold uppercase tracking-wide text-white leading-tight">
                {driverProfile.displayName || 'Driver'}
              </p>
              <button
                type="button"
                onClick={() => void handleCopyMyId()}
                className="group flex items-center gap-1 text-[10px] sm:text-xs [@media(max-height:460px)]:text-[9.5px] font-semibold tabular-nums tracking-wider text-white/85 hover:text-[#38bdf8]"
                title="Tap to copy your player ID"
              >
                <span>(ID:{snap.myPlayerId})</span>
                {copiedId ? (
                  <Check className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Copy className="h-2.5 w-2.5 opacity-60 group-hover:opacity-100" />
                )}
              </button>
            </div>
          </div>

          {/* Center live connection status strip (truthful, never fake wins/losses) */}
          <div className="hidden sm:flex flex-col items-center justify-center px-2">
            <div className="flex items-center gap-2 font-display text-[10.5px] md:text-xs font-bold uppercase tracking-wider text-white/90">
              <span
                className={`h-2 w-2 rounded-full ${
                  isConnected
                    ? 'bg-emerald-400'
                    : isConnecting
                      ? 'bg-amber-400'
                      : 'bg-red-400'
                }`}
              />
              <span>
                {isConnected
                  ? `ROOM: ${selectedServer.shortLabel}`
                  : isConnecting
                    ? 'CONNECTING TO LIVE SERVER...'
                    : 'OFFLINE · DATA REQUIRED'}
              </span>
            </div>
            <div className="mt-1 h-1.5 w-32 md:w-44 overflow-hidden bg-white/15 border border-white/25">
              <div
                className={`h-full transition-all duration-300 ${
                  isConnected
                    ? 'w-full bg-emerald-400'
                    : isConnecting
                      ? 'w-2/5 bg-amber-400'
                      : 'w-0 bg-red-400'
                }`}
              />
            </div>
          </div>
        </div>

        {/* Right Header Block: Real ONLINE Count + Country SERVER Selector */}
        <div
          ref={serverMenuRef}
          className="relative flex w-[148px] sm:w-[196px] md:w-[218px] [@media(max-height:460px)]:w-[148px] shrink-0 flex-col justify-center bg-[#0b121c]/90 border-b border-l border-white/15 px-2 sm:px-2.5 py-1 shadow-md"
        >
          <div className="flex items-center justify-between gap-1 text-[10px] sm:text-xs font-display font-bold uppercase tracking-wider">
            <span className="text-white/90">ONLINE:</span>
            <span className="tabular-nums text-[#38bdf8] text-xs sm:text-sm font-extrabold">
              {isConnected ? snap.onlineTotal : isConnecting ? '…' : '0'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setServerMenuOpen((o) => !o)}
            className="mt-0.5 flex h-5.5 sm:h-6.5 w-full items-center justify-between gap-1 rounded-[2px] border border-white/35 bg-gradient-to-b from-white to-slate-200 px-1.5 text-[#0b1118] shadow-inner transition-all hover:brightness-105"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <ServerFlagBadge code={selectedServer.code} className="h-3.5 w-5" />
              <span className="truncate font-display text-[9.5px] sm:text-[11px] font-extrabold uppercase tracking-tight">
                {selectedServer.shortLabel}
              </span>
            </span>
            <ChevronDown className="h-3 w-3 shrink-0 opacity-75" />
          </button>

          {serverMenuOpen && (
            <div className="absolute top-full right-0 z-50 mt-1 max-h-[60dvh] w-[196px] overflow-y-auto rounded-[3px] border border-white/30 bg-[#0b131e] py-1 shadow-2xl">
              <div className="px-2.5 py-1 text-[9.5px] font-display font-bold uppercase tracking-wider text-sky-300 border-b border-white/10">
                Select Country Server
              </div>
              {ONLINE_SERVERS.map((srv) => {
                const active = srv.code === selectedServer.code;
                const liveInServer = snap.onlinePlayers.filter(
                  (p) => p.status === 'playing' && !p.friendsOnly && p.country === srv.code,
                ).length;
                return (
                  <button
                    key={srv.code}
                    type="button"
                    onClick={() => {
                      onlineMultiplayer.setCountry(srv.code);
                      setServerMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] font-semibold transition-colors ${
                      active
                        ? 'bg-[#0da3d6]/30 text-white'
                        : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <ServerFlagBadge code={srv.code} className="h-3.5 w-5" />
                      <span className="truncate font-display uppercase tracking-tight">
                        {srv.label}
                      </span>
                    </span>
                    <span className="shrink-0 text-[10px] font-bold tabular-nums text-sky-300">
                      {liveInServer > 0 ? liveInServer : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </header>

      {/* Main Split Content: Left (Select Spawn Point) + Right (Select Friend To Join) */}
      <div className="flex min-h-0 flex-1 flex-row gap-1.5 sm:gap-2.5 px-2 sm:px-3 py-1.5 sm:py-2.5 overflow-hidden">
        {/* LEFT COLUMN: Spawn Point Picker + Checkboxes + START */}
        <section className="flex min-w-0 flex-1 flex-col justify-between">
          {/* Offline / Data Required Banner */}
          {isOfflineLike && (
            <div className="mb-1.5 flex items-center justify-between gap-2 rounded-[3px] border border-red-400/60 bg-red-950/85 px-2.5 py-1.5 text-[10.5px] sm:text-xs text-red-100">
              <div className="flex items-center gap-2 min-w-0">
                <WifiOff className="h-4 w-4 shrink-0 text-red-300" />
                <span className="truncate font-medium">
                  {snap.errorMessage ?? 'Internet connection required for Online Mode.'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void onlineMultiplayer.ensureLobbyConnected(true)}
                className="flex shrink-0 items-center gap-1 rounded-[2px] bg-white px-2.5 py-1 font-display text-[10px] font-bold uppercase text-[#0b1118] hover:bg-slate-200"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </button>
            </div>
          )}

          {/* Dark Spawn Point Box */}
          <div className="flex min-h-0 flex-1 flex-col justify-center rounded-[2px] border border-white/15 bg-[#070c14]/76 p-2 sm:p-3 [@media(max-height:460px)]:p-1.5 shadow-xl">
            <div className="mb-1.5 sm:mb-2 flex items-center justify-between gap-2">
              <h2 className="font-display text-xs sm:text-sm md:text-base [@media(max-height:460px)]:text-[11px] font-extrabold uppercase tracking-wider text-white">
                SELECT SPAWN POINT
              </h2>
              <span className="text-[9.5px] sm:text-[11px] font-display font-bold uppercase tracking-wider text-sky-300">
                {selectedServer.label}
              </span>
            </div>

            {/* Horizontal Row of City Cards */}
            <div
              ref={stripRef}
              onScroll={updateScrollMetrics}
              className="flex min-h-0 flex-1 items-stretch gap-1.5 sm:gap-2.5 overflow-x-auto no-scrollbar pb-1"
            >
              {SPAWN_LOCATIONS.map((loc) => {
                const selected = loc.id === selectedSpawn.id;
                const imgSrc = previews[loc.id] ?? loc.previewImage;
                const liveInCity =
                  snap.roomCountsByKey[getRoomCountKey(snap.myCountry, loc.id)] ?? 0;

                return (
                  <button
                    key={loc.id}
                    type="button"
                    disabled={launching}
                    onClick={(e) => {
                      setSelectedSpawnId(loc.id);
                      e.currentTarget.scrollIntoView({
                        behavior: 'smooth',
                        inline: 'center',
                        block: 'nearest',
                      });
                    }}
                    className={`group relative flex h-full min-h-[120px] max-h-[270px] w-[104px] sm:w-[132px] md:w-[148px] [@media(max-height:460px)]:w-[96px] shrink-0 flex-col overflow-hidden rounded-[2px] border-[2.5px] transition-all ${
                      selected
                        ? 'border-[#22c55e] shadow-[0_0_16px_rgba(34,197,94,0.48)]'
                        : 'border-white/40 hover:border-white/80'
                    }`}
                  >
                    <SpawnPreviewImg
                      src={imgSrc}
                      alt={loc.title}
                      fallback={loc.shortTitle}
                    />
                    {liveInCity > 0 && (
                      <div className="pointer-events-none absolute top-1.5 right-1.5 flex items-center gap-1 rounded-[2px] bg-[#060c14]/88 border border-emerald-400/60 px-1.5 py-0.5 text-[9px] font-display font-bold tabular-nums text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        <span>{liveInCity}</span>
                      </div>
                    )}
                    <div
                      className={`pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/92 via-black/62 to-transparent px-1.5 pb-1.5 pt-6 text-center font-display text-xs sm:text-sm [@media(max-height:460px)]:text-[11px] font-extrabold uppercase tracking-wide ${
                        selected ? 'text-[#4ade80]' : 'text-white'
                      }`}
                    >
                      {loc.shortTitle}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Bottom Synced Scrollbar Track */}
            <div className="mt-1.5">
              <div
                ref={trackRef}
                role="scrollbar"
                aria-label="Scroll spawn points"
                aria-valuenow={Math.round(scrollMetrics.leftPct)}
                aria-valuemin={0}
                aria-valuemax={100}
                tabIndex={0}
                onPointerDown={(e) => {
                  draggingTrackRef.current = true;
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  scrollStripFromPointer(e.clientX);
                }}
                className="relative h-2.5 sm:h-3 w-full cursor-pointer touch-none border border-white/45 bg-[#050a10]/90 overflow-hidden"
              >
                <div
                  className="absolute top-0 bottom-0 bg-white/90"
                  style={{
                    left: `${scrollMetrics.leftPct}%`,
                    width: `${scrollMetrics.widthPct}%`,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Bottom Checkboxes + Centered White START Button */}
          <div className="mt-1.5 sm:mt-2 flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-0.5 text-[10px] sm:text-[11.5px] font-display font-bold uppercase tracking-wide text-white/92">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={onlyForFriends}
                  onClick={() => setOnlyForFriends((v) => !v)}
                  className="flex items-center gap-1.5 hover:text-[#38bdf8]"
                >
                  <span
                    className={`flex h-3.5 w-3.5 sm:h-4 sm:w-4 items-center justify-center rounded-[2px] border-[1.5px] ${
                      onlyForFriends
                        ? 'border-[#0da3d6] bg-[#0da3d6] text-white'
                        : 'border-sky-400/80 bg-black/45'
                    }`}
                  >
                    {onlyForFriends && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                  </span>
                  <span>ONLY FOR FRIENDS</span>
                </button>

                <button
                  type="button"
                  role="checkbox"
                  aria-checked={showCustomBody}
                  onClick={() => setShowCustomBody((v) => !v)}
                  className="flex items-center gap-1.5 hover:text-[#38bdf8]"
                >
                  <span
                    className={`flex h-3.5 w-3.5 sm:h-4 sm:w-4 items-center justify-center rounded-[2px] border-[1.5px] ${
                      showCustomBody
                        ? 'border-[#0da3d6] bg-[#0da3d6] text-white'
                        : 'border-sky-400/80 bg-black/45'
                    }`}
                  >
                    {showCustomBody && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                  </span>
                  <span>SHOW PLAYERS CUSTOM BODY</span>
                </button>
              </div>
            </div>

            {launchError && (
              <p
                role="alert"
                className="rounded-[2px] border border-red-400/60 bg-red-950/85 px-2.5 py-1 text-center text-[10.5px] font-medium text-red-100"
              >
                {launchError}
              </p>
            )}

            <div className="flex items-center justify-center">
              <button
                type="button"
                disabled={launching || !isConnected}
                onClick={() => void handleStartOwnRoom()}
                className="flex h-9 sm:h-11 [@media(max-height:460px)]:h-8.5 min-w-[148px] sm:min-w-[190px] items-center justify-center gap-2 rounded-[4px] border-2 border-[#0da3d6] bg-white px-7 font-display text-sm sm:text-lg font-extrabold uppercase tracking-wider text-[#0b1118] shadow-[0_0_18px_rgba(13,163,214,0.42),0_6px_18px_rgba(0,0,0,0.5)] transition-transform hover:scale-[1.02] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-55"
              >
                {launching ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-[#0da3d6]" />
                    <span className="text-xs sm:text-sm">{launchingLabel}</span>
                  </>
                ) : isConnecting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-[#0da3d6]" />
                    <span className="text-xs sm:text-sm">CONNECTING</span>
                  </>
                ) : (
                  <span>START</span>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: SELECT FRIEND TO JOIN + ADD FRIEND BY ID */}
        <aside className="flex w-[148px] sm:w-[196px] md:w-[218px] [@media(max-height:460px)]:w-[148px] shrink-0 flex-col justify-between rounded-[2px] border border-white/15 bg-[#070c14]/82 p-2 sm:p-2.5 shadow-xl">
          <div className="flex min-h-0 flex-1 flex-col">
            <h3 className="text-center font-display text-[10px] sm:text-xs font-extrabold uppercase tracking-wider text-white leading-tight">
              SELECT FRIEND TO JOIN:
            </h3>

            {/* Live Friend List or Honest Connecting / Empty State */}
            <div className="mt-2 min-h-0 flex-1 overflow-y-auto space-y-1.5 pr-0.5">
              {isConnecting ? (
                <div className="flex h-full min-h-[96px] flex-col items-center justify-center gap-2 text-center text-white/70">
                  <Loader2 className="h-6 w-6 animate-spin text-sky-300" />
                  <span className="text-[10px] font-medium">Checking live players…</span>
                </div>
              ) : friends.length === 0 ? (
                <div className="flex h-full min-h-[96px] flex-col items-center justify-center gap-1.5 px-1.5 text-center">
                  <Globe className="h-6 w-6 text-white/30" />
                  <p className="text-[10px] sm:text-[11px] leading-snug text-white/55">
                    No saved friends yet. Enter a friend&apos;s ID below to find and join them.
                  </p>
                </div>
              ) : (
                friends.map((friend) => {
                  const isPlaying = friend.online && friend.live?.status === 'playing';
                  const regionLabel = friend.live
                    ? getServerRegionByCode(friend.live.country).shortLabel
                    : '';
                  return (
                    <div
                      key={friend.id}
                      className={`group flex items-stretch overflow-hidden rounded-[2px] border transition-colors ${
                        friend.online
                          ? isPlaying
                            ? 'border-emerald-400 bg-white text-[#0b1118]'
                            : 'border-amber-400 bg-white text-[#0b1118]'
                          : 'border-white/30 bg-white/90 text-[#0b1118]'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={launching || !isConnected}
                        onClick={() => void handleJoinFriend(friend)}
                        className="min-w-0 flex-1 px-2 py-1.5 text-left transition-colors hover:bg-sky-50 disabled:opacity-65"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              isPlaying
                                ? 'bg-emerald-500'
                                : friend.online
                                  ? 'bg-amber-500'
                                  : 'bg-slate-400'
                            }`}
                          />
                          <span className="truncate font-display text-[10.5px] sm:text-xs font-extrabold uppercase tracking-tight">
                            {friend.lastKnownName ? friend.lastKnownName : friend.id}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-1 text-[8.5px] sm:text-[9.5px] font-bold uppercase tracking-tight">
                          <span className="truncate tabular-nums text-slate-600">
                            ID: {friend.id}
                          </span>
                          <span
                            className={`shrink-0 ${
                              isPlaying
                                ? 'text-emerald-700'
                                : friend.online
                                  ? 'text-amber-700'
                                  : 'text-slate-400'
                            }`}
                          >
                            {isPlaying
                              ? `JOIN · ${regionLabel}`
                              : friend.online
                                ? 'ONLINE'
                                : 'OFFLINE'}
                          </span>
                        </div>
                        {isPlaying && friend.live?.cityLabel && (
                          <div className="mt-0.5 truncate text-[8.5px] font-semibold text-emerald-700">
                            IN {friend.live.cityLabel}
                          </div>
                        )}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove friend ${friend.id}`}
                        onClick={() => onlineMultiplayer.removeFriendById(friend.id)}
                        className="flex w-6 shrink-0 items-center justify-center border-l border-slate-200 text-red-600 transition-colors hover:bg-red-50 hover:text-red-700"
                      >
                        <X className="h-3.5 w-3.5 stroke-[2.5]" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Add / Find Friend By ID Form */}
          <form onSubmit={(e) => void handleAddFriend(e)} className="mt-2 shrink-0 border-t border-white/15 pt-2">
            <label
              htmlFor="add-friend-id-input"
              className="block text-center font-display text-[9.5px] sm:text-[10.5px] font-bold uppercase tracking-wider text-white/90"
            >
              FIND FRIEND BY ID:
            </label>
            <div className="mt-1.5 flex items-stretch gap-1">
              <input
                id="add-friend-id-input"
                type="text"
                value={friendIdInput}
                onChange={(e) => {
                  setFriendIdInput(e.target.value.toUpperCase());
                  if (friendNotice) setFriendNotice(null);
                }}
                placeholder="ENTER ID..."
                maxLength={14}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                disabled={searchingFriend}
                className="min-w-0 flex-1 rounded-[2px] border border-white/40 bg-black/70 px-2 py-1.5 font-display text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-white placeholder:text-white/40 focus:border-[#0da3d6] focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={!friendIdInput.trim() || searchingFriend}
                aria-label="Find friend by ID"
                className="flex shrink-0 items-center justify-center rounded-[2px] bg-[#0da3d6] px-2 text-white transition-colors hover:bg-[#11b1e8] disabled:bg-white/15 disabled:text-white/40"
              >
                {searchingFriend ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <UserPlus className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            {friendNotice && (
              <div className="mt-1.5 flex flex-col gap-1">
                <p
                  role={friendNotice.kind === 'err' ? 'alert' : 'status'}
                  className={`text-center text-[9.5px] leading-snug font-medium ${
                    friendNotice.kind === 'ok' ? 'text-emerald-300' : 'text-red-300'
                  }`}
                >
                  {friendNotice.text}
                </p>
                {friendNotice.joinFriendId && (
                  <button
                    type="button"
                    disabled={launching || !isConnected}
                    onClick={() => {
                      const target = friends.find((f) => f.id === friendNotice.joinFriendId);
                      if (target) {
                        void handleJoinFriend(target);
                      } else {
                        const live = onlineMultiplayer.findOnlinePlayerById(
                          friendNotice.joinFriendId ?? '',
                        );
                        if (live) {
                          void handleJoinFriend({
                            id: live.playerId,
                            lastKnownName: live.name,
                            addedAt: Date.now(),
                            online: true,
                            live,
                          });
                        }
                      }
                    }}
                    className="w-full rounded-[2px] bg-emerald-500 py-1 font-display text-[10px] font-extrabold uppercase tracking-wider text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-60"
                  >
                    JOIN NOW
                  </button>
                )}
              </div>
            )}
          </form>
        </aside>
      </div>
    </div>
  );
};
