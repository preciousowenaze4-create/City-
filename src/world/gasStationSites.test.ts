import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GAS_STATION_SITES,
  computeFuelDrainPerSec,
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
