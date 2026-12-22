import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDoorHandleLocalPoint,
  generatePropsAlongRoadPolylines,
  resolveCircleVsCarObb,
} from './knockableRoadProps';

test('resolveCircleVsCarObb pushes pedestrian cleanly outside car hood, doors, and trunk at 0 and rotated yaw', () => {
  const car = {
    x: 10,
    z: 20,
    yaw: 0,
    halfWidth: 1.0,
    halfLength: 2.2,
  };

  // Walking straight into driver left door
  const [lx, lz] = resolveCircleVsCarObb(9.4, 20, 0.36, car);
  assert.ok(lx <= 10 - 1.0 - 0.359, `Expected pedestrian pushed out past left door, got lx=${lx}`);
  assert.equal(lz, 20);

  // Walking straight into front bumper
  const [fx, fz] = resolveCircleVsCarObb(10, 18.2, 0.36, car);
  assert.equal(fx, 10);
  assert.ok(fz <= 20 - 2.2 - 0.359, `Expected pedestrian pushed out past front bumper, got fz=${fz}`);

  // Walking well outside car leaves coordinates untouched
  const [ox, oz] = resolveCircleVsCarObb(14, 20, 0.36, car);
  assert.equal(ox, 14);
  assert.equal(oz, 20);

  // Rotated 90 degrees (yaw = PI/2 -> car fwd is (-1, 0), right is (0, -1))
  const rotCar = { x: 0, z: 0, yaw: Math.PI * 0.5, halfWidth: 1.0, halfLength: 2.2 };
  const [rx, rz] = resolveCircleVsCarObb(-1.9, 0.2, 0.36, rotCar);
  assert.ok(rx <= -2.2, `Expected rotated car front bumper pushout along -X, got rx=${rx}`);
  assert.ok(Math.abs(rz - 0.2) < 0.05);
});

test('computeDoorHandleLocalPoint swings handle outward and forward as door opens', () => {
  const closedLeft = computeDoorHandleLocalPoint({
    side: 'left',
    halfWidth: 0.95,
    hipZLocal: 0.1,
    openFrac: 0,
  });
  const openLeft = computeDoorHandleLocalPoint({
    side: 'left',
    halfWidth: 0.95,
    hipZLocal: 0.1,
    openFrac: 1,
  });
  assert.ok(openLeft.x < closedLeft.x - 0.45, 'Left door handle must arc outward toward -X');
  assert.ok(openLeft.z < closedLeft.z, 'Left door handle must swing slightly forward toward hinge');

  const closedRight = computeDoorHandleLocalPoint({
    side: 'right',
    halfWidth: 0.95,
    hipZLocal: 0.1,
    openFrac: 0,
  });
  const openRight = computeDoorHandleLocalPoint({
    side: 'right',
    halfWidth: 0.95,
    hipZLocal: 0.1,
    openFrac: 1,
  });
  assert.ok(openRight.x > closedRight.x + 0.45, 'Right door handle must arc outward toward +X');
});

test('generatePropsAlongRoadPolylines produces highway cones, barriers, bollards, and poles', () => {
  const props = generatePropsAlongRoadPolylines(
    [
      {
        points: [
          [0, 0],
          [0, 320],
        ],
        halfWidth: 11,
        isHighway: true,
      },
    ],
    42,
  );
  assert.ok(props.length >= 8, `Expected multiple roadside props, got ${props.length}`);
  const kinds = new Set(props.map((p) => p.kind));
  assert.ok(kinds.has('pole') || kinds.has('cone') || kinds.has('barrier') || kinds.has('bollard'));
});
