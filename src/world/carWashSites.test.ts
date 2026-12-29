import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BIG_CITY_ZONES_URL,
  CAR_WASH_SITES,
  evaluateCarWashBay,
  findNearestCarWashSite,
  getCarWashBayWorldCenter,
  HQ_CITY_BLOCK_URL,
} from './carWashSites.ts';
import {
  computeDirtGainPerSec,
  readCarDirtLevel,
  readCarFuelLevel,
  writeCarDirtLevel,
  writeCarFuelLevel,
} from './gasStationSites.ts';

test('CAR_WASH_SITES places 6 sites covering both uploaded Supabase GLB variants', () => {
  assert.equal(CAR_WASH_SITES.length, 6);
  const ids = new Set(CAR_WASH_SITES.map((s) => s.id));
  assert.equal(ids.size, 6);
  const bigCount = CAR_WASH_SITES.filter((s) => s.remoteUrl === BIG_CITY_ZONES_URL).length;
  const hqCount = CAR_WASH_SITES.filter((s) => s.remoteUrl === HQ_CITY_BLOCK_URL).length;
  assert.equal(bigCount, 3);
  assert.equal(hqCount, 3);
  for (const s of CAR_WASH_SITES) {
    assert.ok(s.roadWidth >= 14, `${s.id} should have drivable road width`);
    assert.ok(s.padWidth >= 50 && s.padDepth >= 50, `${s.id} should have solid wash pad`);
  }
  const riseWash = CAR_WASH_SITES.find((s) => s.id === 'rise_wash');
  assert.ok(riseWash, 'rise_wash must exist');
  assert.ok(
    riseWash.x >= 680 && riseWash.z <= 1200,
    `rise_wash should sit off the RISE circuit on the east access spur, got (${riseWash.x}, ${riseWash.z})`,
  );
});

test('evaluateCarWashBay detects inside/near/outside accurately across rotated sites', () => {
  for (const site of CAR_WASH_SITES) {
    const bay = getCarWashBayWorldCenter(site);
    const inside = evaluateCarWashBay({
      carX: bay.x,
      carZ: bay.z,
      carSpeedKmh: 0,
      site,
    });
    assert.equal(inside.insideBay, true, `${site.id} center must be insideBay`);
    assert.equal(inside.nearBay, true);
    assert.equal(inside.canWash, true);

    const far = evaluateCarWashBay({
      carX: bay.x + 120,
      carZ: bay.z + 120,
      carSpeedKmh: 0,
      site,
    });
    assert.equal(far.insideBay, false);
    assert.equal(far.nearBay, false);
    assert.equal(far.canWash, false);
  }
  const nearest = findNearestCarWashSite(CAR_WASH_SITES[0].x, CAR_WASH_SITES[0].z);
  assert.equal(nearest.site.id, CAR_WASH_SITES[0].id);
});

test('per-car fuel and dirt persistence isolate cars independently', () => {
  const store = new Map<string, string>();
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
    },
  };
  try {
    writeCarFuelLevel('car_empty', 0);
    writeCarFuelLevel('car_full', 92);
    assert.equal(readCarFuelLevel('car_empty'), 0);
    assert.equal(readCarFuelLevel('car_full'), 92);
    // Unseen car keeps starter reserve instead of inheriting car_empty's 0%
    assert.equal(readCarFuelLevel('car_new'), 78);

    writeCarDirtLevel('car_empty', 64.5);
    writeCarDirtLevel('car_full', 0);
    assert.equal(readCarDirtLevel('car_empty'), 64.5);
    assert.equal(readCarDirtLevel('car_full'), 0);
    assert.equal(readCarDirtLevel('car_new'), 0);
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});

test('computeDirtGainPerSec scales dirt buildup by off-road and wet weather', () => {
  assert.equal(computeDirtGainPerSec({ speedMs: 0, offRoad: false, wetWeather: false }), 0);
  const roadDry = computeDirtGainPerSec({ speedMs: 18, offRoad: false, wetWeather: false });
  const offDry = computeDirtGainPerSec({ speedMs: 18, offRoad: true, wetWeather: false });
  const offWet = computeDirtGainPerSec({ speedMs: 18, offRoad: true, wetWeather: true });
  assert.ok(roadDry > 0);
  assert.ok(offDry > roadDry);
  assert.ok(offWet > offDry);
});
