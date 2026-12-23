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

test('Every playable city connects via highway portals and never loops back into garage', () => {
  for (const city of ['nyc', 'metropolis', 'ocean-drive', 'miami'] as const) {
    const portals = getPortalsForCity(city);
    assert.ok(portals.length >= 2, `${city} should have >=2 outbound expressways`);
    for (const p of portals) {
      assert.notEqual(p.toCityId, 'garage');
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

test('Highway portal triggers respect direction, lateral road width, and ignore seamless same-world signs', () => {
  // NYC -> Metropolis is seamless in-world, so crossing its sign never swaps worlds
  assert.equal(findTriggeredHighwayPortal('nyc', 900, 0), null);
  assert.equal(findNearbyHighwaySign('nyc', 760, 0)?.portal.toCityId, 'metropolis');

  // Crossing NYC West -> Ocean Drive on the expressway triggers
  const westTrigger = findTriggeredHighwayPortal('nyc', -825, 24);
  assert.equal(westTrigger?.toCityId, 'ocean-drive');

  // Way off laterally doesn't accidentally trigger
  assert.equal(findTriggeredHighwayPortal('nyc', -825, 240), null);

  // Ocean Drive north/south portals trigger cleanly inside drivable bounds
  assert.equal(findTriggeredHighwayPortal('ocean-drive', -18, -570)?.toCityId, 'nyc');
  assert.equal(findTriggeredHighwayPortal('ocean-drive', -18, 570)?.toCityId, 'miami');
});
