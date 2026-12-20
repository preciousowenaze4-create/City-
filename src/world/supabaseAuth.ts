import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';
import {
  getDriverProfile,
  markOnboardingCompleted,
  setDriverProfile,
  subscribeDriverProfile,
} from './driverAvatars';
import {
  getGameSettings,
  replaceGameSettingsFromSnapshot,
  subscribeGameSettings,
  type GameSettings,
} from './gameSettings';
import {
  applyNewAccountStarterGarage,
  exportGarageStateSnapshot,
  importGarageStateSnapshot,
  subscribeGarageVehicles,
  type PersistedGarageCarsState,
} from './garageVehicles';
import {
  getCompletedLevelIds,
  setCompletedLevelIds,
  subscribeCompletedLevels,
} from './spawnCatalog';

export type AuthProviderKind = 'google' | 'email' | 'both';

export interface AuthSessionState {
  configured: boolean;
  ready: boolean;
  userId: string | null;
  email: string | null;
  authProvider: AuthProviderKind | null;
  passwordVerified: boolean;
  emailConfirmed: boolean;
  syncing: boolean;
  oauthError: string | null;
  justSignedInViaOAuth: boolean;
}

export interface AuthActionResult {
  ok: boolean;
  message: string;
  requiresEmailConfirm?: boolean;
  isNewAccount?: boolean;
  oauthUrl?: string;
}

interface PlayerProfileRow {
  id: string;
  email: string | null;
  short_id?: string | null;
  display_name: string | null;
  avatar_id: string | null;
  cash: number | null;
  coins: number | null;
  garage_state: PersistedGarageCarsState | null;
  game_settings: GameSettings | null;
  completed_levels: string[] | null;
  auth_provider?: AuthProviderKind | null;
  password_verified?: boolean | null;
  verified_at?: string | null;
  updated_at?: string | null;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SYNC_DEBOUNCE_MS = 1800;
const BG_TIMEOUT_MS = 5000;
const CONFIG_FETCH_TIMEOUT_MS = 2500;
const ACTION_TIMEOUT_MS = 12000;
const CACHED_ACCOUNT_KEY = 'cpm_garage_cached_account_v1';

interface CachedAccount {
  userId: string;
  email: string | null;
  authProvider?: AuthProviderKind | null;
  passwordVerified?: boolean;
  emailConfirmed?: boolean;
}

function normalizeAuthProvider(raw: unknown): AuthProviderKind | null {
  return raw === 'google' || raw === 'email' || raw === 'both' ? raw : null;
}

export function readCachedAccount(): CachedAccount | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(CACHED_ACCOUNT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        userId?: unknown;
        email?: unknown;
        authProvider?: unknown;
        passwordVerified?: unknown;
        emailConfirmed?: unknown;
      };
      if (typeof parsed.userId === 'string' && parsed.userId.trim().length > 0) {
        const result: CachedAccount = {
          userId: parsed.userId.trim(),
          email: typeof parsed.email === 'string' && parsed.email.trim() ? parsed.email.trim() : null,
        };
        const prov = normalizeAuthProvider(parsed.authProvider);
        if (prov) result.authProvider = prov;
        if (typeof parsed.passwordVerified === 'boolean') {
          result.passwordVerified = parsed.passwordVerified;
        }
        if (typeof parsed.emailConfirmed === 'boolean') {
          result.emailConfirmed = parsed.emailConfirmed;
        }
        return result;
      }
    }
  } catch {
    // Fall through to Supabase auth token scan
  }

  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith('sb-') || !key.endsWith('-auth-token')) continue;
      const raw = window.localStorage.getItem(key);
      if (!raw || raw === 'null') continue;
      const parsed = JSON.parse(raw) as {
        access_token?: unknown;
        user?: { id?: unknown; email?: unknown };
        currentSession?: { access_token?: unknown; user?: { id?: unknown; email?: unknown } };
      };
      const session =
        parsed && typeof parsed === 'object' && parsed.currentSession ? parsed.currentSession : parsed;
      const userId =
        session && typeof session.user?.id === 'string' ? session.user.id.trim() : '';
      const hasToken =
        session && typeof session.access_token === 'string' && session.access_token.length > 8;
      if (userId && hasToken) {
        return {
          userId,
          email:
            typeof session.user?.email === 'string' && session.user.email.trim()
              ? session.user.email.trim()
              : null,
        };
      }
    }
  } catch {
    // Ignore storage parse errors
  }

  return null;
}

function writeCachedAccount(account: CachedAccount): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      CACHED_ACCOUNT_KEY,
      JSON.stringify({
        userId: account.userId,
        email: account.email,
        ...(account.authProvider ? { authProvider: account.authProvider } : {}),
        ...(typeof account.passwordVerified === 'boolean'
          ? { passwordVerified: account.passwordVerified }
          : {}),
        ...(typeof account.emailConfirmed === 'boolean'
          ? { emailConfirmed: account.emailConfirmed }
          : {}),
      }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

function clearCachedAccount(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(CACHED_ACCOUNT_KEY);
  } catch {
    // Ignore storage errors
  }
}

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function cleanValue(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/^['"`]+|['"`]+$/g, '').trim();
}

/**
 * Strips any accidental trailing path (such as /rest/v1, /auth/v1, /auth/v1/callback,
 * or /storage/v1), query string, hash, quotes, or whitespace from SUPABASE_URL so the
 * Supabase client never hits /rest/v1/auth/v1/authorize ("No API key found in request").
 */
export function normalizeSupabaseUrl(raw: unknown): string {
  const cleaned = cleanValue(raw);
  if (!cleaned) return '';
  const candidate =
    !/^[a-z]+:\/\//i.test(cleaned) && /^[a-z0-9.-]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(cleaned)
      ? `https://${cleaned}`
      : cleaned;
  try {
    const parsed = new URL(candidate);
    const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
      return '';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

export function cleanSupabaseKey(raw: unknown): string {
  return cleanValue(raw)
    .replace(/^bearer\s+/i, '')
    .replace(/\s+/g, '');
}

export function isValidSupabaseUrl(url: string): boolean {
  return normalizeSupabaseUrl(url).length > 0;
}

/** Rejects private/service-role keys so a misconfigured secret can never be used in the browser. */
export function isSafePublicSupabaseKey(key: string): boolean {
  if (key.length < 16 || key.startsWith('sb_secret_')) return false;
  const parts = key.split('.');
  if (parts.length === 3 && typeof atob === 'function') {
    try {
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      const payload = JSON.parse(atob(padded)) as { role?: unknown };
      if (payload.role === 'service_role' || payload.role === 'supabase_admin') {
        return false;
      }
    } catch {
      // Non-JWT or publishable key format
    }
  }
  return true;
}

function readBuildTimeCredentials(): { url: string; anonKey: string } {
  const env = (typeof import.meta !== 'undefined' ? import.meta.env : undefined) as
    | Record<string, string | boolean | undefined>
    | undefined;
  const definedUrl = typeof __SUPABASE_URL__ === 'string' ? cleanValue(__SUPABASE_URL__) : '';
  const definedKey =
    typeof __SUPABASE_ANON_KEY__ === 'string' ? cleanValue(__SUPABASE_ANON_KEY__) : '';

  const url = normalizeSupabaseUrl(
    definedUrl ||
      cleanValue(env?.VITE_SUPABASE_URL) ||
      cleanValue(env?.SUPABASE_URL) ||
      cleanValue(env?.NEXT_PUBLIC_SUPABASE_URL),
  );

  const anonKey = cleanSupabaseKey(
    definedKey ||
      cleanValue(env?.VITE_SUPABASE_ANON_KEY) ||
      cleanValue(env?.SUPABASE_ANON_KEY) ||
      cleanValue(env?.NEXT_PUBLIC_SUPABASE_ANON_KEY) ||
      cleanValue(env?.VITE_SUPABASE_PUBLISHABLE_KEY) ||
      cleanValue(env?.SUPABASE_PUBLISHABLE_KEY),
  );

  if (!url || !isSafePublicSupabaseKey(anonKey)) {
    return { url: '', anonKey: '' };
  }
  return { url, anonKey };
}

let cachedClient: SupabaseClient | null = null;
let clientCreated = false;
let activeSupabaseUrl = '';
let activeSupabaseAnonKey = '';
let runtimeConfigPromise: Promise<SupabaseClient | null> | null = null;

function createAndCacheClient(rawUrl: string, rawAnonKey: string): SupabaseClient | null {
  const url = normalizeSupabaseUrl(rawUrl);
  const anonKey = cleanSupabaseKey(rawAnonKey);
  if (!url || !isSafePublicSupabaseKey(anonKey)) {
    return null;
  }
  cachedClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
    },
    realtime: {
      params: {
        eventsPerSecond: 20,
      },
    },
  });
  activeSupabaseUrl = url;
  activeSupabaseAnonKey = anonKey;
  clientCreated = true;
  return cachedClient;
}

function getSupabaseClient(): SupabaseClient | null {
  if (clientCreated) return cachedClient;
  const { url, anonKey } = readBuildTimeCredentials();
  if (!url || !anonKey) {
    return null;
  }
  return createAndCacheClient(url, anonKey);
}

/**
 * Fallback for Vercel runtime-only `SUPABASE_URL` / `SUPABASE_ANON_KEY` env vars when they
 * were not present during the Vite build step. Runs at most once and never blocks offline use.
 */
async function ensureSupabaseClientAsync(): Promise<SupabaseClient | null> {
  const existing = getSupabaseClient();
  if (existing) return existing;
  if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  if (!runtimeConfigPromise) {
    runtimeConfigPromise = (async () => {
      try {
        const res = await withTimeout(
          fetch('/api/supabase-config', { cache: 'no-store' }),
          CONFIG_FETCH_TIMEOUT_MS,
          'Config lookup',
        );
        if (!res.ok) return null;
        const ct = res.headers.get('content-type') ?? '';
        if (!ct.includes('application/json')) return null;
        const body = (await res.json()) as { url?: unknown; anonKey?: unknown };
        const url = cleanValue(body?.url);
        const anonKey = cleanValue(body?.anonKey);
        const client = createAndCacheClient(url, anonKey);
        if (client) {
          attachClientListeners(client);
          emitSession({ configured: true });
        }
        return client;
      } catch {
        return null;
      }
    })();
  }
  return runtimeConfigPromise;
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseClient() !== null;
}

/** Returns the shared Supabase client (fetching runtime config on Vercel if needed). */
export async function getInitializedSupabaseClientAsync(): Promise<SupabaseClient | null> {
  return (await ensureSupabaseClientAsync()) ?? getSupabaseClient();
}

export function hasPendingOAuthCallbackInUrl(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const search = new URLSearchParams(window.location.search);
    if (search.has('code')) return true;
    const hash = window.location.hash || '';
    return hash.includes('access_token=') || hash.includes('refresh_token=');
  } catch {
    return false;
  }
}

function consumeOAuthUrlError(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(window.location.href);
    const searchErr = url.searchParams.get('error_description') || url.searchParams.get('error');
    let hashErr: string | null = null;
    if (url.hash && url.hash.includes('error')) {
      const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
      hashErr = hashParams.get('error_description') || hashParams.get('error');
    }
    const raw = searchErr || hashErr;
    if (!raw) return null;
    url.searchParams.delete('error');
    url.searchParams.delete('error_code');
    url.searchParams.delete('error_description');
    window.history.replaceState({}, document.title, url.pathname + url.search);
    return mapFriendlyAuthError(raw, 'Google sign-in was cancelled or could not be completed.');
  } catch {
    return null;
  }
}

function stripOAuthCallbackParams(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    let changed = false;
    for (const key of ['code', 'state', 'error', 'error_code', 'error_description']) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    if (url.hash.includes('access_token=') || url.hash.includes('refresh_token=')) {
      url.hash = '';
      changed = true;
    }
    if (changed) {
      window.history.replaceState({}, document.title, url.pathname + url.search);
    }
  } catch {
    // Ignore history restrictions
  }
}

function withTimeout<T>(promise: PromiseLike<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      reject(new Error(`${label} timed out`));
    }, ms);
    Promise.resolve(promise).then(
      (value) => {
        globalThis.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        globalThis.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

const initialCachedAccount = readCachedAccount();

let sessionState: AuthSessionState = {
  configured: isSupabaseConfigured(),
  ready: false,
  userId: initialCachedAccount?.userId ?? null,
  email: initialCachedAccount?.email ?? null,
  authProvider: initialCachedAccount?.authProvider ?? null,
  passwordVerified: initialCachedAccount?.passwordVerified ?? false,
  emailConfirmed: initialCachedAccount?.emailConfirmed ?? false,
  syncing: false,
  oauthError: null,
  justSignedInViaOAuth: false,
};

const sessionListeners = new Set<(next: AuthSessionState) => void>();
let initialized = false;
let storesSubscribed = false;
let clientListenerAttached = false;
let syncTimer: number | null = null;
let syncInFlight = false;
let pendingResync = false;
let suppressAutoSyncDepth = 0;
let suppressAuthListener = false;
let lastSyncedFingerprint = '';
let lastOwnedIdsSignature = '';
let hydratedProfileForUserId: string | null = null;
let startedWithOAuthCallback = false;

function emitSession(patch: Partial<AuthSessionState>): void {
  const next: AuthSessionState = { ...sessionState, ...patch };
  if (
    next.configured === sessionState.configured &&
    next.ready === sessionState.ready &&
    next.userId === sessionState.userId &&
    next.email === sessionState.email &&
    next.authProvider === sessionState.authProvider &&
    next.passwordVerified === sessionState.passwordVerified &&
    next.emailConfirmed === sessionState.emailConfirmed &&
    next.syncing === sessionState.syncing &&
    next.oauthError === sessionState.oauthError &&
    next.justSignedInViaOAuth === sessionState.justSignedInViaOAuth
  ) {
    return;
  }
  sessionState = next;
  sessionListeners.forEach((cb) => cb(sessionState));
}

export function getAuthSessionState(): AuthSessionState {
  return sessionState;
}

export function subscribeAuthSession(cb: (next: AuthSessionState) => void): () => void {
  sessionListeners.add(cb);
  return () => {
    sessionListeners.delete(cb);
  };
}

export function clearOAuthError(): void {
  if (sessionState.oauthError) {
    emitSession({ oauthError: null });
  }
}

export function consumeJustSignedInViaOAuth(): void {
  if (sessionState.justSignedInViaOAuth) {
    emitSession({ justSignedInViaOAuth: false });
  }
}

function buildCurrentSyncPayload() {
  const driver = getDriverProfile();
  return {
    display_name: driver.displayName,
    avatar_id: driver.avatarId,
    cash: 0,
    coins: 0,
    garage_state: exportGarageStateSnapshot(),
    game_settings: getGameSettings(),
    completed_levels: getCompletedLevelIds(),
  };
}

function computeFingerprint(payload: ReturnType<typeof buildCurrentSyncPayload>): string {
  try {
    return JSON.stringify(payload);
  } catch {
    return '';
  }
}

function applyCloudProfileRow(row: PlayerProfileRow): void {
  suppressAutoSyncDepth++;
  try {
    if (row.avatar_id || row.display_name) {
      setDriverProfile({
        ...(row.avatar_id ? { avatarId: row.avatar_id } : {}),
        ...(row.display_name ? { displayName: row.display_name } : {}),
      });
    }
    if (row.garage_state) {
      importGarageStateSnapshot(row.garage_state);
    }
    if (row.game_settings) {
      replaceGameSettingsFromSnapshot(row.game_settings);
    }
    if (Array.isArray(row.completed_levels)) {
      setCompletedLevelIds(row.completed_levels);
    }
    lastSyncedFingerprint = computeFingerprint(buildCurrentSyncPayload());
  } finally {
    suppressAutoSyncDepth = Math.max(0, suppressAutoSyncDepth - 1);
  }
}

function hasValidCloudGarage(row: PlayerProfileRow | null): row is PlayerProfileRow {
  if (!row || !row.garage_state || typeof row.garage_state !== 'object') return false;
  const gs = row.garage_state as Partial<PersistedGarageCarsState>;
  return Array.isArray(gs.ownedIds) && gs.ownedIds.length > 0;
}

function deriveUserProviderMeta(user: User): {
  authProvider: AuthProviderKind;
  emailConfirmed: boolean;
} {
  const identities = Array.isArray(user.identities) ? user.identities : [];
  const appProvider = String((user.app_metadata as { provider?: unknown } | undefined)?.provider ?? '').toLowerCase();
  const hasGoogle =
    appProvider === 'google' ||
    identities.some((ident) => String(ident?.provider ?? '').toLowerCase() === 'google');
  const hasEmail =
    appProvider === 'email' ||
    identities.some((ident) => String(ident?.provider ?? '').toLowerCase() === 'email');
  const authProvider: AuthProviderKind =
    hasGoogle && hasEmail ? 'both' : hasGoogle ? 'google' : 'email';
  const emailConfirmed = Boolean(user.email_confirmed_at);
  return { authProvider, emailConfirmed };
}

function ownedIdsSignature(): string {
  try {
    const owned = exportGarageStateSnapshot().ownedIds;
    return Array.isArray(owned) ? owned.join(',') : '';
  } catch {
    return '';
  }
}

async function fetchProfileRow(
  client: SupabaseClient,
  userId: string,
  timeoutMs: number,
): Promise<PlayerProfileRow | null> {
  const fullSelect =
    'id, email, short_id, display_name, avatar_id, cash, coins, garage_state, game_settings, completed_levels, auth_provider, password_verified, verified_at, updated_at';
  const baseSelect =
    'id, email, display_name, avatar_id, cash, coins, garage_state, game_settings, completed_levels, updated_at';
  const fullRes = await withTimeout(
    client
      .from('player_profiles')
      .select(fullSelect)
      .eq('id', userId)
      .maybeSingle<PlayerProfileRow>(),
    timeoutMs,
    'Profile fetch',
  );
  if (!fullRes.error) {
    return fullRes.data ?? null;
  }
  const errMsg = (fullRes.error.message ?? '').toLowerCase();
  if (
    errMsg.includes('short_id') ||
    errMsg.includes('auth_provider') ||
    errMsg.includes('password_verified') ||
    errMsg.includes('verified_at') ||
    errMsg.includes('column')
  ) {
    const fallbackRes = await withTimeout(
      client
        .from('player_profiles')
        .select(baseSelect)
        .eq('id', userId)
        .maybeSingle<PlayerProfileRow>(),
      timeoutMs,
      'Profile fetch',
    );
    if (fallbackRes.error) {
      throw fallbackRes.error;
    }
    return fallbackRes.data ?? null;
  }
  throw fullRes.error;
}

async function upsertProfileRow(
  client: SupabaseClient,
  user: Pick<User, 'id' | 'email'>,
  payload: ReturnType<typeof buildCurrentSyncPayload>,
  timeoutMs: number,
  extra?: {
    auth_provider?: AuthProviderKind;
    password_verified?: boolean;
    verified_at?: string | null;
  },
): Promise<void> {
  const baseRow = {
    id: user.id,
    email: user.email ?? null,
    display_name: payload.display_name,
    avatar_id: payload.avatar_id,
    cash: payload.cash,
    coins: payload.coins,
    garage_state: payload.garage_state,
    game_settings: payload.game_settings,
    completed_levels: payload.completed_levels,
    updated_at: new Date().toISOString(),
  };
  const extendedRow = {
    ...baseRow,
    short_id: formatPlayerShortId(user.id),
    ...(extra?.auth_provider ? { auth_provider: extra.auth_provider } : {}),
    ...(typeof extra?.password_verified === 'boolean'
      ? { password_verified: extra.password_verified }
      : {}),
    ...(extra?.verified_at !== undefined ? { verified_at: extra.verified_at } : {}),
  };
  const { error } = await withTimeout(
    client.from('player_profiles').upsert(extendedRow, { onConflict: 'id' }),
    timeoutMs,
    'Profile save',
  );
  if (!error) return;
  const errMsg = (error.message ?? '').toLowerCase();
  if (
    errMsg.includes('short_id') ||
    errMsg.includes('auth_provider') ||
    errMsg.includes('password_verified') ||
    errMsg.includes('verified_at') ||
    errMsg.includes('column')
  ) {
    const fallback = await withTimeout(
      client.from('player_profiles').upsert(baseRow, { onConflict: 'id' }),
      timeoutMs,
      'Profile save',
    );
    if (fallback.error) {
      throw fallback.error;
    }
    return;
  }
  throw error;
}

/**
 * Loads the player's cloud save if it exists; otherwise seeds a brand-new account
 * with only the starter Honda Civic Type R FD2 (and saves it immediately).
 * Never locks hydration on transient network errors so the next sync retries cleanly.
 */
async function hydrateOrSeedCloudProfile(
  client: SupabaseClient,
  user: User,
  seedIfMissing: boolean,
): Promise<{ isNewAccount: boolean }> {
  const userMeta = deriveUserProviderMeta(user);
  let row: PlayerProfileRow | null = null;
  try {
    row = await fetchProfileRow(client, user.id, BG_TIMEOUT_MS);
  } catch {
    return { isNewAccount: false };
  }

  hydratedProfileForUserId = user.id;

  const rowProvider = normalizeAuthProvider(row?.auth_provider);
  const resolvedProvider: AuthProviderKind =
    rowProvider === 'both' || userMeta.authProvider === 'both'
      ? 'both'
      : rowProvider ?? userMeta.authProvider;
  const resolvedVerified =
    row?.password_verified === true ||
    (resolvedProvider === 'email' && row?.password_verified !== false);

  if (hasValidCloudGarage(row)) {
    applyCloudProfileRow(row);
    lastOwnedIdsSignature = ownedIdsSignature();
    writeCachedAccount({
      userId: user.id,
      email: user.email ?? null,
      authProvider: resolvedProvider,
      passwordVerified: resolvedVerified,
      emailConfirmed: userMeta.emailConfirmed,
    });
    emitSession({
      authProvider: resolvedProvider,
      passwordVerified: resolvedVerified,
      emailConfirmed: userMeta.emailConfirmed,
    });
    return { isNewAccount: false };
  }

  if (!seedIfMissing) {
    writeCachedAccount({
      userId: user.id,
      email: user.email ?? null,
      authProvider: resolvedProvider,
      passwordVerified: resolvedVerified,
      emailConfirmed: userMeta.emailConfirmed,
    });
    emitSession({
      authProvider: resolvedProvider,
      passwordVerified: resolvedVerified,
      emailConfirmed: userMeta.emailConfirmed,
    });
    return { isNewAccount: false };
  }

  suppressAutoSyncDepth++;
  try {
    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    const googleName =
      typeof meta.full_name === 'string'
        ? meta.full_name.trim()
        : typeof meta.name === 'string'
          ? meta.name.trim()
          : '';
    if (googleName && getDriverProfile().displayName === 'Driver') {
      setDriverProfile({ displayName: googleName.slice(0, 28) });
    }
    applyNewAccountStarterGarage();
    setCompletedLevelIds([]);
    lastOwnedIdsSignature = ownedIdsSignature();
  } finally {
    suppressAutoSyncDepth = Math.max(0, suppressAutoSyncDepth - 1);
  }

  const initialVerified = resolvedProvider === 'email' || resolvedProvider === 'both';
  try {
    const payload = buildCurrentSyncPayload();
    await upsertProfileRow(client, user, payload, BG_TIMEOUT_MS, {
      auth_provider: resolvedProvider,
      password_verified: initialVerified,
      verified_at: initialVerified ? new Date().toISOString() : null,
    });
    lastSyncedFingerprint = computeFingerprint(payload);
  } catch {
    // Retries automatically on next change
  }
  writeCachedAccount({
    userId: user.id,
    email: user.email ?? null,
    authProvider: resolvedProvider,
    passwordVerified: initialVerified,
    emailConfirmed: userMeta.emailConfirmed,
  });
  emitSession({
    authProvider: resolvedProvider,
    passwordVerified: initialVerified,
    emailConfirmed: userMeta.emailConfirmed,
  });
  return { isNewAccount: true };
}

export async function syncCloudProfileNow(force = false): Promise<boolean> {
  if (syncTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(syncTimer);
    syncTimer = null;
  }
  const client = getSupabaseClient();
  if (!client || !sessionState.userId) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

  const payload = buildCurrentSyncPayload();
  const fp = computeFingerprint(payload);
  if (!force && fp && fp === lastSyncedFingerprint) {
    return true;
  }

  if (syncInFlight) {
    pendingResync = true;
    return false;
  }

  syncInFlight = true;
  pendingResync = false;
  emitSession({ syncing: true });
  try {
    await upsertProfileRow(
      client,
      { id: sessionState.userId, email: sessionState.email ?? undefined },
      payload,
      BG_TIMEOUT_MS,
    );
    lastSyncedFingerprint = fp;
    return true;
  } catch {
    return false;
  } finally {
    syncInFlight = false;
    emitSession({ syncing: false });
    if (pendingResync && sessionState.userId) {
      pendingResync = false;
      scheduleCloudSync();
    }
  }
}

function scheduleCloudSync(): void {
  if (typeof window === 'undefined') return;
  if (suppressAutoSyncDepth > 0 || !sessionState.userId) return;
  if (!isSupabaseConfigured()) return;
  if (syncTimer !== null) {
    window.clearTimeout(syncTimer);
  }
  syncTimer = window.setTimeout(() => {
    syncTimer = null;
    void syncCloudProfileNow(false);
  }, SYNC_DEBOUNCE_MS);
}

function applySessionObject(session: Session | null, fromOAuth = false, explicitClear = false): void {
  const user = session?.user ?? null;
  if (!user) {
    if (!explicitClear && (isBrowserOffline() || readCachedAccount() !== null)) {
      const cached = readCachedAccount();
      emitSession({
        ready: true,
        ...(cached && !sessionState.userId ? { userId: cached.userId, email: cached.email } : {}),
        syncing: false,
        justSignedInViaOAuth: false,
      });
      return;
    }
    clearCachedAccount();
    lastSyncedFingerprint = '';
    lastOwnedIdsSignature = '';
    hydratedProfileForUserId = null;
    emitSession({
      ready: true,
      userId: null,
      email: null,
      authProvider: null,
      passwordVerified: false,
      emailConfirmed: false,
      syncing: false,
      justSignedInViaOAuth: false,
    });
    return;
  }
  const email = user.email ?? null;
  const userMeta = deriveUserProviderMeta(user);
  const nextProvider: AuthProviderKind =
    sessionState.userId === user.id && sessionState.authProvider === 'both'
      ? 'both'
      : userMeta.authProvider;
  const nextVerified =
    sessionState.userId === user.id && sessionState.passwordVerified
      ? true
      : nextProvider === 'both';
  writeCachedAccount({
    userId: user.id,
    email,
    authProvider: nextProvider,
    passwordVerified: nextVerified,
    emailConfirmed: userMeta.emailConfirmed,
  });
  markOnboardingCompleted();
  emitSession({
    configured: true,
    ready: true,
    userId: user.id,
    email,
    authProvider: nextProvider,
    passwordVerified: nextVerified,
    emailConfirmed: userMeta.emailConfirmed,
    oauthError: null,
    ...(fromOAuth ? { justSignedInViaOAuth: true } : {}),
  });
}

function ensureStoreSubscriptions(): void {
  if (storesSubscribed) return;
  storesSubscribed = true;
  lastOwnedIdsSignature = ownedIdsSignature();
  subscribeGarageVehicles(() => {
    const nextSig = ownedIdsSignature();
    if (nextSig !== lastOwnedIdsSignature) {
      lastOwnedIdsSignature = nextSig;
      if (suppressAutoSyncDepth === 0 && sessionState.userId && isSupabaseConfigured()) {
        // Flush immediately whenever the player gets, buys, or removes a car
        void syncCloudProfileNow(true);
        return;
      }
    }
    scheduleCloudSync();
  });
  subscribeDriverProfile(() => scheduleCloudSync());
  subscribeGameSettings(() => scheduleCloudSync());
  subscribeCompletedLevels(() => scheduleCloudSync());

  if (typeof window !== 'undefined') {
    const flushIfPending = () => {
      if (syncTimer !== null && sessionState.userId) {
        void syncCloudProfileNow(true);
      }
    };
    window.addEventListener('pagehide', flushIfPending);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushIfPending();
    });
  }
}

let pendingHydration: { userId: string; promise: Promise<void> } | null = null;

function ensureProfileHydrated(
  client: SupabaseClient,
  user: User,
  seedIfMissing: boolean,
): Promise<void> {
  if (hydratedProfileForUserId === user.id) return Promise.resolve();
  if (pendingHydration && pendingHydration.userId === user.id) {
    return pendingHydration.promise;
  }
  const promise = hydrateOrSeedCloudProfile(client, user, seedIfMissing)
    .then(() => undefined)
    .catch(() => undefined)
    .finally(() => {
      if (pendingHydration?.userId === user.id) {
        pendingHydration = null;
      }
    });
  pendingHydration = { userId: user.id, promise };
  return promise;
}

function attachClientListeners(client: SupabaseClient): void {
  ensureStoreSubscriptions();
  if (clientListenerAttached) return;
  clientListenerAttached = true;

  client.auth.onAuthStateChange((event, session) => {
    if (suppressAuthListener) return;
    const isFreshOAuthSignIn =
      event === 'SIGNED_IN' &&
      Boolean(session?.user) &&
      (startedWithOAuthCallback || hasPendingOAuthCallbackInUrl());

    if (isFreshOAuthSignIn && session?.user) {
      const user = session.user;
      startedWithOAuthCallback = false;
      stripOAuthCallbackParams();
      applySessionObject(session, false);
      // Run outside Supabase's auth callback tick to avoid deadlocking its internal init lock,
      // then announce justSignedInViaOAuth only after the saved/starter garage is loaded.
      globalThis.setTimeout(() => {
        void ensureProfileHydrated(client, user, true).then(() => {
          if (sessionState.userId === user.id) {
            emitSession({ justSignedInViaOAuth: true, ready: true });
          }
        });
      }, 0);
      return;
    }

    const explicitClear = event === 'SIGNED_OUT' && !isBrowserOffline();
    applySessionObject(session, false, explicitClear);
  });
}

export function initSupabaseAuth(): void {
  if (initialized) return;
  initialized = true;

  const urlErr = consumeOAuthUrlError();
  if (urlErr) {
    emitSession({ oauthError: urlErr });
  }
  startedWithOAuthCallback = hasPendingOAuthCallbackInUrl();

  const restoreWithClient = async (client: SupabaseClient) => {
    attachClientListeners(client);
    try {
      const timeoutMs = startedWithOAuthCallback ? ACTION_TIMEOUT_MS : BG_TIMEOUT_MS;
      const { data } = await withTimeout(client.auth.getSession(), timeoutMs, 'Session check');
      const session = data.session;
      const fromOAuth = Boolean(session?.user) && startedWithOAuthCallback;
      if (session?.user && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        await ensureProfileHydrated(client, session.user, fromOAuth);
      }
      if (fromOAuth) {
        startedWithOAuthCallback = false;
        stripOAuthCallbackParams();
      }
      applySessionObject(session, fromOAuth || sessionState.justSignedInViaOAuth, false);
    } catch {
      const cached = readCachedAccount();
      emitSession({
        configured: true,
        ready: true,
        ...(cached && !sessionState.userId ? { userId: cached.userId, email: cached.email } : {}),
      });
    }
  };

  const immediateClient = getSupabaseClient();
  if (immediateClient) {
    emitSession({ configured: true });
    void restoreWithClient(immediateClient);
    return;
  }

  // Non-blocking fallback check for runtime-only Vercel env vars (`SUPABASE_URL` / `SUPABASE_ANON_KEY`)
  void (async () => {
    const runtimeClient = await ensureSupabaseClientAsync();
    if (!runtimeClient) {
      const cached = readCachedAccount();
      emitSession({
        configured: false,
        ready: true,
        userId: cached?.userId ?? sessionState.userId ?? null,
        email: cached?.email ?? sessionState.email ?? null,
      });
      return;
    }
    await restoreWithClient(runtimeClient);
  })();
}

function mapFriendlyAuthError(rawMsg: string | undefined, fallback: string): string {
  const msg = (rawMsg ?? '').toLowerCase();
  if (!msg) return fallback;
  if (msg.includes('no api key') || msg.includes('invalid api key') || msg.includes('apikey')) {
    return 'Supabase rejected the API key. Check SUPABASE_URL (project URL only, no /rest/v1 or /auth/v1) and SUPABASE_ANON_KEY in Vercel, then redeploy.';
  }
  if (msg.includes('provider is not enabled') || msg.includes('unsupported provider')) {
    return 'Google login is turned OFF inside your Supabase project. Open Supabase → Authentication → Providers → Google, turn it ON, and click Save.';
  }
  if (msg.includes('access_denied') || msg.includes('cancelled') || msg.includes('canceled')) {
    return 'Google sign-in was cancelled. You can try again anytime.';
  }
  if (msg.includes('redirect_uri_mismatch') || msg.includes('redirect url')) {
    return 'Add your Vercel site URL under Authentication → URL Configuration → Redirect URLs in Supabase.';
  }
  if (msg.includes('signups not allowed') || msg.includes('signup is disabled')) {
    return 'Email sign-up is disabled in your Supabase project settings.';
  }
  if (msg.includes('invalid login credentials') || msg.includes('invalid_credentials')) {
    return 'Incorrect email or password. Please try again.';
  }
  if (msg.includes('email not confirmed')) {
    return 'Please confirm your email address before signing in.';
  }
  if (msg.includes('user already registered') || msg.includes('already exists')) {
    return 'An account with this email already exists. Please sign in instead.';
  }
  if (msg.includes('password') && msg.includes('at least')) {
    return 'Password must be at least 6 characters long.';
  }
  if (msg.includes('rate limit') || msg.includes('too many')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (msg.includes('network') || msg.includes('fetch') || msg.includes('timed out')) {
    return 'Could not reach Supabase. Check your internet connection or continue offline.';
  }
  if (msg.includes('database error saving new user')) {
    return 'Supabase could not finish creating your profile. Re-run the latest setup SQL in Supabase SQL Editor and try again.';
  }
  if (msg.includes('email rate limit') || msg.includes('over_email_send_rate_limit')) {
    return 'Too many emails were sent recently. Wait a minute and try again.';
  }
  if (msg.includes('same_password') || msg.includes('new password should be different')) {
    return 'Choose a new password that is different from your current password.';
  }
  if (rawMsg && rawMsg.trim().length > 0 && rawMsg.trim().length <= 160 && !msg.includes('jwt') && !msg.includes('secret')) {
    return rawMsg.trim();
  }
  return fallback;
}

const NOT_CONNECTED_MSG =
  'Cloud sign-in is not connected yet. Make sure SUPABASE_URL and SUPABASE_ANON_KEY are saved in Vercel and redeploy.';

async function preflightGoogleAuth(): Promise<string | null> {
  if (!activeSupabaseUrl || !activeSupabaseAnonKey || typeof fetch !== 'function') {
    return null;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'You appear to be offline. Connect to the internet to sign in with Google, or tap BACK to continue offline.';
  }
  try {
    const res = await withTimeout(
      fetch(`${activeSupabaseUrl}/auth/v1/settings`, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          apikey: activeSupabaseAnonKey,
        },
      }),
      BG_TIMEOUT_MS,
      'Supabase auth check',
    );
    if (res.status === 401 || res.status === 403) {
      return 'Supabase rejected your API key. Check that SUPABASE_URL is only your project URL (no /rest/v1 or /auth/v1) and SUPABASE_ANON_KEY is the matching anon/publishable key in Vercel, then redeploy.';
    }
    if (!res.ok) {
      return 'Could not reach Supabase Auth. Verify SUPABASE_URL in Vercel is your exact project URL (https://your-project.supabase.co).';
    }
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('application/json')) {
      return 'SUPABASE_URL did not point to a valid Supabase Auth project. Use https://your-project.supabase.co in Vercel.';
    }
    const body = (await res.json()) as { external?: { google?: boolean } };
    if (body?.external?.google === false) {
      return 'Google login is still turned OFF inside your Supabase project. Open Supabase → Authentication → Providers → Google, switch it ON, paste your Google Client ID & Secret, and click Save.';
    }
    return null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    return mapFriendlyAuthError(
      msg,
      'Could not reach Supabase right now. Check your internet connection or SUPABASE_URL in Vercel.',
    );
  }
}

export async function signInWithGoogle(): Promise<AuthActionResult> {
  const client = (await ensureSupabaseClientAsync()) ?? getSupabaseClient();
  if (!client || !activeSupabaseUrl || !activeSupabaseAnonKey) {
    return { ok: false, message: NOT_CONNECTED_MSG };
  }
  if (typeof window === 'undefined') {
    return { ok: false, message: 'Google sign-in is only available in the browser.' };
  }

  // Verify API key and that Google provider is actually enabled before leaving the app,
  // so users never get bounced to a blank white Supabase JSON error page.
  const preflightErr = await preflightGoogleAuth();
  if (preflightErr) {
    return { ok: false, message: preflightErr };
  }

  const redirectTo = window.location.origin;
  let isEmbedded = false;
  try {
    isEmbedded = window.self !== window.top;
  } catch {
    isEmbedded = true;
  }

  try {
    const { data, error } = await withTimeout(
      client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: {
            prompt: 'select_account',
          },
          // Always generate & inspect the URL first before navigating.
          skipBrowserRedirect: true,
        },
      }),
      ACTION_TIMEOUT_MS,
      'Google sign-in',
    );
    if (error || !data?.url) {
      return {
        ok: false,
        message: mapFriendlyAuthError(error?.message, 'Could not start Google sign-in.'),
      };
    }

    let parsedAuthUrl: URL;
    try {
      parsedAuthUrl = new URL(data.url);
    } catch {
      return { ok: false, message: 'Could not build a valid Google sign-in link.' };
    }
    if (
      parsedAuthUrl.origin !== activeSupabaseUrl ||
      parsedAuthUrl.pathname !== '/auth/v1/authorize' ||
      !isValidSupabaseUrl(parsedAuthUrl.origin)
    ) {
      return {
        ok: false,
        message:
          'SUPABASE_URL in Vercel should be only your project URL (https://your-project.supabase.co) without /rest/v1 or /auth/v1.',
      };
    }

    const safeUrl = parsedAuthUrl.toString();
    if (isEmbedded && safeUrl.startsWith('https://')) {
      return {
        ok: true,
        oauthUrl: safeUrl,
        message: 'Tap below to finish signing in with Google in a new tab.',
      };
    }

    window.location.assign(safeUrl);
    return {
      ok: true,
      message: 'Redirecting to Google...',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    return {
      ok: false,
      message: mapFriendlyAuthError(msg, 'Could not start Google sign-in right now.'),
    };
  }
}

async function checkAccountProvider(
  client: SupabaseClient,
  email: string,
): Promise<'none' | AuthProviderKind | null> {
  try {
    const { data, error } = await withTimeout(
      client.rpc('check_account_provider', { lookup_email: email }),
      BG_TIMEOUT_MS,
      'Account provider check',
    );
    if (error) return null;
    if (data === 'none' || data === 'google' || data === 'email' || data === 'both') {
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function signUpWithEmail(input: {
  email: string;
  password: string;
  confirmPassword: string;
}): Promise<AuthActionResult> {
  const client = (await ensureSupabaseClientAsync()) ?? getSupabaseClient();
  if (!client) {
    return { ok: false, message: NOT_CONNECTED_MSG };
  }
  const email = input.email.trim().toLowerCase();
  const password = input.password;
  const confirmPassword = input.confirmPassword;

  if (!EMAIL_REGEX.test(email)) {
    return { ok: false, message: 'Enter a valid email address.' };
  }
  if (password.length < 6) {
    return { ok: false, message: 'Password must be at least 6 characters.' };
  }
  if (password.length > 128) {
    return { ok: false, message: 'Password is too long (max 128 characters).' };
  }
  if (password !== confirmPassword) {
    return { ok: false, message: 'Passwords do not match.' };
  }

  const existingProvider = await checkAccountProvider(client, email);
  if (existingProvider === 'google') {
    return {
      ok: false,
      message:
        'This email is already registered with Google Sign-In. Sign in with Google, then open Settings → Account & Cloud Save to set a password and verify your account.',
    };
  }
  if (existingProvider === 'both' || existingProvider === 'email') {
    return {
      ok: false,
      message: 'An account with this email already exists. Switch to Sign In instead.',
    };
  }

  suppressAuthListener = true;
  try {
    const { data, error } = await withTimeout(
      client.auth.signUp({ email, password }),
      ACTION_TIMEOUT_MS,
      'Sign up',
    );
    if (error) {
      return {
        ok: false,
        message: mapFriendlyAuthError(error.message, 'Could not create your account.'),
      };
    }
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      const retryProvider = await checkAccountProvider(client, email);
      if (retryProvider === 'google') {
        return {
          ok: false,
          message:
            'This email is already registered with Google Sign-In. Sign in with Google, then open Settings → Account & Cloud Save to set a password and verify your account.',
        };
      }
      return {
        ok: false,
        message: 'An account with this email already exists. Please sign in instead.',
      };
    }

    if (data.session && data.user) {
      hydratedProfileForUserId = data.user.id;
      suppressAutoSyncDepth++;
      try {
        applyNewAccountStarterGarage();
        setCompletedLevelIds([]);
        lastOwnedIdsSignature = ownedIdsSignature();
      } finally {
        suppressAutoSyncDepth = Math.max(0, suppressAutoSyncDepth - 1);
      }
      const payload = buildCurrentSyncPayload();
      try {
        await upsertProfileRow(client, data.user, payload, BG_TIMEOUT_MS, {
          auth_provider: 'email',
          password_verified: true,
          verified_at: new Date().toISOString(),
        });
        lastSyncedFingerprint = computeFingerprint(payload);
      } catch {
        // Starter row will sync on next change or be created by the DB trigger
      }
      applySessionObject(data.session, false);
      writeCachedAccount({
        userId: data.user.id,
        email: data.user.email ?? email,
        authProvider: 'email',
        passwordVerified: true,
        emailConfirmed: Boolean(data.user.email_confirmed_at),
      });
      emitSession({
        authProvider: 'email',
        passwordVerified: true,
        emailConfirmed: Boolean(data.user.email_confirmed_at),
      });
      return {
        ok: true,
        requiresEmailConfirm: false,
        isNewAccount: true,
        message: 'Account created! Your starter Honda Civic Type R is ready.',
      };
    }

    return {
      ok: true,
      requiresEmailConfirm: true,
      message: 'Account created! Check your email to confirm, then sign in with your password.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    return {
      ok: false,
      message: mapFriendlyAuthError(msg, 'Could not create your account. Try again.'),
    };
  } finally {
    suppressAuthListener = false;
  }
}

export async function signInWithEmail(input: {
  email: string;
  password: string;
}): Promise<AuthActionResult> {
  const client = (await ensureSupabaseClientAsync()) ?? getSupabaseClient();
  if (!client) {
    return { ok: false, message: NOT_CONNECTED_MSG };
  }
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!EMAIL_REGEX.test(email)) {
    return { ok: false, message: 'Enter a valid email address.' };
  }
  if (!password) {
    return { ok: false, message: 'Enter your password.' };
  }

  suppressAuthListener = true;
  try {
    const { data, error } = await withTimeout(
      client.auth.signInWithPassword({ email, password }),
      ACTION_TIMEOUT_MS,
      'Sign in',
    );
    if (error || !data.user) {
      const msg = (error?.message ?? '').toLowerCase();
      if (msg.includes('invalid login credentials') || msg.includes('invalid_credentials')) {
        const provider = await checkAccountProvider(client, email);
        if (provider === 'google') {
          return {
            ok: false,
            message:
              'This email uses Google Sign-In and has no password yet. Tap Continue with Google, then set a password in Settings → Account & Cloud Save to enable email login.',
          };
        }
      }
      return {
        ok: false,
        message: mapFriendlyAuthError(error?.message, 'Incorrect email or password.'),
      };
    }

    const { isNewAccount } = await hydrateOrSeedCloudProfile(client, data.user, true);
    applySessionObject(data.session, false);
    return {
      ok: true,
      isNewAccount,
      message: isNewAccount
        ? 'Signed in! Your starter Honda Civic Type R is ready.'
        : 'Welcome back! Your garage has been restored.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    return {
      ok: false,
      message: mapFriendlyAuthError(msg, 'Could not sign in right now. Try again.'),
    };
  } finally {
    suppressAuthListener = false;
  }
}

/**
 * Sets or updates the signed-in user's password on their exact Supabase Auth account
 * (enabling normal Email + Password login on Google-created accounts) and marks the
 * player profile as verified.
 */
export async function linkPasswordAndVerifyAccount(input: {
  password: string;
  confirmPassword: string;
}): Promise<AuthActionResult> {
  const client = (await ensureSupabaseClientAsync()) ?? getSupabaseClient();
  const userId = sessionState.userId;
  if (!client || !userId) {
    return { ok: false, message: 'Sign in first to verify your account.' };
  }
  if (isBrowserOffline()) {
    return { ok: false, message: 'Connect to the internet to verify your account.' };
  }
  const password = input.password;
  const confirmPassword = input.confirmPassword;
  if (password.length < 6) {
    return { ok: false, message: 'Password must be at least 6 characters.' };
  }
  if (password.length > 128) {
    return { ok: false, message: 'Password is too long (max 128 characters).' };
  }
  if (password !== confirmPassword) {
    return { ok: false, message: 'Passwords do not match.' };
  }

  try {
    const { data: authData, error: authError } = await withTimeout(
      client.auth.updateUser({ password }),
      ACTION_TIMEOUT_MS,
      'Set password',
    );
    if (authError) {
      return {
        ok: false,
        message: mapFriendlyAuthError(authError.message, 'Could not save your password.'),
      };
    }

    const updatedUser = authData?.user ?? null;
    const derived = updatedUser
      ? deriveUserProviderMeta(updatedUser)
      : {
          authProvider: sessionState.authProvider === 'google' ? ('both' as const) : ('email' as const),
          emailConfirmed: sessionState.emailConfirmed,
        };
    let nextProvider: AuthProviderKind =
      sessionState.authProvider === 'google' || sessionState.authProvider === 'both' || derived.authProvider === 'google' || derived.authProvider === 'both'
        ? 'both'
        : 'email';

    let verifiedMarked = false;
    try {
      const rpcRes = await withTimeout(
        client.rpc('mark_password_verified'),
        BG_TIMEOUT_MS,
        'Verify account',
      );
      if (!rpcRes.error) {
        verifiedMarked = true;
        const payload = rpcRes.data as { auth_provider?: unknown } | null;
        const rpcProv = normalizeAuthProvider(payload?.auth_provider);
        if (rpcProv) nextProvider = rpcProv;
      }
    } catch {
      // Fallback to direct row update below
    }

    if (!verifiedMarked) {
      try {
        await withTimeout(
          client
            .from('player_profiles')
            .update({
              password_verified: true,
              auth_provider: nextProvider,
              verified_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq('id', userId),
          BG_TIMEOUT_MS,
          'Verify account',
        );
      } catch {
        // Password itself is already saved in Supabase Auth
      }
    }

    writeCachedAccount({
      userId,
      email: sessionState.email,
      authProvider: nextProvider,
      passwordVerified: true,
      emailConfirmed: derived.emailConfirmed,
    });
    emitSession({
      authProvider: nextProvider,
      passwordVerified: true,
      emailConfirmed: derived.emailConfirmed,
    });
    return {
      ok: true,
      message:
        nextProvider === 'both'
          ? 'Account verified! You can now sign in with either Google or your email and password.'
          : 'Password updated and account verified.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    return {
      ok: false,
      message: mapFriendlyAuthError(msg, 'Could not verify your account right now.'),
    };
  }
}

export async function sendPasswordReset(rawEmail: string): Promise<AuthActionResult> {
  const client = (await ensureSupabaseClientAsync()) ?? getSupabaseClient();
  if (!client) {
    return { ok: false, message: NOT_CONNECTED_MSG };
  }
  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    return { ok: false, message: 'Enter your email address first to reset your password.' };
  }
  try {
    const { error } = await withTimeout(
      client.auth.resetPasswordForEmail(email),
      ACTION_TIMEOUT_MS,
      'Password reset',
    );
    if (error) {
      return {
        ok: false,
        message: mapFriendlyAuthError(error.message, 'Could not send reset email.'),
      };
    }
    return {
      ok: true,
      message: 'If an account matches that email, a password reset link has been sent.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    return {
      ok: false,
      message: mapFriendlyAuthError(msg, 'Could not send reset email right now.'),
    };
  }
}

export async function sendEmailConfirmation(): Promise<AuthActionResult> {
  const client = (await ensureSupabaseClientAsync()) ?? getSupabaseClient();
  const email = sessionState.email?.trim().toLowerCase() ?? '';
  if (!client || !sessionState.userId) {
    return { ok: false, message: 'Sign in first to verify your email address.' };
  }
  if (isBrowserOffline()) {
    return { ok: false, message: 'Connect to the internet to send a verification email.' };
  }
  if (!EMAIL_REGEX.test(email)) {
    return { ok: false, message: 'No email address is linked to this account.' };
  }
  try {
    const userRes = await withTimeout(client.auth.getUser(), ACTION_TIMEOUT_MS, 'Account check');
    if (userRes.data?.user?.email_confirmed_at) {
      return { ok: true, message: 'Your email address is already verified.' };
    }
    const { error } = await withTimeout(
      client.auth.resend({
        type: 'signup',
        email,
        options:
          typeof window !== 'undefined' ? { emailRedirectTo: window.location.origin } : undefined,
      }),
      ACTION_TIMEOUT_MS,
      'Email confirmation',
    );
    if (error) {
      return {
        ok: false,
        message: mapFriendlyAuthError(error.message, 'Could not send verification email right now.'),
      };
    }
    return {
      ok: true,
      message: `Verification link sent to ${email}. Check your inbox and spam folder.`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    return {
      ok: false,
      message: mapFriendlyAuthError(msg, 'Could not send verification email right now.'),
    };
  }
}

export function formatPlayerShortId(userId: string): string {
  const cleaned = userId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return cleaned.slice(0, 8) || 'PLAYER';
}

export async function signOutAccount(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  if (sessionState.userId) {
    await syncCloudProfileNow(true).catch(() => false);
  }
  try {
    await withTimeout(client.auth.signOut(), BG_TIMEOUT_MS, 'Sign out');
  } catch {
    // Clear local session state regardless
  }
  clearCachedAccount();
  lastSyncedFingerprint = '';
  lastOwnedIdsSignature = '';
  hydratedProfileForUserId = null;
  emitSession({
    ready: true,
    userId: null,
    email: null,
    authProvider: null,
    passwordVerified: false,
    emailConfirmed: false,
    syncing: false,
    justSignedInViaOAuth: false,
  });
}

/**
 * Deletes the signed-in player's own `player_profiles` cloud save row and signs them out.
 * Verifies the row was actually removed (so a missing DELETE RLS policy is never silently ignored).
 */
export async function deleteOwnCloudProfileAndSignOut(): Promise<AuthActionResult> {
  const client = getSupabaseClient();
  const userId = sessionState.userId;
  if (!client || !userId) {
    return { ok: false, message: 'You are not signed in.' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, message: 'Connect to the internet to delete your saved cloud progress.' };
  }
  if (syncInFlight) {
    return { ok: false, message: 'Saving is in progress. Please wait a moment and try again.' };
  }

  if (syncTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(syncTimer);
    syncTimer = null;
  }
  pendingResync = false;
  suppressAutoSyncDepth++;
  suppressAuthListener = true;
  try {
    const existingRes = await withTimeout(
      client.from('player_profiles').select('id').eq('id', userId).maybeSingle<{ id: string }>(),
      ACTION_TIMEOUT_MS,
      'Profile lookup',
    );
    if (existingRes.error) {
      return {
        ok: false,
        message: 'Could not verify your cloud save right now. Please try again.',
      };
    }

    const hadRow = Boolean(existingRes.data?.id);
    if (hadRow) {
      const deleteRes = await withTimeout(
        client.from('player_profiles').delete().eq('id', userId).select('id'),
        ACTION_TIMEOUT_MS,
        'Delete saved progress',
      );
      if (deleteRes.error) {
        return {
          ok: false,
          message:
            'Could not delete saved cloud progress. Run the latest schema SQL in Supabase and try again.',
        };
      }
      if (!Array.isArray(deleteRes.data) || deleteRes.data.length === 0) {
        return {
          ok: false,
          message:
            'Delete permission is not enabled yet. Run the latest schema SQL in Supabase and try again.',
        };
      }
    }

    try {
      await withTimeout(client.auth.signOut(), BG_TIMEOUT_MS, 'Sign out');
    } catch {
      // Cloud row is already gone; still clear local session state
    }
    clearCachedAccount();
    lastSyncedFingerprint = '';
    lastOwnedIdsSignature = '';
    hydratedProfileForUserId = null;
    emitSession({
      ready: true,
      userId: null,
      email: null,
      authProvider: null,
      passwordVerified: false,
      emailConfirmed: false,
      syncing: false,
      justSignedInViaOAuth: false,
    });
    return {
      ok: true,
      message: 'Saved cloud progress deleted and signed out.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    return {
      ok: false,
      message: mapFriendlyAuthError(msg, 'Could not delete saved cloud progress right now.'),
    };
  } finally {
    suppressAuthListener = false;
    suppressAutoSyncDepth = Math.max(0, suppressAutoSyncDepth - 1);
  }
}
