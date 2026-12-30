import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GARAGE_SOLID_OBSTACLES,
  GarageAiDriver,
  resolveGarageCarCollision,
} from './garageDriverBrain';
import { SAVED_GARAGE_CONFIG } from './worldLayout';

test('solid garage front wall stops vehicle hull from passing through building wall flanking GarageDoor', () => {
  const wall = GARAGE_SOLID_OBSTACLES.find((o) => o.id === 'front_wall_left');
  assert.ok(wall, 'Expected front_wall_left collider');
  const res = resolveGarageCarCollision(
    (wall.minX + wall.maxX) * 0.5,
    (wall.minZ + wall.maxZ) * 0.5,
    Math.PI,
    0.96,
    2.25,
  );
  assert.equal(res.hit, true);
  assert.equal(res.obstacleKind, 'wall');
  assert.ok(res.penetration > 0);
  const after = resolveGarageCarCollision(res.x, res.z, Math.PI, 0.96, 2.25);
  assert.ok(!after.hit || after.penetration < 0.05);
});

test('GarageAiDriver drives forward from right corner and parks cleanly in P at quarter-right bayEntry', () => {
  const ai = new GarageAiDriver();
  const seenGears = new Set<string>();
  let steps = 0;
  let res = ai.step(0.05);
  while (!res.parked && steps < 600) {
    seenGears.add(res.gear);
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
  assert.ok(seenGears.has('D'), 'Expected AI driver to use Drive gear');
  assert.ok(Math.abs(res.x - SAVED_GARAGE_CONFIG.bayEntry.x) < 0.35);
  assert.ok(Math.abs(res.z - SAVED_GARAGE_CONFIG.bayEntry.z) < 0.35);
});

test('GarageAiDriver stops and enters recovery if blocked by an obstacle', () => {
  const customObstacle = [
    ...GARAGE_SOLID_OBSTACLES,
    { id: 'test_iron_block', kind: 'iron' as const, minX: -194.0, maxX: -193.0, minZ: 174.5, maxZ: 178.0 },
  ];
  const ai = new GarageAiDriver({ obstacles: customObstacle });
  let sawHit = false;
  let switchedToReverse = false;
  for (let i = 0; i < 160; i++) {
    const res = ai.step(0.05);
    if (res.hit) {
      sawHit = true;
      assert.equal(res.hitObstacleKind, 'iron');
      assert.equal(res.speedMs, 0);
    }
    if (sawHit && res.gear === 'R') {
      switchedToReverse = true;
      break;
    }
  }
  assert.equal(sawHit, true, 'Expected driver to register solid contact with iron block');
  assert.equal(switchedToReverse, true, 'Expected driver brain to shift into R to recover after hit');
});

test('upgradeBay sits cleanly clear of red two-post lift columns while lift posts block contact', () => {
  const clearCheck = resolveGarageCarCollision(
    SAVED_GARAGE_CONFIG.upgradeBay.x,
    SAVED_GARAGE_CONFIG.upgradeBay.z,
    Math.PI,
    1.71,
    4.0,
  );
  assert.equal(clearCheck.hit, false, `Expected upgradeBay clear of all pillars/walls, hit ${clearCheck.obstacleId}`);

  const westPost = GARAGE_SOLID_OBSTACLES.find((o) => o.id === 'lift_post_west');
  assert.ok(westPost, 'Expected lift_post_west collider');
  const hitPost = resolveGarageCarCollision(
    (westPost.minX + westPost.maxX) * 0.5,
    (westPost.minZ + westPost.maxZ) * 0.5,
    Math.PI,
    1.48,
    3.65,
  );
  assert.equal(hitPost.hit, true);
  assert.equal(hitPost.obstacleKind, 'pillar');
});

