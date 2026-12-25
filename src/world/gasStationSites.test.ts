import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GAS_STATION_SITES,
  computeFuelDrainPerSec,
  evaluateGasBayParking,
  findNearestGasStationSite,
} from './gasStationSites';

test('All 3 gas station GLBs have valid bay counts, local compressed paths, and distinct coordinates', () => {
  assert.equal(GAS_STATION_SITES.length, 3);
  const bayCounts = GAS_STATION_SITES.map((s) => s.bayCount);
  assert.deepEqual(bayCounts, [6, 4, 8]);

  const seenCoords = new Set<string>();
  for (const site of GAS_STATION_SITES) {
    assert.ok(site.localUrl.startsWith('/models/gas/'));
    assert.ok(site.remoteUrl.includes('supabase.co/storage/v1/object/public/'));
    const key = `${site.x},${site.z}`;
    assert.equal(seenCoords.has(key), false);
    seenCoords.add(key);
  }
});

test('findNearestGasStationSite picks the closest station across all connected highways', () => {
  assert.equal(findNearestGasStationSite(190, -980).site.id, 'hwy95_plaza');
  assert.equal(findNearestGasStationSite(-1200, -30).site.id, 'ocean_causeway');
  assert.equal(findNearestGasStationSite(980, -1350).site.id, 'metropolis_hub');
});

test('computeFuelDrainPerSec scales with engine state, throttle, speed, boost, and EV efficiency', () => {
  assert.equal(
    computeFuelDrainPerSec({
      engineRunning: false,
      isElectric: false,
      throttle: 1,
      speedMs: 50,
      boost: true,
    }),
    0,
  );

  const idleIce = computeFuelDrainPerSec({
    engineRunning: true,
    isElectric: false,
    throttle: 0,
    speedMs: 0,
    boost: false,
  });
  const idleEv = computeFuelDrainPerSec({
    engineRunning: true,
    isElectric: true,
    throttle: 0,
    speedMs: 0,
    boost: false,
  });
  const fullBoostIce = computeFuelDrainPerSec({
    engineRunning: true,
    isElectric: false,
    throttle: 1,
    speedMs: 65,
    boost: true,
  });

  assert.ok(idleIce > 0);
  assert.ok(idleEv > 0 && idleEv < idleIce);
  assert.ok(fullBoostIce > idleIce * 5);
});

test('evaluateGasBayParking only enables refueling when stopped, aligned, and inside the bay rectangle', () => {
  // Island lane runs along +X (yaw = -PI/2 faces +X, yaw = +PI/2 faces -X)
  const parkedFwd = evaluateGasBayParking({
    carX: 10.4,
    carZ: 20.3,
    carYaw: -Math.PI * 0.5,
    carSpeedKmh: 0,
    bayX: 10,
    bayZ: 20,
    laneDirX: 1,
    laneDirZ: 0,
  });
  assert.equal(parkedFwd.canRefuel, true);

  const parkedRev = evaluateGasBayParking({
    carX: 9.5,
    carZ: 19.6,
    carYaw: Math.PI * 0.5 + 0.15,
    carSpeedKmh: 1.2,
    bayX: 10,
    bayZ: 20,
    laneDirX: 1,
    laneDirZ: 0,
  });
  assert.equal(parkedRev.canRefuel, true);

  // Sideways car inside bay center must be rejected
  const sideways = evaluateGasBayParking({
    carX: 10,
    carZ: 20,
    carYaw: 0,
    carSpeedKmh: 0,
    bayX: 10,
    bayZ: 20,
    laneDirX: 1,
    laneDirZ: 0,
  });
  assert.equal(sideways.insideRect, true);
  assert.equal(sideways.aligned, false);
  assert.equal(sideways.canRefuel, false);

  // Car stopped too far from bay (previously accepted by 4.35m radius sphere!) must be rejected
  const tooFar = evaluateGasBayParking({
    carX: 10,
    carZ: 23.4,
    carYaw: -Math.PI * 0.5,
    carSpeedKmh: 0,
    bayX: 10,
    bayZ: 20,
    laneDirX: 1,
    laneDirZ: 0,
  });
  assert.equal(tooFar.insideRect, false);
  assert.equal(tooFar.canRefuel, false);
  assert.equal(tooFar.nearBayHint, true);

  // Moving car passing through bay must be rejected
  const moving = evaluateGasBayParking({
    carX: 10,
    carZ: 20,
    carYaw: -Math.PI * 0.5,
    carSpeedKmh: 6.5,
    bayX: 10,
    bayZ: 20,
    laneDirX: 1,
    laneDirZ: 0,
  });
  assert.equal(moving.stopped, false);
  assert.equal(moving.canRefuel, false);
});
