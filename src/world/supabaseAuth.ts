import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';
import {
  getDriverProfile,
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
  createNewAccountStarterGarageSnapshot,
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

export interface AuthSessionState {
  configured: boolean;
  ready: boolean;
  userId: string | null;
  email: string | null;
  syncing: boolean;
}

export interface AuthActionResult {
  ok: boolean;
  message: string;
  requiresEmailConfirm?: boolean;
  isNewAccount?: boolean;
}

interface PlayerProfileRow {
  id: string;
  email: string | null;
  display_name: string | null;
  avatar_id: string | null;
  cash: number | null;
  coins: number | null;
  garage_state: PersistedGarageCarsState | null;
  game_settings: GameSettings | null;
  completed_levels: string[] | null;
  updated_at?: string | null;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SYNC_DEBOUNCE_MS = 1800;
const BG_TIMEOUT_MS = 5000;
const ACTION_TIMEOUT_MS = 12000;

function readEnvCredentials(): { url: string; anonKey: string } {
  const env = (typeof import.meta !== 'undefined' ? import.meta.env : undefined) as
    | Record<string, string | boolean | undefined>
    | undefined;
  const rawUrl = typeof env?.VITE_SUPABASE_URL === 'string' ? env.VITE_SUPABASE_URL.trim() : '';
  const rawKey =
    typeof env?.VITE_SUPABASE_ANON_KEY === 'string' ? env.VITE_SUPABASE_ANON_KEY.trim() : '';
  const urlValid =
    rawUrl.startsWith('https://') ||
    rawUrl.startsWith('http://localhost') ||
    rawUrl.startsWith('http://127.0.0.1');
  if (!urlValid || rawKey.length < 16) {
    return { url: '', anonKey: '' };
  }
  return { url: rawUrl, anonKey: rawKey };
}

let cachedClient: SupabaseClient | null | undefined = undefined;

function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient !== undefined) return cachedClient;
  const { url, anonKey } = readEnvCredentials();
  if (!url || !anonKey) {
    cachedClient = null;
    return null;
  }
  cachedClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
  return cachedClient;
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseClient() !== null;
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

let sessionState: AuthSessionState = {
  configured: isSupabaseConfigured(),
  ready: false,
  userId: null,
  email: null,
  syncing: false,
};

const sessionListeners = new Set<(next: AuthSessionState) => void>();
let initialized = false;
let syncTimer: number | null = null;
let syncInFlight = false;
let pendingResync = false;
let suppressAutoSyncDepth = 0;
let suppressAuthListener = false;
let lastSyncedFingerprint = '';

function emitSession(patch: Partial<AuthSessionState>): void {
  const next: AuthSessionState = { ...sessionState, ...patch };
  if (
    next.configured === sessionState.configured &&
    next.ready === sessionState.ready &&
    next.userId === sessionState.userId &&
    next.email === sessionState.email &&
    next.syncing === sessionState.syncing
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

async function fetchProfileRow(
  client: SupabaseClient,
  userId: string,
  timeoutMs: number,
): Promise<PlayerProfileRow | null> {
  const { data, error } = await withTimeout(
    client
      .from('player_profiles')
      .select(
        'id, email, display_name, avatar_id, cash, coins, garage_state, game_settings, completed_levels, updated_at',
      )
      .eq('id', userId)
      .maybeSingle<PlayerProfileRow>(),
    timeoutMs,
    'Profile fetch',
  );
  if (error) {
    throw error;
  }
  return data ?? null;
}

async function upsertProfileRow(
  client: SupabaseClient,
  user: Pick<User, 'id' | 'email'>,
  payload: ReturnType<typeof buildCurrentSyncPayload>,
  timeoutMs: number,
): Promise<void> {
  const { error } = await withTimeout(
    client.from('player_profiles').upsert(
      {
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
      },
      { onConflict: 'id' },
    ),
    timeoutMs,
    'Profile save',
  );
  if (error) {
    throw error;
  }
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
    // Keep local save intact and avoid disturbing gameplay when offline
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

function applySessionObject(session: Session | null): void {
  const user = session?.user ?? null;
  if (!user) {
    lastSyncedFingerprint = '';
    emitSession({ ready: true, userId: null, email: null, syncing: false });
    return;
  }
  emitSession({
    ready: true,
    userId: user.id,
    email: user.email ?? null,
  });
}

export function initSupabaseAuth(): void {
  if (initialized) return;
  initialized = true;

  const client = getSupabaseClient();
  if (!client) {
    emitSession({ configured: false, ready: true, userId: null, email: null });
    return;
  }

  // Hook lag-free debounced background sync onto all player state stores
  subscribeGarageVehicles(() => scheduleCloudSync());
  subscribeDriverProfile(() => scheduleCloudSync());
  subscribeGameSettings(() => scheduleCloudSync());
  subscribeCompletedLevels(() => scheduleCloudSync());

  if (typeof window !== 'undefined') {
    const flushIfPending = () => {
      if (syncTimer !== null && sessionState.userId) {
        void syncCloudProfileNow(false);
      }
    };
    window.addEventListener('pagehide', flushIfPending);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushIfPending();
    });
  }

  client.auth.onAuthStateChange((_event, session) => {
    if (suppressAuthListener) return;
    applySessionObject(session);
  });

  // Non-blocking session restore on startup (works offline without stalling)
  void (async () => {
    try {
      const { data } = await withTimeout(client.auth.getSession(), BG_TIMEOUT_MS, 'Session check');
      const session = data.session;
      applySessionObject(session);
      if (session?.user && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        try {
          const row = await fetchProfileRow(client, session.user.id, BG_TIMEOUT_MS);
          if (hasValidCloudGarage(row)) {
            applyCloudProfileRow(row);
          }
        } catch {
          // Offline or schema not yet applied; keep local garage smoothly
        }
      }
    } catch {
      emitSession({ ready: true });
    }
  })();
}

function mapFriendlyAuthError(rawMsg: string | undefined, fallback: string): string {
  const msg = (rawMsg ?? '').toLowerCase();
  if (!msg) return fallback;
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
    return 'Could not reach the server. Check your internet connection or continue offline.';
  }
  return fallback;
}

export async function signUpWithEmail(input: {
  email: string;
  password: string;
  confirmPassword: string;
}): Promise<AuthActionResult> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      message: 'Cloud accounts are not connected yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Vercel.',
    };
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
      return {
        ok: false,
        message: 'An account with this email already exists. Please sign in instead.',
      };
    }

    if (data.session && data.user) {
      // Seed the brand-new account with the starter Honda Civic Type R without wiping local guest state yet
      try {
        const driver = getDriverProfile();
        await upsertProfileRow(
          client,
          data.user,
          {
            display_name: driver.displayName,
            avatar_id: driver.avatarId,
            cash: 0,
            coins: 0,
            garage_state: createNewAccountStarterGarageSnapshot(),
            game_settings: getGameSettings(),
            completed_levels: [],
          },
          BG_TIMEOUT_MS,
        );
      } catch {
        // Starter row will be created on first sign-in if the initial write fails
      }
      // Require explicit sign-in with the same email & password
      try {
        await withTimeout(client.auth.signOut(), BG_TIMEOUT_MS, 'Sign out');
      } catch {
        // Ignore
      }
      emitSession({ ready: true, userId: null, email: null, syncing: false });
      return {
        ok: true,
        requiresEmailConfirm: false,
        message: 'Account created! Sign in with your email and password.',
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
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      message: 'Cloud accounts are not connected yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Vercel.',
    };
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
      return {
        ok: false,
        message: mapFriendlyAuthError(error?.message, 'Incorrect email or password.'),
      };
    }

    let row: PlayerProfileRow | null = null;
    try {
      row = await fetchProfileRow(client, data.user.id, BG_TIMEOUT_MS);
    } catch {
      row = null;
    }

    if (hasValidCloudGarage(row)) {
      applyCloudProfileRow(row);
      applySessionObject(data.session);
      return {
        ok: true,
        isNewAccount: false,
        message: 'Welcome back! Your garage has been restored.',
      };
    }

    // Brand-new account: give only the lowest starter car (Honda Civic Type R FD2)
    suppressAutoSyncDepth++;
    try {
      applyNewAccountStarterGarage();
      setCompletedLevelIds([]);
    } finally {
      suppressAutoSyncDepth = Math.max(0, suppressAutoSyncDepth - 1);
    }
    applySessionObject(data.session);
    try {
      const payload = buildCurrentSyncPayload();
      await upsertProfileRow(client, data.user, payload, BG_TIMEOUT_MS);
      lastSyncedFingerprint = computeFingerprint(payload);
    } catch {
      // Will retry automatically on next change
    }
    return {
      ok: true,
      isNewAccount: true,
      message: 'Signed in! Your starter Honda Civic Type R is ready.',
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

export async function sendPasswordReset(rawEmail: string): Promise<AuthActionResult> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      message: 'Cloud accounts are not connected yet.',
    };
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

export async function signOutAccount(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  if (sessionState.userId) {
    await syncCloudProfileNow(false).catch(() => false);
  }
  try {
    await withTimeout(client.auth.signOut(), BG_TIMEOUT_MS, 'Sign out');
  } catch {
    // Clear local session state regardless
  }
  lastSyncedFingerprint = '';
  emitSession({ ready: true, userId: null, email: null, syncing: false });
}
