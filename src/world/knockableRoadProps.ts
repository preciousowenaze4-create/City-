import * as THREE from 'three';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export interface CarObbInput {
  x: number;
  z: number;
  yaw: number;
  halfWidth: number;
  halfLength: number;
  centerFwdOffset?: number;
}

/**
 * Builds an accurate oriented bounding box for human-vs-car collision from measured
 * chassis bounds in vehicle-local space (forward = -Z, right = +X).
 */
export function computeCarObbFromBounds(
  x: number,
  z: number,
  yaw: number,
  bounds: { min: { x: number; z: number }; max: { x: number; z: number } } | null | undefined,
  fallbackWheelbase = 2.79,
  fallbackTrackWidth = 1.52,
): CarObbInput {
  if (
    bounds &&
    Number.isFinite(bounds.min.x) &&
    Number.isFinite(bounds.max.x) &&
    Number.isFinite(bounds.min.z) &&
    Number.isFinite(bounds.max.z)
  ) {
    const rawHalfW = (bounds.max.x - bounds.min.x) * 0.5;
    const rawHalfL = (bounds.max.z - bounds.min.z) * 0.5;
    const centerZ = (bounds.min.z + bounds.max.z) * 0.5;
    return {
      x,
      z,
      yaw,
      halfWidth: clamp(rawHalfW + 0.04, 0.88, 1.32),
      halfLength: clamp(rawHalfL + 0.08, 2.05, 3.05),
      // Forward axis is -Z, so local +Z center shifts backward (-fwd)
      centerFwdOffset: -centerZ,
    };
  }
  return {
    x,
    z,
    yaw,
    halfWidth: clamp((fallbackTrackWidth || 1.52) * 0.64, 0.96, 1.2),
    halfLength: clamp((fallbackWheelbase || 2.79) * 0.88, 2.28, 2.85),
    centerFwdOffset: 0,
  };
}

/**
 * Resolves a circle (e.g. on-foot pedestrian) cleanly outside a car's oriented bounding box
 * so the character can never walk/clip inside parked or moving vehicles.
 */
export function resolveCircleVsCarObb(
  px: number,
  pz: number,
  pedRadius: number,
  car: CarObbInput,
): [number, number] {
  const sinY = Math.sin(car.yaw);
  const cosY = Math.cos(car.yaw);
  const fwdX = -sinY;
  const fwdZ = -cosY;
  const rightX = cosY;
  const rightZ = -sinY;

  const centerOff = car.centerFwdOffset ?? 0;
  const cx = car.x + fwdX * centerOff;
  const cz = car.z + fwdZ * centerOff;

  const dx = px - cx;
  const dz = pz - cz;
  const uRight = dx * rightX + dz * rightZ;
  const uFwd = dx * fwdX + dz * fwdZ;

  const hw = Math.max(0.55, car.halfWidth);
  const hl = Math.max(1.2, car.halfLength);
  const r = Math.max(0.18, pedRadius);

  const clampedRight = clamp(uRight, -hw, hw);
  const clampedFwd = clamp(uFwd, -hl, hl);
  const diffR = uRight - clampedRight;
  const diffF = uFwd - clampedFwd;
  const distSq = diffR * diffR + diffF * diffF;

  if (distSq >= r * r) {
    return [px, pz];
  }

  let outRight = uRight;
  let outFwd = uFwd;

  if (distSq > 1e-8) {
    const d = Math.sqrt(distSq);
    const nx = diffR / d;
    const ny = diffF / d;
    outRight = clampedRight + nx * r;
    outFwd = clampedFwd + ny * r;
  } else {
    // Pedestrian center slipped inside rectangle: push out along nearest edge
    const penRight = hw - Math.abs(uRight);
    const penFwd = hl - Math.abs(uFwd);
    if (penRight <= penFwd) {
      const signR = uRight >= 0 ? 1 : -1;
      outRight = signR * (hw + r);
    } else {
      const signF = uFwd >= 0 ? 1 : -1;
      outFwd = signF * (hl + r);
    }
  }

  return [cx + rightX * outRight + fwdX * outFwd, cz + rightZ * outRight + fwdZ * outFwd];
}

export interface CarVsCarHit {
  pushX: number;
  pushZ: number;
  hitX: number;
  hitZ: number;
  nx: number;
  nz: number;
  depth: number;
}

/**
 * Resolves moving local car `carA` against remote car `carB`'s oriented bounding box
 * using 3 hull circles along `carA`'s spine (front bumper, center, rear bumper) and
 * symmetric reverse check so angled side-swipes, nose-to-tail, and head-on hits all
 * separate cleanly with an accurate contact point and surface normal.
 */
export function resolveCarVsCarCollision(
  carA: CarObbInput,
  carB: CarObbInput,
): CarVsCarHit | null {
  const sinA = Math.sin(carA.yaw);
  const cosA = Math.cos(carA.yaw);
  const fwdAX = -sinA;
  const fwdAZ = -cosA;
  const hwA = Math.max(0.6, carA.halfWidth);
  const hlA = Math.max(1.4, carA.halfLength);
  const hwB = Math.max(0.6, carB.halfWidth);
  const hlB = Math.max(1.4, carB.halfLength);

  // Quick broadphase reject before checking hull circles
  const maxSpan = hlA + hlB + hwA + hwB;
  const dxAB = carA.x - carB.x;
  const dzAB = carA.z - carB.z;
  if (dxAB * dxAB + dzAB * dzAB > maxSpan * maxSpan) {
    return null;
  }

  const circleRadiusA = clamp(hwA * 0.96, 0.72, 1.15);
  const spineSpanA = Math.max(0.35, hlA - circleRadiusA * 0.85);
  const offsetsA = [-spineSpanA, 0, spineSpanA];

  let bestDepth = 0;
  let bestPushX = 0;
  let bestPushZ = 0;
  let bestHitX = 0;
  let bestHitZ = 0;

  for (let i = 0; i < offsetsA.length; i++) {
    const off = offsetsA[i] + (carA.centerFwdOffset ?? 0);
    const px = carA.x + fwdAX * off;
    const pz = carA.z + fwdAZ * off;
    const [rx, rz] = resolveCircleVsCarObb(px, pz, circleRadiusA, carB);
    const pushX = rx - px;
    const pushZ = rz - pz;
    const depth = Math.hypot(pushX, pushZ);
    if (depth > bestDepth) {
      bestDepth = depth;
      bestPushX = pushX;
      bestPushZ = pushZ;
      const nx = pushX / depth;
      const nz = pushZ / depth;
      bestHitX = px - nx * circleRadiusA;
      bestHitZ = pz - nz * circleRadiusA;
    }
  }

  // Symmetric check: carB hull circles against carA OBB catches thin T-bone nose pokes
  const sinB = Math.sin(carB.yaw);
  const cosB = Math.cos(carB.yaw);
  const fwdBX = -sinB;
  const fwdBZ = -cosB;
  const circleRadiusB = clamp(hwB * 0.96, 0.72, 1.15);
  const spineSpanB = Math.max(0.35, hlB - circleRadiusB * 0.85);
  const offsetsB = [-spineSpanB, 0, spineSpanB];

  for (let i = 0; i < offsetsB.length; i++) {
    const off = offsetsB[i] + (carB.centerFwdOffset ?? 0);
    const px = carB.x + fwdBX * off;
    const pz = carB.z + fwdBZ * off;
    const [rx, rz] = resolveCircleVsCarObb(px, pz, circleRadiusB, carA);
    // Vector pushes carB out of carA -> invert to push carA out of carB
    const pushX = -(rx - px);
    const pushZ = -(rz - pz);
    const depth = Math.hypot(pushX, pushZ);
    if (depth > bestDepth) {
      bestDepth = depth;
      bestPushX = pushX;
      bestPushZ = pushZ;
      const nx = pushX / depth;
      const nz = pushZ / depth;
      bestHitX = px + nx * circleRadiusB;
      bestHitZ = pz + nz * circleRadiusB;
    }
  }

  if (bestDepth <= 0.002) {
    return null;
  }

  return {
    pushX: bestPushX,
    pushZ: bestPushZ,
    hitX: bestHitX,
    hitZ: bestHitZ,
    nx: bestPushX / bestDepth,
    nz: bestPushZ / bestDepth,
    depth: bestDepth,
  };
}


export interface DoorHandlePointInput {
  side: 'left' | 'right';
  halfWidth: number;
  hipZLocal: number;
  openFrac: number;
  handleHeightY?: number;
}

/**
 * Computes exact vehicle-local exterior door handle position as the door hinges open
 * around its front A-pillar edge (-Z forward, +Z rear, -X left, +X right).
 */
export function computeDoorHandleLocalPoint(input: DoorHandlePointInput): {
  x: number;
  y: number;
  z: number;
} {
  const sideSign = input.side === 'left' ? -1 : 1;
  const theta = clamp(input.openFrac, 0, 1) * 0.96;
  const hingeX = sideSign * clamp(input.halfWidth * 0.95, 0.78, 1.08);
  const hingeZ = input.hipZLocal - 0.56;
  const handleDistFromHinge = 0.86;
  // As door opens outward from front hinge, rear handle arcs sideways (-/+ X) and slightly forward (-Z)
  const localOutX = sideSign * Math.sin(theta) * handleDistFromHinge;
  const localBackZ = Math.cos(theta) * handleDistFromHinge;
  return {
    x: hingeX + localOutX,
    y: input.handleHeightY ?? 0.94,
    z: hingeZ + localBackZ,
  };
}

export type RoadPropKind = 'cone' | 'barrier' | 'bollard' | 'pole';

export interface RoadPropPlacement {
  x: number;
  z: number;
  yaw: number;
  kind: RoadPropKind;
}

export interface KnockedRoadPropHit {
  kind: RoadPropKind;
  hitX: number;
  hitY: number;
  hitZ: number;
  dragRatio: number;
  isMetallic: boolean;
}

export interface KnockableRoadPropsHandle {
  root: THREE.Group;
  propCount: number;
  tryKnockAt: (
    x: number,
    z: number,
    r: number,
    velX: number,
    velZ: number,
    carY?: number,
  ) => KnockedRoadPropHit | null;
  update: (
    dt: number,
    focusX: number,
    focusZ: number,
    groundAt: (x: number, z: number, hintY?: number) => number,
    onBounce?: (kind: RoadPropKind, impactSpeed: number, x: number, y: number, z: number) => void,
  ) => void;
  dispose: () => void;
}

interface ActivePropSlot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  kind: RoadPropKind;
  knocked: boolean;
  respawnTimer: number;
  homeX: number;
  homeY: number;
  homeZ: number;
  homeYaw: number;
  vx: number;
  vy: number;
  vz: number;
  spinAxisX: number;
  spinAxisZ: number;
  tiltAngle: number;
  tiltVel: number;
  bounces: number;
  settled: boolean;
  mesh: THREE.Group | null;
}

/**
 * Generates balanced highway & city roadside placements (rubber cones, plastic barriers,
 * delineator bollards, and steel road-sign/lamp poles) along arbitrary road polylines.
 */
export function generatePropsAlongRoadPolylines(
  polylines: ReadonlyArray<{
    points: ReadonlyArray<readonly [number, number]>;
    halfWidth: number;
    isHighway?: boolean;
  }>,
  seed = 1337,
): RoadPropPlacement[] {
  const out: RoadPropPlacement[] = [];
  let s = seed >>> 0;
  const rand = (): number => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let rIdx = 0; rIdx < polylines.length; rIdx++) {
    const road = polylines[rIdx];
    const pts = road.points;
    if (pts.length < 2) continue;
    const hw = Math.max(4.5, road.halfWidth);
    const isHwy = Boolean(road.isHighway || hw >= 8.5);
    const stepM = isHwy ? 28 : 34;

    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 12) continue;
      const dirX = dx / segLen;
      const dirZ = dz / segLen;
      const rightX = -dirZ;
      const rightZ = dirX;
      const yaw = Math.atan2(-dirX, -dirZ);

      const count = Math.floor(segLen / stepM);
      for (let k = 1; k <= count; k++) {
        const d = k * stepM - 6;
        if (d <= 4 || d >= segLen - 4) continue;
        const cx = ax + dirX * d;
        const cz = az + dirZ * d;
        const roll = rand();

        if (isHwy && roll < 0.28) {
          // Workzone cluster on shoulder: 2 orange rubber cones + plastic barrier
          const side = k % 2 === 0 ? 1 : -1;
          const off = hw - 0.85;
          out.push({
            x: cx + rightX * off * side,
            z: cz + rightZ * off * side,
            yaw,
            kind: 'barrier',
          });
          out.push({
            x: cx + dirX * 2.8 + rightX * (off - 0.4) * side,
            z: cz + dirZ * 2.8 + rightZ * (off - 0.4) * side,
            yaw,
            kind: 'cone',
          });
          out.push({
            x: cx - dirX * 2.8 + rightX * (off - 0.4) * side,
            z: cz - dirZ * 2.8 + rightZ * (off - 0.4) * side,
            yaw,
            kind: 'cone',
          });
        } else if (roll < 0.62) {
          // Shoulder delineator bollards & cones
          const side = k % 2 === 0 ? 1 : -1;
          const off = hw + 0.35;
          out.push({
            x: cx + rightX * off * side,
            z: cz + rightZ * off * side,
            yaw,
            kind: k % 3 === 0 ? 'cone' : 'bollard',
          });
        } else if (roll < 0.86) {
          // Steel highway/street sign pole just outside curb
          const side = k % 2 === 0 ? -1 : 1;
          const off = hw + 1.05;
          out.push({
            x: cx + rightX * off * side,
            z: cz + rightZ * off * side,
            yaw,
            kind: 'pole',
          });
        }
      }
    }
  }
  return out;
}

/**
 * Lightweight spatial-hashed + pooled dynamic road props (rubber cones, plastic barriers,
 * delineator bollards, and galvanized steel sign poles) that fly, tumble, bounce, and spark
 * across ALL cities & highways while maintaining <= 36 live mesh groups near camera for mobile speed.
 */
export function createKnockableRoadProps(
  placements: readonly RoadPropPlacement[],
  groundAtInit: (x: number, z: number) => number,
  options?: { castShadow?: boolean; maxVisible?: number },
): KnockableRoadPropsHandle {
  const root = new THREE.Group();
  root.name = 'KnockableHighwayAndCityProps';
  const castShadow = Boolean(options?.castShadow);
  const maxVisible = options?.maxVisible ?? 36;

  // Shared multi-part procedural geometries + materials (composite silhouettes, zero per-hit allocations!)
  const coneBaseGeo = new THREE.BoxGeometry(0.46, 0.055, 0.46);
  coneBaseGeo.translate(0, 0.0275, 0);
  const coneBodyGeo = new THREE.CylinderGeometry(0.055, 0.175, 0.68, 10);
  coneBodyGeo.translate(0, 0.39, 0);
  const coneCollarGeo = new THREE.CylinderGeometry(0.095, 0.125, 0.17, 10);
  coneCollarGeo.translate(0, 0.44, 0);

  const barrierBodyGeo = new THREE.BoxGeometry(1.75, 0.78, 0.44);
  barrierBodyGeo.translate(0, 0.39, 0);
  const barrierBaseGeo = new THREE.BoxGeometry(1.86, 0.14, 0.56);
  barrierBaseGeo.translate(0, 0.07, 0);
  const barrierStripeGeo = new THREE.BoxGeometry(0.62, 0.22, 0.46);
  barrierStripeGeo.translate(0, 0.52, 0);

  const bollardBaseGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.07, 8);
  bollardBaseGeo.translate(0, 0.035, 0);
  const bollardPostGeo = new THREE.CylinderGeometry(0.058, 0.068, 0.92, 8);
  bollardPostGeo.translate(0, 0.49, 0);
  const bollardBandGeo = new THREE.CylinderGeometry(0.065, 0.066, 0.16, 8);
  bollardBandGeo.translate(0, 0.76, 0);

  const polePostGeo = new THREE.CylinderGeometry(0.052, 0.068, 3.25, 8);
  polePostGeo.translate(0, 1.625, 0);
  const poleSignGeo = new THREE.BoxGeometry(0.68, 0.68, 0.045);
  poleSignGeo.translate(0, 2.86, 0);

  const matOrangeRubber = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.68,
    metalness: 0.05,
  });
  const matDarkRubber = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.88,
    metalness: 0.04,
  });
  const matReflectiveWhite = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.28,
    metalness: 0.12,
    emissive: 0x334155,
    emissiveIntensity: 0.22,
  });
  const matBarrierRed = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.48,
    metalness: 0.06,
  });
  const matSteel = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.34,
    metalness: 0.76,
  });
  const matSignYellow = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.42,
    metalness: 0.18,
  });

  const buildPropMesh = (kind: RoadPropKind): THREE.Group => {
    const g = new THREE.Group();
    if (kind === 'cone') {
      const base = new THREE.Mesh(coneBaseGeo, matDarkRubber);
      const body = new THREE.Mesh(coneBodyGeo, matOrangeRubber);
      const collar = new THREE.Mesh(coneCollarGeo, matReflectiveWhite);
      base.castShadow = castShadow;
      body.castShadow = castShadow;
      g.add(base, body, collar);
    } else if (kind === 'barrier') {
      const base = new THREE.Mesh(barrierBaseGeo, matDarkRubber);
      const body = new THREE.Mesh(barrierBodyGeo, matBarrierRed);
      const stripe = new THREE.Mesh(barrierStripeGeo, matReflectiveWhite);
      base.castShadow = castShadow;
      body.castShadow = castShadow;
      g.add(base, body, stripe);
    } else if (kind === 'bollard') {
      const base = new THREE.Mesh(bollardBaseGeo, matDarkRubber);
      const post = new THREE.Mesh(bollardPostGeo, matOrangeRubber);
      const band = new THREE.Mesh(bollardBandGeo, matReflectiveWhite);
      post.castShadow = castShadow;
      g.add(base, post, band);
    } else {
      const post = new THREE.Mesh(polePostGeo, matSteel);
      const sign = new THREE.Mesh(poleSignGeo, matSignYellow);
      post.castShadow = castShadow;
      sign.castShadow = castShadow;
      g.add(post, sign);
    }
    return g;
  };

  // Deduplicate close placements (>= 2.2m apart)
  const slots: ActivePropSlot[] = [];
  const cellSize = 32;
  const grid = new Map<string, number[]>();
  const keyOf = (x: number, z: number) => `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;

  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
    const gx = Math.floor(p.x / cellSize);
    const gz = Math.floor(p.z / cellSize);
    let tooClose = false;
    for (let ox = -1; ox <= 1 && !tooClose; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const bucket = grid.get(`${gx + ox},${gz + oz}`);
        if (!bucket) continue;
        for (let b = 0; b < bucket.length; b++) {
          const other = slots[bucket[b]];
          if (Math.hypot(other.x - p.x, other.z - p.z) < 2.2) {
            tooClose = true;
            break;
          }
        }
      }
    }
    if (tooClose) continue;
    const gy = groundAtInit(p.x, p.z);
    const idx = slots.length;
    slots.push({
      x: p.x,
      y: gy,
      z: p.z,
      yaw: p.yaw,
      kind: p.kind,
      knocked: false,
      respawnTimer: 0,
      homeX: p.x,
      homeY: gy,
      homeZ: p.z,
      homeYaw: p.yaw,
      vx: 0,
      vy: 0,
      vz: 0,
      spinAxisX: 1,
      spinAxisZ: 0,
      tiltAngle: 0,
      tiltVel: 0,
      bounces: 0,
      settled: false,
      mesh: null,
    });
    const k = keyOf(p.x, p.z);
    const arr = grid.get(k);
    if (arr) arr.push(idx);
    else grid.set(k, [idx]);
  }

  const meshPool: Record<RoadPropKind, THREE.Group[]> = {
    cone: [],
    barrier: [],
    bollard: [],
    pole: [],
  };
  const acquireMesh = (kind: RoadPropKind): THREE.Group => {
    const arr = meshPool[kind];
    const m = arr.pop() ?? buildPropMesh(kind);
    m.visible = true;
    root.add(m);
    return m;
  };
  const releaseMesh = (slot: ActivePropSlot) => {
    if (!slot.mesh) return;
    slot.mesh.visible = false;
    root.remove(slot.mesh);
    meshPool[slot.kind].push(slot.mesh);
    slot.mesh = null;
  };

  const _qTilt = new THREE.Quaternion();
  const _qBase = new THREE.Quaternion();
  const _axis = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const visibleSlots: ActivePropSlot[] = [];

  const hitRadiusOf = (kind: RoadPropKind): number =>
    kind === 'barrier' ? 0.85 : kind === 'pole' ? 0.34 : 0.32;

  const tryKnockAt = (
    x: number,
    z: number,
    r: number,
    velX: number,
    velZ: number,
    carY?: number,
  ): KnockedRoadPropHit | null => {
    const speed = Math.hypot(velX, velZ);
    if (speed < 1.35 || slots.length === 0) return null;
    const gx = Math.floor(x / cellSize);
    const gz = Math.floor(z / cellSize);
    const dirX = velX / speed;
    const dirZ = velZ / speed;

    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const bucket = grid.get(`${gx + ox},${gz + oz}`);
        if (!bucket) continue;
        for (let b = 0; b < bucket.length; b++) {
          const slot = slots[bucket[b]];
          if (slot.knocked) continue;
          if (typeof carY === 'number' && Math.abs(slot.y - carY) > 2.4) continue;
          const hitR = hitRadiusOf(slot.kind) + r;
          const d = Math.hypot(slot.x - x, slot.z - z);
          if (d > hitR) continue;

          slot.knocked = true;
          slot.respawnTimer = 28;
          slot.settled = false;
          slot.bounces = 0;
          slot.tiltAngle = 0;
          const isLight = slot.kind === 'cone' || slot.kind === 'bollard';
          const isBarrier = slot.kind === 'barrier';
          const pushMul = isLight ? 1.18 : isBarrier ? 0.82 : 0.56;
          slot.vx = dirX * (speed * pushMul + 2.2) + (Math.random() - 0.5) * 2.4;
          slot.vy = (isLight ? 4.4 : isBarrier ? 2.6 : 2.1) + Math.min(4.8, speed * (isLight ? 0.22 : 0.14));
          slot.vz = dirZ * (speed * pushMul + 2.2) + (Math.random() - 0.5) * 2.4;
          slot.spinAxisX = dirZ;
          slot.spinAxisZ = -dirX;
          const axisLen = Math.hypot(slot.spinAxisX, slot.spinAxisZ) || 1;
          slot.spinAxisX /= axisLen;
          slot.spinAxisZ /= axisLen;
          slot.tiltVel = (isLight ? 7.5 : isBarrier ? 4.2 : 3.2) + speed * 0.24;

          if (!slot.mesh) {
            slot.mesh = acquireMesh(slot.kind);
            slot.mesh.position.set(slot.x, slot.y, slot.z);
          }

          return {
            kind: slot.kind,
            hitX: slot.x,
            hitY: slot.y + (slot.kind === 'pole' ? 0.85 : 0.42),
            hitZ: slot.z,
            dragRatio: slot.kind === 'pole' ? 0.08 : slot.kind === 'barrier' ? 0.05 : 0.015,
            isMetallic: slot.kind === 'pole',
          };
        }
      }
    }
    return null;
  };

  let streamAccum = 0;
  const update = (
    dt: number,
    focusX: number,
    focusZ: number,
    groundAt: (x: number, z: number, hintY?: number) => number,
    onBounce?: (kind: RoadPropKind, impactSpeed: number, x: number, y: number, z: number) => void,
  ) => {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    streamAccum += safeDt;

    // Periodically sync visible prop meshes within 135m of camera/car
    if (streamAccum >= 0.12) {
      streamAccum = 0;
      const keepDist = 145;
      for (let i = visibleSlots.length - 1; i >= 0; i--) {
        const sl = visibleSlots[i];
        const d = Math.hypot(sl.x - focusX, sl.z - focusZ);
        if (d > keepDist) {
          releaseMesh(sl);
          visibleSlots.splice(i, 1);
        }
      }

      if (visibleSlots.length < maxVisible && slots.length > 0) {
        const gx = Math.floor(focusX / cellSize);
        const gz = Math.floor(focusZ / cellSize);
        const ring = Math.ceil(keepDist / cellSize);
        for (let ox = -ring; ox <= ring && visibleSlots.length < maxVisible; ox++) {
          for (let oz = -ring; oz <= ring && visibleSlots.length < maxVisible; oz++) {
            const bucket = grid.get(`${gx + ox},${gz + oz}`);
            if (!bucket) continue;
            for (let b = 0; b < bucket.length && visibleSlots.length < maxVisible; b++) {
              const sl = slots[bucket[b]];
              if (sl.mesh) continue;
              if (Math.hypot(sl.x - focusX, sl.z - focusZ) <= keepDist - 12) {
                sl.mesh = acquireMesh(sl.kind);
                sl.mesh.position.set(sl.x, sl.y, sl.z);
                _qBase.setFromAxisAngle(_up, sl.yaw);
                if (sl.tiltAngle > 0.001) {
                  _axis.set(sl.spinAxisX, 0, sl.spinAxisZ);
                  _qTilt.setFromAxisAngle(_axis, sl.tiltAngle);
                  sl.mesh.quaternion.copy(_qTilt).multiply(_qBase);
                } else {
                  sl.mesh.quaternion.copy(_qBase);
                }
                visibleSlots.push(sl);
              }
            }
          }
        }
      }
    }

    // Step knocked physics and timed respawns far from player
    for (let i = 0; i < slots.length; i++) {
      const p = slots[i];
      if (!p.knocked) continue;

      p.respawnTimer -= safeDt;
      if (p.respawnTimer <= 0 && Math.hypot(p.homeX - focusX, p.homeZ - focusZ) > 65) {
        p.knocked = false;
        p.settled = false;
        p.x = p.homeX;
        p.y = p.homeY;
        p.z = p.homeZ;
        p.yaw = p.homeYaw;
        p.tiltAngle = 0;
        p.vx = 0;
        p.vy = 0;
        p.vz = 0;
        if (p.mesh) {
          p.mesh.position.set(p.x, p.y, p.z);
          p.mesh.quaternion.setFromAxisAngle(_up, p.yaw);
        }
        continue;
      }

      if (p.settled) continue;

      p.vy -= 21.0 * safeDt;
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.z += p.vz * safeDt;

      const maxTilt = p.kind === 'pole' ? Math.PI * 0.49 : p.kind === 'cone' ? Math.PI * 1.45 : Math.PI * 0.52;
      if (p.kind === 'cone') {
        p.tiltAngle = (p.tiltAngle + p.tiltVel * safeDt) % (Math.PI * 2);
      } else {
        p.tiltAngle = Math.min(maxTilt, p.tiltAngle + p.tiltVel * safeDt);
      }

      const gy = groundAt(p.x, p.z, p.y) + (p.kind === 'cone' ? 0.14 : p.kind === 'pole' ? 0.08 : 0.18);
      if (p.y <= gy) {
        p.y = gy;
        const impactVy = Math.abs(p.vy);
        if (impactVy > 1.75 && p.bounces < 3) {
          const rest = p.kind === 'cone' ? 0.48 : p.kind === 'barrier' ? 0.32 : 0.36;
          p.vy = impactVy * rest;
          p.vx *= 0.68;
          p.vz *= 0.68;
          p.tiltVel *= 0.65;
          p.bounces += 1;
          onBounce?.(p.kind, impactVy, p.x, p.y, p.z);
        } else {
          p.vy = 0;
          const slideDecay = Math.exp(-5.4 * safeDt);
          p.vx *= slideDecay;
          p.vz *= slideDecay;
          p.tiltVel *= Math.exp(-6.2 * safeDt);
          if (Math.hypot(p.vx, p.vz) < 0.14) {
            p.settled = true;
          }
        }
      }

      if (p.mesh) {
        p.mesh.position.set(p.x, p.y, p.z);
        _qBase.setFromAxisAngle(_up, p.yaw);
        _axis.set(p.spinAxisX, 0, p.spinAxisZ);
        _qTilt.setFromAxisAngle(_axis, p.tiltAngle);
        p.mesh.quaternion.copy(_qTilt).multiply(_qBase);
      }
    }
  };

  const dispose = () => {
    for (let i = 0; i < slots.length; i++) {
      releaseMesh(slots[i]);
    }
    visibleSlots.length = 0;
    coneBaseGeo.dispose();
    coneBodyGeo.dispose();
    coneCollarGeo.dispose();
    barrierBodyGeo.dispose();
    barrierBaseGeo.dispose();
    barrierStripeGeo.dispose();
    bollardBaseGeo.dispose();
    bollardPostGeo.dispose();
    bollardBandGeo.dispose();
    polePostGeo.dispose();
    poleSignGeo.dispose();
    matOrangeRubber.dispose();
    matDarkRubber.dispose();
    matReflectiveWhite.dispose();
    matBarrierRed.dispose();
    matSteel.dispose();
    matSignYellow.dispose();
  };

  return {
    root,
    propCount: slots.length,
    tryKnockAt,
    update,
    dispose,
  };
}
