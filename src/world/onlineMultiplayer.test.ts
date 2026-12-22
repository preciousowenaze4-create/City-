import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRoomCountsByKey,
  computeSpawnOffsetNearFriend,
  extractUniquePresenceEntries,
  getRoomCountKey,
  isValidFriendId,
  makePrivateRoomId,
  makePublicRoomId,
  mergeSavedFriendList,
  normalizePlayerId,
} from './onlineMultiplayer';

test('normalizePlayerId strips ID prefix, spaces, and punctuation', () => {
  assert.equal(normalizePlayerId(' id: rk-5475 36 '), 'RK547536');
  assert.equal(normalizePlayerId('ab12cd34'), 'AB12CD34');
  assert.equal(isValidFriendId('rk547536'), true);
  assert.equal(isValidFriendId('a1'), false);
});

test('room IDs isolate country+city public rooms and friends-only rooms', () => {
  assert.equal(makePublicRoomId('NG', 'nyc'), 'pub:NG:nyc');
  assert.equal(makePublicRoomId('unknown', 'miami'), 'pub:GLOBAL:miami');
  assert.equal(makePrivateRoomId('rk547536'), 'priv:RK547536');
});

test('extractUniquePresenceEntries deduplicates reconnects so real count stays exact', () => {
  const raw = {
    tab1: [
      { playerId: 'RK547536', name: 'Old', status: 'lobby', country: 'NG', joinedAt: 100 },
      { playerId: 'RK547536', name: 'Rick', status: 'playing', country: 'NG', cityId: 'nyc', cityLabel: 'Midtown NYC', friendsOnly: false, joinedAt: 200 },
    ],
    tab2: [
      { playerId: 'RK547536', name: 'Rick', status: 'playing', country: 'NG', cityId: 'nyc', cityLabel: 'Midtown NYC', friendsOnly: false, joinedAt: 150 },
    ],
  };
  const unique = extractUniquePresenceEntries(raw);
  assert.equal(unique.length, 1);
  assert.equal(unique[0].name, 'Rick');
  assert.equal(unique[0].status, 'playing');

  const counts = buildRoomCountsByKey(unique);
  assert.equal(counts[getRoomCountKey('NG', 'nyc')], 1);
});

test('buildRoomCountsByKey excludes online, lobby, and friends-only players from public city counts', () => {
  const unique = extractUniquePresenceEntries({
    o: [{ playerId: '00001111', name: 'InGarage', status: 'online', country: 'NG', cityId: '', friendsOnly: false, joinedAt: 1 }],
    a: [{ playerId: 'AAAA1111', name: 'A', status: 'lobby', country: 'NG', cityId: 'nyc', friendsOnly: false, joinedAt: 1 }],
    b: [{ playerId: 'BBBB2222', name: 'B', status: 'playing', country: 'NG', cityId: 'nyc', friendsOnly: true, joinedAt: 2 }],
    c: [{ playerId: 'CCCC3333', name: 'C', status: 'playing', country: 'NG', cityId: 'nyc', friendsOnly: false, joinedAt: 3 }],
  });
  assert.equal(unique.length, 4);
  assert.equal(unique.find((u) => u.playerId === '00001111')?.status, 'online');
  const counts = buildRoomCountsByKey(unique);
  assert.equal(counts[getRoomCountKey('NG', 'nyc')], 1);
});

test('mergeSavedFriendList rejects own ID, invalid IDs, and duplicates', () => {
  const selfRes = mergeSavedFriendList([], 'RK547536', 'RK547536');
  assert.equal(selfRes.ok, false);

  const shortRes = mergeSavedFriendList([], 'AB', 'RK547536');
  assert.equal(shortRes.ok, false);

  const first = mergeSavedFriendList([], 'id:ab12cd34', 'RK547536', 'Friend One');
  assert.equal(first.ok, true);
  if (first.ok) {
    assert.equal(first.added.id, 'AB12CD34');
    assert.equal(first.added.lastKnownName, 'Friend One');
    const dup = mergeSavedFriendList(first.next, 'AB12CD34', 'RK547536');
    assert.equal(dup.ok, false);
  }
});

test('computeSpawnOffsetNearFriend places joining car ~7.2m beside friend without overlap', () => {
  const off = computeSpawnOffsetNearFriend(10, 20, 0);
  assert.equal(off.x, 17.2);
  assert.equal(off.z, 20);
  assert.equal(off.yaw, 0);
});

test('computeProximityVoiceVolume attenuates smoothly by distance and mutes beyond max range', async () => {
  const {
    computeProximityPan,
    computeProximityVoiceVolume,
    VOICE_FULL_VOLUME_M,
    VOICE_MAX_DISTANCE_M,
  } = await import('./proximityVoice');
  assert.equal(VOICE_FULL_VOLUME_M, 10);
  assert.equal(VOICE_MAX_DISTANCE_M, 32);
  assert.equal(computeProximityVoiceVolume(null), 0);
  assert.equal(computeProximityVoiceVolume(0), 1);
  assert.equal(computeProximityVoiceVolume(VOICE_FULL_VOLUME_M), 1);
  const mid = computeProximityVoiceVolume((VOICE_FULL_VOLUME_M + VOICE_MAX_DISTANCE_M) / 2);
  assert.ok(mid > 0.1 && mid < 0.9, `Expected smooth mid-range attenuation, got ${mid}`);
  assert.equal(computeProximityVoiceVolume(VOICE_MAX_DISTANCE_M), 0);
  assert.equal(computeProximityVoiceVolume(VOICE_MAX_DISTANCE_M + 20), 0);

  // Stereo pan: right speaker (+1), left speaker (-1), center (0)
  assert.equal(computeProximityPan(5, 0, 1, 0, 5), 1);
  assert.equal(computeProximityPan(-5, 0, 1, 0, 5), -1);
  assert.equal(computeProximityPan(0.2, 0.1, 1, 0, 0.22), 0);
});

test('sanitizeVehicleExchangePayload rejects unsafe URLs and sanitizes car stats/paint', async () => {
  const { countVehicleModifications, sanitizeVehicleExchangePayload } = await import(
    './garageVehicles'
  );
  assert.equal(
    sanitizeVehicleExchangePayload({
      carId: 'bad',
      name: 'Evil',
      modelUrl: 'javascript:alert(1)',
    }),
    null,
  );
  const safe = sanitizeVehicleExchangePayload({
    carId: 'honda_civic_type_r_fd2',
    name: 'Honda Civic Type R',
    brand: 'Honda',
    modelUrl: '/models/civic.glb',
    horsepower: 99999,
    torqueNm: 380,
    weightKg: 1270,
    drivetrain: 'FWD',
    paintHex: '#ff2200',
    vinylCount: 3,
    modCount: 2,
    upgradePatch: {
      turboTier: 2,
      exhaustTier: 1,
      exteriorPaintHex: '#ff2200',
      windowPaintHex: 'not-a-color',
    },
  });
  assert.ok(safe);
  assert.equal(safe.horsepower, 3500);
  assert.equal(safe.paintHex, '#FF2200');
  assert.equal(safe.upgradePatch.windowPaintHex, '');
  assert.equal(countVehicleModifications(safe.upgradePatch), 2);
});

