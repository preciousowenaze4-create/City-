import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { getDriverProfile, subscribeDriverProfile } from './driverAvatars';
import {
  getSelectedVehicleSpec,
  getVehicleUpgradeConfig,
  subscribeGarageVehicles,
} from './garageVehicles';
import {
  formatPlayerShortId,
  getAuthSessionState,
  getInitializedSupabaseClientAsync,
  subscribeAuthSession,
} from './supabaseAuth';

export interface OnlineServerRegion {
  code: string;
  label: string;
  shortLabel: string;
  tag: string;
  accentHex: string;
}

export const ONLINE_SERVERS: readonly OnlineServerRegion[] = [
  { code: 'GLOBAL', label: 'Global', shortLabel: 'GLOBAL', tag: 'GL', accentHex: '#0da3d6' },
  { code: 'NG', label: 'Nigeria', shortLabel: 'NIGERIA', tag: 'NG', accentHex: '#16a34a' },
  { code: 'GB', label: 'United Kingdom', shortLabel: 'UK', tag: 'UK', accentHex: '#2563eb' },
  { code: 'US', label: 'United States', shortLabel: 'USA', tag: 'US', accentHex: '#dc2626' },
  { code: 'CA', label: 'Canada', shortLabel: 'CANADA', tag: 'CA', accentHex: '#ef4444' },
  { code: 'BR', label: 'Brazil', shortLabel: 'BRAZIL', tag: 'BR', accentHex: '#22c55e' },
  { code: 'DE', label: 'Germany', shortLabel: 'GERMANY', tag: 'DE', accentHex: '#eab308' },
  { code: 'FR', label: 'France', shortLabel: 'FRANCE', tag: 'FR', accentHex: '#3b82f6' },
  { code: 'ZA', label: 'South Africa', shortLabel: 'S. AFRICA', tag: 'ZA', accentHex: '#10b981' },
  { code: 'IN', label: 'India', shortLabel: 'INDIA', tag: 'IN', accentHex: '#f97316' },
  { code: 'AE', label: 'UAE', shortLabel: 'UAE', tag: 'AE', accentHex: '#14b8a6' },
  { code: 'JP', label: 'Japan', shortLabel: 'JAPAN', tag: 'JP', accentHex: '#f43f5e' },
] as const;

export function getServerRegionByCode(code: string | null | undefined): OnlineServerRegion {
  const upper = (code ?? '').trim().toUpperCase();
  return ONLINE_SERVERS.find((s) => s.code === upper) ?? ONLINE_SERVERS[0];
}

export type OnlineConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'offline'
  | 'unavailable'
  | 'error';

export interface OnlinePresenceEntry {
  playerId: string;
  name: string;
  avatarId: string;
  status: 'online' | 'lobby' | 'playing';
  country: string;
  cityId: string;
  cityLabel: string;
  roomId: string;
  friendsOnly: boolean;
  carId: string;
  paintHex: string;
  x?: number;
  z?: number;
  yaw?: number;
  joinedAt: number;
}

export interface NetCarState {
  id: string;
  name: string;
  carId: string;
  paint: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pch?: number; // live body pitch rad for flips/tumbles
  rll?: number; // live body roll rad for flips/tumbles
  spd: number; // km/h
  str: number; // wheel steer rad
  rpm?: number; // live engine RPM for spatial remote audio
  thr?: number; // 0..1 accelerator pedal for revving in Park/Neutral
  ign?: 0 | 1 | 2; // 0 = off, 1 = running, 2 = cranking
  pop?: number; // monotonic exhaust pop sequence counter for real-time synced pops
  brk: 0 | 1;
  lgt: 0 | 1;
  rev: 0 | 1;
  sig: -1 | 0 | 1 | 2;
  flm?: number; // 0..1 live exhaust flame intensity
  smk?: number; // 0..1 live drift/burnout tire smoke intensity
  dr?: 0 | 1; // doors open/closed
  hd?: 0 | 1; // hood/bonnet open/closed
  tr?: 0 | 1; // trunk/boot open/closed
  ft?: 0 | 1; // 1 = human walking outside car, 0 = inside car
  fx?: number; // human world X when on foot
  fy?: number; // human world Y when on foot
  fz?: number; // human world Z when on foot
  fyaw?: number; // human facing yaw when on foot
  fspd?: number; // human speed m/s when on foot
  hit?: number; // monotonic collision impact sequence counter
  hsev?: number; // 0..1 impact severity for remote thud & spark burst
  t: number;
}

export interface RemotePlayerRecord {
  playerId: string;
  name: string;
  carId: string;
  paintHex: string;
  state: NetCarState;
  receivedAtMs: number;
  prevState: NetCarState | null;
  prevReceivedAtMs: number;
  vx: number;
  vz: number;
}

export interface SavedFriend {
  id: string;
  lastKnownName?: string;
  addedAt: number;
}

export interface FriendWithLiveStatus extends SavedFriend {
  online: boolean;
  live: OnlinePresenceEntry | null;
}

export interface ActiveOnlineRoom {
  roomId: string;
  country: string;
  cityId: string;
  cityLabel: string;
  friendsOnly: boolean;
  showCustomBody: boolean;
  hostFriendId?: string;
}

export interface LocalCarBroadcastInput {
  x: number;
  y: number;
  z: number;
  yaw: number;
  bodyPitch?: number;
  bodyRoll?: number;
  speedKmh: number;
  wheelSteerRad: number;
  rpm?: number;
  throttle?: number;
  ignitionOn?: boolean;
  ignitionState?: 'off' | 'cranking' | 'running';
  popSeq?: number;
  braking: boolean;
  headlights: boolean;
  reversing: boolean;
  signal: -1 | 0 | 1 | 2;
  flame?: number;
  smoke?: number;
  doorsOpen?: boolean;
  hoodOpen?: boolean;
  bootOpen?: boolean;
  onFoot?: boolean;
  footX?: number;
  footY?: number;
  footZ?: number;
  footYaw?: number;
  footSpeed?: number;
  hitSeq?: number;
  hitSeverity?: number;
  carId?: string;
  paintHex?: string;
}

export interface VoiceSignalPayload {
  from: string;
  to: string; // target playerId or '*' for talk state broadcast
  kind: 'offer' | 'answer' | 'ice' | 'talk';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  talking?: boolean;
}

export interface SocialEventPayload {
  from: string;
  fromName: string;
  to: string; // target playerId or '*'
  kind:
    | 'friend_req'
    | 'friend_res'
    | 'dm'
    | 'car_req'
    | 'car_res'
    | 'car_info_req'
    | 'car_info_res';
  id: string;
  reqId?: string;
  accepted?: boolean;
  status?: 'accepted' | 'declined' | 'cancelled';
  text?: string;
  car?: Record<string, unknown>;
  sentAt: number;
}

export interface CallSignalPayload {
  from: string;
  fromName: string;
  to: string;
  kind: 'ring' | 'accept' | 'decline' | 'hangup' | 'offer' | 'answer' | 'ice';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export interface OnlineSnapshot {
  status: OnlineConnectionStatus;
  errorMessage: string | null;
  myPlayerId: string;
  myCountry: string;
  onlineTotal: number;
  onlinePlayers: OnlinePresenceEntry[];
  roomCountsByKey: Record<string, number>;
  savedFriends: SavedFriend[];
  activeRoom: ActiveOnlineRoom | null;
  roomMembers: OnlinePresenceEntry[];
  roomConnected: boolean;
}

const DEVICE_ID_KEY = 'cpm_online_device_id_v1';
const SAVED_FRIENDS_KEY = 'cpm_online_friends_v1';
const PREFERRED_SERVER_KEY = 'cpm_online_server_v1';
const GLOBAL_LOBBY_CHANNEL = 'online:global-lobby';
const ROOM_CHANNEL_PREFIX = 'online:room:';

const MOVING_SEND_INTERVAL_MS = 66; // ~15 Hz smooth realtime sync
const IDLE_SEND_INTERVAL_MS = 750; // lightweight heartbeat when parked
const LOBBY_POS_SYNC_INTERVAL_MS = 10000; // Infrequent global lobby position refresh (avoids presence broadcast lag while driving)
const LOBBY_POS_MIN_MOVE_M = 18;
const STALE_PLAYER_MS = 15000;

export function normalizePlayerId(raw: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/^ID[:\s]*/i, '')
    .replace(/[^A-Z0-9]/g, '');
  return cleaned.slice(0, 12);
}

export function isValidFriendId(raw: string): boolean {
  const norm = normalizePlayerId(raw);
  return norm.length >= 4 && norm.length <= 12;
}

export function makePublicRoomId(country: string, cityId: string): string {
  const c = getServerRegionByCode(country).code;
  const city = (cityId || 'nyc').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'nyc';
  return `pub:${c}:${city}`;
}

export function makePrivateRoomId(hostPlayerId: string): string {
  return `priv:${normalizePlayerId(hostPlayerId) || 'HOST'}`;
}

export function getRoomCountKey(country: string, cityId: string): string {
  return `${getServerRegionByCode(country).code}:${cityId}`;
}

export function computeSpawnOffsetNearFriend(
  fx: number,
  fz: number,
  fyaw = 0,
): { x: number; z: number; yaw: number } {
  // Spawn 7.2 m to the right side of the friend facing the same direction so cars never overlap
  const rightX = Math.cos(fyaw);
  const rightZ = -Math.sin(fyaw);
  return {
    x: Number((fx + rightX * 7.2).toFixed(2)),
    z: Number((fz + rightZ * 7.2).toFixed(2)),
    yaw: fyaw,
  };
}

/**
 * Deduplicates raw Supabase Presence state by `playerId` (keeping the newest entry)
 * so one real player never gets double-counted across reconnects or tabs.
 */
export function extractUniquePresenceEntries(
  presenceState: Record<string, unknown[]>,
): OnlinePresenceEntry[] {
  const byPlayer = new Map<string, OnlinePresenceEntry>();
  for (const metas of Object.values(presenceState)) {
    if (!Array.isArray(metas)) continue;
    for (const raw of metas) {
      if (!raw || typeof raw !== 'object') continue;
      const obj = raw as Partial<OnlinePresenceEntry>;
      const pid = typeof obj.playerId === 'string' ? normalizePlayerId(obj.playerId) : '';
      if (!pid) continue;
      const entry: OnlinePresenceEntry = {
        playerId: pid,
        name:
          typeof obj.name === 'string' && obj.name.trim()
            ? obj.name.trim().slice(0, 28)
            : 'Driver',
        avatarId: typeof obj.avatarId === 'string' ? obj.avatarId : 'driver_m1',
        status:
          obj.status === 'playing'
            ? 'playing'
            : obj.status === 'lobby'
              ? 'lobby'
              : 'online',
        country: getServerRegionByCode(obj.country).code,
        cityId: typeof obj.cityId === 'string' && obj.cityId ? obj.cityId : 'nyc',
        cityLabel:
          typeof obj.cityLabel === 'string' && obj.cityLabel ? obj.cityLabel : 'Midtown NYC',
        roomId: typeof obj.roomId === 'string' ? obj.roomId : '',
        friendsOnly: Boolean(obj.friendsOnly),
        carId:
          typeof obj.carId === 'string' && obj.carId
            ? obj.carId
            : 'honda_civic_type_r_fd2',
        paintHex: typeof obj.paintHex === 'string' ? obj.paintHex : '',
        x: typeof obj.x === 'number' && Number.isFinite(obj.x) ? obj.x : undefined,
        z: typeof obj.z === 'number' && Number.isFinite(obj.z) ? obj.z : undefined,
        yaw: typeof obj.yaw === 'number' && Number.isFinite(obj.yaw) ? obj.yaw : undefined,
        joinedAt: typeof obj.joinedAt === 'number' ? obj.joinedAt : 0,
      };
      const prev = byPlayer.get(pid);
      if (!prev || entry.joinedAt >= prev.joinedAt) {
        byPlayer.set(pid, entry);
      }
    }
  }
  return Array.from(byPlayer.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function buildRoomCountsByKey(
  entries: readonly OnlinePresenceEntry[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const e of entries) {
    if (e.status !== 'playing' || e.friendsOnly) continue;
    const key = getRoomCountKey(e.country, e.cityId);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

export function mergeSavedFriendList(
  prev: readonly SavedFriend[],
  rawId: string,
  myPlayerId: string,
  lastKnownName?: string,
): { ok: true; next: SavedFriend[]; added: SavedFriend } | { ok: false; error: string } {
  const norm = normalizePlayerId(rawId);
  if (!isValidFriendId(norm)) {
    return { ok: false, error: 'Enter a valid player ID (4–12 letters or numbers).' };
  }
  if (norm === normalizePlayerId(myPlayerId)) {
    return { ok: false, error: 'That is your own player ID.' };
  }
  if (prev.some((f) => normalizePlayerId(f.id) === norm)) {
    return { ok: false, error: 'This player is already in your friend list.' };
  }
  const added: SavedFriend = {
    id: norm,
    lastKnownName: lastKnownName?.trim() ? lastKnownName.trim().slice(0, 28) : undefined,
    addedAt: Date.now(),
  };
  return { ok: true, next: [added, ...prev].slice(0, 40), added };
}

function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'PLAYER01';
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing && isValidFriendId(existing)) {
      return normalizePlayerId(existing);
    }
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let id = '';
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint8Array(8);
      crypto.getRandomValues(buf);
      for (let i = 0; i < 8; i++) id += alphabet[buf[i] % alphabet.length];
    } else {
      for (let i = 0; i < 8; i++) id += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    window.localStorage.setItem(DEVICE_ID_KEY, id);
    return id;
  } catch {
    return 'PLAYER01';
  }
}

let tvPairedPlayerIdOverride: string | null = null;

export function getMyOnlinePlayerId(): string {
  if (tvPairedPlayerIdOverride && isValidFriendId(tvPairedPlayerIdOverride)) {
    return tvPairedPlayerIdOverride;
  }
  const session = getAuthSessionState();
  if (session.userId) {
    return formatPlayerShortId(session.userId);
  }
  return getOrCreateDeviceId();
}

function readPreferredServer(): string {
  if (typeof window === 'undefined') return 'GLOBAL';
  try {
    const raw = window.localStorage.getItem(PREFERRED_SERVER_KEY);
    if (raw) return getServerRegionByCode(raw).code;
  } catch {
    // Ignore storage restrictions
  }
  return 'GLOBAL';
}

function writePreferredServer(code: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFERRED_SERVER_KEY, getServerRegionByCode(code).code);
  } catch {
    // Ignore storage restrictions
  }
}

function readSavedFriends(): SavedFriend[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SAVED_FRIENDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: SavedFriend[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const id = typeof item.id === 'string' ? normalizePlayerId(item.id) : '';
      if (!id || !isValidFriendId(id) || seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        lastKnownName:
          typeof item.lastKnownName === 'string' && item.lastKnownName.trim()
            ? item.lastKnownName.trim().slice(0, 28)
            : undefined,
        addedAt: typeof item.addedAt === 'number' ? item.addedAt : Date.now(),
      });
    }
    return out;
  } catch {
    return [];
  }
}

function writeSavedFriends(list: SavedFriend[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SAVED_FRIENDS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage restrictions
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function getLocalCarIdentity(): { carId: string; paintHex: string } {
  try {
    const spec = getSelectedVehicleSpec();
    const upgrade = getVehicleUpgradeConfig(spec);
    return {
      carId: spec.id,
      paintHex: upgrade.exteriorPaintHex || '',
    };
  } catch {
    return { carId: 'honda_civic_type_r_fd2', paintHex: '' };
  }
}

function validateNetCarState(raw: unknown, myPlayerId: string): NetCarState | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Partial<NetCarState>;
  const id = typeof o.id === 'string' ? normalizePlayerId(o.id) : '';
  if (!id || id === myPlayerId) return null;
  if (
    typeof o.x !== 'number' ||
    !Number.isFinite(o.x) ||
    typeof o.y !== 'number' ||
    !Number.isFinite(o.y) ||
    typeof o.z !== 'number' ||
    !Number.isFinite(o.z) ||
    typeof o.yaw !== 'number' ||
    !Number.isFinite(o.yaw)
  ) {
    return null;
  }
  return {
    id,
    name: typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 28) : 'Driver',
    carId: typeof o.carId === 'string' && o.carId ? o.carId : 'honda_civic_type_r_fd2',
    paint: typeof o.paint === 'string' && o.paint.length <= 16 ? o.paint : '',
    x: o.x,
    y: o.y,
    z: o.z,
    yaw: o.yaw,
    spd: typeof o.spd === 'number' && Number.isFinite(o.spd) ? o.spd : 0,
    str: typeof o.str === 'number' && Number.isFinite(o.str) ? o.str : 0,
    rpm:
      typeof o.rpm === 'number' && Number.isFinite(o.rpm)
        ? Math.max(0, Math.min(12000, o.rpm))
        : undefined,
    thr:
      typeof o.thr === 'number' && Number.isFinite(o.thr)
        ? Math.max(0, Math.min(1, o.thr))
        : undefined,
    ign: o.ign === 0 ? 0 : o.ign === 2 ? 2 : 1,
    pop:
      typeof o.pop === 'number' && Number.isFinite(o.pop) && o.pop >= 0
        ? Math.min(1_000_000, Math.floor(o.pop))
        : undefined,
    brk: o.brk === 1 ? 1 : 0,
    lgt: o.lgt === 1 ? 1 : 0,
    rev: o.rev === 1 ? 1 : 0,
    sig: o.sig === -1 || o.sig === 1 || o.sig === 2 ? o.sig : 0,
    pch:
      typeof o.pch === 'number' && Number.isFinite(o.pch)
        ? Math.max(-Math.PI, Math.min(Math.PI, o.pch))
        : 0,
    rll:
      typeof o.rll === 'number' && Number.isFinite(o.rll)
        ? Math.max(-Math.PI, Math.min(Math.PI, o.rll))
        : 0,
    flm:
      typeof o.flm === 'number' && Number.isFinite(o.flm)
        ? Math.max(0, Math.min(1, o.flm))
        : 0,
    smk:
      typeof o.smk === 'number' && Number.isFinite(o.smk)
        ? Math.max(0, Math.min(1, o.smk))
        : 0,
    dr: o.dr === 1 ? 1 : 0,
    hd: o.hd === 1 ? 1 : 0,
    tr: o.tr === 1 ? 1 : 0,
    ft: o.ft === 1 ? 1 : 0,
    fx: typeof o.fx === 'number' && Number.isFinite(o.fx) ? o.fx : undefined,
    fy: typeof o.fy === 'number' && Number.isFinite(o.fy) ? o.fy : undefined,
    fz: typeof o.fz === 'number' && Number.isFinite(o.fz) ? o.fz : undefined,
    fyaw: typeof o.fyaw === 'number' && Number.isFinite(o.fyaw) ? o.fyaw : undefined,
    fspd:
      typeof o.fspd === 'number' && Number.isFinite(o.fspd)
        ? Math.max(0, Math.min(12, o.fspd))
        : 0,
    hit:
      typeof o.hit === 'number' && Number.isFinite(o.hit) && o.hit >= 0
        ? Math.min(1_000_000, Math.floor(o.hit))
        : 0,
    hsev:
      typeof o.hsev === 'number' && Number.isFinite(o.hsev)
        ? Math.max(0, Math.min(1, o.hsev))
        : 0,
    t: typeof o.t === 'number' && Number.isFinite(o.t) ? o.t : Date.now(),
  };
}

class OnlineMultiplayerService {
  private client: SupabaseClient | null = null;
  private lobbyChannel: RealtimeChannel | null = null;
  private roomChannel: RealtimeChannel | null = null;
  private voiceSignalListeners = new Set<(msg: VoiceSignalPayload) => void>();
  private socialEventListeners = new Set<(msg: SocialEventPayload) => void>();
  private callSignalListeners = new Set<(msg: CallSignalPayload) => void>();
  private roomLeaveListeners = new Set<() => void>();
  private lobbyActiveUsers = 0;
  private appPresenceUsers = 0;
  private inLobbyScreen = false;
  private activePresenceKey = '';

  private status: OnlineConnectionStatus = 'idle';
  private errorMessage: string | null = null;
  private myCountry: string = readPreferredServer();
  private onlinePlayers: OnlinePresenceEntry[] = [];
  private roomCountsByKey: Record<string, number> = {};
  private savedFriends: SavedFriend[] = readSavedFriends();
  private activeRoom: ActiveOnlineRoom | null = null;
  private roomMembers: OnlinePresenceEntry[] = [];
  private roomConnected = false;

  private remotePlayers = new Map<string, RemotePlayerRecord>();
  private lastLocalPos: { x: number; z: number; yaw: number } | null = null;
  private lastCarPayload: NetCarState | null = null;
  private lastPingReplyAtMs = 0;
  private lastSendAtMs = 0;
  private lastLobbyPosSyncAtMs = 0;
  private lastLobbyTrackedPos: { x: number; z: number } | null = null;
  private lastLobbyIdentitySig = '';
  private lastLobbyPresenceSig = '';
  private lastWasMoving = false;
  private lastSentIgnCode: 0 | 1 | 2 | -1 = -1;
  private lastSentPopSeq = -1;
  private networkListenersBound = false;
  private storeListenersBound = false;
  private connectPromise: Promise<boolean> | null = null;
  private listeners = new Set<(snap: OnlineSnapshot) => void>();

  private bindNetworkEvents(): void {
    if (this.networkListenersBound || typeof window === 'undefined') return;
    this.networkListenersBound = true;
    window.addEventListener('offline', () => {
      this.status = 'offline';
      this.errorMessage = 'No internet connection. Turn on mobile data or Wi-Fi to play online.';
      this.roomConnected = false;
      this.emit();
    });
    window.addEventListener('online', () => {
      if (this.appPresenceUsers > 0 || this.lobbyActiveUsers > 0 || this.activeRoom) {
        void this.ensureLobbyConnected(true);
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (
        document.visibilityState === 'visible' &&
        (this.appPresenceUsers > 0 || this.lobbyActiveUsers > 0 || this.activeRoom) &&
        !isBrowserOffline() &&
        this.status !== 'connected'
      ) {
        void this.ensureLobbyConnected(true);
      }
    });
  }

  private syncedFriendsUserId = '';

  private bindIdentityStores(): void {
    if (this.storeListenersBound || typeof window === 'undefined') return;
    this.storeListenersBound = true;
    const handleIdentityChange = () => {
      const session = getAuthSessionState();
      if (session.userId && session.userId !== this.syncedFriendsUserId) {
        void this.syncCloudFriendsFromAccount();
      } else if (!session.userId) {
        this.syncedFriendsUserId = '';
      }
      const myId = getMyOnlinePlayerId();
      const driver = getDriverProfile();
      const car = getLocalCarIdentity();
      const nextSig = `${myId}|${driver.displayName}|${driver.avatarId}|${car.carId}|${car.paintHex}`;
      if (this.lobbyChannel && this.activePresenceKey && this.activePresenceKey !== myId) {
        this.lastLobbyIdentitySig = nextSig;
        if (this.appPresenceUsers > 0 || this.lobbyActiveUsers > 0 || this.activeRoom) {
          void this.ensureLobbyConnected(true);
        }
        return;
      }
      if (nextSig === this.lastLobbyIdentitySig) {
        return;
      }
      this.lastLobbyIdentitySig = nextSig;
      this.emit();
      if (this.lobbyChannel && this.status === 'connected') {
        void this.trackLobbyPresence();
      }
    };
    subscribeAuthSession(handleIdentityChange);
    subscribeDriverProfile(handleIdentityChange);
    subscribeGarageVehicles(handleIdentityChange);
  }

  private async syncCloudFriendsFromAccount(): Promise<void> {
    const session = getAuthSessionState();
    if (!session.userId) return;
    const client = this.client ?? (await getInitializedSupabaseClientAsync());
    if (!client) return;
    this.client = client;
    this.syncedFriendsUserId = session.userId;
    try {
      const { data, error } = await client
        .from('online_friends')
        .select('friend_id, friend_name, created_at')
        .eq('user_id', session.userId)
        .order('created_at', { ascending: false });
      if (error || !Array.isArray(data)) return;

      const myNorm = normalizePlayerId(getMyOnlinePlayerId());
      const byId = new Map<string, SavedFriend>();
      for (const f of this.savedFriends) {
        const nid = normalizePlayerId(f.id);
        if (nid && nid !== myNorm) byId.set(nid, f);
      }
      let changed = false;
      for (const row of data as Array<{ friend_id?: string; friend_name?: string; created_at?: string }>) {
        const fid = typeof row.friend_id === 'string' ? normalizePlayerId(row.friend_id) : '';
        if (!fid || !isValidFriendId(fid) || fid === myNorm) continue;
        const fname =
          typeof row.friend_name === 'string' && row.friend_name.trim() && row.friend_name.trim() !== 'Driver'
            ? row.friend_name.trim().slice(0, 28)
            : undefined;
        const existing = byId.get(fid);
        if (!existing) {
          changed = true;
          byId.set(fid, {
            id: fid,
            lastKnownName: fname,
            addedAt: row.created_at ? Date.parse(row.created_at) || Date.now() : Date.now(),
          });
        } else if (fname && !existing.lastKnownName) {
          changed = true;
          byId.set(fid, { ...existing, lastKnownName: fname });
        }
      }

      // Backfill any local-only saved friends into user's cloud list
      const cloudIds = new Set(
        (data as Array<{ friend_id?: string }>)
          .map((r) => (typeof r.friend_id === 'string' ? normalizePlayerId(r.friend_id) : ''))
          .filter(Boolean),
      );
      const localToUpload = Array.from(byId.values()).filter((f) => !cloudIds.has(f.id));
      if (localToUpload.length > 0) {
        void client
          .from('online_friends')
          .upsert(
            localToUpload.map((f) => ({
              user_id: session.userId,
              friend_id: f.id,
              friend_name: f.lastKnownName || 'Driver',
            })),
            { onConflict: 'user_id,friend_id' },
          );
      }

      // Hydrate latest display_name from player_profiles via safe RPC
      const ids = Array.from(byId.keys());
      if (ids.length > 0) {
        const { data: profiles } = await client.rpc('get_players_by_short_ids', {
          short_ids: ids,
        });
        if (Array.isArray(profiles)) {
          for (const p of profiles as Array<{ short_id?: string; display_name?: string }>) {
            const sid = typeof p.short_id === 'string' ? normalizePlayerId(p.short_id) : '';
            const dname = typeof p.display_name === 'string' ? p.display_name.trim().slice(0, 28) : '';
            const existing = sid ? byId.get(sid) : undefined;
            if (existing && dname && existing.lastKnownName !== dname) {
              byId.set(sid, { ...existing, lastKnownName: dname });
              changed = true;
            }
          }
        }
      }

      if (changed) {
        this.savedFriends = Array.from(byId.values())
          .sort((a, b) => b.addedAt - a.addedAt)
          .slice(0, 40);
        writeSavedFriends(this.savedFriends);
        this.emit();
      }
    } catch {
      // Keep localStorage friend list if cloud table is unreachable
    }
  }

  private async upsertCloudFriend(friendId: string, friendName?: string): Promise<void> {
    const session = getAuthSessionState();
    if (!session.userId) return;
    const client = this.client ?? (await getInitializedSupabaseClientAsync());
    if (!client) return;
    try {
      await client.from('online_friends').upsert(
        {
          user_id: session.userId,
          friend_id: normalizePlayerId(friendId),
          friend_name: friendName?.trim().slice(0, 40) || 'Driver',
        },
        { onConflict: 'user_id,friend_id' },
      );
    } catch {
      // Local saved friend still persists
    }
  }

  private async deleteCloudFriend(friendId: string): Promise<void> {
    const session = getAuthSessionState();
    if (!session.userId) return;
    const client = this.client ?? (await getInitializedSupabaseClientAsync());
    if (!client) return;
    try {
      await client
        .from('online_friends')
        .delete()
        .eq('user_id', session.userId)
        .eq('friend_id', normalizePlayerId(friendId));
    } catch {
      // Ignore offline delete errors
    }
  }

  public getSnapshot(): OnlineSnapshot {
    return {
      status: this.status,
      errorMessage: this.errorMessage,
      myPlayerId: getMyOnlinePlayerId(),
      myCountry: this.myCountry,
      onlineTotal: this.onlinePlayers.length,
      onlinePlayers: this.onlinePlayers,
      roomCountsByKey: this.roomCountsByKey,
      savedFriends: this.savedFriends,
      activeRoom: this.activeRoom,
      roomMembers: this.roomMembers,
      roomConnected: this.roomConnected,
    };
  }

  public getRemotePlayersMap(): ReadonlyMap<string, RemotePlayerRecord> {
    return this.remotePlayers;
  }

  public getLocalPlayerPosition(): { x: number; z: number; yaw: number } | null {
    return this.lastLocalPos;
  }

  public getRemotePlayerDistanceMeters(playerId: string): number | null {
    if (!this.lastLocalPos) return null;
    const rec = this.remotePlayers.get(playerId);
    if (!rec) return null;
    return Math.hypot(rec.state.x - this.lastLocalPos.x, rec.state.z - this.lastLocalPos.z);
  }

  public onVoiceSignal(listener: (msg: VoiceSignalPayload) => void): () => void {
    this.voiceSignalListeners.add(listener);
    return () => {
      this.voiceSignalListeners.delete(listener);
    };
  }

  public onRoomLeave(listener: () => void): () => void {
    this.roomLeaveListeners.add(listener);
    return () => {
      this.roomLeaveListeners.delete(listener);
    };
  }

  public sendVoiceSignal(msg: Omit<VoiceSignalPayload, 'from'>): void {
    if (!this.roomChannel || !this.roomConnected || isBrowserOffline()) return;
    const payload: VoiceSignalPayload = {
      ...msg,
      from: getMyOnlinePlayerId(),
    };
    void this.roomChannel.send({
      type: 'broadcast',
      event: 'voice_sig',
      payload,
    });
  }

  public onSocialEvent(listener: (msg: SocialEventPayload) => void): () => void {
    this.socialEventListeners.add(listener);
    return () => {
      this.socialEventListeners.delete(listener);
    };
  }

  public sendSocialEvent(msg: Omit<SocialEventPayload, 'from' | 'fromName' | 'sentAt'>): boolean {
    if (!this.roomChannel || !this.roomConnected || isBrowserOffline()) return false;
    const driver = getDriverProfile();
    const payload: SocialEventPayload = {
      ...msg,
      from: getMyOnlinePlayerId(),
      fromName: (driver.displayName || 'Driver').trim().slice(0, 28) || 'Driver',
      sentAt: Date.now(),
    };
    void this.roomChannel.send({
      type: 'broadcast',
      event: 'social',
      payload,
    });
    return true;
  }

  public onCallSignal(listener: (msg: CallSignalPayload) => void): () => void {
    this.callSignalListeners.add(listener);
    return () => {
      this.callSignalListeners.delete(listener);
    };
  }

  public sendCallSignal(msg: Omit<CallSignalPayload, 'from' | 'fromName'>): boolean {
    if (!this.roomChannel || !this.roomConnected || isBrowserOffline()) return false;
    const driver = getDriverProfile();
    const payload: CallSignalPayload = {
      ...msg,
      from: getMyOnlinePlayerId(),
      fromName: (driver.displayName || 'Driver').trim().slice(0, 28) || 'Driver',
    };
    void this.roomChannel.send({
      type: 'broadcast',
      event: 'call_sig',
      payload,
    });
    return true;
  }

  public getFriendStatuses(): FriendWithLiveStatus[] {
    const byId = new Map(this.onlinePlayers.map((p) => [p.playerId, p]));
    return this.savedFriends.map((f) => {
      const live = byId.get(f.id) ?? null;
      return {
        ...f,
        lastKnownName: live?.name ?? f.lastKnownName,
        online: Boolean(live),
        live,
      };
    });
  }

  public findOnlinePlayerById(rawId: string): OnlinePresenceEntry | null {
    const norm = normalizePlayerId(rawId);
    if (!norm) return null;
    return this.onlinePlayers.find((p) => p.playerId === norm) ?? null;
  }

  public subscribe(cb: (snap: OnlineSnapshot) => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((cb) => cb(snap));
  }

  public setCountry(countryCode: string): void {
    const next = getServerRegionByCode(countryCode).code;
    if (next === this.myCountry) return;
    this.myCountry = next;
    writePreferredServer(next);
    this.emit();
    if (this.lobbyChannel && this.status === 'connected') {
      void this.trackLobbyPresence();
    }
  }

  public addFriendById(rawId: string): {
    ok: boolean;
    message: string;
    onlineNow?: boolean;
    live?: OnlinePresenceEntry | null;
  } {
    const myId = getMyOnlinePlayerId();
    const live = this.findOnlinePlayerById(rawId);
    const result = mergeSavedFriendList(this.savedFriends, rawId, myId, live?.name);
    if (!result.ok) {
      return { ok: false, message: result.error };
    }
    this.savedFriends = result.next;
    writeSavedFriends(this.savedFriends);
    void this.upsertCloudFriend(result.added.id, live?.name);
    this.emit();
    if (live) {
      const serverLabel = getServerRegionByCode(live.country).label;
      return {
        ok: true,
        onlineNow: true,
        live,
        message: `${live.name} is ONLINE in ${
          live.status === 'playing' ? `${live.cityLabel} (${serverLabel})` : 'Online Lobby'
        }. Tap their card to join!`,
      };
    }
    return {
      ok: true,
      onlineNow: false,
      live: null,
      message: `Saved ${result.added.id}. They are offline right now.`,
    };
  }

  public async lookupAndAddFriendById(rawQuery: string): Promise<{
    ok: boolean;
    message: string;
    onlineNow?: boolean;
    liveStatus?: 'playing' | 'online' | 'offline';
    live?: OnlinePresenceEntry | null;
  }> {
    const trimmed = rawQuery.trim();
    if (trimmed.length < 2) {
      return { ok: false, message: 'Enter a Friend ID (4–12 chars) or Driver Name.' };
    }
    const normQueryId = normalizePlayerId(trimmed);
    const hasSpacesOrSymbols = /[^A-Za-z0-9]/.test(trimmed.replace(/^id[:\s]*/i, ''));
    const looksLikeId = !hasSpacesOrSymbols && isValidFriendId(normQueryId);
    const myId = normalizePlayerId(getMyOnlinePlayerId());

    if (looksLikeId && normQueryId === myId) {
      return { ok: false, message: 'That is your own player ID.' };
    }

    // Make sure global presence is connected and synced before searching
    const connected = await this.ensureLobbyConnected(false);
    if (!connected) {
      return {
        ok: false,
        message: this.errorMessage ?? 'Turn on mobile data or Wi-Fi to find friends online.',
      };
    }

    const findLiveMatch = (): OnlinePresenceEntry | null => {
      if (looksLikeId) {
        const byId = this.findOnlinePlayerById(normQueryId);
        if (byId) return byId;
      }
      const lower = trimmed.toLowerCase();
      return (
        this.onlinePlayers.find(
          (p) => p.playerId !== myId && p.name.trim().toLowerCase() === lower,
        ) ??
        this.onlinePlayers.find(
          (p) => p.playerId !== myId && p.name.trim().toLowerCase().startsWith(lower),
        ) ??
        null
      );
    };

    let live = findLiveMatch();
    if (!live && this.lobbyChannel) {
      await new Promise<void>((r) => globalThis.setTimeout(r, 320));
      this.syncLobbyPresenceFromChannel();
      live = findLiveMatch();
    }

    let resolvedId = live ? live.playerId : looksLikeId ? normQueryId : '';
    let resolvedName = live?.name;

    // Query registered player profiles RPC so friends can be found by ID or Name even when offline
    if (!live && this.client) {
      try {
        const { data } = await this.client.rpc('lookup_player_by_query', {
          query_text: trimmed,
        });
        if (Array.isArray(data) && data.length > 0) {
          const first = (
            data as Array<{ short_id?: string; display_name?: string }>
          ).find((r) => normalizePlayerId(r.short_id ?? '') !== myId);
          if (first?.short_id) {
            const candidateId = normalizePlayerId(first.short_id);
            if (isValidFriendId(candidateId)) {
              resolvedId = candidateId;
              resolvedName = first.display_name?.trim().slice(0, 28) || resolvedName;
              live = this.findOnlinePlayerById(resolvedId) ?? live;
            }
          }
        }
      } catch {
        // Fallback cleanly to live presence / direct ID when RPC hasn't been migrated yet
      }
    }

    if (!resolvedId || !isValidFriendId(resolvedId)) {
      return {
        ok: false,
        message: `No player found matching "${trimmed}". Ask them for their 8-character Friend ID.`,
      };
    }

    if (resolvedId === myId) {
      return { ok: false, message: 'That is your own player ID.' };
    }

    const alreadySaved = this.savedFriends.some((f) => normalizePlayerId(f.id) === resolvedId);
    if (!alreadySaved) {
      const result = mergeSavedFriendList(this.savedFriends, resolvedId, myId, resolvedName);
      if (result.ok) {
        this.savedFriends = result.next;
        writeSavedFriends(this.savedFriends);
        void this.upsertCloudFriend(resolvedId, resolvedName);
        this.emit();
      }
    } else if (resolvedName) {
      this.savedFriends = this.savedFriends.map((f) =>
        normalizePlayerId(f.id) === resolvedId ? { ...f, lastKnownName: resolvedName } : f,
      );
      writeSavedFriends(this.savedFriends);
      void this.upsertCloudFriend(resolvedId, resolvedName);
      this.emit();
    }

    if (live) {
      const serverLabel = getServerRegionByCode(live.country).label;
      if (live.status === 'playing' && live.roomId) {
        return {
          ok: true,
          onlineNow: true,
          liveStatus: 'playing',
          live,
          message: `FOUND! ${live.name} is in ${live.cityLabel} (${serverLabel}). Tap JOIN to spawn beside them!`,
        };
      }
      return {
        ok: true,
        onlineNow: true,
        liveStatus: 'online',
        live,
        message: `${live.name} is ONLINE right now (not inside a city room yet).`,
      };
    }

    const label = resolvedName ? `${resolvedName} (${resolvedId})` : resolvedId;
    return {
      ok: true,
      onlineNow: false,
      liveStatus: 'offline',
      live: null,
      message: `Saved ${label}. They are not online right now.`,
    };
  }

  public removeFriendById(rawId: string): void {
    const norm = normalizePlayerId(rawId);
    const next = this.savedFriends.filter((f) => f.id !== norm);
    if (next.length === this.savedFriends.length) return;
    this.savedFriends = next;
    writeSavedFriends(this.savedFriends);
    void this.deleteCloudFriend(norm);
    this.emit();
  }

  private buildPresencePayload(): OnlinePresenceEntry {
    const driver = getDriverProfile();
    const car = getLocalCarIdentity();
    const room = this.activeRoom;
    return {
      playerId: getMyOnlinePlayerId(),
      name: (driver.displayName || 'Driver').trim().slice(0, 28) || 'Driver',
      avatarId: driver.avatarId,
      status: room ? 'playing' : this.inLobbyScreen ? 'lobby' : 'online',
      country: room ? room.country : this.myCountry,
      cityId: room ? room.cityId : '',
      cityLabel: room ? room.cityLabel : '',
      roomId: room ? room.roomId : '',
      friendsOnly: room ? room.friendsOnly : false,
      carId: car.carId,
      paintHex: car.paintHex,
      x: this.lastLocalPos?.x,
      z: this.lastLocalPos?.z,
      yaw: this.lastLocalPos?.yaw,
      joinedAt: Date.now(),
    };
  }

  private async trackLobbyPresence(): Promise<void> {
    if (!this.lobbyChannel) return;
    try {
      await this.lobbyChannel.track(this.buildPresencePayload());
    } catch {
      // Channel may be reconnecting
    }
  }

  private syncLobbyPresenceFromChannel(): void {
    if (!this.lobbyChannel) return;
    const raw = this.lobbyChannel.presenceState();
    const entries = extractUniquePresenceEntries(raw);
    const roomCounts = buildRoomCountsByKey(entries);

    // Build lightweight semantic signature so background position heartbeats while driving
    // do not spam React re-renders when nobody joined, left, switched room, or changed car.
    let sig = '';
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      sig += `${e.playerId}:${e.status}:${e.roomId}:${e.country}:${e.cityId}:${e.name}:${e.carId}:${e.paintHex}|`;
    }
    const changed = sig !== this.lastLobbyPresenceSig;
    this.onlinePlayers = entries;
    this.roomCountsByKey = roomCounts;

    // Refresh last known display names for saved friends currently online
    let friendsChanged = false;
    const byId = new Map(entries.map((e) => [e.playerId, e]));
    const nextFriends = this.savedFriends.map((f) => {
      const live = byId.get(f.id);
      if (live && live.name && live.name !== f.lastKnownName) {
        friendsChanged = true;
        return { ...f, lastKnownName: live.name };
      }
      return f;
    });
    if (friendsChanged) {
      this.savedFriends = nextFriends;
      writeSavedFriends(this.savedFriends);
    }

    if (changed || friendsChanged) {
      this.lastLobbyPresenceSig = sig;
      this.emit();
    }
  }

  /**
   * Keeps the player visible as ONLINE across the entire app session whenever they have internet.
   */
  public async acquireAppPresence(): Promise<boolean> {
    this.bindNetworkEvents();
    this.bindIdentityStores();
    this.appPresenceUsers += 1;
    return this.ensureLobbyConnected(false);
  }

  public releaseAppPresence(): void {
    this.appPresenceUsers = Math.max(0, this.appPresenceUsers - 1);
    if (this.appPresenceUsers === 0 && this.lobbyActiveUsers === 0 && !this.activeRoom) {
      void this.disconnectLobby();
    }
  }

  public async acquireLobby(): Promise<boolean> {
    this.bindNetworkEvents();
    this.bindIdentityStores();
    this.lobbyActiveUsers += 1;
    this.inLobbyScreen = true;
    const ok = await this.ensureLobbyConnected(false);
    if (ok && this.lobbyChannel) {
      void this.trackLobbyPresence();
    }
    return ok;
  }

  public releaseLobby(): void {
    this.lobbyActiveUsers = Math.max(0, this.lobbyActiveUsers - 1);
    if (this.lobbyActiveUsers === 0) {
      this.inLobbyScreen = false;
      if (this.appPresenceUsers > 0 || this.activeRoom) {
        if (this.lobbyChannel && this.status === 'connected') {
          void this.trackLobbyPresence();
        }
      } else {
        void this.disconnectLobby();
      }
    }
  }

  public async ensureLobbyConnected(forceRetry = false): Promise<boolean> {
    this.bindNetworkEvents();
    if (isBrowserOffline()) {
      this.status = 'offline';
      this.errorMessage = 'No internet connection. Turn on mobile data or Wi-Fi to play online.';
      this.onlinePlayers = [];
      this.roomCountsByKey = {};
      this.emit();
      return false;
    }

    if (!forceRetry && this.lobbyChannel && this.status === 'connected') {
      return true;
    }

    if (this.connectPromise && !forceRetry) {
      return this.connectPromise;
    }

    if (forceRetry && this.lobbyChannel && this.client) {
      const old = this.lobbyChannel;
      this.lobbyChannel = null;
      await this.client.removeChannel(old).catch(() => {});
    }

    this.status = 'connecting';
    this.errorMessage = null;
    this.emit();

    const task = (async () => {
      const client = await getInitializedSupabaseClientAsync();
      if (!client) {
        this.status = 'unavailable';
        this.errorMessage = 'Online servers are not configured on this deployment yet.';
        this.emit();
        return false;
      }
      this.client = client;
      const session = getAuthSessionState();
      if (session.userId && session.userId !== this.syncedFriendsUserId) {
        void this.syncCloudFriendsFromAccount();
      }

      const myId = getMyOnlinePlayerId();
      this.activePresenceKey = myId;
      const ch = client.channel(GLOBAL_LOBBY_CHANNEL, {
        config: {
          presence: { key: myId },
        },
      });
      this.lobbyChannel = ch;

      ch.on('presence', { event: 'sync' }, () => this.syncLobbyPresenceFromChannel());
      ch.on('presence', { event: 'join' }, () => this.syncLobbyPresenceFromChannel());
      ch.on('presence', { event: 'leave' }, () => this.syncLobbyPresenceFromChannel());

      const subscribed = await new Promise<boolean>((resolve) => {
        let done = false;
        const finish = (ok: boolean, msg?: string) => {
          if (done) return;
          done = true;
          globalThis.clearTimeout(timer);
          if (!ok && msg) {
            this.errorMessage = msg;
          }
          resolve(ok);
        };

        const timer = globalThis.setTimeout(() => {
          finish(false, 'Could not reach online servers. Check your internet connection and retry.');
        }, 9000);

        ch.subscribe(async (state, err) => {
          if (state === 'SUBSCRIBED') {
            this.status = 'connected';
            this.errorMessage = null;
            await this.trackLobbyPresence();
            this.syncLobbyPresenceFromChannel();
            finish(true);
          } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') {
            const detail = err?.message ? ` (${err.message})` : '';
            finish(false, `Realtime connection failed${detail}. Check your internet connection.`);
          } else if (state === 'CLOSED') {
            if (!done) finish(false, 'Online connection closed. Tap Retry to reconnect.');
          }
        });
      });

      if (!subscribed) {
        this.status = isBrowserOffline() ? 'offline' : 'error';
        if (this.lobbyChannel === ch) {
          this.lobbyChannel = null;
          await client.removeChannel(ch).catch(() => {});
        }
        this.emit();
        return false;
      }

      this.emit();
      return true;
    })().finally(() => {
      if (this.connectPromise === task) this.connectPromise = null;
    });

    this.connectPromise = task;
    return task;
  }

  private async disconnectLobby(): Promise<void> {
    const ch = this.lobbyChannel;
    this.lobbyChannel = null;
    if (ch && this.client) {
      await ch.untrack().catch(() => {});
      await this.client.removeChannel(ch).catch(() => {});
    }
    this.onlinePlayers = [];
    this.roomCountsByKey = {};
    this.status = isBrowserOffline() ? 'offline' : 'idle';
    this.emit();
  }

  public async joinRoom(params: ActiveOnlineRoom): Promise<{ ok: boolean; error?: string }> {
    const ready = await this.ensureLobbyConnected(false);
    if (!ready || !this.client) {
      return {
        ok: false,
        error:
          this.errorMessage ??
          'Internet connection is required to join an online room.',
      };
    }

    // Leave any prior room cleanly first
    await this.leaveRoom(false);

    this.activeRoom = params;
    this.myCountry = getServerRegionByCode(params.country).code;
    writePreferredServer(this.myCountry);
    this.roomMembers = [];
    this.remotePlayers.clear();
    this.roomConnected = false;
    this.lastSendAtMs = 0;
    this.emit();

    const myId = getMyOnlinePlayerId();
    const channelName = `${ROOM_CHANNEL_PREFIX}${params.roomId}`;
    const ch = this.client.channel(channelName, {
      config: {
        presence: { key: myId },
        broadcast: { self: false, ack: false },
      },
    });
    this.roomChannel = ch;

    const syncRoomPresence = () => {
      if (this.roomChannel !== ch) return;
      const entries = extractUniquePresenceEntries(ch.presenceState());
      this.roomMembers = entries;
      const activeIds = new Set(entries.map((e) => e.playerId));
      // Immediately clean up remote cars whose owners left the room
      for (const pid of Array.from(this.remotePlayers.keys())) {
        if (!activeIds.has(pid)) {
          this.remotePlayers.delete(pid);
        }
      }
      this.emit();
    };

    ch.on('presence', { event: 'sync' }, syncRoomPresence);
    ch.on('presence', { event: 'join' }, syncRoomPresence);
    ch.on('presence', { event: 'leave' }, syncRoomPresence);

    ch.on('broadcast', { event: 'car' }, (msg) => {
      if (this.roomChannel !== ch) return;
      const state = validateNetCarState(msg?.payload, getMyOnlinePlayerId());
      if (!state) return;
      const now = performance.now();
      const existing = this.remotePlayers.get(state.id);
      if (existing) {
        const dtSec = Math.max(0.02, Math.min(0.6, (now - existing.receivedAtMs) / 1000));
        const rawVx = (state.x - existing.state.x) / dtSec;
        const rawVz = (state.z - existing.state.z) / dtSec;
        // Guard against teleports distorting velocity prediction
        const speedSq = rawVx * rawVx + rawVz * rawVz;
        const validVel = speedSq < 110 * 110;
        existing.prevState = existing.state;
        existing.prevReceivedAtMs = existing.receivedAtMs;
        existing.state = state;
        existing.receivedAtMs = now;
        existing.name = state.name;
        existing.carId = state.carId;
        existing.paintHex = state.paint;
        existing.vx = validVel ? existing.vx * 0.35 + rawVx * 0.65 : 0;
        existing.vz = validVel ? existing.vz * 0.35 + rawVz * 0.65 : 0;
      } else {
        this.remotePlayers.set(state.id, {
          playerId: state.id,
          name: state.name,
          carId: state.carId,
          paintHex: state.paint,
          state,
          receivedAtMs: now,
          prevState: null,
          prevReceivedAtMs: now,
          vx: 0,
          vz: 0,
        });
      }
    });

    ch.on('broadcast', { event: 'ping_pos' }, () => {
      if (this.roomChannel !== ch || !this.lastCarPayload) return;
      const now = performance.now();
      if (now - this.lastPingReplyAtMs < 250) return;
      this.lastPingReplyAtMs = now;
      void ch.send({
        type: 'broadcast',
        event: 'car',
        payload: { ...this.lastCarPayload, t: Date.now() },
      });
    });

    ch.on('broadcast', { event: 'voice_sig' }, (msg) => {
      if (this.roomChannel !== ch) return;
      const raw = msg?.payload as Partial<VoiceSignalPayload> | undefined;
      if (!raw || typeof raw.from !== 'string' || typeof raw.to !== 'string' || typeof raw.kind !== 'string') {
        return;
      }
      const selfId = getMyOnlinePlayerId();
      if (raw.from === selfId) return;
      if (raw.to !== '*' && raw.to !== selfId) return;
      const signal: VoiceSignalPayload = {
        from: raw.from,
        to: raw.to,
        kind: raw.kind as VoiceSignalPayload['kind'],
        sdp: raw.sdp,
        candidate: raw.candidate,
        talking: raw.talking,
      };
      for (const listener of this.voiceSignalListeners) {
        try {
          listener(signal);
        } catch {
          // Isolate listener errors
        }
      }
    });

    ch.on('broadcast', { event: 'social' }, (msg) => {
      if (this.roomChannel !== ch) return;
      const raw = msg?.payload as Partial<SocialEventPayload> | undefined;
      if (
        !raw ||
        typeof raw.from !== 'string' ||
        typeof raw.to !== 'string' ||
        typeof raw.kind !== 'string' ||
        typeof raw.id !== 'string'
      ) {
        return;
      }
      const selfId = getMyOnlinePlayerId();
      if (raw.from === selfId) return;
      if (raw.to !== '*' && raw.to !== selfId) return;
      const evt: SocialEventPayload = {
        from: normalizePlayerId(raw.from),
        fromName:
          typeof raw.fromName === 'string' && raw.fromName.trim()
            ? raw.fromName.trim().slice(0, 28)
            : 'Driver',
        to: raw.to === '*' ? '*' : normalizePlayerId(raw.to),
        kind: raw.kind as SocialEventPayload['kind'],
        id: raw.id.slice(0, 64),
        reqId: typeof raw.reqId === 'string' ? raw.reqId.slice(0, 64) : undefined,
        accepted: typeof raw.accepted === 'boolean' ? raw.accepted : undefined,
        status:
          raw.status === 'accepted' || raw.status === 'declined' || raw.status === 'cancelled'
            ? raw.status
            : undefined,
        text: typeof raw.text === 'string' ? raw.text.slice(0, 300) : undefined,
        car: raw.car && typeof raw.car === 'object' ? (raw.car as Record<string, unknown>) : undefined,
        sentAt: typeof raw.sentAt === 'number' && Number.isFinite(raw.sentAt) ? raw.sentAt : Date.now(),
      };
      for (const listener of this.socialEventListeners) {
        try {
          listener(evt);
        } catch {
          // Isolate listener errors
        }
      }
    });

    ch.on('broadcast', { event: 'call_sig' }, (msg) => {
      if (this.roomChannel !== ch) return;
      const raw = msg?.payload as Partial<CallSignalPayload> | undefined;
      if (!raw || typeof raw.from !== 'string' || typeof raw.to !== 'string' || typeof raw.kind !== 'string') {
        return;
      }
      const selfId = getMyOnlinePlayerId();
      if (raw.from === selfId) return;
      if (normalizePlayerId(raw.to) !== selfId) return;
      const signal: CallSignalPayload = {
        from: normalizePlayerId(raw.from),
        fromName:
          typeof raw.fromName === 'string' && raw.fromName.trim()
            ? raw.fromName.trim().slice(0, 28)
            : 'Driver',
        to: normalizePlayerId(raw.to),
        kind: raw.kind as CallSignalPayload['kind'],
        sdp: raw.sdp,
        candidate: raw.candidate,
      };
      for (const listener of this.callSignalListeners) {
        try {
          listener(signal);
        } catch {
          // Isolate listener errors
        }
      }
    });

    const ok = await new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (val: boolean) => {
        if (done) return;
        done = true;
        globalThis.clearTimeout(timer);
        resolve(val);
      };
      const timer = globalThis.setTimeout(() => finish(false), 8000);
      ch.subscribe(async (state) => {
        if (state === 'SUBSCRIBED') {
          this.roomConnected = true;
          try {
            await ch.track(this.buildPresencePayload());
          } catch {
            // Will retry on next heartbeat
          }
          // Ask everyone already in the room to send their exact coordinates right now
          void ch.send({
            type: 'broadcast',
            event: 'ping_pos',
            payload: { from: myId },
          });
          syncRoomPresence();
          void this.trackLobbyPresence();
          finish(true);
        } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') {
          finish(false);
        }
      });
    });

    if (!ok) {
      await this.leaveRoom(false);
      return {
        ok: false,
        error: 'Could not join the online room. Check your internet connection and try again.',
      };
    }

    this.emit();
    return { ok: true };
  }

  public async waitForFriendCoords(
    friendId: string,
    timeoutMs = 2800,
  ): Promise<{ x: number; z: number; yaw: number } | null> {
    const norm = normalizePlayerId(friendId);
    if (!norm) return null;
    const existing = this.remotePlayers.get(norm);
    if (existing) {
      return { x: existing.state.x, z: existing.state.z, yaw: existing.state.yaw };
    }
    const deadline = performance.now() + timeoutMs;
    let rePinged = false;
    while (performance.now() < deadline) {
      await new Promise<void>((r) => globalThis.setTimeout(r, 90));
      const found = this.remotePlayers.get(norm);
      if (found) {
        return { x: found.state.x, z: found.state.z, yaw: found.state.yaw };
      }
      if (!rePinged && this.roomChannel && performance.now() + timeoutMs * 0.5 > deadline) {
        rePinged = true;
        void this.roomChannel.send({
          type: 'broadcast',
          event: 'ping_pos',
          payload: { from: getMyOnlinePlayerId() },
        });
      }
    }
    const lobbyEntry = this.findOnlinePlayerById(norm);
    if (
      lobbyEntry &&
      typeof lobbyEntry.x === 'number' &&
      typeof lobbyEntry.z === 'number'
    ) {
      return { x: lobbyEntry.x, z: lobbyEntry.z, yaw: lobbyEntry.yaw ?? 0 };
    }
    return null;
  }

  public async leaveRoom(updateLobby = true): Promise<void> {
    const ch = this.roomChannel;
    this.roomChannel = null;
    this.activeRoom = null;
    this.roomMembers = [];
    this.roomConnected = false;
    this.remotePlayers.clear();
    this.lastLocalPos = null;
    this.lastCarPayload = null;
    for (const listener of this.roomLeaveListeners) {
      try {
        listener();
      } catch {
        // Isolate cleanup errors
      }
    }
    if (ch && this.client) {
      await ch.untrack().catch(() => {});
      await this.client.removeChannel(ch).catch(() => {});
    }
    if (updateLobby) {
      if ((this.appPresenceUsers > 0 || this.lobbyActiveUsers > 0) && this.lobbyChannel) {
        void this.trackLobbyPresence();
      } else if (this.appPresenceUsers === 0 && this.lobbyActiveUsers === 0) {
        void this.disconnectLobby();
      }
      this.emit();
    }
  }

  public publishLocalCarState(input: LocalCarBroadcastInput): void {
    if (!this.activeRoom || !this.roomChannel || !this.roomConnected) return;
    if (isBrowserOffline()) return;

    const now = performance.now();
    const thrVal =
      typeof input.throttle === 'number' && Number.isFinite(input.throttle)
        ? Math.max(0, Math.min(1, input.throttle))
        : 0;
    const ignCode: 0 | 1 | 2 =
      input.ignitionState === 'cranking'
        ? 2
        : input.ignitionState === 'off' || input.ignitionOn === false
          ? 0
          : 1;
    const flmVal =
      typeof input.flame === 'number' && Number.isFinite(input.flame)
        ? Math.max(0, Math.min(1, input.flame))
        : 0;
    const smkVal =
      typeof input.smoke === 'number' && Number.isFinite(input.smoke)
        ? Math.max(0, Math.min(1, input.smoke))
        : 0;
    const hitSeq =
      typeof input.hitSeq === 'number' && Number.isFinite(input.hitSeq)
        ? Math.max(0, Math.floor(input.hitSeq)) % 1_000_000
        : 0;
    const hitSev =
      typeof input.hitSeverity === 'number' && Number.isFinite(input.hitSeverity)
        ? Math.max(0, Math.min(1, input.hitSeverity))
        : 0;
    const footSpd =
      typeof input.footSpeed === 'number' && Number.isFinite(input.footSpeed)
        ? Math.max(0, Math.min(12, input.footSpeed))
        : 0;
    const drCode: 0 | 1 = input.doorsOpen ? 1 : 0;
    const hdCode: 0 | 1 = input.hoodOpen ? 1 : 0;
    const trCode: 0 | 1 = input.bootOpen ? 1 : 0;
    const ftCode: 0 | 1 = input.onFoot ? 1 : 0;

    const pchVal =
      typeof input.bodyPitch === 'number' && Number.isFinite(input.bodyPitch)
        ? Math.max(-Math.PI, Math.min(Math.PI, input.bodyPitch))
        : 0;
    const rllVal =
      typeof input.bodyRoll === 'number' && Number.isFinite(input.bodyRoll)
        ? Math.max(-Math.PI, Math.min(Math.PI, input.bodyRoll))
        : 0;
    const isMoving =
      Math.abs(input.speedKmh) > 0.4 ||
      Math.abs(input.wheelSteerRad) > 0.03 ||
      Math.abs(pchVal) > 0.14 ||
      Math.abs(rllVal) > 0.14 ||
      thrVal > 0.04 ||
      ignCode === 2 ||
      flmVal > 0.08 ||
      smkVal > 0.14 ||
      (ftCode === 1 && footSpd > 0.08) ||
      input.braking;

    const popSeq =
      typeof input.popSeq === 'number' && Number.isFinite(input.popSeq)
        ? Math.max(0, Math.floor(input.popSeq)) % 1_000_000
        : 0;
    const prevPayload = this.lastCarPayload;
    const urgentEvent =
      (this.lastSentIgnCode !== -1 && ignCode !== this.lastSentIgnCode) ||
      (this.lastSentPopSeq !== -1 && popSeq !== this.lastSentPopSeq) ||
      (prevPayload !== null && (
        (prevPayload.hit ?? 0) !== hitSeq ||
        (prevPayload.dr ?? 0) !== drCode ||
        (prevPayload.hd ?? 0) !== hdCode ||
        (prevPayload.tr ?? 0) !== trCode ||
        (prevPayload.ft ?? 0) !== ftCode ||
        Math.abs((prevPayload.pch ?? 0) - pchVal) > 0.38 ||
        Math.abs((prevPayload.rll ?? 0) - rllVal) > 0.38 ||
        ((prevPayload.flm ?? 0) < 0.25 && flmVal >= 0.45)
      ));

    const minInterval = isMoving || this.lastWasMoving ? MOVING_SEND_INTERVAL_MS : IDLE_SEND_INTERVAL_MS;
    if (!urgentEvent && now - this.lastSendAtMs < minInterval) return;
    this.lastSendAtMs = now;
    this.lastWasMoving = isMoving;
    this.lastSentIgnCode = ignCode;
    this.lastSentPopSeq = popSeq;

    this.lastLocalPos = { x: round2(input.x), z: round2(input.z), yaw: round3(input.yaw) };

    const driver = getDriverProfile();
    const carFallback = getLocalCarIdentity();
    const payload: NetCarState = {
      id: getMyOnlinePlayerId(),
      name: (driver.displayName || 'Driver').trim().slice(0, 28) || 'Driver',
      carId: input.carId || carFallback.carId,
      paint: input.paintHex ?? carFallback.paintHex,
      x: round2(input.x),
      y: round2(input.y),
      z: round2(input.z),
      yaw: round3(input.yaw),
      pch: round3(pchVal),
      rll: round3(rllVal),
      spd: Math.round(input.speedKmh * 10) / 10,
      str: round3(input.wheelSteerRad),
      rpm:
        typeof input.rpm === 'number' && Number.isFinite(input.rpm)
          ? Math.round(input.rpm)
          : undefined,
      thr: Math.round(thrVal * 100) / 100,
      ign: ignCode,
      pop: popSeq,
      brk: input.braking ? 1 : 0,
      lgt: input.headlights ? 1 : 0,
      rev: input.reversing ? 1 : 0,
      sig: input.signal,
      flm: Math.round(flmVal * 100) / 100,
      smk: Math.round(smkVal * 100) / 100,
      dr: drCode,
      hd: hdCode,
      tr: trCode,
      ft: ftCode,
      fx: ftCode === 1 && typeof input.footX === 'number' ? round2(input.footX) : undefined,
      fy: ftCode === 1 && typeof input.footY === 'number' ? round2(input.footY) : undefined,
      fz: ftCode === 1 && typeof input.footZ === 'number' ? round2(input.footZ) : undefined,
      fyaw: ftCode === 1 && typeof input.footYaw === 'number' ? round3(input.footYaw) : undefined,
      fspd: ftCode === 1 ? Math.round(footSpd * 10) / 10 : 0,
      hit: hitSeq,
      hsev: Math.round(hitSev * 100) / 100,
      t: Date.now(),
    };
    this.lastCarPayload = payload;

    void this.roomChannel.send({
      type: 'broadcast',
      event: 'car',
      payload,
    });

    // Infrequently refresh x/z/yaw inside global lobby presence only after moving significantly
    // so newly arriving friends spawn beside us without causing global presence churn while driving.
    if (now - this.lastLobbyPosSyncAtMs >= LOBBY_POS_SYNC_INTERVAL_MS) {
      const prev = this.lastLobbyTrackedPos;
      const movedFar =
        !prev ||
        Math.hypot(input.x - prev.x, input.z - prev.z) >= LOBBY_POS_MIN_MOVE_M;
      if (movedFar) {
        this.lastLobbyPosSyncAtMs = now;
        this.lastLobbyTrackedPos = { x: input.x, z: input.z };
        void this.trackLobbyPresence();
      }
    }

    // Prune stale ghost records if a packet stream abruptly stops without a leave event
    for (const [pid, rec] of this.remotePlayers.entries()) {
      if (now - rec.receivedAtMs > STALE_PLAYER_MS) {
        this.remotePlayers.delete(pid);
      }
    }
  }

  public setTvPairedPlayerIdentity(playerId: string | null): void {
    const next = playerId && isValidFriendId(playerId) ? normalizePlayerId(playerId) : null;
    if (tvPairedPlayerIdOverride === next) return;
    tvPairedPlayerIdOverride = next;
    this.lastLobbyIdentitySig = '';
    this.emit();
    if (this.lobbyChannel) {
      void this.trackLobbyPresence();
    }
  }
}

export const onlineMultiplayer = new OnlineMultiplayerService();
