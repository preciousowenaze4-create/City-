import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STARTER_VEHICLE_ID,
  createNewAccountStarterGarageSnapshot,
  exportGarageStateSnapshot,
  getOwnedVehicles,
  getSelectedVehicleSpec,
  importGarageStateSnapshot,
} from './garageVehicles';
import {
  hasCompletedOnboarding,
  markOnboardingCompleted,
} from './driverAvatars';
import {
  cleanSupabaseKey,
  deleteOwnCloudProfileAndSignOut,
  formatPlayerShortId,
  isSafePublicSupabaseKey,
  isSupabaseConfigured,
  linkPasswordAndVerifyAccount,
  normalizeSupabaseUrl,
  readCachedAccount,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from './supabaseAuth';

test('onboarding skips character select once completed or when a Supabase auth token is already stored', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const store = new Map<string, string>();
  const mockLocalStorage = {
    get length() {
      return store.size;
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
  (globalThis as { window?: unknown }).window = { localStorage: mockLocalStorage };
  try {
    assert.equal(hasCompletedOnboarding(), false);
    // Stored empty or unrelated key does not skip onboarding
    store.set('sb-demo-auth-token', 'null');
    assert.equal(hasCompletedOnboarding(), false);
    // Stored Supabase session with access_token skips onboarding immediately
    store.set('sb-demo-auth-token', JSON.stringify({ access_token: 'tok_1234567890abcdef' }));
    assert.equal(hasCompletedOnboarding(), true);
    store.clear();
    assert.equal(hasCompletedOnboarding(), false);
    // Marking onboarding completed (guest Continue or login) skips onboarding on future opens
    markOnboardingCompleted();
    assert.equal(hasCompletedOnboarding(), true);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

function makeSyntheticJwt(role: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ role, iss: 'supabase-test' })).toString('base64url');
  return `${header}.${payload}.synthetic_signature`;
}

test('new account starter snapshot grants the upgraded Dodge Challenger SRT Hellcat and strips removed cars on import', () => {
  const before = exportGarageStateSnapshot();
  try {
    const starter = createNewAccountStarterGarageSnapshot();
    assert.equal(STARTER_VEHICLE_ID, 'dodge_challenger_srt_hellcat');
    assert.deepEqual(starter.ownedIds, ['dodge_challenger_srt_hellcat']);
    assert.equal(starter.selectedOwnedId, 'dodge_challenger_srt_hellcat');
    assert.equal(starter.accountStarterSeeded, true);

    importGarageStateSnapshot(starter);
    const owned = getOwnedVehicles();
    assert.equal(owned.length, 1);
    assert.equal(owned[0].id, 'dodge_challenger_srt_hellcat');
    assert.equal(getSelectedVehicleSpec().id, 'dodge_challenger_srt_hellcat');

    // Re-importing with removed or unknown car IDs strips invalid IDs and keeps only valid cars
    importGarageStateSnapshot({
      ...starter,
      ownedIds: ['polestar_4_2026', 'honda_civic_type_r_fd2', 'bmw_m2_cs_2026', 'dodge_challenger_srt_hellcat', 'nonexistent_car'],
    });
    assert.deepEqual(
      getOwnedVehicles().map((c) => c.id),
      ['dodge_challenger_srt_hellcat'],
    );
  } finally {
    importGarageStateSnapshot(before);
  }
});

test('importing a saved garage without accountStarterSeeded preserves valid owned cars and removes deleted models', () => {
  const before = exportGarageStateSnapshot();
  try {
    importGarageStateSnapshot({
      ownedIds: ['honda_civic_type_r_fd2', 'bmw_m2_cs_2026', 'librecorsa_lc26', 'dodge_challenger_srt_hellcat'],
      selectedOwnedId: 'bmw_m2_cs_2026',
      favoriteIds: ['bmw_m2_cs_2026'],
      customCars: [],
      upgradeOverrides: {},
    });
    assert.deepEqual(
      getOwnedVehicles().map((c) => c.id),
      ['dodge_challenger_srt_hellcat', 'bmw_m2_competition_2018'],
    );
    assert.equal(getSelectedVehicleSpec().id, 'dodge_challenger_srt_hellcat');
    assert.equal(exportGarageStateSnapshot().accountStarterSeeded, true);
  } finally {
    importGarageStateSnapshot(before);
  }
});

test('normalizeSupabaseUrl strips /rest/v1, /auth/v1, /auth/v1/callback, quotes, and rejects insecure hosts', () => {
  assert.equal(
    normalizeSupabaseUrl('https://demo.supabase.co/'),
    'https://demo.supabase.co',
  );
  assert.equal(
    normalizeSupabaseUrl('https://demo.supabase.co/rest/v1'),
    'https://demo.supabase.co',
  );
  assert.equal(
    normalizeSupabaseUrl('https://demo.supabase.co/auth/v1/callback'),
    'https://demo.supabase.co',
  );
  assert.equal(
    normalizeSupabaseUrl('"https://demo.supabase.co/auth/v1?foo=1"'),
    'https://demo.supabase.co',
  );
  assert.equal(
    normalizeSupabaseUrl('demo.supabase.co/storage/v1'),
    'https://demo.supabase.co',
  );
  assert.equal(normalizeSupabaseUrl('http://localhost:54321/auth/v1'), 'http://localhost:54321');
  assert.equal(normalizeSupabaseUrl('http://demo.supabase.co'), '');
  assert.equal(normalizeSupabaseUrl('javascript:alert(1)'), '');
});

test('cleanSupabaseKey strips quotes, newlines, spaces, and accidental Bearer prefix', () => {
  assert.equal(
    cleanSupabaseKey('  "Bearer sb_publishable_abc\n 1234567890"  '),
    'sb_publishable_abc1234567890',
  );
});

test('isSafePublicSupabaseKey accepts anon/publishable keys and blocks secret/service_role keys', () => {
  assert.equal(isSafePublicSupabaseKey(makeSyntheticJwt('anon')), true);
  assert.equal(isSafePublicSupabaseKey('sb_publishable_example_public_key_12345'), true);
  assert.equal(isSafePublicSupabaseKey('sb_secret_example_private_key_12345'), false);
  assert.equal(isSafePublicSupabaseKey(makeSyntheticJwt('service_role')), false);
  assert.equal(isSafePublicSupabaseKey(makeSyntheticJwt('supabase_admin')), false);
  assert.equal(isSafePublicSupabaseKey('short'), false);
});

test('Supabase email and Google auth fail gracefully with SUPABASE_URL message when unconfigured', async () => {
  assert.equal(isSupabaseConfigured(), false);
  const up = await signUpWithEmail({
    email: 'driver@example.com',
    password: 'password123',
    confirmPassword: 'password123',
  });
  assert.equal(up.ok, false);
  assert.match(up.message, /SUPABASE_URL/);
  assert.match(up.message, /SUPABASE_ANON_KEY/);

  const upIn = await signInWithEmail({
    email: 'driver@example.com',
    password: 'password123',
  });
  assert.equal(upIn.ok, false);
  assert.match(upIn.message, /SUPABASE_URL/);

  const google = await signInWithGoogle();
  assert.equal(google.ok, false);
  assert.match(google.message, /SUPABASE_URL/);
});

test('formatPlayerShortId formats uppercase alphanumeric IDs and account actions reject when signed out', async () => {
  assert.equal(formatPlayerShortId('a4f2-9c1b-77de-4012'), 'A4F29C1B');
  assert.equal(formatPlayerShortId('---'), 'PLAYER');
  const del = await deleteOwnCloudProfileAndSignOut();
  assert.equal(del.ok, false);
  assert.match(del.message, /not signed in/i);
  const verify = await linkPasswordAndVerifyAccount({
    password: 'password123',
    confirmPassword: 'password123',
  });
  assert.equal(verify.ok, false);
  assert.match(verify.message, /sign in first/i);
});

test('readCachedAccount restores signed-in account from local cache or Supabase auth token for offline launches', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const store = new Map<string, string>();
  const mockLocalStorage = {
    get length() {
      return store.size;
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
  (globalThis as { window?: unknown }).window = { localStorage: mockLocalStorage };
  try {
    assert.equal(readCachedAccount(), null);
    store.set(
      'sb-demo-auth-token',
      JSON.stringify({
        access_token: 'tok_offline_1234567890',
        user: { id: 'user-abc-123', email: 'driver@example.com' },
      }),
    );
    assert.deepEqual(readCachedAccount(), {
      userId: 'user-abc-123',
      email: 'driver@example.com',
    });

    store.clear();
    store.set(
      'cpm_garage_cached_account_v1',
      JSON.stringify({ userId: 'user-cached-99', email: 'cached@example.com' }),
    );
    assert.deepEqual(readCachedAccount(), {
      userId: 'user-cached-99',
      email: 'cached@example.com',
    });
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});
