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
  isSupabaseConfigured,
  signInWithEmail,
  signUpWithEmail,
} from './supabaseAuth';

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

test('Supabase auth fails gracefully with clear message when env credentials are not set', async () => {
  assert.equal(isSupabaseConfigured(), false);
  const up = await signUpWithEmail({
    email: 'driver@example.com',
    password: 'password123',
    confirmPassword: 'password123',
  });
  assert.equal(up.ok, false);
  assert.match(up.message, /VITE_SUPABASE_URL/);

  const upIn = await signInWithEmail({
    email: 'driver@example.com',
    password: 'password123',
  });
  assert.equal(upIn.ok, false);
  assert.match(upIn.message, /VITE_SUPABASE_URL/);
});
