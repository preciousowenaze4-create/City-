import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ENGINE_SWAP_CATALOG,
  getEffectiveVehicleSpecs,
  UPLOADED_GARAGE_CARS,
  type EngineSwapId,
} from './garageVehicles';
import { stepBicycleSubstep, type BicycleSubstepInput } from './vehicleStability';
import { computeChaseCameraFraming } from './cameraFraming';
import { polygonToBoxes } from '../all_world/engine/physics/spatial.js';

function makeBaseSubstepInput(overrides: Partial<BicycleSubstepInput> = {}): BicycleSubstepInput {
  return {
    x: 0,
    z: 0,
    velX: 0,
    velZ: -18,
    yaw: 0,
    yawRate: 0,
    subDt: 0.004,
    wheelbase: 2.75,
    massKg: 1700,
    steerAngleRad: 0.35,
    rawSteerInput: 0.75,
    throttleInput: 0.9,
    driveAccel: 5.5,
    brakeDecel: 0,
    coastingFree: false,
    engineRunning: true,
    activeGear: 'D',
    fwdSlope: 0,
    handbrakeInput: false,
    isAllWheel: false,
    isFwdOnly: false,
    sportMode: true,
    driftAssist: false,
    abs: true,
    tcs: false,
    esp: true,
    stabilization: true,
    driftMode: false,
    rearWheelSpinFrac: 0.65,
    tyreGripMul: 1.0,
    surface: 'road',
    frontWeightFrac: 0.52,
    frontCamberDeg: -1.5,
    rearCamberDeg: -1.2,
    frontOffsetM: 0,
    rearOffsetM: 0,
    suspStiffnessAvg: 42000,
    ...overrides,
  };
}

test('every engine swap tier produces a genuine HP, torque, and top-speed increase over stock without breaking M2 CS 850 HP', () => {
  const m2 = UPLOADED_GARAGE_CARS.find((c) => c.id === 'bmw_m2_cs_2026');
  const civic = UPLOADED_GARAGE_CARS.find((c) => c.id === 'honda_civic_type_r_fd2');
  const demon = UPLOADED_GARAGE_CARS.find((c) => c.id === 'dodge_challenger_srt_demon_2018');
  assert.ok(m2 && civic && demon);

  // BMW M2 CS (523 HP stock) with V8 4.0L Biturbo stays exact 850 HP
  const m2Stock = getEffectiveVehicleSpecs(m2, {
    engineId: 'stock',
    turboTier: 0,
    exhaustTier: 0,
    ecuStage: 0,
    engineStage: 0,
    intercoolerTier: 0,
    exhaustShot: false,
    exhaustBurble: false,
  });
  const m2Biturbo = getEffectiveVehicleSpecs(m2, {
    engineId: 'v8_40_biturbo',
    turboTier: 0,
    exhaustTier: 0,
    ecuStage: 0,
    engineStage: 0,
    intercoolerTier: 0,
    exhaustShot: false,
    exhaustBurble: false,
  });
  assert.equal(m2Stock.horsepower, 523);
  assert.equal(m2Biturbo.horsepower, 850);

  // Every non-stock swap tier increases horsepower, torqueNm, and topSpeedKmh above stock even on an 840+ HP Demon
  const swapIds: EngineSwapId[] = ENGINE_SWAP_CATALOG.map((e) => e.id);
  for (const car of [civic, m2, demon]) {
    const stockSpec = getEffectiveVehicleSpecs(car, {
      engineId: 'stock',
      turboTier: 0,
      exhaustTier: 0,
      ecuStage: 0,
      engineStage: 0,
      intercoolerTier: 0,
      exhaustShot: false,
      exhaustBurble: false,
    });
    for (const id of swapIds) {
      if (id === 'stock') continue;
      const sw = getEffectiveVehicleSpecs(car, {
        engineId: id,
        turboTier: 0,
        exhaustTier: 0,
        ecuStage: 0,
        engineStage: 0,
        intercoolerTier: 0,
        exhaustShot: false,
        exhaustBurble: false,
      });
      assert.ok(sw.horsepower > stockSpec.horsepower, `${car.id} ${id}: expected hp ${sw.horsepower} > ${stockSpec.horsepower}`);
      assert.ok(sw.torqueNm > stockSpec.torqueNm, `${car.id} ${id}: expected Nm ${sw.torqueNm} > ${stockSpec.torqueNm}`);
      assert.ok(sw.topSpeedKmh >= stockSpec.topSpeedKmh, `${car.id} ${id}: top speed must not drop`);
    }
  }
});

test('high-throttle wheelspin initiates realistic rear slip on RWD/AWD without locking velocity onto rigid rails', () => {
  let st = makeBaseSubstepInput({
    rearWheelSpinFrac: 0.72,
    throttleInput: 1.0,
    steerAngleRad: 0.42,
    rawSteerInput: 1.0,
  });
  for (let i = 0; i < 60; i++) {
    const res = stepBicycleSubstep(st);
    st = makeBaseSubstepInput({
      x: res.x,
      z: res.z,
      velX: res.velX,
      velZ: res.velZ,
      yaw: res.yaw,
      yawRate: res.yawRate,
      rearWheelSpinFrac: 0.72,
      throttleInput: 1.0,
      steerAngleRad: 0.42,
      rawSteerInput: 1.0,
    });
  }
  assert.ok(Math.abs(st.yaw) > 0.08, `Expected meaningful yaw rotation, got ${st.yaw}`);
  assert.ok(Math.abs(st.yawRate) > 0.4, `Expected active yaw rate during power slide, got ${st.yawRate}`);

  const fwdRes = stepBicycleSubstep(
    makeBaseSubstepInput({
      isFwdOnly: true,
      isAllWheel: false,
      rearWheelSpinFrac: 0.85,
      throttleInput: 1.0,
      steerAngleRad: 0.42,
      rawSteerInput: 1.0,
    }),
  );
  assert.ok(Number.isFinite(fwdRes.velX) && Number.isFinite(fwdRes.velZ));
});

test('polygonToBoxes tightly seals rotated 45-degree building edges within bumper corner clearance', () => {
  const cx = 50;
  const cz = 50;
  const hw = 10;
  const hd = 6;
  const cos = Math.SQRT1_2;
  const sin = Math.SQRT1_2;
  const local = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];
  const outer = local.map(([lx, lz]) => [cx + lx * cos - lz * sin, cz + lx * sin + lz * cos]);
  const boxes = polygonToBoxes(outer, []);
  assert.ok(boxes.length >= 16, `Expected fine scanline decomposition on rotated building, got ${boxes.length} boxes`);

  for (let i = 0; i < outer.length; i++) {
    const a = outer[i];
    const b = outer[(i + 1) % outer.length];
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    let minDist = Infinity;
    for (const bx of boxes) {
      const qx = Math.max(bx[0], Math.min(bx[2], mx));
      const qz = Math.max(bx[1], Math.min(bx[3], mz));
      minDist = Math.min(minDist, Math.hypot(mx - qx, mz - qz));
    }
    assert.ok(minDist <= 0.35, `Rotated wall midpoint gap too large (${minDist}m >= 0.35m)`);
  }
});

test('computeChaseCameraFraming pulls camera forward cleanly instead of clipping inside solid building walls', () => {
  const wallBox = { minX: -20, maxX: 20, minZ: 3, maxZ: 18 };
  const resolveObstacle = (x: number, z: number, r: number): [number, number] => {
    const qx = Math.max(wallBox.minX, Math.min(wallBox.maxX, x));
    const qz = Math.max(wallBox.minZ, Math.min(wallBox.maxZ, z));
    const dx = x - qx;
    const dz = z - qz;
    const dSq = dx * dx + dz * dz;
    if (dSq >= r * r) return [x, z];
    if (dSq > 1e-6) {
      const d = Math.sqrt(dSq);
      return [qx + (dx / d) * r, qz + (dz / d) * r];
    }
    return [x, wallBox.minZ - r];
  };

  const framed = computeChaseCameraFraming({
    carX: 0,
    carY: 0.2,
    carZ: 0.5,
    camYaw: 0,
    camPitch: 0.24,
    camDist: 7.5,
    camMode: 0,
    aspect: 16 / 9,
    groundAt: () => 0,
    resolveObstacle,
  });

  assert.ok(
    framed.camPos.z < wallBox.minZ,
    `Expected chase camera to pull clear of wall (z < ${wallBox.minZ}), got ${framed.camPos.z}`,
  );
});
