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

  if (drivingWithGas) {
    return false;
  }

  // Must already be effectively stationary (or tiny physics drift velocity)
  if (horizSpeedMs > 0.28 || Math.abs(yawRateRadS) > 0.2) {
    return false;
  }

  // Park pawl or active brakes always hold the car at rest on flat/moderate grades
  if (gear === 'P' || handbrake || brake) {
    return slopeTan < 0.35;
  }

  // In Neutral, engine OFF, or CPM zero-creep D/M/R with no pedal:
  // hold dead-still on flat/gentle roads, but roll naturally on real hills!
  return slopeTan < 0.045;
}
