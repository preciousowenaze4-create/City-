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
  isReversing: boolean;
}

const BAY_Y = SAVED_GARAGE_CONFIG.bayEntry.y; // 0.256
const LOT_Y = SAVED_GARAGE_CONFIG.center.y; // 0.24

/**
 * Middle garage doorway (`Door2`) in `cpm_garage_v2.glb`:
 * GLB center: (-180, 0.24, 189), rotY=PI, scale=1.15.
 * Door2 opening spans x in [-185.08, -174.92] => dead center is x = -180.0.
 *
 * The car starts tucked cleanly inside Door2 facing +Z (nose-in, rear behind the closed door),
 * Door2 opens calmly in real time, the engine starts live, then the autonomous driver
 * reverses straight out through Door2, curves across the front lot, and parks at
 * `SAVED_GARAGE_CONFIG.bayEntry` facing +X (yaw = -PI/2).
 */
export const GARAGE_LEFT_BAY_START = {
  x: -180.0,
  z: 196.8,
} as const;

export const GARAGE_MIDDLE_BAY_START = GARAGE_LEFT_BAY_START;

const BAY_Z = SAVED_GARAGE_CONFIG.bayEntry.z; // 181.2
const BAY_X = SAVED_GARAGE_CONFIG.bayEntry.x; // -197.8
const TURN_RADIUS = 5.4;
// Straight exit ends at z = 181.2 + 5.4 = 186.6 so the car's nose (~188.8) is fully outside Door2 (189.63) before turning
const STRAIGHT_OUT_END_Z = BAY_Z + TURN_RADIUS;
const ARC_CENTER_X = GARAGE_LEFT_BAY_START.x - TURN_RADIUS;
const ARC_CENTER_Z = STRAIGHT_OUT_END_Z;

const LEN_OUT = GARAGE_LEFT_BAY_START.z - STRAIGHT_OUT_END_Z; // 10.2m
const LEN_ARC = 0.5 * Math.PI * TURN_RADIUS; // 8.48m
const LEN_IN = ARC_CENTER_X - BAY_X; // 12.4m
const TOTAL_LEN = LEN_OUT + LEN_ARC + LEN_IN;

const U_OUT_END = LEN_OUT / TOTAL_LEN;
const U_ARC_END = (LEN_OUT + LEN_ARC) / TOTAL_LEN;

export function sampleGarageArrivalPath(u: number): GarageArrivalSample {
  const clamped = Math.max(0, Math.min(1, u));

  // 1. Straight reverse out of Middle Bay (Door2) — zero steering, clears divider pillars completely
  if (clamped <= U_OUT_END) {
    const s = clamped / U_OUT_END;
    const z = GARAGE_LEFT_BAY_START.z - LEN_OUT * s;
    return {
      x: GARAGE_LEFT_BAY_START.x,
      z,
      tx: 0,
      tz: -LEN_OUT,
      yaw: Math.PI,
      curvature: 0,
      isReversing: true,
    };
  }

  // 2. Smooth C1 constant-radius quarter-circle reverse turn across the open asphalt lot
  if (clamped <= U_ARC_END) {
    const s = (clamped - U_OUT_END) / (U_ARC_END - U_OUT_END);
    const theta = s * (Math.PI * 0.5);
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const x = ARC_CENTER_X + TURN_RADIUS * cosT;
    const z = ARC_CENTER_Z - TURN_RADIUS * sinT;
    const tx = -TURN_RADIUS * sinT;
    const tz = -TURN_RADIUS * cosT;
    // Softly ramp curvature across entry/exit edges so steering wheel rotates smoothly without snapping
    const edgeFade = Math.sin(Math.min(1, s / 0.14) * Math.PI * 0.5) *
      Math.sin(Math.min(1, (1 - s) / 0.14) * Math.PI * 0.5);
    const curvature = (-1 / TURN_RADIUS) * edgeFade;
    // Vehicle reverses along (tx, tz), so nose points opposite (-tx, -tz): yaw = atan2(tx, tz)
    const yaw = Math.atan2(tx, tz);
    return { x, z, tx, tz, yaw, curvature, isReversing: true };
  }

  // 3. Straight controlled reverse roll into the center showcase bay slot
  const s = (clamped - U_ARC_END) / (1 - U_ARC_END);
  const x = ARC_CENTER_X + (BAY_X - ARC_CENTER_X) * s;
  return {
    x,
    z: BAY_Z,
    tx: BAY_X - ARC_CENTER_X,
    tz: 0,
    yaw: -Math.PI * 0.5,
    curvature: 0,
    isReversing: clamped < 0.985,
  };
}

function makeAsphaltRoadTexture(maxAnisotropy: number, isMobile: boolean): THREE.CanvasTexture {
  const size = isMobile ? 256 : 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Clean, smooth real-world dark tarmac base (no harsh 2x2 noise speckles that shimmer like TV static)
    ctx.fillStyle = '#363b43';
    ctx.fillRect(0, 0, size, size);

    // Subtle soft tonal variation patches
    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    const patchCount = isMobile ? 28 : 96;
    const scale = size / 512;
    for (let i = 0; i < patchCount; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const r = (18 + rand() * 44) * scale;
      const shade = 48 + Math.floor(rand() * 14);
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, `rgba(${shade},${shade + 2},${shade + 5},0.16)`);
      grad.addColorStop(1, 'rgba(54,59,67,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }

    // Fine, ultra-low-contrast mineral micro-texture so surfaces feel tactile without shimmering
    const speckCount = isMobile ? 500 : 1200;
    for (let i = 0; i < speckCount; i++) {
      const px = Math.floor(rand() * size);
      const py = Math.floor(rand() * size);
      const shade = 46 + Math.floor(rand() * 20);
      ctx.fillStyle = `rgba(${shade},${shade + 1},${shade + 3},0.18)`;
      ctx.fillRect(px, py, 2, 2);
    }

    // Subtle architectural concrete/asphalt control seams for clear spatial depth & crisp perspective
    ctx.strokeStyle = 'rgba(26,30,36,0.28)';
    ctx.lineWidth = isMobile ? 1 : 2;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.5);
    ctx.lineTo(size, size * 0.5);
    ctx.moveTo(size * 0.5, 0);
    ctx.lineTo(size * 0.5, size);
    ctx.stroke();

    // Soft tire polish sheen lanes
    ctx.fillStyle = 'rgba(20,23,28,0.12)';
    ctx.fillRect(88 * scale, 0, 62 * scale, size);
    ctx.fillRect(size - 150 * scale, 0, 62 * scale, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(20, 20);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(maxAnisotropy, isMobile ? 4 : 8);
  return tex;
}

export interface GarageSurroundingsHandle {
  root: THREE.Group;
  dispose: () => void;
}

/**
 * Clean, zero-extra-GLB garage floor & tire/asphalt lot:
 * removes all trees, cabins, hills, and rocks so ONLY the garage building,
 * crisp asphalt/tire apron, parking bay markings, and the 360° live wallpaper dome show.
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

  const asphaltTex = track(makeAsphaltRoadTexture(maxAnisotropy, isMobile));
  const asphaltMat = track(
    new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 0.88,
      metalness: 0.05,
      envMapIntensity: 0.34,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  // Seamless wide circular asphalt/tire lot meeting the 240m video dome horizon cleanly with zero corners
  const lotGeo = track(new THREE.CircleGeometry(248, 48));
  lotGeo.rotateX(-Math.PI / 2);
  lotGeo.translate(SAVED_GARAGE_CONFIG.center.x, LOT_Y - 0.015, SAVED_GARAGE_CONFIG.center.z);
  const lotMesh = new THREE.Mesh(lotGeo, asphaltMat);
  lotMesh.name = 'GarageAsphaltLot';
  lotMesh.receiveShadow = true;
  root.add(lotMesh);

  // Crisp white showcase bay outline + subtle guide dashes leading out from Left Bay (Door1)
  const paintWhiteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xeef2f6,
      roughness: 0.72,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );

  const whiteGeos: THREE.BufferGeometry[] = [];
  const bay = SAVED_GARAGE_CONFIG.bayEntry;
  const bayW = 5.4;
  const bayD = 2.85;
  const pushLine = (x: number, y: number, z: number, lenX: number, wZ: number) => {
    const g = new THREE.PlaneGeometry(lenX, wZ);
    g.rotateX(-Math.PI / 2);
    g.translate(x, y, z);
    whiteGeos.push(g);
  };

  pushLine(bay.x, BAY_Y + 0.014, bay.z - bayD * 0.5, bayW, 0.12);
  pushLine(bay.x, BAY_Y + 0.014, bay.z + bayD * 0.5, bayW, 0.12);
  pushLine(bay.x + bayW * 0.5, BAY_Y + 0.014, bay.z, 0.14, bayD + 0.12);

  // Subtle dashed tire-lane stripes guiding along the backing curve from Door1 to bayEntry
  const dashCount = 10;
  for (let i = 1; i < dashCount; i++) {
    const u = i / dashCount;
    const s = sampleGarageArrivalPath(u);
    const len = Math.hypot(s.tx, s.tz);
    if (len < 0.01) continue;
    const g = new THREE.PlaneGeometry(1.15, 0.11);
    g.rotateX(-Math.PI / 2);
    g.rotateY(-Math.atan2(s.tz, s.tx));
    g.translate(s.x, BAY_Y + 0.012, s.z);
    whiteGeos.push(g);
  }

  const mergedWhite = mergeGeometries(whiteGeos, false);
  whiteGeos.forEach((g) => g.dispose());
  if (mergedWhite) {
    track(mergedWhite);
    root.add(new THREE.Mesh(mergedWhite, paintWhiteMat));
  }

  // Rubber wheel-stop bar at the front edge of the showcase bay
  const stopBarGeo = track(new THREE.BoxGeometry(0.18, 0.08, 1.9));
  const stopBarMat = track(
    new THREE.MeshStandardMaterial({ color: 0x22262d, roughness: 0.85, metalness: 0.08 }),
  );
  const stopBar = new THREE.Mesh(stopBarGeo, stopBarMat);
  stopBar.position.set(bay.x + 2.35, BAY_Y + 0.04, bay.z);
  root.add(stopBar);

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
