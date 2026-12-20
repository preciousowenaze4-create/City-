import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Ban,
  BatteryFull,
  Check,
  ChevronLeft,
  Clock,
  Copy,
  Eye,
  Home,
  Info,
  MessageSquare,
  Mic,
  MicOff,
  Navigation,
  Phone,
  PhoneOff,
  Send,
  Settings2,
  Signal,
  User,
  UserCheck,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getDriverProfile } from '../world/driverAvatars';
import {
  buildVehicleExchangePayload,
  getSelectedVehicleSpec,
  isVehicleOwned,
  type VehicleExchangePayload,
} from '../world/garageVehicles';
import {
  getServerRegionByCode,
  type OnlinePresenceEntry,
  type OnlineSnapshot,
} from '../world/onlineMultiplayer';
import {
  buildFallbackCarInfoForId,
  onlineSocial,
  type CarExchangeOffer,
  type OnlineSocialSnapshot,
} from '../world/onlineSocial';
import { getStoredVehicleThumbnail } from '../world/vehicleThumbnails';

interface OnlinePlayersPhoneOverlayProps {
  mode: 'players' | 'phone' | null;
  onlineSnap: OnlineSnapshot;
  socialSnap: OnlineSocialSnapshot;
  onClose: () => void;
  onOpenPhone: (playerId: string | null) => void;
  onOpenPlayersList: () => void;
  onOpenSessionMenu: () => void;
  onTeleportToFriend: (playerId: string) => void;
  onShowNotice: (msg: string) => void;
  initialPeerId?: string | null;
}

type PhoneTab = 'contacts' | 'profile' | 'exchange' | 'chat' | 'call';

function HexBadge({ variant }: { variant: 'gold' | 'silver' | 'ring' }) {
  const stroke = variant === 'silver' ? '#cbd5e1' : '#f59e0b';
  const fill =
    variant === 'silver'
      ? 'rgba(148,163,184,0.35)'
      : variant === 'gold'
        ? 'rgba(245,158,11,0.28)'
        : 'rgba(15,23,42,0.55)';
  return (
    <svg viewBox="0 0 28 28" className="h-5 w-5 shrink-0" fill="none">
      <polygon
        points="14,2.5 24.5,8.5 24.5,19.5 14,25.5 3.5,19.5 3.5,8.5"
        fill={fill}
        stroke={stroke}
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      {variant !== 'ring' && (
        <polygon
          points="14,7.5 19.5,10.8 19.5,17.2 14,20.5 8.5,17.2 8.5,10.8"
          fill={stroke}
          fillOpacity={variant === 'silver' ? 0.5 : 0.72}
        />
      )}
    </svg>
  );
}

function CarMiniPreview({
  car,
  label,
}: {
  car: VehicleExchangePayload | null;
  label?: string;
}) {
  const thumb = car
    ? getStoredVehicleThumbnail(car.modelUrl) ?? car.thumbnailUrl ?? null
    : null;

  return (
    <div className="overflow-hidden rounded-lg border border-white/15 bg-slate-900/80">
      <div className="flex items-center justify-between gap-1 border-b border-white/10 bg-black/35 px-2 py-0.5 text-[9px] font-mono font-bold tracking-tight">
        <span className="text-emerald-300">
          HP: {car ? car.horsepower : '---'}
        </span>
        <span className="text-amber-300">
          TQ: {car ? car.torqueNm : '---'}
        </span>
      </div>
      <div className="relative flex h-[62px] items-center justify-center bg-gradient-to-b from-slate-800/50 to-slate-950/80 px-2">
        {thumb ? (
          <img
            src={thumb}
            alt={car?.name ?? 'Vehicle'}
            className="h-[54px] w-full object-contain drop-shadow"
            draggable={false}
          />
        ) : (
          <div className="flex flex-col items-center justify-center text-center">
            {car?.paintHex && (
              <span
                className="mb-1 h-2.5 w-8 rounded-full border border-white/30"
                style={{ backgroundColor: car.paintHex }}
              />
            )}
            <span className="font-display text-[10px] font-bold uppercase tracking-wide text-white/90">
              {car ? car.name : 'Waiting for car info...'}
            </span>
          </div>
        )}
        {label && (
          <span className="absolute top-1 left-1.5 rounded bg-black/60 px-1 py-0.2 font-mono text-[8px] font-bold uppercase text-white/80">
            {label}
          </span>
        )}
        {car?.paintHex && thumb && (
          <span
            className="absolute right-1.5 bottom-1 h-2.5 w-2.5 rounded-full border border-white/50 shadow"
            style={{ backgroundColor: car.paintHex }}
            title={`Paint ${car.paintHex}`}
          />
        )}
      </div>
      {car && (
        <div className="flex items-center justify-between px-2 py-0.5 text-[8.5px] text-slate-300">
          <span className="truncate font-semibold">{car.name}</span>
          <span className="shrink-0 font-mono text-[8px] uppercase text-sky-300">
            {car.drivetrain}
          </span>
        </div>
      )}
    </div>
  );
}

function formatCallDuration(startedAt: number | null, nowMs: number): string {
  if (!startedAt) return '00:00';
  const totalSec = Math.max(0, Math.floor((nowMs - startedAt) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const OnlinePlayersPhoneOverlay: React.FC<OnlinePlayersPhoneOverlayProps> = ({
  mode,
  onlineSnap,
  socialSnap,
  onClose,
  onOpenPhone,
  onOpenPlayersList,
  onOpenSessionMenu,
  onTeleportToFriend,
  onShowNotice,
  initialPeerId,
}) => {
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(initialPeerId ?? null);
  const [tab, setTab] = useState<PhoneTab>(initialPeerId ? 'profile' : 'contacts');
  const [chatInput, setChatInput] = useState('');
  const [copiedId, setCopiedId] = useState(false);
  const [activeExchangeId, setActiveExchangeId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const driver = getDriverProfile();
  const myId = onlineSnap.myPlayerId;
  const region = getServerRegionByCode(onlineSnap.activeRoom?.country);

  // Sync incoming target player when opening the phone from the player list
  useEffect(() => {
    if (mode !== 'phone') {
      onlineSocial.setActiveChatPeer(null);
      return;
    }
    if (initialPeerId) {
      setSelectedPeerId(initialPeerId);
      setTab((prev) => (prev === 'call' ? 'call' : 'profile'));
      onlineSocial.requestPeerCarInfo(initialPeerId);
    } else if (socialSnap.call.phase === 'ringing' || socialSnap.call.phase === 'connected' || socialSnap.call.phase === 'calling') {
      setTab('call');
    } else {
      const pendingIncoming = socialSnap.carExchanges.find(
        (c) => c.direction === 'incoming' && c.status === 'pending',
      );
      if (pendingIncoming) {
        setSelectedPeerId(pendingIncoming.peerId);
        setActiveExchangeId(pendingIncoming.id);
        setTab('exchange');
      } else {
        setTab((prev) => (prev === 'call' ? 'contacts' : prev === 'exchange' ? 'exchange' : selectedPeerId ? 'profile' : 'contacts'));
      }
    }
  }, [mode, initialPeerId]);

  useEffect(() => {
    if (mode === 'phone' && tab === 'chat' && selectedPeerId) {
      onlineSocial.setActiveChatPeer(selectedPeerId);
      const el = chatScrollRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    } else {
      onlineSocial.setActiveChatPeer(null);
    }
  }, [mode, tab, selectedPeerId, socialSnap.dmThreads]);

  useEffect(() => {
    if (socialSnap.call.phase !== 'connected') return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [socialSnap.call.phase]);

  // Switch cleanly to Call screen when an outgoing or incoming call becomes active
  useEffect(() => {
    if (mode === 'phone' && socialSnap.call.phase === 'connected') {
      setTab('call');
    }
  }, [mode, socialSnap.call.phase]);

  const members: OnlinePresenceEntry[] = onlineSnap.roomMembers;
  const otherMembers = useMemo(
    () => members.filter((m) => m.playerId !== myId),
    [members, myId],
  );

  const selectedPlayer = useMemo(
    () => members.find((m) => m.playerId === selectedPeerId) ?? null,
    [members, selectedPeerId],
  );

  const myCarInfo = useMemo(() => {
    try {
      return buildVehicleExchangePayload(getSelectedVehicleSpec());
    } catch {
      return null;
    }
  }, [mode, tab, socialSnap.carExchanges]);

  const peerCarInfo: VehicleExchangePayload | null = useMemo(() => {
    if (!selectedPeerId) return null;
    const live = socialSnap.peerCarInfo[selectedPeerId];
    if (live) return live;
    if (selectedPlayer?.carId) {
      return buildFallbackCarInfoForId(selectedPlayer.carId);
    }
    return null;
  }, [selectedPeerId, selectedPlayer?.carId, socialSnap.peerCarInfo]);

  const pendingExchangeForPeer: CarExchangeOffer | null = useMemo(() => {
    if (activeExchangeId) {
      const byId = socialSnap.carExchanges.find((c) => c.id === activeExchangeId);
      if (byId) return byId;
    }
    if (!selectedPeerId) return null;
    return (
      socialSnap.carExchanges.find(
        (c) => c.peerId === selectedPeerId && c.status === 'pending',
      ) ?? null
    );
  }, [activeExchangeId, selectedPeerId, socialSnap.carExchanges]);

  const incomingPendingCarOffer = useMemo(
    () =>
      socialSnap.carExchanges.find(
        (c) => c.direction === 'incoming' && c.status === 'pending',
      ) ?? null,
    [socialSnap.carExchanges],
  );

  const isAlreadyFriend = selectedPeerId
    ? onlineSnap.savedFriends.some((f) => f.id === selectedPeerId)
    : false;
  const friendReqSent = selectedPeerId
    ? socialSnap.outgoingFriendReqIds.includes(selectedPeerId)
    : false;
  const isMuted = selectedPeerId
    ? socialSnap.mutedPlayerIds.includes(selectedPeerId)
    : false;

  const alreadyOwnsOfferedCar = useMemo(() => {
    const targetCar =
      pendingExchangeForPeer?.direction === 'incoming'
        ? pendingExchangeForPeer.offeredCar
        : peerCarInfo;
    if (!targetCar) return false;
    return isVehicleOwned(targetCar.carId);
  }, [pendingExchangeForPeer, peerCarInfo]);

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard?.writeText(myId);
      setCopiedId(true);
      onShowNotice('UID Copied');
      window.setTimeout(() => setCopiedId(false), 1400);
    } catch {
      onShowNotice(`UID: ${myId}`);
    }
  };

  const handleSelectPlayerFromList = (playerId: string) => {
    if (playerId === myId) return;
    setSelectedPeerId(playerId);
    setActiveExchangeId(null);
    setTab('profile');
    onOpenPhone(playerId);
    onlineSocial.requestPeerCarInfo(playerId);
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPeerId || !chatInput.trim()) return;
    if (onlineSocial.sendDirectMessage(selectedPeerId, chatInput)) {
      setChatInput('');
    }
  };

  if (!mode) return null;

  // ===================== PLAYERS LIST OVERLAY (Screenshot 2) =====================
  if (mode === 'players') {
    const totalCount = Math.max(1, members.length);
    return (
      <div
        className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-3"
        onClick={onClose}
      >
        {/* Subtle compact identity card on the left side */}
        <div
          className="pointer-events-auto fixed top-20 left-3 hidden sm:flex items-center gap-2 rounded-lg border border-white/20 bg-slate-950/78 px-2.5 py-1.5 text-white shadow-lg"
          onClick={(e) => e.stopPropagation()}
        >
          <HexBadge variant="gold" />
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-2">
              <span className="truncate font-display text-[11px] font-extrabold uppercase tracking-wide">
                {driver.displayName || 'Driver'}
              </span>
              <span className="font-mono text-[9px] font-bold text-slate-300">
                ID:{myId}
              </span>
            </div>
            <p className="text-[8.5px] font-semibold uppercase tracking-wider text-emerald-300">
              ONLINE · {onlineSnap.activeRoom?.cityLabel ?? 'Room'}
            </p>
          </div>
        </div>

        {/* Center Players Panel */}
        <div
          className="relative w-[256px] sm:w-[292px] max-h-[82vh] overflow-hidden rounded-lg border border-white/20 bg-slate-950/88 text-white shadow-2xl border-b-2 border-b-amber-400"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-white/15 bg-black/40 px-3 py-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="rounded bg-sky-500/25 border border-sky-400/45 px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-sky-200">
                {region.tag}
              </span>
              <h2 className="truncate font-display text-[13px] font-extrabold uppercase tracking-wider text-white">
                PLAYERS:({totalCount}/20)
              </h2>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Session menu"
                title="Session Menu"
                onClick={onOpenSessionMenu}
                className="flex h-6 w-6 items-center justify-center rounded border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15"
              >
                <Settings2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Close players list"
                onClick={onClose}
                className="flex h-6 w-6 items-center justify-center rounded border border-white/15 bg-white/5 text-white hover:bg-white/15"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Incoming banner shortcut inside players list */}
          {(socialSnap.incomingFriendRequests.length > 0 ||
            incomingPendingCarOffer ||
            socialSnap.call.phase === 'ringing') && (
            <button
              type="button"
              onClick={() => onOpenPhone(
                socialSnap.call.phase === 'ringing'
                  ? socialSnap.call.peerId
                  : incomingPendingCarOffer?.peerId ??
                    socialSnap.incomingFriendRequests[0]?.from ??
                    null,
              )}
              className="flex w-full items-center justify-between border-b border-sky-400/35 bg-sky-500/20 px-3 py-1.5 text-[10px] font-bold text-sky-100 hover:bg-sky-500/30"
            >
              <span className="truncate">
                {socialSnap.call.phase === 'ringing'
                  ? `Incoming call: ${socialSnap.call.peerName}`
                  : incomingPendingCarOffer
                    ? `Car offer from ${incomingPendingCarOffer.peerName}`
                    : `${socialSnap.incomingFriendRequests[0].fromName} sent a friend request`}
              </span>
              <span className="ml-2 shrink-0 rounded bg-emerald-500 px-1.5 py-0.5 text-[8.5px] uppercase text-white">
                Open
              </span>
            </button>
          )}

          {/* Player rows */}
          <div className="max-h-[58vh] divide-y divide-white/10 overflow-y-auto px-2 py-1">
            {members.length === 0 ? (
              <p className="py-6 text-center text-[11px] text-slate-400">
                Connecting to room players...
              </p>
            ) : (
              members.map((m, idx) => {
                const isMe = m.playerId === myId;
                const unread = socialSnap.unreadByPlayer[m.playerId] ?? 0;
                const variant: 'gold' | 'silver' | 'ring' = isMe
                  ? 'gold'
                  : idx % 3 === 1
                    ? 'silver'
                    : idx % 3 === 2
                      ? 'ring'
                      : 'gold';
                return (
                  <button
                    key={m.playerId}
                    type="button"
                    disabled={isMe}
                    onClick={() => handleSelectPlayerFromList(m.playerId)}
                    className={`flex w-full items-center justify-between gap-2 rounded px-2 py-2 text-left transition-colors ${
                      isMe
                        ? 'bg-white/5 cursor-default'
                        : 'hover:bg-white/12 active:bg-white/18'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <HexBadge variant={variant} />
                      <div className="min-w-0">
                        <p className="truncate font-display text-[12px] font-bold uppercase tracking-wide text-white">
                          {m.name} {isMe ? '(YOU)' : ''}
                        </p>
                        <p className="truncate font-mono text-[8.5px] text-slate-400">
                          ID:{m.playerId}
                        </p>
                      </div>
                    </div>
                    {!isMe && (
                      <div className="flex shrink-0 items-center gap-1.5">
                        {unread > 0 && (
                          <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[9px] font-bold text-white">
                            {unread}
                          </span>
                        )}
                        <span className="h-2 w-2 rounded-full bg-emerald-400" />
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    );
  }

  // ===================== COMPACT RIGHT-SIDE SMARTPHONE (Screenshots 3 & 4) =====================
  const timeStr = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const activeThread = selectedPeerId ? socialSnap.dmThreads[selectedPeerId] ?? [] : [];
  const activeCall = socialSnap.call;
  const topFriendReq = socialSnap.incomingFriendRequests[0] ?? null;

  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-end pr-2 sm:pr-4 py-2">
      <div
        className="pointer-events-auto relative flex h-[92vh] max-h-[410px] w-[216px] sm:w-[234px] flex-col overflow-hidden rounded-[22px] border-[2.5px] border-slate-400/55 bg-slate-950/94 text-white shadow-[0_14px_38px_rgba(0,0,0,0.65)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimal Phone Status Bar */}
        <div className="flex shrink-0 items-center justify-between bg-black/55 px-3 py-1 text-[9px] font-semibold text-white/85">
          <span className="flex items-center gap-1">
            <Signal className="h-2.5 w-2.5 text-emerald-400" />
            <span>{region.tag}</span>
          </span>
          <span className="font-mono">{timeStr}</span>
          <BatteryFull className="h-3 w-3 text-white/85" />
        </div>

        {/* Top Alerts: Friend Request / Incoming Call / Incoming Car Offer */}
        {topFriendReq && (
          <div className="shrink-0 border-b border-white/15 bg-slate-800/95 px-2 py-1.5">
            <p className="truncate text-center text-[8.5px] font-extrabold uppercase tracking-wide text-white">
              <UserPlus className="mr-1 inline h-2.5 w-2.5 text-sky-300" />
              {topFriendReq.fromName} wants to become friends
            </p>
            <div className="mt-1 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                aria-label="Accept friend request"
                onClick={() => onlineSocial.respondFriendRequest(topFriendReq.id, true)}
                className="flex h-5 items-center justify-center rounded bg-emerald-600 text-white hover:bg-emerald-500"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Decline friend request"
                onClick={() => onlineSocial.respondFriendRequest(topFriendReq.id, false)}
                className="flex h-5 items-center justify-center rounded bg-rose-600 text-white hover:bg-rose-500"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {activeCall.phase === 'ringing' && tab !== 'call' && (
          <div className="shrink-0 border-b border-emerald-400/40 bg-emerald-950/90 px-2 py-1.5">
            <p className="truncate text-center text-[9px] font-bold text-emerald-200">
              Calling: {activeCall.peerName}
            </p>
            <div className="mt-1 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setTab('call');
                  void onlineSocial.acceptCall();
                }}
                className="flex h-5 items-center justify-center gap-1 rounded bg-emerald-600 text-[8.5px] font-bold uppercase text-white"
              >
                <Phone className="h-2.5 w-2.5" /> Answer
              </button>
              <button
                type="button"
                onClick={() => onlineSocial.declineCall()}
                className="flex h-5 items-center justify-center gap-1 rounded bg-rose-600 text-[8.5px] font-bold uppercase text-white"
              >
                <PhoneOff className="h-2.5 w-2.5" /> Decline
              </button>
            </div>
          </div>
        )}

        {incomingPendingCarOffer && tab !== 'exchange' && (
          <button
            type="button"
            onClick={() => {
              setSelectedPeerId(incomingPendingCarOffer.peerId);
              setActiveExchangeId(incomingPendingCarOffer.id);
              setTab('exchange');
            }}
            className="flex shrink-0 items-center justify-between border-b border-amber-400/40 bg-amber-500/20 px-2.5 py-1 text-[8.5px] font-bold text-amber-100 hover:bg-amber-500/30"
          >
            <span className="truncate">
              <ArrowLeftRight className="mr-1 inline h-2.5 w-2.5" />
              {incomingPendingCarOffer.peerName}: Car Offer
            </span>
            <span className="ml-1 shrink-0 rounded bg-amber-500 px-1 text-[7.5px] uppercase text-black">
              View
            </span>
          </button>
        )}

        {/* Phone Body */}
        <div className="flex-1 overflow-y-auto px-2.5 py-2 space-y-2">
          {/* Your Own Profile Header (NO fake money balance) */}
          <div className="flex items-center justify-between rounded-lg border border-white/12 bg-white/6 px-2 py-1.5">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-800 border border-white/15">
                <User className="h-4 w-4 text-slate-300" />
              </div>
              <div className="min-w-0 leading-tight">
                <p className="truncate font-display text-[10px] font-extrabold uppercase text-white">
                  {driver.displayName || 'Driver'}
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopyUid()}
                  className="flex items-center gap-1 font-mono text-[8.5px] text-slate-300 hover:text-white"
                >
                  <span>UID: {myId}</span>
                  {copiedId ? (
                    <Check className="h-2.5 w-2.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-2.5 w-2.5 opacity-60" />
                  )}
                </button>
              </div>
            </div>
            <button
              type="button"
              aria-label="Session menu"
              onClick={onOpenSessionMenu}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-white/10 text-slate-300 hover:bg-white/10"
            >
              <Info className="h-3 w-3" />
            </button>
          </div>

          {/* ---------- TAB: CONTACTS ---------- */}
          {tab === 'contacts' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-display text-[9.5px] font-bold uppercase tracking-wider text-slate-300">
                  Online Players ({otherMembers.length})
                </span>
                <button
                  type="button"
                  onClick={onOpenPlayersList}
                  className="text-[8.5px] font-bold uppercase text-sky-300 hover:text-sky-200"
                >
                  Full List
                </button>
              </div>
              {otherMembers.length === 0 ? (
                <div className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-5 text-center text-[9.5px] text-slate-400">
                  No other drivers in this room yet.
                </div>
              ) : (
                otherMembers.map((m) => {
                  const unread = socialSnap.unreadByPlayer[m.playerId] ?? 0;
                  return (
                    <button
                      key={m.playerId}
                      type="button"
                      onClick={() => handleSelectPlayerFromList(m.playerId)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/12 bg-white/6 px-2 py-1.5 text-left hover:bg-white/12"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-slate-800">
                          <User className="h-3.5 w-3.5 text-slate-300" />
                        </div>
                        <div className="min-w-0 leading-tight">
                          <p className="truncate font-display text-[10px] font-bold uppercase text-white">
                            {m.name}
                          </p>
                          <p className="text-[8px] font-semibold text-emerald-400">
                            Online
                          </p>
                        </div>
                      </div>
                      {unread > 0 ? (
                        <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[8.5px] font-bold text-white">
                          {unread}
                        </span>
                      ) : (
                        <Phone className="h-3 w-3 shrink-0 text-slate-300" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          )}

          {/* ---------- TAB: PLAYER PROFILE (Screenshot 3) ---------- */}
          {tab === 'profile' && (
            selectedPlayer ? (
              <div className="space-y-1.5">
                {/* 4 compact utility buttons */}
                <div className="grid grid-cols-4 gap-1">
                  <button
                    type="button"
                    aria-label={isMuted ? 'Unmute player' : 'Mute player'}
                    onClick={() => {
                      const m = onlineSocial.toggleMutePlayer(selectedPlayer.playerId);
                      onShowNotice(
                        m ? `Muted ${selectedPlayer.name}` : `Unmuted ${selectedPlayer.name}`,
                      );
                    }}
                    className={`flex h-6 items-center justify-center rounded border text-white transition-colors ${
                      isMuted
                        ? 'border-rose-400/70 bg-rose-500/30 text-rose-200'
                        : 'border-white/15 bg-white/8 hover:bg-white/15'
                    }`}
                  >
                    {isMuted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                  </button>
                  <button
                    type="button"
                    aria-label="Report player"
                    onClick={() => onShowNotice(`Reported ${selectedPlayer.name}`)}
                    className="flex h-6 items-center justify-center rounded border border-white/15 bg-white/8 text-rose-300 hover:bg-white/15"
                  >
                    <Ban className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label="Go to player"
                    onClick={() => {
                      onTeleportToFriend(selectedPlayer.playerId);
                      onShowNotice(`Moving near ${selectedPlayer.name}`);
                    }}
                    className="flex h-6 items-center justify-center rounded border border-white/15 bg-white/8 text-sky-300 hover:bg-white/15"
                  >
                    <Navigation className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label="Add friend"
                    disabled={isAlreadyFriend || friendReqSent}
                    onClick={() =>
                      onlineSocial.sendFriendRequest(
                        selectedPlayer.playerId,
                        selectedPlayer.name,
                      )
                    }
                    className={`flex h-6 items-center justify-center rounded border transition-colors ${
                      isAlreadyFriend
                        ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                        : friendReqSent
                          ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                          : 'border-sky-400/50 bg-sky-500/25 text-sky-200 hover:bg-sky-500/40'
                    }`}
                  >
                    {isAlreadyFriend ? (
                      <UserCheck className="h-3 w-3" />
                    ) : friendReqSent ? (
                      <Clock className="h-3 w-3" />
                    ) : (
                      <UserPlus className="h-3 w-3" />
                    )}
                  </button>
                </div>

                {/* Selected Player Row + Call & Message Icons */}
                <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/15 bg-white/8 px-2 py-1.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-slate-800 border border-white/10">
                      <User className="h-4 w-4 text-slate-300" />
                    </div>
                    <div className="min-w-0 leading-tight">
                      <p className="truncate font-display text-[10px] font-bold uppercase text-white">
                        {selectedPlayer.name}
                      </p>
                      <p className="text-[8px] font-bold text-emerald-400">Online</p>
                      <p className="truncate font-mono text-[7.5px] text-slate-400">
                        UID: {selectedPlayer.playerId}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-label="Call player"
                      onClick={() => {
                        setTab('call');
                        void onlineSocial.startCall(
                          selectedPlayer.playerId,
                          selectedPlayer.name,
                        );
                      }}
                      className="flex h-6 w-6 items-center justify-center rounded bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/40"
                    >
                      <Phone className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      aria-label="Message player"
                      onClick={() => {
                        setTab('chat');
                        onlineSocial.setActiveChatPeer(selectedPlayer.playerId);
                      }}
                      className="relative flex h-6 w-6 items-center justify-center rounded bg-sky-500/25 border border-sky-400/50 text-sky-200 hover:bg-sky-500/40"
                    >
                      <MessageSquare className="h-3 w-3" />
                      {(socialSnap.unreadByPlayer[selectedPlayer.playerId] ?? 0) > 0 && (
                        <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-rose-500 border border-slate-950" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Send Money (coming soon — NO fake money added) & Car Info */}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onShowNotice('Money transfers coming soon')}
                    className="flex h-7 items-center justify-center gap-1 rounded border border-white/15 bg-white/6 text-[9px] font-bold text-white/75 hover:bg-white/12"
                  >
                    <span className="font-mono text-emerald-300">$↑</span>
                    <span>Send</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onlineSocial.requestPeerCarInfo(selectedPlayer.playerId);
                      onShowNotice(
                        peerCarInfo
                          ? `${peerCarInfo.name} · ${peerCarInfo.horsepower} HP`
                          : 'Requesting car specs...',
                      );
                    }}
                    className="flex h-7 items-center justify-center gap-1 rounded border border-white/15 bg-white/6 text-[9px] font-bold text-white/85 hover:bg-white/12"
                  >
                    <Info className="h-3 w-3 text-sky-300" />
                    <span>Specs</span>
                  </button>
                </div>

                {/* Target Player Car Card */}
                <CarMiniPreview car={peerCarInfo} />

                {/* Vinyl & Modification rows */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between rounded border border-white/10 bg-white/5 px-2 py-0.5 text-[9px] text-slate-200">
                    <span className="flex items-center gap-1">
                      <Eye className="h-2.5 w-2.5 text-slate-400" /> Vinyl
                    </span>
                    <span className="font-mono font-bold text-sky-300">
                      {peerCarInfo ? peerCarInfo.vinylCount : '-'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded border border-white/10 bg-white/5 px-2 py-0.5 text-[9px] text-slate-200">
                    <span className="flex items-center gap-1">
                      <Settings2 className="h-2.5 w-2.5 text-slate-400" /> Modification
                    </span>
                    <span className="font-mono font-bold text-amber-300">
                      {peerCarInfo ? peerCarInfo.modCount : '-'}
                    </span>
                  </div>
                </div>

                {/* Bottom Action Buttons: Exchange Car & Sell Car (coming soon) */}
                <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveExchangeId(null);
                      onlineSocial.requestPeerCarInfo(selectedPlayer.playerId);
                      setTab('exchange');
                    }}
                    className="flex h-7 items-center justify-center gap-1 rounded border border-sky-400/60 bg-sky-600/35 text-[9px] font-extrabold uppercase text-white hover:bg-sky-600/55"
                  >
                    <ArrowLeftRight className="h-3 w-3" />
                    <span>Exchange</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onShowNotice('Car selling coming soon')}
                    className="flex h-7 items-center justify-center gap-1 rounded border border-white/15 bg-white/6 text-[9px] font-bold uppercase text-white/75 hover:bg-white/12"
                  >
                    <span className="font-mono text-amber-300">$</span>
                    <span>Sell</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-6 text-center text-[10px] text-slate-400">
                Player left the room.
                <button
                  type="button"
                  onClick={() => setTab('contacts')}
                  className="mt-2 block w-full rounded bg-white/10 py-1 text-white"
                >
                  Back to Players
                </button>
              </div>
            )
          )}

          {/* ---------- TAB: EXCHANGE CAR (Screenshot 4) ---------- */}
          {tab === 'exchange' && (
            <div className="space-y-1.5">
              <p className="text-center font-display text-[11px] font-extrabold uppercase tracking-wider text-white">
                EXCHANGE CAR
              </p>

              {/* Top Card: Your car (when sending) or Incoming offered car (when receiving) */}
              {pendingExchangeForPeer?.direction === 'incoming' ? (
                <>
                  <CarMiniPreview car={pendingExchangeForPeer.offeredCar} label={pendingExchangeForPeer.peerName} />
                  <div className="flex items-center justify-center gap-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-200">
                    <ArrowDown className="h-3 w-3 text-emerald-400" />
                    <span className="truncate">YOUR CAR</span>
                    <ArrowUp className="h-3 w-3 text-sky-400" />
                  </div>
                  <CarMiniPreview car={myCarInfo} label="YOU" />
                </>
              ) : (
                <>
                  <CarMiniPreview car={myCarInfo} label="YOUR CAR" />
                  <div className="flex items-center justify-center gap-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-200">
                    <ArrowDown className="h-3 w-3 text-amber-300" />
                    <span className="truncate">
                      {selectedPlayer?.name ?? pendingExchangeForPeer?.peerName ?? 'PLAYER'}&apos;S CAR
                    </span>
                    <ArrowUp className="h-3 w-3 text-emerald-400" />
                  </div>
                  <CarMiniPreview
                    car={pendingExchangeForPeer?.targetCar ?? peerCarInfo}
                  />
                </>
              )}

              {alreadyOwnsOfferedCar && (
                <p className="text-center text-[8.5px] font-semibold text-amber-300">
                  You already own this car, replace it?
                </p>
              )}

              {/* Action buttons: Sender (Cancel / Offer) vs Receiver (Decline / Confirm) */}
              {pendingExchangeForPeer?.direction === 'incoming' &&
              pendingExchangeForPeer.status === 'pending' ? (
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onlineSocial.respondCarExchange(pendingExchangeForPeer.id, false);
                      setActiveExchangeId(null);
                      setTab('profile');
                    }}
                    className="h-7 rounded bg-rose-600 font-display text-[9.5px] font-extrabold uppercase text-white hover:bg-rose-500"
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onlineSocial.respondCarExchange(pendingExchangeForPeer.id, true);
                      setActiveExchangeId(null);
                      setTab('profile');
                    }}
                    className="h-7 rounded bg-emerald-600 font-display text-[9.5px] font-extrabold uppercase text-white hover:bg-emerald-500"
                  >
                    Confirm
                  </button>
                </div>
              ) : pendingExchangeForPeer?.direction === 'outgoing' &&
                pendingExchangeForPeer.status === 'pending' ? (
                <div className="space-y-1 pt-1">
                  <p className="text-center text-[8.5px] font-bold uppercase text-sky-300 animate-pulse">
                    Waiting for {pendingExchangeForPeer.peerName}...
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onlineSocial.cancelCarExchange(pendingExchangeForPeer.id);
                      setActiveExchangeId(null);
                      setTab('profile');
                    }}
                    className="h-7 w-full rounded bg-rose-600 font-display text-[9.5px] font-extrabold uppercase text-white hover:bg-rose-500"
                  >
                    Cancel Offer
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setTab('profile')}
                    className="h-7 rounded bg-rose-600 font-display text-[9.5px] font-extrabold uppercase text-white hover:bg-rose-500"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!selectedPlayer}
                    onClick={() => {
                      if (!selectedPlayer) return;
                      const created = onlineSocial.sendCarExchangeOffer(
                        selectedPlayer.playerId,
                        selectedPlayer.name,
                        peerCarInfo,
                      );
                      if (created) setActiveExchangeId(created.id);
                    }}
                    className="h-7 rounded bg-emerald-600 font-display text-[9.5px] font-extrabold uppercase text-white hover:bg-emerald-500 disabled:opacity-45"
                  >
                    Offer
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ---------- TAB: DIRECT MESSAGES ---------- */}
          {tab === 'chat' && selectedPlayer && (
            <div className="flex h-[250px] flex-col">
              <div className="mb-1 flex items-center justify-between border-b border-white/10 pb-1">
                <span className="truncate font-display text-[10px] font-bold uppercase text-sky-300">
                  {selectedPlayer.name}
                </span>
                <span className="text-[8px] font-bold text-emerald-400">Online</span>
              </div>
              <div
                ref={chatScrollRef}
                className="flex-1 space-y-1.5 overflow-y-auto pr-0.5"
              >
                {activeThread.length === 0 ? (
                  <p className="pt-8 text-center text-[9px] text-slate-400">
                    Say hello to {selectedPlayer.name}
                  </p>
                ) : (
                  activeThread.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.mine ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-lg px-2 py-1 text-[9.5px] leading-snug ${
                          msg.mine
                            ? 'bg-sky-600 text-white'
                            : 'bg-white/12 text-slate-100'
                        }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={handleSendChat} className="mt-1.5 flex items-center gap-1">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  maxLength={240}
                  placeholder="Message..."
                  className="min-w-0 flex-1 rounded border border-white/20 bg-black/50 px-2 py-1 text-[10px] text-white placeholder:text-slate-400 focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-sky-600 text-white hover:bg-sky-500"
                >
                  <Send className="h-3 w-3" />
                </button>
              </form>
            </div>
          )}

          {/* ---------- TAB: REAL-TIME VOICE CALL ---------- */}
          {tab === 'call' && (
            <div className="flex flex-col items-center justify-center py-6 text-center space-y-3">
              <div className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-emerald-400/70 bg-emerald-500/20">
                <Phone
                  className={`h-6 w-6 text-emerald-300 ${
                    activeCall.phase === 'calling' || activeCall.phase === 'ringing'
                      ? 'animate-pulse'
                      : ''
                  }`}
                />
              </div>
              <div>
                <p className="font-display text-[12px] font-extrabold uppercase text-white">
                  {activeCall.peerName || selectedPlayer?.name || 'Call'}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-emerald-300">
                  {activeCall.phase === 'calling'
                    ? 'Calling...'
                    : activeCall.phase === 'ringing'
                      ? 'Incoming Call'
                      : activeCall.phase === 'connected'
                        ? formatCallDuration(activeCall.startedAt, nowMs)
                        : 'Call Ended'}
                </p>
              </div>

              {activeCall.phase === 'ringing' ? (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Accept call"
                    onClick={() => void onlineSocial.acceptCall()}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-600 text-white shadow hover:bg-emerald-500"
                  >
                    <Phone className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Decline call"
                    onClick={() => {
                      onlineSocial.declineCall();
                      setTab('profile');
                    }}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-600 text-white shadow hover:bg-rose-500"
                  >
                    <PhoneOff className="h-4 w-4" />
                  </button>
                </div>
              ) : activeCall.phase !== 'idle' ? (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label={activeCall.muted ? 'Unmute mic' : 'Mute mic'}
                    onClick={() => onlineSocial.toggleCallMute()}
                    className={`flex h-9 w-9 items-center justify-center rounded-full border ${
                      activeCall.muted
                        ? 'border-amber-400 bg-amber-500/30 text-amber-200'
                        : 'border-white/25 bg-white/10 text-white'
                    }`}
                  >
                    {activeCall.muted ? (
                      <MicOff className="h-4 w-4" />
                    ) : (
                      <Mic className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label="Hang up"
                    onClick={() => {
                      onlineSocial.hangUpCall();
                      setTab(selectedPeerId ? 'profile' : 'contacts');
                    }}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-600 text-white shadow hover:bg-rose-500"
                  >
                    <PhoneOff className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setTab(selectedPeerId ? 'profile' : 'contacts')}
                  className="rounded bg-white/10 px-3 py-1 text-[9.5px] font-bold uppercase text-white"
                >
                  Back
                </button>
              )}
            </div>
          )}
        </div>

        {/* Bottom Phone Navigation Bar (< ⌂ ×) */}
        <div className="flex shrink-0 items-center justify-around border-t border-white/12 bg-black/65 py-1.5 text-white/80">
          <button
            type="button"
            aria-label="Back"
            onClick={() => {
              if (tab === 'chat' || tab === 'exchange' || tab === 'call') {
                setTab(selectedPeerId ? 'profile' : 'contacts');
              } else if (tab === 'profile') {
                setTab('contacts');
              } else {
                onOpenPlayersList();
              }
            }}
            className="flex h-6 w-8 items-center justify-center rounded hover:bg-white/10"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Phone home"
            onClick={() => setTab('contacts')}
            className="flex h-6 w-8 items-center justify-center rounded hover:bg-white/10"
          >
            <Home className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Close phone"
            onClick={onClose}
            className="flex h-6 w-8 items-center justify-center rounded hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
