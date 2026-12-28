import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CITY_HIGHWAY_PORTALS,
  detectCityIdAt,
  distToMetropolisBounds,
  findNearbyHighwaySign,
  findTriggeredHighwayPortal,
  getPortalsForCity,
  shouldMountMetropolis,
} from './cityHighwayNetwork';

test('Every playable city connects via seamless same-world highways and never loops back into garage', () => {
  for (const city of ['nyc', 'metropolis', 'ocean-drive', 'miami', 'rise-circuit'] as const) {
    const portals = getPortalsForCity(city);
    assert.ok(portals.length >= 2, `${city} should have >=2 outbound expressways`);
    for (const p of portals) {
      assert.notEqual(p.toCityId, 'garage');
      assert.equal(p.isSeamlessSameWorld, true);
    }
  }
  assert.ok(CITY_HIGHWAY_PORTALS.some((p) => p.fromCityId === 'nyc' && p.toCityId === 'metropolis'));
  assert.ok(CITY_HIGHWAY_PORTALS.some((p) => p.fromCityId === 'nyc' && p.toCityId === 'rise-circuit'));
});

test('detectCityIdAt resolves all playable city regions including RISE Circuit seamlessly', () => {
  assert.equal(detectCityIdAt(0, 0), 'nyc');
  assert.equal(detectCityIdAt(2060, 0), 'metropolis');
  assert.equal(detectCityIdAt(-1698, 24), 'ocean-drive');
  assert.equal(detectCityIdAt(666.6, -2557.8), 'miami');
  assert.equal(detectCityIdAt(169.1, 1620), 'rise-circuit');
});

test('Metropolis streaming bounds radii stay ordered across devices', () => {
  const opts = { isIOS: false, isMobile: false };
  assert.ok(distToMetropolisBounds(-900, 0) > 1620);
  assert.equal(shouldMountMetropolis(-900, 0, false, opts), false);
  assert.equal(shouldMountMetropolis(-200, 0, false, opts), true);
  assert.equal(shouldMountMetropolis(-560, 0, true, opts), true);
  assert.equal(shouldMountMetropolis(-910, 0, true, opts), false);
});

test('Seamless highway portals never trigger forced teleportation while HUD exit signs guide drivers', () => {
  assert.equal(findTriggeredHighwayPortal('nyc', 900, 0), null);
  assert.equal(findTriggeredHighwayPortal('nyc', -855, 24.4), null);
  assert.equal(findTriggeredHighwayPortal('rise-circuit', 588.9, 705), null);
  assert.equal(findNearbyHighwaySign('nyc', 760, 0)?.portal.toCityId, 'metropolis');
  assert.equal(findNearbyHighwaySign('nyc', -760, 24.4)?.portal.toCityId, 'ocean-drive');
  assert.equal(findNearbyHighwaySign('nyc', 90.5, -760)?.portal.toCityId, 'miami');
  assert.equal(findNearbyHighwaySign('ocean-drive', -1698, -940)?.portal.toCityId, 'miami');
});
