import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CITY_HIGHWAY_PORTALS,
  distToMetropolisBounds,
  findNearbyHighwaySign,
  findTriggeredHighwayPortal,
  getPortalsForCity,
  shouldMountMetropolis,
} from './cityHighwayNetwork';

test('Every playable city connects via seamless same-world highway bridges and never loops back into garage', () => {
  for (const city of ['nyc', 'metropolis', 'ocean-drive', 'miami'] as const) {
    const portals = getPortalsForCity(city);
    assert.ok(portals.length >= 2, `${city} should have >=2 outbound expressways`);
    for (const p of portals) {
      assert.notEqual(p.toCityId, 'garage');
      assert.equal(p.isSeamlessSameWorld, true);
    }
  }
  assert.ok(CITY_HIGHWAY_PORTALS.some((p) => p.fromCityId === 'nyc' && p.toCityId === 'metropolis' && p.isSeamlessSameWorld));
});

test('Metropolis streams in ahead on east horizon and unloads cleanly behind when driving west', () => {
  const opts = { isIOS: false, isMobile: false };
  // Far west in NYC (x = -900) -> unloaded
  assert.ok(distToMetropolisBounds(-900, 0) > 1620);
  assert.equal(shouldMountMetropolis(-900, 0, false, opts), false);

  // Approaching east toward sign (x = -200 -> d = 1040 <= 1280) -> mounts smoothly ahead
  assert.equal(shouldMountMetropolis(-200, 0, false, opts), true);

  // Driving back west past mount threshold (d = 1400 <= 1620) -> stays mounted due to hysteresis
  assert.equal(shouldMountMetropolis(-560, 0, true, opts), true);

  // Far west (d = 1750 > 1620) -> unloads behind driver
  assert.equal(shouldMountMetropolis(-910, 0, true, opts), false);
});

test('Seamless highway signs appear along every inter-city bridge without triggering world swaps', () => {
  // All 5 cities live in one continuous world so crossing signs never triggers a hard reload
  assert.equal(findTriggeredHighwayPortal('nyc', 900, 0), null);
  assert.equal(findTriggeredHighwayPortal('nyc', -855, 24.4), null);
  assert.equal(findNearbyHighwaySign('nyc', 760, 0)?.portal.toCityId, 'metropolis');
  assert.equal(findNearbyHighwaySign('nyc', -760, 24.4)?.portal.toCityId, 'ocean-drive');
  assert.equal(findNearbyHighwaySign('nyc', 90.5, -760)?.portal.toCityId, 'miami');
  assert.equal(findNearbyHighwaySign('ocean-drive', -1698, -940)?.portal.toCityId, 'miami');
});
