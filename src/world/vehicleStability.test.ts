import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldHoldVehicleStandstill } from './vehicleStability';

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
