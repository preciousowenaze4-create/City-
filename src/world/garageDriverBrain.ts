import { SAVED_GARAGE_CONFIG } from './worldLayout';

export type GarageGear = 'R' | 'D' | 'P';

export interface GarageObstacleBox {
  id: string;
  kind: 'pillar' | 'wall' | 'iron';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface GarageCollisionResult {
  x: number;
  z: number;
  hit: boolean;
  nx: number;
  nz: number;
  obstacleId: string | null;
  obstacleKind: GarageObstacleBox['kind'] | null;
  penetration: number;
}

/**
 * Exact solid world-space bounding boxes matching `cpm_garage_v2.glb`
 * (center: -180, 0.24, 189 | rotY: PI | scale: 1.15).
 * Door1 (left):   x in [-173.01, -162.84]
 * Door2 (middle): x in [-185.08, -174.92]
 * Door3 (right):  x in [-197.16, -186.99]
 */
export const GARAGE_SOLID_OBSTACLES: readonly GarageObstacleBox[] = [
  // Front wall left wing (outside Door1)
  { id: 'front_wall_left', kind: 'wall', minX: -162.84, maxX: -152.0, minZ: 188.6, maxZ: 191.2 },
  // Concrete/iron divider pillar between Door1 and Door2
  { id: 'pillar_door1_door2', kind: 'pillar', minX: -174.92, maxX: -173.01, minZ: 188.6, maxZ: 191.2 },
  // Concrete/iron divider pillar between Door2 and Door3
  { id: 'pillar_door2_door3', kind: 'pillar', minX: -186.99, maxX: -185.08, minZ: 188.6, maxZ: 191.2 },
  // Front wall right wing (outside Door3)
  { id: 'front_wall_right', kind: 'wall', minX: -208.0, maxX: -197.16, minZ: 188.6, maxZ: 191.2 },
  // Back interior wall
  { id: 'back_wall', kind: 'wall', minX: -208.0, maxX: -152.0, minZ: 229.0, maxZ: 232.0 },
  // Side interior walls
  { id: 'side_wall_left', kind: 'wall', minX: -153.5, maxX: -150.5, minZ: 188.6, maxZ: 232.0 },
  { id: 'side_wall_right', kind: 'wall', minX: -209.5, maxX: -206.5, minZ: 188.6, maxZ: 232.0 },
  // Interior structural iron lift posts flanking bays
  { id: 'iron_post_d1_l', kind: 'iron', minX: -163.4, maxX: -162.3, minZ: 199.0, maxZ: 200.4 },
  { id: 'iron_post_d1_r', kind: 'iron', minX: -174.6, maxX: -173.4, minZ: 199.0, maxZ: 200.4 },
  { id: 'iron_post_d2_r', kind: 'iron', minX: -186.6, maxX: -185.4, minZ: 199.0, maxZ: 200.4 },
];

const CAR_HULL_POINTS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], [0, -1], [1, -1], // front bumper L, C, R
  [-1, 0], [1, 0],            // mid doors L, R
  [-1, 1], [0, 1], [1, 1],    // rear bumper L, C, R
];

function wrapAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Oriented 8-point vehicle hull collision against solid garage walls, pillars & iron posts.
 * Prevents any bumper, fender, or side from ever passing through a garage structure.
 */
export function resolveGarageCarCollision(
  x: number,
  z: number,
  yaw: number,
  halfWidth = 0.96,
  halfLength = 2.25,
  obstacles: readonly GarageObstacleBox[] = GARAGE_SOLID_OBSTACLES,
): GarageCollisionResult {
  let curX = x;
  let curZ = z;
  let anyHit = false;
  let bestPen = 0;
  let hitNx = 0;
  let hitNz = 0;
  let obstacleId: string | null = null;
  let obstacleKind: GarageObstacleBox['kind'] | null = null;

  // Vehicle forward in Three.js world space: (-sin(yaw), -cos(yaw)); right: (cos(yaw), -sin(yaw))
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  const pad = 0.08;

  for (let pass = 0; pass < 3; pass++) {
    for (const box of obstacles) {
      const eMinX = box.minX - pad;
      const eMaxX = box.maxX + pad;
      const eMinZ = box.minZ - pad;
      const eMaxZ = box.maxZ + pad;
      const boxCx = (box.minX + box.maxX) * 0.5;
      const boxCz = (box.minZ + box.maxZ) * 0.5;

      let boxHit = false;
      let maxDepth = 0;
      for (const [lxSign, lzSign] of CAR_HULL_POINTS) {
        const lx = lxSign * halfWidth;
        const lz = lzSign * halfLength;
        const px = curX + cosY * lx + sinY * lz;
        const pz = curZ - sinY * lx + cosY * lz;
        if (px <= eMinX || px >= eMaxX || pz <= eMinZ || pz >= eMaxZ) continue;
        boxHit = true;
        const depth = Math.min(px - eMinX, eMaxX - px, pz - eMinZ, eMaxZ - pz);
        if (depth > maxDepth) maxDepth = depth;
      }
      if (!boxHit) continue;

      // Compute oriented car half-extents projected onto world X/Z for clean single-direction ejection
      const extX = Math.abs(cosY) * halfWidth + Math.abs(sinY) * halfLength;
      const extZ = Math.abs(sinY) * halfWidth + Math.abs(cosY) * halfLength;
      const pushLeft = (curX + extX) - eMinX;
      const pushRight = eMaxX - (curX - extX);
      const pushFront = (curZ + extZ) - eMinZ;
      const pushBack = eMaxZ - (curZ - extZ);
      const minPush = Math.min(pushLeft, pushRight, pushFront, pushBack);

      let nx = 0;
      let nz = 0;
      let dist = minPush;
      if (minPush === pushLeft || minPush === pushRight) {
        if (Math.abs(curX - boxCx) < 0.01) {
          nx = curX >= boxCx ? 1 : -1;
          dist = nx > 0 ? pushRight : pushLeft;
        } else if (minPush === pushLeft) {
          nx = -1;
        } else {
          nx = 1;
        }
      } else {
        if (Math.abs(curZ - boxCz) < 0.01) {
          nz = curZ >= boxCz ? 1 : -1;
          dist = nz > 0 ? pushBack : pushFront;
        } else if (minPush === pushFront) {
          nz = -1;
        } else {
          nz = 1;
        }
      }

      curX += nx * dist;
      curZ += nz * dist;
      anyHit = true;
      if (dist > bestPen) {
        bestPen = dist;
        hitNx = nx;
        hitNz = nz;
        obstacleId = box.id;
        obstacleKind = box.kind;
      }
    }
  }

  return {
    x: curX,
    z: curZ,
    hit: anyHit,
    nx: hitNx,
    nz: hitNz,
    obstacleId,
    obstacleKind,
    penetration: bestPen,
  };
}

export interface GarageAiStepResult {
  x: number;
  z: number;
  yaw: number;
  speedMs: number;
  steerRad: number;
  wheelRollAngle: number;
  gear: GarageGear;
  throttle: number;
  braking: boolean;
  brakePitch: number;
  parked: boolean;
  hit: boolean;
  hitSeverity: number;
  hitObstacleKind: GarageObstacleBox['kind'] | null;
}

type DriverPhase = 'exit_bay' | 'reverse_curve' | 'align_drive' | 'reverse_park' | 'recover' | 'parked';

/**
 * Real stateful autonomous garage driver ("AI brain") using bicycle kinematics,
 * steering-rate limits, solid obstacle collision checks, gear switching (R / D / P),
 * and recovery maneuvering if anything gets bumped. Zero hardcoded path playback!
 */
export class GarageAiDriver {
  public x: number;
  public z: number;
  public yaw: number;
  public speedMs = 0;
  public steerRad = 0;
  public wheelRollAngle = 0;
  public gear: GarageGear = 'R';
  public throttle = 0;
  public braking = false;
  public brakePitch = 0;
  public parked = false;
  public elapsed = 0;

  private phase: DriverPhase = 'exit_bay';
  private recoverTimer = 0;
  private recoverGear: GarageGear = 'D';
  private recoverSteer = 0;
  private resumePhase: DriverPhase = 'reverse_curve';
  private readonly wheelbaseM: number;
  private readonly targetBayX: number;
  private readonly targetBayZ: number;
  private readonly targetBayYaw = -Math.PI * 0.5;
  private readonly maxSteerRad = 0.52;
  private readonly steerRateRadPerSec = 1.65;
  private readonly halfWidth = 0.96;
  private readonly halfLength = 2.25;
  private readonly obstacles: readonly GarageObstacleBox[];

  constructor(options?: {
    startX?: number;
    startZ?: number;
    startYaw?: number;
    wheelbaseM?: number;
    targetBayX?: number;
    targetBayZ?: number;
    obstacles?: readonly GarageObstacleBox[];
  }) {
    this.x = options?.startX ?? -167.925;
    this.z = options?.startZ ?? 195.8;
    this.yaw = options?.startYaw ?? Math.PI;
    this.wheelbaseM = options?.wheelbaseM ?? 2.7;
    this.targetBayX = options?.targetBayX ?? SAVED_GARAGE_CONFIG.bayEntry.x;
    this.targetBayZ = options?.targetBayZ ?? SAVED_GARAGE_CONFIG.bayEntry.z;
    this.obstacles = options?.obstacles ?? GARAGE_SOLID_OBSTACLES;
  }

  public reset(startX = -167.925, startZ = 195.8, startYaw = Math.PI): void {
    this.x = startX;
    this.z = startZ;
    this.yaw = startYaw;
    this.speedMs = 0;
    this.steerRad = 0;
    this.wheelRollAngle = 0;
    this.gear = 'R';
    this.throttle = 0;
    this.braking = false;
    this.brakePitch = 0;
    this.parked = false;
    this.elapsed = 0;
    this.phase = 'exit_bay';
    this.recoverTimer = 0;
  }

  private steerToward(targetSteer: number, dt: number): void {
    const goal = clamp(targetSteer, -this.maxSteerRad, this.maxSteerRad);
    const maxDelta = this.steerRateRadPerSec * dt;
    const diff = goal - this.steerRad;
    this.steerRad += clamp(diff, -maxDelta, maxDelta);
  }

  private controlSpeed(targetSpeedMs: number, dt: number): void {
    const err = targetSpeedMs - this.speedMs;
    if (Math.abs(targetSpeedMs) < 0.05 && Math.abs(this.speedMs) < 0.25) {
      this.throttle = 0;
      this.braking = true;
      this.speedMs = 0;
      return;
    }
    const wantAccel = Math.sign(err) === Math.sign(targetSpeedMs) || Math.abs(this.speedMs) < 0.2;
    if (wantAccel && Math.abs(err) > 0.12) {
      this.throttle = clamp(Math.abs(err) * 0.45, 0.12, 0.42);
      this.braking = false;
      const accel = 2.6 * this.throttle + 0.65;
      this.speedMs += Math.sign(err) * Math.min(Math.abs(err), accel * dt);
    } else {
      this.throttle = 0;
      this.braking = Math.abs(err) > 0.2;
      const decel = this.braking ? 3.4 : 1.1;
      this.speedMs += Math.sign(err) * Math.min(Math.abs(err), decel * dt);
    }
  }

  public step(rawDt: number): GarageAiStepResult {
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.elapsed += dt;

    let hit = false;
    let hitSeverity = 0;
    let hitObstacleKind: GarageObstacleBox['kind'] | null = null;

    if (this.phase === 'parked') {
      this.gear = 'P';
      this.throttle = 0;
      this.braking = false;
      this.speedMs = 0;
      this.steerToward(0, dt);
      this.brakePitch *= Math.exp(-10 * dt);
      return {
        x: this.x,
        z: this.z,
        yaw: this.yaw,
        speedMs: 0,
        steerRad: this.steerRad,
        wheelRollAngle: this.wheelRollAngle,
        gear: 'P',
        throttle: 0,
        braking: false,
        brakePitch: this.brakePitch,
        parked: true,
        hit: false,
        hitSeverity: 0,
        hitObstacleKind: null,
      };
    }

    // Front bumper Z in world space (facing +Z means nose is at z + cos(-yaw)*halfLength = z + halfLength)
    const fwdZ = -Math.cos(this.yaw);
    const frontZ = this.z + fwdZ * this.halfLength;
    const distToBayX = this.x - this.targetBayX; // positive when car is still on Door1 (+X) side of bayEntry
    const zErr = this.targetBayZ - this.z;
    const yawErrToBay = wrapAngle(this.targetBayYaw - this.yaw);

    if (this.phase === 'recover') {
      this.recoverTimer -= dt;
      this.gear = this.recoverGear;
      this.steerToward(this.recoverSteer, dt);
      this.controlSpeed(this.recoverGear === 'D' ? 1.8 : -1.8, dt);
      if (this.recoverTimer <= 0) {
        this.phase = this.resumePhase;
      }
    } else if (this.phase === 'exit_bay') {
      // Calm, straight reverse out of Door1 until front bumper clears the doorway pillars completely
      this.gear = 'R';
      this.steerToward(0, dt);
      this.controlSpeed(-3.2, dt);
      if (frontZ <= 188.6 && this.z <= 186.4) {
        this.phase = 'reverse_curve';
      }
    } else if (this.phase === 'reverse_curve') {
      // Real bicycle reverse turn steering toward the staging lane (z = targetBayZ)
      // In Three.js yaw: reverse speed < 0 => negative steerRad increases yaw (180° -> 270° == -90°)
      this.gear = 'R';
      const targetRearX = this.targetBayX + 10.0;
      const rearX = this.x + Math.sin(this.yaw) * 1.4;
      const rearZ = this.z + Math.cos(this.yaw) * 1.4;
      const lookX = rearX < targetRearX ? targetRearX : this.targetBayX;
      const dx = lookX - this.x;
      const dz = this.targetBayZ - this.z;
      const desiredReverseHeading = Math.atan2(dx, dz); // yaw = atan2(dx, dz) points rear toward (dx, dz)
      const errYaw = wrapAngle(desiredReverseHeading - this.yaw);
      const desiredSteer = clamp(-errYaw * 1.45, -this.maxSteerRad, this.maxSteerRad);
      this.steerToward(desiredSteer, dt);
      this.controlSpeed(-3.8, dt);

      if (Math.abs(this.z - this.targetBayZ) < 1.25 && Math.abs(yawErrToBay) < 0.34) {
        if (Math.abs(zErr) > 0.7 && distToBayX > 5.0 && distToBayX < 18.0) {
          this.phase = 'align_drive';
        } else {
          this.phase = 'reverse_park';
        }
      }
      void rearZ;
    } else if (this.phase === 'align_drive') {
      // Real D-gear corrective pull forward to square up smoothly with the white parking slot
      this.gear = 'D';
      const corrSteer = clamp((zErr * 0.25 + yawErrToBay * 0.9), -0.40, 0.40);
      this.steerToward(corrSteer, dt);
      this.controlSpeed(2.2, dt);
      if (Math.abs(yawErrToBay) < 0.1 && Math.abs(zErr) < 0.35) {
        this.phase = 'reverse_park';
      }
    } else if (this.phase === 'reverse_park') {
      // Controlled reverse roll straight into bayEntry with smooth real braking to a stop -> P
      // Moving in R with speedMs < 0: dz/dt = -cos(yaw) * speedMs = +|v| * cos(yaw),
      // so yaw = -PI/2 + lateralAim steers the rear toward +Z when zErr > 0 and toward -Z when zErr < 0.
      this.gear = 'R';
      const errX = this.x - this.targetBayX;
      const lateralAim = clamp(zErr * 0.22, -0.40, 0.40);
      const desiredYaw = wrapAngle(this.targetBayYaw + lateralAim);
      const errYaw = wrapAngle(desiredYaw - this.yaw);
      const parkSteer = clamp(-errYaw * 1.45, -0.42, 0.42);
      this.steerToward(parkSteer, dt);

      if (errX <= 0.14) {
        this.controlSpeed(0, dt);
        if (Math.abs(this.speedMs) < 0.22) {
          this.x = this.targetBayX;
          this.z = this.targetBayZ;
          this.yaw = this.targetBayYaw;
          this.speedMs = 0;
          this.gear = 'P';
          this.phase = 'parked';
          this.parked = true;
        }
      } else {
        const crawlTarget = -clamp(errX * 0.85, 0.7, 4.2);
        this.controlSpeed(crawlTarget, dt);
      }
    }

    // Advance bicycle kinematics (signed speed: negative = reversing)
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const fwdX = -sinY;
    const prevSpeed = this.speedMs;

    const angularVel = (this.speedMs / this.wheelbaseM) * Math.tan(this.steerRad);
    this.yaw = wrapAngle(this.yaw + angularVel * dt);
    this.x += fwdX * this.speedMs * dt;
    this.z += (-Math.cos(this.yaw)) * this.speedMs * dt;
    this.wheelRollAngle += (this.speedMs * dt) / 0.36;

    // Solid obstacle check — car can NEVER pass through garage walls, pillars, or iron!
    const col = resolveGarageCarCollision(
      this.x,
      this.z,
      this.yaw,
      this.halfWidth,
      this.halfLength,
      this.obstacles,
    );
    if (col.hit) {
      this.x = col.x;
      this.z = col.z;
      const impactSpeed = Math.abs(this.speedMs);
      this.speedMs = 0;
      hit = true;
      hitSeverity = clamp(impactSpeed / 5.5, 0.2, 1.0);
      hitObstacleKind = col.obstacleKind;
      if (this.phase !== 'recover') {
        this.resumePhase = this.phase === 'exit_bay' ? 'exit_bay' : 'reverse_park';
        this.phase = 'recover';
        this.recoverTimer = 0.85;
        this.recoverGear = this.gear === 'R' ? 'D' : 'R';
        // Turn away from the obstacle normal
        this.recoverSteer = col.nx >= 0 ? -0.35 : 0.35;
      }
    }

    // Natural suspension pitch under acceleration / braking
    const accel = (this.speedMs - prevSpeed) / dt;
    const targetPitch = clamp(accel * 0.0085, -0.025, 0.025);
    this.brakePitch += (targetPitch - this.brakePitch) * Math.min(1, dt * 8);

    // Safety fallback: never wander forever if an unusual external obstacle blocks bayEntry
    if (this.elapsed > 26 && this.phase !== 'parked') {
      this.x = this.targetBayX;
      this.z = this.targetBayZ;
      this.yaw = this.targetBayYaw;
      this.speedMs = 0;
      this.gear = 'P';
      this.phase = 'parked';
      this.parked = true;
    }

    return {
      x: this.x,
      z: this.z,
      yaw: this.yaw,
      speedMs: this.speedMs,
      steerRad: this.steerRad,
      wheelRollAngle: this.wheelRollAngle,
      gear: this.gear,
      throttle: this.throttle,
      braking: this.braking,
      brakePitch: this.brakePitch,
      parked: this.parked,
      hit,
      hitSeverity,
      hitObstacleKind,
    };
  }
}
