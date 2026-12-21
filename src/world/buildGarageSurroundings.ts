import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SAVED_GARAGE_CONFIG } from './worldLayout';

export interface GarageArrivalSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
  yaw: number;
  curvature: number;
}

/**
 * Shared single-source-of-truth S-curve arrival path for the Garage:
 * Approaches straight east along the tree-lined avenue (z = 158.0),
 * visibly turns right onto the paved driveway apron, and smoothly
 * straightens out into the marked showcase parking bay at `bayEntry`.
 */
const ROAD_CENTER_Z = 158.0;
const ROAD_HALF_WIDTH = 5.2;
const ROAD_START_X = -296;
const ROAD_END_X = -104;
const LOT_Y = SAVED_GARAGE_CONFIG.center.y; // 0.24
const BAY_Y = SAVED_GARAGE_CONFIG.bayEntry.y; // 0.256

const ARRIVAL_P0 = { x: -248.0, z: ROAD_CENTER_Z };
const ARRIVAL_P1 = { x: -228.0, z: ROAD_CENTER_Z };
const ARRIVAL_P2 = { x: -220.0, z: SAVED_GARAGE_CONFIG.bayEntry.z };
const ARRIVAL_P3 = { x: -206.5, z: SAVED_GARAGE_CONFIG.bayEntry.z };

// Straight final roll-in segment inside the marked bay (fraction of total parametric curve)
const CURVE_FRAC = 0.78;

function cubicPoint(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const inv = 1 - t;
  return (
    inv * inv * inv * p0 +
    3 * inv * inv * t * p1 +
    3 * inv * t * t * p2 +
    t * t * t * p3
  );
}

function cubicDeriv(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const inv = 1 - t;
  return (
    3 * inv * inv * (p1 - p0) +
    6 * inv * t * (p2 - p1) +
    3 * t * t * (p3 - p2)
  );
}

function cubicSecondDeriv(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const inv = 1 - t;
  return 6 * inv * (p2 - 2 * p1 + p0) + 6 * t * (p3 - 2 * p2 + p1);
}

export function sampleGarageArrivalPath(u: number): GarageArrivalSample {
  const clamped = Math.max(0, Math.min(1, u));
  const bay = SAVED_GARAGE_CONFIG.bayEntry;

  if (clamped <= CURVE_FRAC) {
    const t = clamped / CURVE_FRAC;
    const x = cubicPoint(ARRIVAL_P0.x, ARRIVAL_P1.x, ARRIVAL_P2.x, ARRIVAL_P3.x, t);
    const z = cubicPoint(ARRIVAL_P0.z, ARRIVAL_P1.z, ARRIVAL_P2.z, ARRIVAL_P3.z, t);
    const tx = cubicDeriv(ARRIVAL_P0.x, ARRIVAL_P1.x, ARRIVAL_P2.x, ARRIVAL_P3.x, t);
    const tz = cubicDeriv(ARRIVAL_P0.z, ARRIVAL_P1.z, ARRIVAL_P2.z, ARRIVAL_P3.z, t);
    const ddx = cubicSecondDeriv(ARRIVAL_P0.x, ARRIVAL_P1.x, ARRIVAL_P2.x, ARRIVAL_P3.x, t);
    const ddz = cubicSecondDeriv(ARRIVAL_P0.z, ARRIVAL_P1.z, ARRIVAL_P2.z, ARRIVAL_P3.z, t);
    const speedSq = tx * tx + tz * tz;
    const speed = Math.sqrt(Math.max(speedSq, 1e-6));
    // Signed curvature in XZ plane: positive = turning right (+Z relative to +X travel)
    const cross = tx * ddz - tz * ddx;
    const curvature = cross / Math.max(speed * speedSq, 1e-5);
    const yaw = Math.atan2(-tx, -tz);
    return { x, z, tx, tz, yaw, curvature };
  }

  // Straight glide directly into the marked bay so front wheels & steering wheel unwind cleanly
  const s = (clamped - CURVE_FRAC) / (1 - CURVE_FRAC);
  const x = ARRIVAL_P3.x + (bay.x - ARRIVAL_P3.x) * s;
  const z = bay.z;
  return {
    x,
    z,
    tx: bay.x - ARRIVAL_P3.x,
    tz: 0,
    yaw: -Math.PI * 0.5,
    curvature: 0,
  };
}

function makeAsphaltRoadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#2d3138';
    ctx.fillRect(0, 0, size, size);

    // Subtle deterministic asphalt aggregate noise
    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let i = 0; i < 3600; i++) {
      const px = Math.floor(rand() * size);
      const py = Math.floor(rand() * size);
      const shade = 34 + Math.floor(rand() * 28);
      ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
      ctx.fillRect(px, py, 2, 2);
    }
    // Faint tire wear tracks along both lanes
    ctx.fillStyle = 'rgba(18, 20, 24, 0.22)';
    ctx.fillRect(0, size * 0.20, size, size * 0.14);
    ctx.fillRect(0, size * 0.66, size, size * 0.14);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(20, 1);
  tex.anisotropy = Math.max(1, Math.min(maxAnisotropy, 4));
  tex.needsUpdate = true;
  return tex;
}

function makeConcreteTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#9b9fa6';
    ctx.fillRect(0, 0, size, size);
    let seed = 9001;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let i = 0; i < 1200; i++) {
      const px = Math.floor(rand() * size);
      const py = Math.floor(rand() * size);
      const shade = 138 + Math.floor(rand() * 32);
      ctx.fillStyle = `rgb(${shade},${shade + 1},${shade + 2})`;
      ctx.fillRect(px, py, 2, 2);
    }
    ctx.strokeStyle = 'rgba(70, 74, 82, 0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(32, 1);
  tex.anisotropy = Math.max(1, Math.min(maxAnisotropy, 4));
  tex.needsUpdate = true;
  return tex;
}

function buildStripGeometry(
  points: ReadonlyArray<{ x: number; z: number; y: number; halfW: number }>,
  uTileLen: number,
): THREE.BufferGeometry {
  const n = points.length;
  const positions = new Float32Array(n * 2 * 3);
  const uvs = new Float32Array(n * 2 * 2);
  const indices: number[] = [];

  let accumDist = 0;
  for (let i = 0; i < n; i++) {
    const p = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(n - 1, i + 1)];
    let dx = next.x - prev.x;
    let dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    // Right-hand perpendicular in XZ plane
    const nx = -dz;
    const nz = dx;

    if (i > 0) {
      accumDist += Math.hypot(p.x - prev.x, p.z - prev.z);
    }

    const vi = i * 2;
    positions[vi * 3 + 0] = p.x - nx * p.halfW;
    positions[vi * 3 + 1] = p.y;
    positions[vi * 3 + 2] = p.z - nz * p.halfW;

    positions[(vi + 1) * 3 + 0] = p.x + nx * p.halfW;
    positions[(vi + 1) * 3 + 1] = p.y;
    positions[(vi + 1) * 3 + 2] = p.z + nz * p.halfW;

    const u = accumDist / uTileLen;
    uvs[vi * 2 + 0] = u;
    uvs[vi * 2 + 1] = 0;
    uvs[(vi + 1) * 2 + 0] = u;
    uvs[(vi + 1) * 2 + 1] = 1;

    if (i < n - 1) {
      const a = vi;
      const b = vi + 1;
      const c = vi + 2;
      const d = vi + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createTreeCanopyGeometry(): THREE.BufferGeometry {
  const puffs: Array<{ x: number; y: number; z: number; rx: number; ry: number; rz: number }> = [
    { x: 0, y: 4.35, z: 0, rx: 2.15, ry: 1.75, rz: 2.05 },
    { x: -1.15, y: 3.7, z: 0.72, rx: 1.48, ry: 1.25, rz: 1.4 },
    { x: 1.18, y: 3.85, z: -0.58, rx: 1.45, ry: 1.28, rz: 1.38 },
    { x: 0.28, y: 5.25, z: 0.25, rx: 1.4, ry: 1.18, rz: 1.35 },
    { x: -0.42, y: 3.55, z: -1.02, rx: 1.32, ry: 1.12, rz: 1.28 },
  ];
  const parts: THREE.BufferGeometry[] = puffs.map((p, idx) => {
    const g = new THREE.DodecahedronGeometry(1.0, 0);
    g.scale(p.rx, p.ry, p.rz);
    g.rotateY(idx * 0.85);
    g.translate(p.x, p.y, p.z);
    g.computeVertexNormals();
    return g;
  });
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!merged) {
    const fallback = new THREE.DodecahedronGeometry(2.2, 0);
    fallback.translate(0, 4.3, 0);
    return fallback;
  }
  merged.computeBoundingSphere();
  return merged;
}

function createTreeTrunkGeometry(): THREE.BufferGeometry {
  const main = new THREE.CylinderGeometry(0.19, 0.34, 3.6, 7);
  main.translate(0, 1.78, 0);
  const branchL = new THREE.CylinderGeometry(0.08, 0.14, 1.45, 5);
  branchL.rotateZ(0.58);
  branchL.translate(-0.55, 3.0, 0.25);
  const branchR = new THREE.CylinderGeometry(0.08, 0.14, 1.35, 5);
  branchR.rotateZ(-0.52);
  branchR.rotateY(0.9);
  branchR.translate(0.52, 3.05, -0.22);
  const parts = [main, branchL, branchR];
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!merged) {
    const fallback = new THREE.CylinderGeometry(0.2, 0.34, 3.6, 7);
    fallback.translate(0, 1.8, 0);
    return fallback;
  }
  merged.computeBoundingSphere();
  return merged;
}

function createShrubGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    (() => {
      const g = new THREE.DodecahedronGeometry(0.68, 0);
      g.scale(1.15, 0.68, 1.0);
      g.translate(0, 0.38, 0);
      return g;
    })(),
    (() => {
      const g = new THREE.DodecahedronGeometry(0.46, 0);
      g.scale(1.0, 0.62, 0.95);
      g.translate(0.48, 0.28, 0.22);
      return g;
    })(),
    (() => {
      const g = new THREE.DodecahedronGeometry(0.42, 0);
      g.scale(0.95, 0.6, 1.0);
      g.translate(-0.46, 0.26, -0.18);
      return g;
    })(),
  ];
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!merged) {
    const fallback = new THREE.DodecahedronGeometry(0.65, 0);
    fallback.translate(0, 0.36, 0);
    return fallback;
  }
  merged.computeBoundingSphere();
  return merged;
}

export interface GarageSurroundingsHandle {
  root: THREE.Group;
  dispose: () => void;
}

/**
 * Builds the cohesive arrival road, curved driveway apron, painted bay markings,
 * sidewalks, street lamps, shrubs, and lush surrounding tree ring framing `cpm_garage`.
 * Strictly keeps the showcase camera cone and garage door apron unobstructed.
 * Engineered with InstancedMesh so all trees, shrubs, and lamps add only ~10 draw calls.
 */
export function buildGarageSurroundings(
  maxAnisotropy: number,
  isMobile: boolean,
): GarageSurroundingsHandle {
  const root = new THREE.Group();
  root.name = 'GarageSurroundings';
  const disposables: Array<{ dispose: () => void }> = [];

  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const asphaltTex = track(makeAsphaltRoadTexture(maxAnisotropy));
  const concreteTex = track(makeConcreteTexture(maxAnisotropy));

  const asphaltMat = track(
    new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 0.9,
      metalness: 0.04,
      envMapIntensity: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const concreteMat = track(
    new THREE.MeshStandardMaterial({
      map: concreteTex,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.25,
    }),
  );

  const paintWhiteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe9eef4,
      roughness: 0.72,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );

  const paintYellowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf1b82d,
      roughness: 0.7,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );

  const lawnMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x5c7f43,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.2,
    }),
  );

  // 1. Main East-West Approach Avenue (x = -296 .. -104, z = 158)
  const roadLen = ROAD_END_X - ROAD_START_X;
  const roadCenterX = (ROAD_START_X + ROAD_END_X) * 0.5;
  const roadGeo = track(new THREE.PlaneGeometry(roadLen, ROAD_HALF_WIDTH * 2));
  roadGeo.rotateX(-Math.PI / 2);
  const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
  roadMesh.position.set(roadCenterX, LOT_Y + 0.008, ROAD_CENTER_Z);
  roadMesh.receiveShadow = !isMobile;
  root.add(roadMesh);

  // Soft green grass verges framing both north & south sides and back of the garage compound
  const vergeGeo = track(new THREE.PlaneGeometry(roadLen + 16, 14));
  vergeGeo.rotateX(-Math.PI / 2);
  const northVerge = new THREE.Mesh(vergeGeo, lawnMat);
  northVerge.position.set(roadCenterX, LOT_Y - 0.005, ROAD_CENTER_Z - ROAD_HALF_WIDTH - 9.0);
  northVerge.receiveShadow = !isMobile;
  root.add(northVerge);

  const backVergeGeo = track(new THREE.PlaneGeometry(176, 36));
  backVergeGeo.rotateX(-Math.PI / 2);
  const backVerge = new THREE.Mesh(backVergeGeo, lawnMat);
  backVerge.position.set(-180, LOT_Y - 0.005, 245);
  root.add(backVerge);

  const sideVergeGeo = track(new THREE.PlaneGeometry(34, 92));
  sideVergeGeo.rotateX(-Math.PI / 2);
  const westVerge = new THREE.Mesh(sideVergeGeo, lawnMat);
  westVerge.position.set(-261, LOT_Y - 0.005, 208);
  root.add(westVerge);
  const eastVerge = new THREE.Mesh(sideVergeGeo, lawnMat);
  eastVerge.position.set(-99, LOT_Y - 0.005, 208);
  root.add(eastVerge);

  // Raised concrete curbs & sidewalks along the main avenue (split south curb for driveway apron opening!)
  const curbGeoNorth = track(new THREE.BoxGeometry(roadLen, 0.14, 2.2));
  const northCurb = new THREE.Mesh(curbGeoNorth, concreteMat);
  northCurb.position.set(roadCenterX, LOT_Y + 0.07, ROAD_CENTER_Z - ROAD_HALF_WIDTH - 1.1);
  northCurb.receiveShadow = !isMobile;
  root.add(northCurb);

  // South curb West segment (-296 .. -236) and East segment (-204 .. -104), leaving clean driveway cut
  const southWestLen = -236 - ROAD_START_X;
  const southWestCurbGeo = track(new THREE.BoxGeometry(southWestLen, 0.14, 2.0));
  const southWestCurb = new THREE.Mesh(southWestCurbGeo, concreteMat);
  southWestCurb.position.set(
    ROAD_START_X + southWestLen * 0.5,
    LOT_Y + 0.07,
    ROAD_CENTER_Z + ROAD_HALF_WIDTH + 1.0,
  );
  root.add(southWestCurb);

  const southEastLen = ROAD_END_X - -204;
  const southEastCurbGeo = track(new THREE.BoxGeometry(southEastLen, 0.14, 2.0));
  const southEastCurb = new THREE.Mesh(southEastCurbGeo, concreteMat);
  southEastCurb.position.set(
    -204 + southEastLen * 0.5,
    LOT_Y + 0.07,
    ROAD_CENTER_Z + ROAD_HALF_WIDTH + 1.0,
  );
  root.add(southEastCurb);

  // 2. Curved Asphalt Driveway Turn-In Ribbon following the exact arrival Bezier!
  const ribbonSamples: Array<{ x: number; z: number; y: number; halfW: number }> = [];
  const curveSteps = 22;
  for (let i = 0; i <= curveSteps; i++) {
    const u = i / curveSteps;
    const s = sampleGarageArrivalPath(u);
    const onApron = s.z >= 167.5;
    ribbonSamples.push({
      x: s.x,
      z: s.z,
      y: onApron ? BAY_Y + 0.004 : LOT_Y + 0.012,
      halfW: 2.55,
    });
  }
  const driveGeo = track(buildStripGeometry(ribbonSamples, 8));
  const driveMesh = new THREE.Mesh(driveGeo, asphaltMat);
  driveMesh.receiveShadow = !isMobile;
  root.add(driveMesh);

  // 3. Road Markings: Double yellow centerline, white road edge lines, and crisp parking bay frame
  const markGeosToMerge: THREE.BufferGeometry[] = [];
  const addLineStrip = (x: number, y: number, z: number, lenX: number, widthZ: number) => {
    const g = new THREE.PlaneGeometry(lenX, widthZ);
    g.rotateX(-Math.PI / 2);
    g.translate(x, y, z);
    markGeosToMerge.push(g);
  };

  // Double yellow center lines
  const yellowGeos: THREE.BufferGeometry[] = [];
  for (const dz of [-0.14, 0.14]) {
    const g = new THREE.PlaneGeometry(roadLen - 4, 0.11);
    g.rotateX(-Math.PI / 2);
    g.translate(roadCenterX, LOT_Y + 0.019, ROAD_CENTER_Z + dz);
    yellowGeos.push(g);
  }
  const mergedYellow = mergeGeometries(yellowGeos, false);
  yellowGeos.forEach((g) => g.dispose());
  if (mergedYellow) {
    track(mergedYellow);
    root.add(new THREE.Mesh(mergedYellow, paintYellowMat));
  }

  // White edge lines (north continuous, south broken at driveway opening)
  addLineStrip(roadCenterX, LOT_Y + 0.019, ROAD_CENTER_Z - ROAD_HALF_WIDTH + 0.35, roadLen - 4, 0.15);
  addLineStrip(
    ROAD_START_X + (-235 - ROAD_START_X) * 0.5,
    LOT_Y + 0.019,
    ROAD_CENTER_Z + ROAD_HALF_WIDTH - 0.35,
    -235 - ROAD_START_X,
    0.15,
  );
  addLineStrip(
    -204 + (ROAD_END_X - -204) * 0.5,
    LOT_Y + 0.019,
    ROAD_CENTER_Z + ROAD_HALF_WIDTH - 0.35,
    ROAD_END_X - -204,
    0.15,
  );

  // Subtle dashed approach guide along the arrival curve
  for (let i = 1; i < 14; i++) {
    if (i % 2 === 0) continue;
    const s = sampleGarageArrivalPath(i / 16);
    const g = new THREE.PlaneGeometry(1.15, 0.13);
    g.rotateX(-Math.PI / 2);
    g.rotateY(s.yaw + Math.PI * 0.5);
    g.translate(s.x, (s.z >= 167.5 ? BAY_Y : LOT_Y) + 0.019, s.z);
    markGeosToMerge.push(g);
  }

  // Crisp showcase parking bay outline & front wheel stop bar around `bayEntry`
  const bay = SAVED_GARAGE_CONFIG.bayEntry;
  const bayW = 5.4;
  const bayD = 2.85;
  addLineStrip(bay.x, BAY_Y + 0.012, bay.z - bayD * 0.5, bayW, 0.12);
  addLineStrip(bay.x, BAY_Y + 0.012, bay.z + bayD * 0.5, bayW, 0.12);
  addLineStrip(bay.x + bayW * 0.5, BAY_Y + 0.012, bay.z, 0.14, bayD + 0.12);
  // Entry stop chevron corners
  addLineStrip(bay.x - bayW * 0.5, BAY_Y + 0.012, bay.z - bayD * 0.5 + 0.3, 0.12, 0.65);
  addLineStrip(bay.x - bayW * 0.5, BAY_Y + 0.012, bay.z + bayD * 0.5 - 0.3, 0.12, 0.65);

  const mergedWhite = mergeGeometries(markGeosToMerge, false);
  markGeosToMerge.forEach((g) => g.dispose());
  if (mergedWhite) {
    track(mergedWhite);
    root.add(new THREE.Mesh(mergedWhite, paintWhiteMat));
  }

  // Subtle rubber wheel-stop curb at front of parking slot
  const stopBarGeo = track(new THREE.BoxGeometry(0.18, 0.08, 1.9));
  const stopBarMat = track(
    new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.85, metalness: 0.08 }),
  );
  const stopBar = new THREE.Mesh(stopBarGeo, stopBarMat);
  stopBar.position.set(bay.x + 2.35, BAY_Y + 0.04, bay.z);
  root.add(stopBar);

  // 4. Instanced Trees Surrounding the Garage & Avenue (only 2 draw calls!)
  const treeSpots: Array<{ x: number; z: number; scale: number; rot: number; tint: number }> = [];
  let seed = 42071;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  const pushTree = (x: number, z: number, minS = 0.86, maxS = 1.24) => {
    // Hard clear zones: main avenue, driveway curve, garage building, camera showcase cone
    if (z > ROAD_CENTER_Z - ROAD_HALF_WIDTH - 2.8 && z < ROAD_CENTER_Z + ROAD_HALF_WIDTH + 2.8) return;
    if (x > -234 && x < -186 && z > 152 && z < 188.5) return; // driveway + camera cone
    if (x > -227 && x < -133 && z > 166 && z < 228.5) return; // garage apron + building
    treeSpots.push({
      x,
      z,
      scale: minS + rand() * (maxS - minS),
      rot: rand() * Math.PI * 2,
      tint: rand(),
    });
  };

  // North boulevard trees framing the approach road
  for (let x = -290; x <= -110; x += 13.5) {
    pushTree(x + (rand() - 0.5) * 2.2, 146.5 - rand() * 3.0, 0.92, 1.28);
    if (rand() > 0.35) {
      pushTree(x + 6 + (rand() - 0.5) * 3.0, 138.0 - rand() * 4.5, 0.96, 1.34);
    }
  }

  // Lush backdrop grove behind the garage
  for (let x = -256; x <= -104; x += 10.5) {
    pushTree(x + (rand() - 0.5) * 2.6, 234 + rand() * 4.5, 1.0, 1.38);
    pushTree(x + 4.5 + (rand() - 0.5) * 2.8, 245 + rand() * 6.5, 1.08, 1.48);
  }

  // West flank trees framing where the car drives in
  for (let z = 169; z <= 232; z += 11.0) {
    pushTree(-244 - rand() * 6.0, z + (rand() - 0.5) * 2.5, 0.92, 1.28);
    pushTree(-256 - rand() * 6.5, z + 5.0 + (rand() - 0.5) * 2.5, 1.0, 1.36);
  }

  // East flank trees balancing the garage compound
  for (let z = 168; z <= 232; z += 11.0) {
    pushTree(-122 + rand() * 6.0, z + (rand() - 0.5) * 2.5, 0.92, 1.28);
    pushTree(-109 + rand() * 7.0, z + 5.0 + (rand() - 0.5) * 2.5, 1.0, 1.36);
  }

  const trunkGeo = track(createTreeTrunkGeometry());
  const canopyGeo = track(createTreeCanopyGeometry());
  const trunkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x5f4634,
      roughness: 0.96,
      metalness: 0.0,
    }),
  );
  const canopyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.25,
    }),
  );

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
  const canopyInst = new THREE.InstancedMesh(canopyGeo, canopyMat, treeSpots.length);
  trunkInst.castShadow = !isMobile;
  trunkInst.receiveShadow = !isMobile;
  canopyInst.castShadow = !isMobile;
  canopyInst.receiveShadow = !isMobile;

  const dummy = new THREE.Object3D();
  const palette = [
    new THREE.Color(0x2f6835),
    new THREE.Color(0x3b783c),
    new THREE.Color(0x4b8943),
    new THREE.Color(0x285a2f),
    new THREE.Color(0x578f46),
  ];

  for (let i = 0; i < treeSpots.length; i++) {
    const t = treeSpots[i];
    dummy.position.set(t.x, LOT_Y - 0.02, t.z);
    dummy.rotation.set(0, t.rot, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
    canopyInst.setMatrixAt(i, dummy.matrix);
    canopyInst.setColorAt(i, palette[Math.floor(t.tint * palette.length) % palette.length]);
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  canopyInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  canopyInst.computeBoundingSphere();
  root.add(trunkInst, canopyInst);

  // 5. Low Manicured Shrubs along the Avenue & Apron Corners (1 draw call!)
  const shrubSpots: Array<{ x: number; z: number; scale: number; rot: number }> = [];
  for (let x = -282; x <= -114; x += 9.5) {
    shrubSpots.push({ x: x + (rand() - 0.5) * 1.4, z: 149.2, scale: 0.72 + rand() * 0.4, rot: rand() * Math.PI * 2 });
  }
  // Framing driveway apron entry cleanly on either side (leaving entrance & camera clear)
  shrubSpots.push(
    { x: -236.2, z: 165.4, scale: 0.95, rot: 0.3 },
    { x: -238.4, z: 165.8, scale: 0.78, rot: 1.4 },
    { x: -201.5, z: 165.5, scale: 0.92, rot: 2.1 },
    { x: -199.2, z: 165.7, scale: 0.76, rot: 0.9 },
    { x: -186.0, z: 165.5, scale: 0.88, rot: 1.8 },
    { x: -170.0, z: 165.5, scale: 0.94, rot: 0.5 },
    { x: -152.0, z: 165.5, scale: 0.9, rot: 2.7 },
    { x: -137.0, z: 166.5, scale: 0.95, rot: 1.1 },
  );

  const shrubGeo = track(createShrubGeometry());
  const shrubMat = track(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.0 }),
  );
  const shrubInst = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubSpots.length);
  for (let i = 0; i < shrubSpots.length; i++) {
    const sh = shrubSpots[i];
    dummy.position.set(sh.x, LOT_Y - 0.01, sh.z);
    dummy.rotation.set(0, sh.rot, 0);
    dummy.scale.setScalar(sh.scale);
    dummy.updateMatrix();
    shrubInst.setMatrixAt(i, dummy.matrix);
    shrubInst.setColorAt(i, palette[i % palette.length]);
  }
  shrubInst.instanceMatrix.needsUpdate = true;
  if (shrubInst.instanceColor) shrubInst.instanceColor.needsUpdate = true;
  shrubInst.computeBoundingSphere();
  root.add(shrubInst);

  // 6. Modern Street Lamps along the Approach Avenue (2 draw calls!)
  const lampXs = [-284, -260, -236, -212, -184, -156, -128];
  const poleParts: THREE.BufferGeometry[] = [];
  const poleStem = new THREE.CylinderGeometry(0.08, 0.12, 6.2, 7);
  poleStem.translate(0, 3.1, 0);
  const poleArm = new THREE.BoxGeometry(0.1, 0.1, 1.5);
  poleArm.translate(0, 6.18, 0.65);
  const poleBase = new THREE.CylinderGeometry(0.22, 0.28, 0.35, 7);
  poleBase.translate(0, 0.175, 0);
  poleParts.push(poleStem, poleArm, poleBase);
  const mergedPoleGeo = mergeGeometries(poleParts, false);
  poleParts.forEach((p) => p.dispose());

  const lampHeadGeo = track(new THREE.BoxGeometry(0.28, 0.1, 0.56));
  const poleMat = track(
    new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.45, metalness: 0.72 }),
  );
  const headMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff3d4,
      emissive: 0xffd27a,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    }),
  );

  if (mergedPoleGeo) {
    track(mergedPoleGeo);
    const poleInst = new THREE.InstancedMesh(mergedPoleGeo, poleMat, lampXs.length);
    const headInst = new THREE.InstancedMesh(lampHeadGeo, headMat, lampXs.length);
    for (let i = 0; i < lampXs.length; i++) {
      dummy.position.set(lampXs[i], LOT_Y + 0.08, ROAD_CENTER_Z - ROAD_HALF_WIDTH - 1.0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      poleInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lampXs[i], LOT_Y + 0.08 + 6.1, ROAD_CENTER_Z - ROAD_HALF_WIDTH - 1.0 + 1.25);
      dummy.updateMatrix();
      headInst.setMatrixAt(i, dummy.matrix);
    }
    poleInst.instanceMatrix.needsUpdate = true;
    headInst.instanceMatrix.needsUpdate = true;
    poleInst.computeBoundingSphere();
    headInst.computeBoundingSphere();
    root.add(poleInst, headInst);
  }

  return {
    root,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
      root.clear();
    },
  };
}
