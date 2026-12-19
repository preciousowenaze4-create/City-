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
  isSafePublicSupabaseKey,
  isSupabaseConfigured,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from './supabaseAuth';

function makeSyntheticJwt(role: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ role, iss: 'supabase-test' })).toString('base64url');
  return `${header}.${payload}.synthetic_signature`;
}

test('new account starter snapshot grants only the lowest car (Honda Civic Type R) and does not re-add others on import', () => {
  const before = exportGarageStateSnapshot();
  try {
    const starter = createNewAccountStarterGarageSnapshot();
    assert.equal(STARTER_VEHICLE_ID, 'honda_civic_type_r_fd2');
    assert.deepEqual(starter.ownedIds, ['honda_civic_type_r_fd2']);
    assert.equal(starter.selectedOwnedId, 'honda_civic_type_r_fd2');
    assert.equal(starter.accountStarterSeeded, true);

    importGarageStateSnapshot(starter);
    const owned = getOwnedVehicles();
    assert.equal(owned.length, 1);
    assert.equal(owned[0].id, 'honda_civic_type_r_fd2');
    assert.equal(getSelectedVehicleSpec().id, 'honda_civic_type_r_fd2');

    // Re-importing with a removed or unknown car ID strips invalid IDs and keeps only the starter car
    importGarageStateSnapshot({
      ...starter,
      ownedIds: ['polestar_4_2026', 'honda_civic_type_r_fd2', 'nonexistent_car'],
    });
    assert.deepEqual(
      getOwnedVehicles().map((c) => c.id),
      ['honda_civic_type_r_fd2'],
    );
  } finally {
    importGarageStateSnapshot(before);
  }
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
