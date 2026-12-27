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

test('Every playable city connects via isolated city-switching highway portals and never loops back into garage', () => {
  for (const city of ['nyc', 'metropolis', 'ocean-drive', 'miami', 'rise-circuit'] as const) {
    const portals = getPortalsForCity(city);
    assert.ok(portals.length >= 2, `${city} should have >=2 outbound expressways`);
    for (const p of portals) {
      assert.notEqual(p.toCityId, 'garage');
      assert.equal(p.isSeamlessSameWorld, false);
    }
  }
  assert.ok(CITY_HIGHWAY_PORTALS.some((p) => p.fromCityId === 'nyc' && p.toCityId === 'metropolis'));
  assert.ok(CITY_HIGHWAY_PORTALS.some((p) => p.fromCityId === 'nyc' && p.toCityId === 'rise-circuit'));
});

test('Metropolis streaming bounds radii stay ordered across devices', () => {
  const opts = { isIOS: false, isMobile: false };
  assert.ok(distToMetropolisBounds(-900, 0) > 1620);
  assert.equal(shouldMountMetropolis(-900, 0, false, opts), false);
  assert.equal(shouldMountMetropolis(-200, 0, false, opts), true);
  assert.equal(shouldMountMetropolis(-560, 0, true, opts), true);
  assert.equal(shouldMountMetropolis(-910, 0, true, opts), false);
});

test('Isolated city highway portals trigger cleanly on crossing exit gantries', () => {
  assert.equal(findTriggeredHighwayPortal('nyc', 900, 0)?.toCityId, 'metropolis');
  assert.equal(findTriggeredHighwayPortal('nyc', -855, 24.4)?.toCityId, 'ocean-drive');
  assert.equal(findTriggeredHighwayPortal('rise-circuit', 588.9, 705)?.toCityId, 'nyc');
  assert.equal(findNearbyHighwaySign('nyc', 760, 0)?.portal.toCityId, 'metropolis');
  assert.equal(findNearbyHighwaySign('nyc', -760, 24.4)?.portal.toCityId, 'ocean-drive');
  assert.equal(findNearbyHighwaySign('nyc', 90.5, -760)?.portal.toCityId, 'miami');
  assert.equal(findNearbyHighwaySign('ocean-drive', -1698, -940)?.portal.toCityId, 'miami');
});
