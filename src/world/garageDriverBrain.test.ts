import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GARAGE_SOLID_OBSTACLES,
  GarageAiDriver,
  resolveGarageCarCollision,
} from './garageDriverBrain';
import { SAVED_GARAGE_CONFIG } from './worldLayout';

test('solid garage pillar stops vehicle hull from passing through Door1/Door2 divider', () => {
  const pillar = GARAGE_SOLID_OBSTACLES.find((o) => o.id === 'pillar_door1_door2');
  assert.ok(pillar, 'Expected pillar_door1_door2 collider');
  // Drive straight into the divider pillar center
  const res = resolveGarageCarCollision(
    (pillar.minX + pillar.maxX) * 0.5,
    (pillar.minZ + pillar.maxZ) * 0.5,
    Math.PI,
    0.96,
    2.25,
  );
  assert.equal(res.hit, true);
  assert.equal(res.obstacleKind, 'pillar');
  assert.ok(res.penetration > 0);
  // Second pass after push-out must be clear
  const after = resolveGarageCarCollision(res.x, res.z, Math.PI, 0.96, 2.25);
  assert.ok(!after.hit || after.penetration < 0.05);
});

test('GarageAiDriver reverses out of Door1, maneuvers cleanly, and parks in P at bayEntry', () => {
  const ai = new GarageAiDriver();
  const seenGears = new Set<string>();
  let steps = 0;
  let res = ai.step(0.05);
  while (!res.parked && steps < 600) {
    seenGears.add(res.gear);
    // Ensure car stays inside reasonable bounds and never clips deep into divider pillar
    const check = resolveGarageCarCollision(res.x, res.z, res.yaw, 0.96, 2.25);
    assert.ok(
      !check.hit || check.penetration < 0.15,
      `Car penetrated ${check.obstacleId} by ${check.penetration.toFixed(3)}m at (${res.x.toFixed(2)}, ${res.z.toFixed(2)})`,
    );
    res = ai.step(0.05);
    steps++;
  }
  assert.equal(res.parked, true, `Driver failed to park within ${steps} steps (pos=${res.x.toFixed(2)},${res.z.toFixed(2)}, yaw=${res.yaw.toFixed(2)})`);
  assert.ok(ai.elapsed < 18, `Driver took too long (${ai.elapsed.toFixed(1)}s) — likely fell back`);
  assert.equal(res.gear, 'P');
  assert.ok(seenGears.has('R'), 'Expected AI driver to use Reverse gear');
  assert.ok(Math.abs(res.x - SAVED_GARAGE_CONFIG.bayEntry.x) < 0.35);
  assert.ok(Math.abs(res.z - SAVED_GARAGE_CONFIG.bayEntry.z) < 0.35);
});

test('GarageAiDriver stops and enters recovery if blocked by an iron post', () => {
  const customObstacle = [
    ...GARAGE_SOLID_OBSTACLES,
    { id: 'test_iron_block', kind: 'iron' as const, minX: -169.5, maxX: -166.5, minZ: 192.2, maxZ: 193.0 },
  ];
  const ai = new GarageAiDriver({ obstacles: customObstacle });
  let sawHit = false;
  let switchedToDrive = false;
  for (let i = 0; i < 160; i++) {
    const res = ai.step(0.05);
    if (res.hit) {
      sawHit = true;
      assert.equal(res.hitObstacleKind, 'iron');
      assert.equal(res.speedMs, 0);
    }
    if (sawHit && res.gear === 'D') {
      switchedToDrive = true;
      break;
    }
  }
  assert.equal(sawHit, true, 'Expected driver to register solid contact with iron block');
  assert.equal(switchedToDrive, true, 'Expected driver brain to shift into D to recover after hit');
});
