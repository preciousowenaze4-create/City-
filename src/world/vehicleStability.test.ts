import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeWheelGroundShock,
  shouldHoldVehicleStandstill,
  stepBicycleSubstep,
} from './vehicleStability';

test('Parked vehicle with engine OFF in P holds completely stationary on ground', () => {
  assert.equal(
    shouldHoldVehicleStandstill({
      engineState: 'off',
      gear: 'P',
      throttle: 0,
      brake: false,
      handbrake: false,
      horizSpeedMs: 0.04,
      yawRateRadS: 0.02,
      slopeTan: 0.01,
    }),
    true,
  );
});

test('Vehicle in D or N with engine running and zero throttle on flat ground holds still (CPM no-creep)', () => {
  assert.equal(
    shouldHoldVehicleStandstill({
      engineState: 'running',
      gear: 'D',
      throttle: 0,
      brake: false,
      handbrake: false,
      horizSpeedMs: 0.03,
      yawRateRadS: 0.01,
      slopeTan: 0.005,
    }),
    true,
  );
});

test('Vehicle in N or engine OFF on a real steep hill rolls naturally by weight instead of freezing', () => {
  assert.equal(
    shouldHoldVehicleStandstill({
      engineState: 'running',
      gear: 'N',
      throttle: 0,
      brake: false,
      handbrake: false,
      horizSpeedMs: 0.02,
      yawRateRadS: 0,
      slopeTan: 0.09,
    }),
    false,
  );
});

test('Pressing throttle in D/R/M immediately releases standstill hold for instant launch', () => {
  assert.equal(
    shouldHoldVehicleStandstill({
      engineState: 'running',
      gear: 'D',
      throttle: 0.25,
      brake: false,
      handbrake: false,
      horizSpeedMs: 0,
      yawRateRadS: 0,
      slopeTan: 0,
    }),
    false,
  );
});

test('Holding brake or handbrake while moving at speed does NOT freeze the car (allows smooth deceleration)', () => {
  assert.equal(
    shouldHoldVehicleStandstill({
      engineState: 'running',
      gear: 'D',
      throttle: 0,
      brake: true,
      handbrake: false,
      horizSpeedMs: 14.5,
      yawRateRadS: 0,
      slopeTan: 0.01,
    }),
    false,
  );
  assert.equal(
    shouldHoldVehicleStandstill({
      engineState: 'running',
      gear: 'D',
      throttle: 0,
      brake: false,
      handbrake: true,
      horizSpeedMs: 18.0,
      yawRateRadS: 0.4,
      slopeTan: 0.01,
    }),
    false,
  );
});

test('Holding brake after slowing to near rest holds the vehicle firmly stopped', () => {
  assert.equal(
    shouldHoldVehicleStandstill({
      engineState: 'running',
      gear: 'D',
      throttle: 0,
      brake: true,
      handbrake: false,
      horizSpeedMs: 0.12,
      yawRateRadS: 0,
      slopeTan: 0.05,
    }),
    true,
  );
});

test('Parked vehicle in P ignores transient solver yaw rate spikes and stays rock-solid', () => {
  assert.equal(
    shouldHoldVehicleStandstill({
      engineState: 'running',
      gear: 'P',
      throttle: 0,
      brake: false,
      handbrake: false,
      horizSpeedMs: 0.05,
      yawRateRadS: 0.85,
      slopeTan: 0.01,
    }),
    true,
  );
});

test('Steering right at highway speed turns right (-yawRate) smoothly without spin-out', () => {
  let state = {
    x: 0,
    z: 0,
    velX: 0,
    velZ: -25, // 90 km/h forward (-Z)
    yaw: 0,
    yawRate: 0,
  };
  for (let i = 0; i < 240; i++) {
    const res = stepBicycleSubstep({
      ...state,
      subDt: 1 / 240,
      wheelbase: 2.75,
      massKg: 1700,
      steerAngleRad: 0.22, // steer right
      rawSteerInput: 0.4,
      throttleInput: 0.2,
      driveAccel: 0.8,
      brakeDecel: 0,
      coastingFree: false,
      engineRunning: true,
      activeGear: 'D',
      fwdSlope: 0,
      handbrakeInput: false,
      isAllWheel: false,
      isFwdOnly: false,
      sportMode: true,
      driftAssist: true,
    });
    state = res;
    assert.ok(Number.isFinite(res.yawRate) && Math.abs(res.yawRate) < 2.5);
  }
  // Right turn in Three.js (-Z forward, +X right) decreases yaw and curves toward +X
  assert.ok(state.yaw < -0.25, `Expected right turn yaw < -0.25, got ${state.yaw}`);
  assert.ok(state.x > 3.0, `Expected rightward displacement x > 3.0m, got ${state.x}`);
});

test('Handbrake corner entry preserves world-space drift momentum instead of turning on rails', () => {
  let state = {
    x: 0,
    z: 0,
    velX: 0,
    velZ: -28, // 100 km/h forward (-Z)
    yaw: 0,
    yawRate: 0,
  };
  for (let i = 0; i < 120; i++) {
    state = stepBicycleSubstep({
      ...state,
      subDt: 1 / 240,
      wheelbase: 2.75,
      massKg: 1700,
      steerAngleRad: 0.38,
      rawSteerInput: 0.75,
      throttleInput: 0,
      driveAccel: 0,
      brakeDecel: 3.2,
      coastingFree: false,
      engineRunning: true,
      activeGear: 'D',
      fwdSlope: 0,
      handbrakeInput: true,
      isAllWheel: false,
      isFwdOnly: false,
      sportMode: true,
      driftAssist: true,
    });
  }
  const fwdX = -Math.sin(state.yaw);
  const fwdZ = -Math.cos(state.yaw);
  const rightX = Math.cos(state.yaw);
  const rightZ = -Math.sin(state.yaw);
  const vLat = state.velX * rightX + state.velZ * rightZ;
  const vFwd = state.velX * fwdX + state.velZ * fwdZ;
  assert.ok(vFwd > 10, `Car should retain forward glide velocity, got ${vFwd}`);
  assert.ok(Math.abs(vLat) > 1.5, `Real handbrake drift must generate lateral slip velocity, got ${vLat}`);
});

test('computeWheelGroundShock keeps all 4 tires flush on ground across dive, squat, and roll', () => {
  const corners = [
    { x: -0.9, z: -1.73, g: 0.02 },
    { x: 0.9, z: -1.73, g: 0.0 },
    { x: -0.9, z: 1.67, g: -0.01 },
    { x: 0.9, z: 1.67, g: 0.03 },
  ];
  const pitch = -0.065; // heavy braking nose dive
  const roll = 0.055; // hard right corner body roll
  const bounce = -0.025;
  for (const c of corners) {
    const shock = computeWheelGroundShock({
      terrainDeltaY: c.g,
      chassisBounceY: bounce,
      idleVibration: 0.001,
      chassisPitch: pitch,
      chassisRoll: roll,
      wheelX: c.x,
      wheelZ: c.z,
    });
    const finalWheelBottomY =
      bounce + 0.001 - c.z * Math.sin(pitch) + c.x * Math.sin(roll) + shock;
    assert.ok(
      Math.abs(finalWheelBottomY - c.g) < 1e-6,
      `Tire lifted/sank by ${finalWheelBottomY - c.g}m`,
    );
  }
});

test('Coast-down with engine OFF slows down faster on grass and gravel than smooth asphalt road', () => {
  const simulateCoast = (surface: 'road' | 'grass' | 'gravel') => {
    let state = { x: 0, z: 0, velX: 0, velZ: -20, yaw: 0, yawRate: 0 };
    for (let i = 0; i < 240; i++) {
      state = stepBicycleSubstep({
        ...state,
        subDt: 1 / 240,
        wheelbase: 2.75,
        massKg: 1700,
        steerAngleRad: 0,
        rawSteerInput: 0,
        throttleInput: 0,
        driveAccel: 0,
        brakeDecel: 0,
        coastingFree: true,
        engineRunning: false,
        activeGear: 'N',
        fwdSlope: 0,
        handbrakeInput: false,
        isAllWheel: false,
        isFwdOnly: false,
        sportMode: false,
        driftAssist: false,
        surface,
      });
    }
    return Math.hypot(state.velX, state.velZ);
  };

  const roadSpd = simulateCoast('road');
  const gravelSpd = simulateCoast('gravel');
  const grassSpd = simulateCoast('grass');
  assert.ok(gravelSpd < roadSpd - 0.35, `Expected gravel (${gravelSpd}) slower than road (${roadSpd})`);
  assert.ok(grassSpd < gravelSpd - 0.1, `Expected grass (${grassSpd}) slower than gravel (${gravelSpd})`);
});

test('AWD with Drift Mode enabled breaks rear traction cleanly to sustain drift slip', () => {
  let state = { x: 0, z: 0, velX: 0, velZ: -24, yaw: 0, yawRate: 0 };
  let peakSlip = 0;
  for (let i = 0; i < 180; i++) {
    const res = stepBicycleSubstep({
      ...state,
      subDt: 1 / 240,
      wheelbase: 2.75,
      massKg: 1700,
      steerAngleRad: 0.32,
      rawSteerInput: 0.72,
      throttleInput: 0.92,
      driveAccel: 6.5,
      brakeDecel: 0,
      coastingFree: false,
      engineRunning: true,
      activeGear: 'D',
      fwdSlope: 0,
      handbrakeInput: false,
      isAllWheel: true,
      isFwdOnly: false,
      sportMode: true,
      driftAssist: true,
      driftMode: true,
      surface: 'road',
    });
    state = res;
    peakSlip = Math.max(peakSlip, res.slipObserved);
  }
  assert.ok(peakSlip > 0.25, `Expected AWD drift mode to sustain real tire slip > 0.25, got ${peakSlip}`);
});

test('Drift Mode kicks rear tail into a controlled wide slide under throttle and catches with counter-steer', () => {
  let state = { x: 0, z: 0, velX: 0, velZ: -18, yaw: 0, yawRate: 0 };
  let peakLat = 0;
  for (let i = 0; i < 160; i++) {
    state = stepBicycleSubstep({
      ...state,
      subDt: 1 / 240,
      wheelbase: 2.75,
      massKg: 1700,
      steerAngleRad: i < 90 ? 0.35 : -0.25,
      rawSteerInput: i < 90 ? 0.78 : -0.55,
      throttleInput: 0.95,
      driveAccel: 7.2,
      brakeDecel: 0,
      coastingFree: false,
      engineRunning: true,
      activeGear: 'M',
      fwdSlope: 0,
      handbrakeInput: false,
      isAllWheel: false,
      isFwdOnly: false,
      sportMode: true,
      driftAssist: true,
      driftMode: true,
      rearWheelSpinFrac: 0.85,
      surface: 'road',
    });
    const rightX = Math.cos(state.yaw);
    const rightZ = -Math.sin(state.yaw);
    const vLat = Math.abs(state.velX * rightX + state.velZ * rightZ);
    peakLat = Math.max(peakLat, vLat);
  }
  assert.ok(peakLat > 2.2, `Expected Drift Mode rear weight fling lateral slip > 2.2 m/s, got ${peakLat}`);
  assert.ok(Number.isFinite(state.yawRate) && Math.abs(state.yawRate) < 3.4);
});

test('Full throttle in a straight line (steer = 0) with Drift Mode ON accelerates straight without drifting sideways', () => {
  let state = { x: 0, z: 0, velX: 0, velZ: -4, yaw: 0, yawRate: 0 };
  let maxLat = 0;
  for (let i = 0; i < 240; i++) {
    state = stepBicycleSubstep({
      ...state,
      subDt: 1 / 240,
      wheelbase: 2.75,
      massKg: 1700,
      steerAngleRad: 0,
      rawSteerInput: 0,
      throttleInput: 1.0,
      driveAccel: 7.5,
      brakeDecel: 0,
      coastingFree: false,
      engineRunning: true,
      activeGear: 'D',
      fwdSlope: 0,
      handbrakeInput: false,
      isAllWheel: false,
      isFwdOnly: false,
      sportMode: true,
      driftAssist: true,
      driftMode: true,
      rearWheelSpinFrac: 0,
      surface: 'road',
    });
    const rightX = Math.cos(state.yaw);
    const rightZ = -Math.sin(state.yaw);
    const vLat = Math.abs(state.velX * rightX + state.velZ * rightZ);
    maxLat = Math.max(maxLat, vLat);
  }
  assert.ok(maxLat < 0.05, `Straight-line throttle should NOT drift sideways, got maxLat=${maxLat}`);
  assert.ok(Math.abs(state.yaw) < 0.01, `Straight-line throttle should keep yaw ~0, got ${state.yaw}`);
  assert.ok(-state.velZ > 10.5, `Car should accelerate cleanly forward, got -velZ=${-state.velZ}`);
});


