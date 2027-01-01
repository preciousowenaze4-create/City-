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

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function mixNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export interface BicycleSubstepInput {
  x: number;
  z: number;
  velX: number;
  velZ: number;
  yaw: number;
  yawRate: number;
  subDt: number;
  wheelbase: number;
  massKg: number;
  steerAngleRad: number;
  rawSteerInput: number;
  throttleInput: number;
  driveAccel: number;
  brakeDecel: number;
  coastingFree: boolean;
  engineRunning: boolean;
  activeGear: GearMode;
  fwdSlope: number;
  handbrakeInput: boolean;
  isAllWheel: boolean;
  isFwdOnly: boolean;
  sportMode: boolean;
  driftAssist: boolean;
  abs?: boolean;
  tcs?: boolean;
  esp?: boolean;
  stabilization?: boolean;
  driftMode?: boolean;
  rearWheelSpinFrac?: number;
  cgHeightM?: number;
  frontWeightFrac?: number;
  frontCamberDeg?: number;
  rearCamberDeg?: number;
  frontOffsetM?: number;
  rearOffsetM?: number;
  suspStiffnessAvg?: number;
  tyreGripMul?: number;
  isOffroadTyre?: boolean;
  surface?: 'road' | 'sidewalk' | 'grass' | 'gravel' | 'water';
  dragCoeff?: number;
  frontalAreaM2?: number;
}

export interface BicycleSubstepResult {
  x: number;
  z: number;
  velX: number;
  velZ: number;
  yaw: number;
  yawRate: number;
  lonAccel: number;
  latAccel: number;
  slipObserved: number;
}

/**
 * Deterministic 240Hz-substep 4-wheel bicycle + Pacejka tire friction-circle +
 * dynamic longitudinal weight transfer + world-space momentum integration.
 *
 * Coordinate frame (Three.js vehicle):
 *   fwd   = (-sin yaw, -cos yaw)
 *   right = (+cos yaw, -sin yaw)
 *   +yawRate rotates nose LEFT (-right); -yawRate rotates nose RIGHT (+right).
 */
export function stepBicycleSubstep(input: BicycleSubstepInput): BicycleSubstepResult {
  const {
    subDt,
    wheelbase,
    massKg,
    steerAngleRad,
    rawSteerInput,
    throttleInput,
    driveAccel,
    brakeDecel,
    coastingFree,
    engineRunning,
    activeGear,
    fwdSlope,
    handbrakeInput,
    isAllWheel,
    isFwdOnly,
    sportMode,
    driftAssist,
    abs = true,
    tcs = true,
    esp = true,
    stabilization = true,
    driftMode = false,
    rearWheelSpinFrac = 0,
    cgHeightM,
    frontWeightFrac = 0.52,
    frontCamberDeg = 0,
    rearCamberDeg = 0,
    frontOffsetM = 0,
    rearOffsetM = 0,
    suspStiffnessAvg = 40000,
    tyreGripMul = 1.0,
    isOffroadTyre = false,
    surface = 'road',
    dragCoeff,
    frontalAreaM2,
  } = input;

  const surfaceGrip =
    surface === 'grass'
      ? (isOffroadTyre ? 0.84 : 0.56)
      : surface === 'gravel'
        ? (isOffroadTyre ? 0.94 : 0.72)
        : surface === 'water'
          ? 0.44
          : surface === 'sidewalk'
            ? 0.95
            : 1.0;
  const surfaceRollingDrag =
    surface === 'grass'
      ? (isOffroadTyre ? 0.40 : 0.84)
      : surface === 'gravel'
        ? (isOffroadTyre ? 0.24 : 0.52)
        : surface === 'water'
          ? 1.65
          : surface === 'sidewalk'
            ? 0.05
            : 0;

  const halfWB = wheelbase * 0.5;
  const steerMag = Math.abs(rawSteerInput);

  const sy = Math.sin(input.yaw);
  const cy = Math.cos(input.yaw);
  const fwdX = -sy;
  const fwdZ = -cy;
  const rightX = cy;
  const rightZ = -sy;

  const vFwd = input.velX * fwdX + input.velZ * fwdZ;
  const vLat = input.velX * rightX + input.velZ * rightZ;
  const speedMag = Math.hypot(vFwd, vLat);
  const absFwd = Math.abs(vFwd);

  // Gravity slope component along chassis forward
  const gravSlopeAccel = -9.82 * fwdSlope;

  // TCS: when active and not in Drift Mode, limit excessive wheelspin drive surge in corners
  const isDriftingNow = Math.abs(vLat) > 1.6 && absFwd > 3.2;
  const tcsCut =
    tcs && !driftMode && !handbrakeInput && !isAllWheel && absFwd > 1.5 && (isDriftingNow || steerMag > 0.55)
      ? clamp(1 - Math.abs(vLat) * 0.08, 0.55, 1.0)
      : 1.0;

  // Off-road surface traction factor (AWD claws better through grass/gravel than 2WD)
  const surfaceDriveTraction = isAllWheel
    ? mixNum(0.86, 1.0, surfaceGrip)
    : mixNum(0.68, 1.0, surfaceGrip);

  // Excessive camber reduces straight-line acceleration/braking contact patch
  const avgCamberAbs = (Math.abs(frontCamberDeg) + Math.abs(rearCamberDeg)) * 0.5;
  const camberLonFactor = clamp(1 - Math.max(0, avgCamberAbs - 2.0) * 0.015, 0.84, 1.0);

  // Longitudinal acceleration: engine drive - hydraulic brake - coast/surface rolling drag - aero drag
  let lonAccel = driveAccel * tcsCut * surfaceDriveTraction * camberLonFactor + gravSlopeAccel;
  const absLockupFactor = !abs && brakeDecel > 6.5 && absFwd > 5.0 ? 0.84 : 1.0;
  if (brakeDecel > 0) {
    if (absFwd > 0.08) {
      const stopTaper = absFwd < 1.8 ? clamp(absFwd / 1.8, 0.35, 1.0) : 1.0;
      lonAccel -=
        Math.sign(vFwd) *
        brakeDecel *
        absLockupFactor *
        stopTaper *
        camberLonFactor *
        mixNum(0.76, 1.0, surfaceGrip);
    } else {
      lonAccel -= vFwd * 12.0;
    }
  } else if (coastingFree && speedMag > 0.01) {
    const engineBrake =
      activeGear === 'N' || !engineRunning
        ? 0.16
        : 0.95 + Math.min(2.2, absFwd * 0.042);
    const coastDrag = engineBrake + surfaceRollingDrag;
    lonAccel -= Math.sign(vFwd) * coastDrag;
  } else if (surfaceRollingDrag > 0 && speedMag > 0.08) {
    lonAccel -= Math.sign(vFwd) * surfaceRollingDrag * 0.72;
  }
  const aeroFactor =
    typeof dragCoeff === 'number' && typeof frontalAreaM2 === 'number'
      ? (0.5 * 1.225 * clamp(dragCoeff, 0.22, 0.65) * clamp(frontalAreaM2, 1.5, 3.8)) /
        Math.max(800, massKg)
      : 0.00044;
  lonAccel -= vFwd * absFwd * aeroFactor;

  // Dynamic longitudinal weight transfer between front & rear axles using real CG height & bias
  const cgHeight =
    typeof cgHeightM === 'number' && Number.isFinite(cgHeightM)
      ? clamp(cgHeightM, 0.30, 0.78)
      : massKg > 1950
        ? 0.58
        : 0.46;
  const staticFrontBias = clamp(frontWeightFrac, 0.32, 0.68);
  const weightShift = clamp((lonAccel * cgHeight) / (9.82 * Math.max(2.0, wheelbase)), -0.32, 0.32);
  const frontAxleLoad = clamp(staticFrontBias - weightShift, 0.22, 0.78);
  const rearAxleLoad = clamp(1 - staticFrontBias + weightShift, 0.22, 0.78);

  // Camber cornering profile: negative camber up to -3.5 deg sharpens lateral bite; extreme camber scrubs grip
  const camberLatFactor = (camberDeg: number): number => {
    const neg = Math.max(0, -camberDeg);
    const bite = Math.min(neg, 3.5) * 0.018;
    const excessPenalty = Math.max(0, Math.abs(camberDeg) - 4.0) * 0.032;
    return clamp(1 + bite - excessPenalty, 0.74, 1.08);
  };
  const frontCamberMul = camberLatFactor(frontCamberDeg);
  const rearCamberMul = camberLatFactor(rearCamberDeg);

  // Tire friction circle & drift grip dynamics across FWD / RWD / AWD
  const brakeWashout = !abs && brakeDecel > 6.5 && absFwd > 5.0 ? 0.52 : 1.0;
  const fwdDriveUtilization =
    !isAllWheel && isFwdOnly && !driftMode && throttleInput > 0.22 && (steerMag > 0.16 || absFwd < 14 || rearWheelSpinFrac > 0.15)
      ? clamp(
          Math.max(rearWheelSpinFrac * 0.88, throttleInput * (sportMode ? 0.78 : 0.64)) * (tcs ? 0.76 : 1.0),
          0,
          0.86,
        )
      : isAllWheel && !driftMode && rearWheelSpinFrac > 0.18
        ? clamp(rearWheelSpinFrac * 0.55, 0, 0.65)
        : 0;
  const muF =
    (handbrakeInput ? 1.12 : driftMode ? 1.28 : 1.22) *
    tyreGripMul *
    frontCamberMul *
    brakeWashout *
    surfaceGrip *
    Math.sqrt(Math.max(0.28, 1 - fwdDriveUtilization * fwdDriveUtilization));

  // Drift Mode & RWD place power oversteer on rear tires; AWD splits torque slip across both axles.
  const isCorneringInput = steerMag > 0.12 && absFwd > 1.8;
  const baseMuR = (driftMode ? 0.96 : isAllWheel ? 1.20 : 1.16) * tyreGripMul * rearCamberMul;
  const rearDriveEnabled = driftMode || !isFwdOnly;
  const rwdDriveUtilization =
    rearDriveEnabled &&
    throttleInput > 0.20 &&
    (isCorneringInput || isDriftingNow || rearWheelSpinFrac > 0.15)
      ? clamp(
          Math.max(
            rearWheelSpinFrac * (isAllWheel ? 0.72 : 0.94),
            throttleInput * (driftMode ? 0.90 : isAllWheel ? 0.62 : sportMode ? 0.80 : 0.60),
          ) * (tcs && !driftMode && rearWheelSpinFrac < 0.45 ? 0.74 : 1.0),
          0,
          0.94,
        )
      : 0;
  const driftThermalDrop = isDriftingNow ? (driftMode ? 0.24 : 0.14) : 0;
  const muR = handbrakeInput
    ? 0.28 * surfaceGrip
    : clamp(
        (baseMuR * Math.sqrt(Math.max(0.16, 1 - rwdDriveUtilization * rwdDriveUtilization)) -
          driftThermalDrop) *
          surfaceGrip,
        driftMode ? 0.26 : 0.34,
        1.26,
      );

  let latForceNorm = 0;
  let yawAccel = 0;
  let nextYawRate = input.yawRate;
  let slipObserved = 0;

  if (absFwd < 2.6 && !handbrakeInput && Math.abs(vLat) < 0.9 && !(rearWheelSpinFrac > 0.28 && steerMag > 0.25)) {
    // Low-speed Ackermann steering kinematics (+steer = right = -yawRate)
    const targetYawRate = -(vFwd / Math.max(1.8, wheelbase)) * Math.tan(steerAngleRad);
    nextYawRate = damp(input.yawRate, targetYawRate, 16, subDt);
    latForceNorm = -vLat * 10.5;
    yawAccel = (targetYawRate - input.yawRate) * 10.0;
  } else {
    // High-speed 4-wheel Bicycle + Pacejka Slip + Weight Transfer
    const safeV = Math.max(2.6, absFwd);
    const signFwd = vFwd >= 0 ? 1 : -1;

    // Exact rigid-body axle lateral velocities (+yawRate rotates nose LEFT = -right):
    //   front axle (+halfWB * fwd): vLatF = vLat - yawRate * halfWB
    //   rear axle  (-halfWB * fwd): vLatR = vLat + yawRate * halfWB
    const vLatF = vLat - input.yawRate * halfWB;
    const vLatR = vLat + input.yawRate * halfWB;

    const wheelAngleF = steerAngleRad * signFwd;
    const alphaF = Math.atan2(vLatF, safeV) - wheelAngleF;
    const alphaR = Math.atan2(vLatR, safeV);

    const suspNorm = clamp(suspStiffnessAvg / 40000, 0.72, 1.35);
    const avgOffset = (frontOffsetM + rearOffsetM) * 0.5;
    const trackStabilityMul = clamp(1 + avgOffset * 0.9, 0.90, 1.14);

    const stiffnessF = (driftMode ? 10.6 : 9.8) * (0.86 + suspNorm * 0.14);
    const stiffnessR = (handbrakeInput ? 3.4 : driftMode ? 5.1 : isDriftingNow ? 6.2 : 9.4) * (0.86 + suspNorm * 0.14);
    const maxLatF = 9.82 * (frontAxleLoad * 2.04) * muF;
    const maxLatR = 9.82 * (rearAxleLoad * 1.96) * muR;

    const FyF = -maxLatF * Math.tanh(alphaF * stiffnessF * 0.28);
    const FyR = -maxLatR * Math.tanh(alphaR * stiffnessR * 0.28);

    // Real lateral slip tire scrub drag
    const slipDrag = Math.abs(vLat) * (driftMode ? 0.095 : 0.14);
    if (absFwd > 1.5) {
      lonAccel -= Math.sign(vFwd) * slipDrag;
    }

    latForceNorm = FyF + FyR;

    // Yaw torque around +Y (+right force on front axle pushes nose RIGHT => -yawRate)
    const yawInertiaFactor = clamp(massKg / 1650, 0.85, 1.35) * 1.12 * trackStabilityMul;
    const selfAlignTorque = (-(FyF * halfWB) + FyR * halfWB) / yawInertiaFactor;

    const stabMul = (esp && !driftMode ? 1.14 : 1.0) * (stabilization ? 1.08 : 0.92) * trackStabilityMul;
    const yawDampingCoef = (handbrakeInput ? 1.40 : driftMode ? 1.35 : isDriftingNow ? 1.72 : 3.45) * stabMul;
    const yawDamping = -input.yawRate * yawDampingCoef;

    let driftAssistTorque = 0;
    const bodySlipAngle = Math.atan2(vLat, safeV);

    // Driven-axle power oversteer / donut whip initiation when steering hard under heavy throttle
    const isCounterSteering =
      isDriftingNow && rawSteerInput !== 0 && Math.sign(rawSteerInput) === Math.sign(vLat);
    if (
      rearDriveEnabled &&
      (driftMode || !tcs || rearWheelSpinFrac > 0.28) &&
      !handbrakeInput &&
      steerMag > 0.14 &&
      throttleInput > 0.26 &&
      !isCounterSteering
    ) {
      const slipTaper = 1 - clamp(Math.abs(bodySlipAngle) / 0.78, 0, 0.85);
      const powerFactor = driftMode ? 2.95 : 2.15 * clamp(rearWheelSpinFrac + 0.35, 0.4, 1.2);
      driftAssistTorque += -rawSteerInput * throttleInput * powerFactor * slipTaper;
    }

    if (
      esp &&
      stabilization &&
      !driftMode &&
      !handbrakeInput &&
      rearWheelSpinFrac < 0.32 &&
      !(throttleInput > 0.72 && steerMag > 0.45) &&
      Math.abs(bodySlipAngle) > 0.34
    ) {
      // Gentle ESP stabilization only when stability control is on & driver isn't deliberately ripping
      driftAssistTorque += -Math.sign(bodySlipAngle) * (Math.abs(bodySlipAngle) - 0.34) * 3.1;
    } else if (driftMode && driftAssist && isDriftingNow && throttleInput > 0.22) {
      const maxSlipHold = 0.94;
      if (Math.abs(bodySlipAngle) > maxSlipHold) {
        driftAssistTorque += -Math.sign(bodySlipAngle) * (Math.abs(bodySlipAngle) - maxSlipHold) * 4.2;
      }
    }

    yawAccel = selfAlignTorque + yawDamping + driftAssistTorque;
    nextYawRate = clamp(input.yawRate + yawAccel * subDt, -3.8, 3.8);

    const avgAlpha = Math.max(Math.abs(alphaF), Math.abs(alphaR));
    slipObserved = clamp((avgAlpha - 0.08) / 0.36, 0, 1);
  }

  const nextYaw = input.yaw + nextYawRate * subDt;

  // True world-space momentum integration: inertia carries the car along its path
  // while tire forces accelerate it — never rotating velocity on rails with yaw!
  let nextVelX = input.velX + (fwdX * lonAccel + rightX * latForceNorm) * subDt;
  let nextVelZ = input.velZ + (fwdZ * lonAccel + rightZ * latForceNorm) * subDt;

  const sy2 = Math.sin(nextYaw);
  const cy2 = Math.cos(nextYaw);
  const fwdX2 = -sy2;
  const fwdZ2 = -cy2;
  const rightX2 = cy2;
  const rightZ2 = -sy2;

  let nextVFwd = nextVelX * fwdX2 + nextVelZ * fwdZ2;
  let nextVLat = nextVelX * rightX2 + nextVelZ * rightZ2;

  // Clean brake-to-rest zero crossing clamp without rolling backwards
  let clampedBrakeZero = false;
  if (brakeDecel > 0 && Math.sign(nextVFwd) !== Math.sign(vFwd) && absFwd < 1.5) {
    nextVFwd = 0;
    clampedBrakeZero = true;
  }
  if (Math.abs(nextVLat) < 0.03 && steerMag < 0.04) {
    nextVLat *= 0.82;
    clampedBrakeZero = true;
  }
  if (clampedBrakeZero) {
    nextVelX = fwdX2 * nextVFwd + rightX2 * nextVLat;
    nextVelZ = fwdZ2 * nextVFwd + rightZ2 * nextVLat;
  }

  return {
    x: input.x + nextVelX * subDt,
    z: input.z + nextVelZ * subDt,
    velX: nextVelX,
    velZ: nextVelZ,
    yaw: nextYaw,
    yawRate: nextYawRate,
    lonAccel,
    latAccel: latForceNorm,
    slipObserved,
  };
}

/**
 * Exact vertical suspension travel compensation at wheel (wheelX, wheelZ) so
 * the tire bottom stays planted on terrainDelta regardless of chassis pitch, roll, or bounce.
 */
export function computeWheelGroundShock(params: {
  terrainDeltaY: number;
  chassisBounceY: number;
  idleVibration: number;
  chassisPitch: number;
  chassisRoll: number;
  wheelX: number;
  wheelZ: number;
  maxTravel?: number;
}): number {
  const {
    terrainDeltaY,
    chassisBounceY,
    idleVibration,
    chassisPitch,
    chassisRoll,
    wheelX,
    wheelZ,
    maxTravel = 0.26,
  } = params;
  const cornerChassisY =
    chassisBounceY +
    idleVibration -
    wheelZ * Math.sin(chassisPitch) +
    wheelX * Math.sin(chassisRoll);
  return clamp(terrainDeltaY - cornerChassisY, -maxTravel, maxTravel);
}
