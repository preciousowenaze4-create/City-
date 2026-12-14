import type { EngineIgnitionState, GearMode } from './vehicleCapabilities';

export interface StandstillCheckInput {
  engineState: EngineIgnitionState;
  gear: GearMode;
  throttle: number;
  brake: boolean;
  handbrake: boolean;
  horizSpeedMs: number;
  yawRateRadS: number;
  slopeTan: number;
}

/**
 * Determines whether the vehicle should rest completely still on its suspension
 * with horizontal X/Z/Yaw solver micro-jitter locked out, while still allowing
 * real vertical suspension weight compression, uphill/downhill rolling in N/off,
 * and instant launch on throttle.
 */
export function shouldHoldVehicleStandstill(input: StandstillCheckInput): boolean {
  const {
    engineState,
    gear,
    throttle,
    brake,
    handbrake,
    horizSpeedMs,
    yawRateRadS,
    slopeTan,
  } = input;

  const engineRunning = engineState === 'running';
  const drivingWithGas =
    engineRunning &&
    throttle > 0.02 &&
    (gear === 'D' || gear === 'M' || gear === 'R');

  // Any intentional throttle in drive gear instantly unlocks physics
  if (drivingWithGas) {
    return false;
  }

  // Park pawl or handbrake locked: ALWAYS hold vehicle rock-solid at rest (no solver yaw spin)
  if (gear === 'P' || handbrake) {
    return slopeTan < 0.45;
  }

  // Active footbrake holds firmly on any drivable grade
  if (brake) {
    return slopeTan < 0.35;
  }

  // Moving at noticeable speed (e.g. rolling downhill): allow natural momentum
  if (horizSpeedMs > 0.55) {
    return false;
  }

  // If engine is OFF, cranking, or in N/D/M/R with zero pedal at low speed:
  // Hold dead-still on flat/gentle roads to eliminate Cannon-ES tire solver yaw oscillation!
  return slopeTan < 0.065;
}

