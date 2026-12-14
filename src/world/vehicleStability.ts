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
 * real progressive braking deceleration from speed, handbrake slides,
 * uphill/downhill rolling in N/off, and instant launch on throttle.
 */
export function shouldHoldVehicleStandstill(input: StandstillCheckInput): boolean {
  const {
    engineState,
    gear,
    throttle,
    brake,
    handbrake,
    horizSpeedMs,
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

  // While the vehicle is still moving at speed, NEVER snap-freeze it in one frame!
  // Let progressive footbrake deceleration or handbrake drift physics slow it smoothly to rest.
  if (horizSpeedMs > 0.35) {
    if (gear === 'P' && horizSpeedMs <= 1.2) {
      return slopeTan < 0.45;
    }
    return false;
  }

  // At rest / near-stop: Park pawl or handbrake locked holds rock-solid
  if (gear === 'P' || handbrake) {
    return slopeTan < 0.45;
  }

  // Footbrake holds firmly once vehicle has come to rest on any drivable grade
  if (brake) {
    return slopeTan < 0.35;
  }

  // If engine is OFF, cranking, or in N/D/M/R with zero pedal at near-zero speed:
  // Hold dead-still on flat/gentle roads to eliminate micro-jitter while still rolling on real hills
  return slopeTan < 0.065;
}
