import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeMapArrowAngleRad,
  computeMinimapNorthAngleRad,
  computeMinimapRotationRad,
} from './worldMapRenderer.ts';

function rotateScreenVec(vx: number, vz: number, rotRad: number): [number, number] {
  const c = Math.cos(rotRad);
  const s = Math.sin(rotRad);
  return [vx * c - vz * s, vx * s + vz * c];
}

function approxEqual(a: number, b: number, eps = 1e-6): void {
  assert.ok(Math.abs(a - b) <= eps, `expected ${a} ≈ ${b} (diff ${Math.abs(a - b)})`);
}

test('computeMinimapRotationRad rotates camera forward straight UP on screen for any yaw', () => {
  for (const yaw of [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5, 0.73, -2.15]) {
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const rot = computeMinimapRotationRad(yaw);
    const [sx, sy] = rotateScreenVec(fwdX, fwdZ, rot);
    approxEqual(sx, 0);
    approxEqual(sy, -1);
  }
});

test('computeMinimapNorthAngleRad tracks rotated world north (0, -1) on the minimap rim', () => {
  for (const yaw of [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5, 1.12, -0.84]) {
    const rot = computeMinimapRotationRad(yaw);
    const [nx, ny] = rotateScreenVec(0, -1, rot);
    const pipAngle = computeMinimapNorthAngleRad(yaw);
    approxEqual(Math.cos(pipAngle), nx);
    approxEqual(Math.sin(pipAngle), ny);
  }
});

test('computeMapArrowAngleRad aligns player arrow with heading on both North-up and heading-up maps', () => {
  // Heading-up minimap: arrow points UP (0) when car & camera share yaw, and turns right when car yaw turns right relative to camera
  approxEqual(computeMapArrowAngleRad(computeMinimapRotationRad(1.2), 1.2), 0);
  // North-up fullscreen map: yaw=0 (North/-Z) -> 0; yaw=-PI/2 (East/+X) -> +PI/2 (screen right)
  approxEqual(computeMapArrowAngleRad(0, 0), 0);
  approxEqual(computeMapArrowAngleRad(0, -Math.PI * 0.5), Math.PI * 0.5);
  approxEqual(computeMapArrowAngleRad(0, Math.PI * 0.5), -Math.PI * 0.5);
});
