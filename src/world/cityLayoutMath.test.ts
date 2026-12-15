import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bridgeElevationAt,
  computeSolarState,
  EMERALD_ISLAND_CENTER,
  glideWallVelocity,
  isOnEmeraldIsland,
  rampElevationAt,
  resolveLayerElevation,
  sandMixAtMath,
  terrainHeightAtMath,
} from './cityLayoutMath';

const TEST_SF_BOUNDS = {
  minX: -22640,
  maxX: -6256,
  minZ: -8192,
  maxZ: 8704,
};

test('mainland, ocean strait, and Emerald Palms Island elevations form distinct water channel & beach plateau', () => {
  // Downtown mainland
  assert.equal(terrainHeightAtMath(0, 0, TEST_SF_BOUNDS), 0);
  assert.equal(terrainHeightAtMath(3350, -40, TEST_SF_BOUNDS), 0);

  // Open deep ocean channel between mainland east shore (~3680) and Emerald Island west shore (~4530)
  const straitHeight = terrainHeightAtMath(4100, 120, TEST_SF_BOUNDS);
  assert.ok(straitHeight < -10, `expected deep ocean channel at x=4100, got ${straitHeight}`);

  // Emerald Palms Island plateau
  assert.equal(isOnEmeraldIsland(EMERALD_ISLAND_CENTER.x, EMERALD_ISLAND_CENTER.z), true);
  assert.equal(
    terrainHeightAtMath(EMERALD_ISLAND_CENTER.x, EMERALD_ISLAND_CENTER.z, TEST_SF_BOUNDS),
    0,
  );

  // Island beach sand ring near shore (~radius 1120 - 60)
  const islandSand = sandMixAtMath(EMERALD_ISLAND_CENTER.x - 1040, EMERALD_ISLAND_CENTER.z, TEST_SF_BOUNDS);
  assert.ok(islandSand > 0.3, `expected sandy beach near island coast, got ${islandSand}`);
});

test('multi-layer elevation supports driving under viaduct, climbing ramp, and staying upstairs on viaduct', () => {
  const ramp = {
    x1: -1250,
    z1: -340,
    x2: -1250,
    z2: -490,
    startY: 0.08,
    endY: 11.4,
    width: 12,
  };

  // Driving on ground under viaduct (car height 0.08) stays on ground
  assert.equal(
    resolveLayerElevation({
      groundH: 0.08,
      bridgeH: null,
      rampH: null,
      viaductH: 11.4,
      hintY: 0.12,
    }),
    0.08,
  );

  // Entering bottom of ramp from ground catches ramp smoothly
  const rampEntry = rampElevationAt(ramp, -1250, -345);
  assert.ok(rampEntry !== null && rampEntry >= 0.08 && rampEntry < 1.5);
  const resolvedEntry = resolveLayerElevation({
    groundH: 0.08,
    bridgeH: null,
    rampH: rampEntry,
    viaductH: null,
    hintY: 0.1,
  });
  assert.equal(resolvedEntry, rampEntry);

  // Mid-ramp climbs steadily
  const midRamp = rampElevationAt(ramp, -1250, -415);
  assert.ok(midRamp !== null && midRamp > 5.0 && midRamp < 6.5);

  // Driving upstairs on viaduct stays at 11.4
  assert.equal(
    resolveLayerElevation({
      groundH: 0.08,
      bridgeH: null,
      rampH: null,
      viaductH: 11.4,
      hintY: 11.4,
    }),
    11.4,
  );
});

test('bridge arch elevation has smooth ends and peak height', () => {
  const islandBridge = {
    orientation: 'ew' as const,
    cx: 4100,
    cz: -40,
    length: 1400,
    width: 26,
    baseY: 0.24,
    peakY: 18.0,
  };

  const entryY = bridgeElevationAt(islandBridge, 3400, -40);
  const midY = bridgeElevationAt(islandBridge, 4100, -40);
  const exitY = bridgeElevationAt(islandBridge, 4800, -40);
  const outsideY = bridgeElevationAt(islandBridge, 4100, 100);

  assert.ok(entryY !== null && Math.abs(entryY - 0.24) < 0.01);
  assert.ok(midY !== null && Math.abs(midY - 18.0) < 0.01);
  assert.ok(exitY !== null && Math.abs(exitY - 0.24) < 0.01);
  assert.equal(outsideY, null);
});

test('wall glide preserves tangential forward momentum along barriers instead of braking', () => {
  // Moving diagonally (+20, +5) into wall normal (0, -1)
  const [vx, vz] = glideWallVelocity(20, 5, 0, -1);
  assert.ok(vx > 19.8, `expected forward X momentum preserved, got ${vx}`);
  assert.ok(Math.abs(vz) < 1e-6, `expected inward Z velocity removed, got ${vz}`);
});

test('dynamic solar cycle moves across sky from morning through sunset into night', () => {
  const morning = computeSolarState(8.0);
  const midday = computeSolarState(12.5);
  const sunset = computeSolarState(18.6);
  const night = computeSolarState(23.0);

  assert.ok(morning.sunX > 0.3 && morning.daylight > 0.7);
  assert.ok(midday.sunY > morning.sunY && midday.daylight === 1);
  assert.ok(sunset.sunX < -0.5 && sunset.twilight > 0.6);
  assert.equal(night.daylight, 0);
  assert.equal(night.nightFactor, 1);
});
