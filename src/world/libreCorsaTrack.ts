import * as THREE from 'three';
import {
  buildLibreCorsaTrackIndex,
  ENTRY_GATE_SAMPLE_END,
  ENTRY_GATE_SAMPLE_START,
  isEntryGateSample,
  resolveLibreCorsaBarriers,
  sampleLibreCorsaGround,
  type ConnectorPoint3D,
  type LibreCorsaTrackIndex,
  type RawLibreCorsaTrackData,
  type TrackWorldSample,
} from './libreCorsaTrackMath';

export interface LibreCorsaTrackHandle {
  index: LibreCorsaTrackIndex;
  root: THREE.Group;
  sampleGround: (x: number, z: number, hintY?: number) => { y: number; surface: 'road' | 'sidewalk' | 'gravel' | 'grass' } | null;
  resolveCircle: (x: number, z: number, r: number, carY?: number) => [number, number];
  update: (camX: number, camZ: number) => void;
  dispose: () => void;
}

interface SpatialTrackChunk {
  group: THREE.Group;
  cx: number;
  cz: number;
  radius: number;
}

function interpYProf(yProf: readonly number[], lat: number): number {
  const offsets = [-12, -8, -5, -2.5, 0, 2.5, 5, 8, 12];
  if (lat <= offsets[0]) return yProf[0];
  const last = offsets.length - 1;
  if (lat >= offsets[last]) return yProf[last];
  for (let i = 0; i < last; i++) {
    if (lat >= offsets[i] && lat <= offsets[i + 1]) {
      const t = (lat - offsets[i]) / (offsets[i + 1] - offsets[i]);
      return yProf[i] * (1 - t) + yProf[i + 1] * t;
    }
  }
  return yProf[4] ?? 0;
}

function addQuad(
  pos: number[],
  uv: number[],
  idx: number[],
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
  dx: number,
  dy: number,
  dz: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
): void {
  const base = pos.length / 3;
  pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
  uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
  idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function buildGeometryFromBuffers(pos: number[], uv: number[], idx: number[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function loadRepeatingTex(
  loader: THREE.TextureLoader,
  url: string,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
  srgb = true,
): THREE.Texture {
  const tex = loader.load(url);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

function makeChequeredTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cols = 16;
    const rows = 4;
    const cw = canvas.width / cols;
    const ch = canvas.height / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#111827';
        ctx.fillRect(c * cw, r * ch, cw, ch);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePortalSignTexture(
  title: string,
  subtitle: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 1024, 256);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(0, 0, 36, 256);
    ctx.fillRect(988, 0, 36, 256);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(36, 216, 952, 16);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 84px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 512, 104);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 40px system-ui, sans-serif';
    ctx.fillText(subtitle, 512, 176);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  return tex;
}

function buildConnectorChunkGeometry(
  pts: readonly ConnectorPoint3D[],
  startIdx: number,
  endIdx: number,
): {
  asphalt: THREE.BufferGeometry;
  line: THREE.BufferGeometry;
  skirt: THREE.BufferGeometry;
  cx: number;
  cz: number;
  radius: number;
} {
  const aPos: number[] = [];
  const aUv: number[] = [];
  const aIdx: number[] = [];

  const lPos: number[] = [];
  const lUv: number[] = [];
  const lIdx: number[] = [];

  const sPos: number[] = [];
  const sUv: number[] = [];
  const sIdx: number[] = [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let arcS = startIdx * 8;

  for (let i = startIdx; i < endIdx; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 0.05) continue;

    const hwA = a.halfWidth;
    const hwB = b.halfWidth;
    const roadLift = 0.03;

    // Main asphalt road surface
    const axL = a.x - a.rx * hwA;
    const azL = a.z - a.rz * hwA;
    const axR = a.x + a.rx * hwA;
    const azR = a.z + a.rz * hwA;
    const bxL = b.x - b.rx * hwB;
    const bzL = b.z - b.rz * hwB;
    const bxR = b.x + b.rx * hwB;
    const bzR = b.z + b.rz * hwB;

    addQuad(
      aPos,
      aUv,
      aIdx,
      axL,
      a.y + roadLift,
      azL,
      axR,
      a.y + roadLift,
      azR,
      bxR,
      b.y + roadLift,
      bzR,
      bxL,
      b.y + roadLift,
      bzL,
      0,
      arcS * 0.08,
      2,
      (arcS + segLen) * 0.08,
    );

    // Centerline dashed white stripe (every alternate 6m span)
    if (Math.floor(arcS / 9) % 2 === 0) {
      const sw = 0.22;
      addQuad(
        lPos,
        lUv,
        lIdx,
        a.x - a.rx * sw,
        a.y + roadLift + 0.015,
        a.z - a.rz * sw,
        a.x + a.rx * sw,
        a.y + roadLift + 0.015,
        a.z + a.rz * sw,
        b.x + b.rx * sw,
        b.y + roadLift + 0.015,
        b.z + b.rz * sw,
        b.x - b.rx * sw,
        b.y + roadLift + 0.015,
        b.z - b.rz * sw,
        0,
        0,
        1,
        1,
      );
    }

    // Solid outer edge stripes
    for (const sign of [-1, 1] as const) {
      const eInA = hwA - 0.55;
      const eOutA = hwA - 0.25;
      const eInB = hwB - 0.55;
      const eOutB = hwB - 0.25;
      const x1 = a.x + a.rx * sign * eInA;
      const z1 = a.z + a.rz * sign * eInA;
      const x2 = a.x + a.rx * sign * eOutA;
      const z2 = a.z + a.rz * sign * eOutA;
      const x3 = b.x + b.rx * sign * eOutB;
      const z3 = b.z + b.rz * sign * eOutB;
      const x4 = b.x + b.rx * sign * eInB;
      const z4 = b.z + b.rz * sign * eInB;
      if (sign > 0) {
        addQuad(lPos, lUv, lIdx, x1, a.y + roadLift + 0.014, z1, x2, a.y + roadLift + 0.014, z2, x3, b.y + roadLift + 0.014, z3, x4, b.y + roadLift + 0.014, z4, 0, 0, 1, 1);
      } else {
        addQuad(lPos, lUv, lIdx, x2, a.y + roadLift + 0.014, z2, x1, a.y + roadLift + 0.014, z1, x4, b.y + roadLift + 0.014, z4, x3, b.y + roadLift + 0.014, z3, 0, 0, 1, 1);
      }
    }

    // Grass embankment skirts tapering down cleanly to ground level (y = -0.04)
    const outerReach = 10.0;
    addQuad(
      sPos,
      sUv,
      sIdx,
      a.x - a.rx * (hwA + outerReach),
      -0.04,
      a.z - a.rz * (hwA + outerReach),
      axL,
      a.y + roadLift - 0.02,
      azL,
      bxL,
      b.y + roadLift - 0.02,
      bzL,
      b.x - b.rx * (hwB + outerReach),
      -0.04,
      b.z - b.rz * (hwB + outerReach),
      0,
      arcS * 0.05,
      1,
      (arcS + segLen) * 0.05,
    );
    addQuad(
      sPos,
      sUv,
      sIdx,
      axR,
      a.y + roadLift - 0.02,
      azR,
      a.x + a.rx * (hwA + outerReach),
      -0.04,
      a.z + a.rz * (hwA + outerReach),
      b.x + b.rx * (hwB + outerReach),
      -0.04,
      b.z + b.rz * (hwB + outerReach),
      bxR,
      b.y + roadLift - 0.02,
      bzR,
      0,
      arcS * 0.05,
      1,
      (arcS + segLen) * 0.05,
    );

    minX = Math.min(minX, axL, axR, bxL, bxR);
    maxX = Math.max(maxX, axL, axR, bxL, bxR);
    minZ = Math.min(minZ, azL, azR, bzL, bzR);
    maxZ = Math.max(maxZ, azL, azR, bzL, bzR);
    arcS += segLen;
  }

  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const radius = Math.max(40, Math.hypot(maxX - minX, maxZ - minZ) * 0.55);

  return {
    asphalt: buildGeometryFromBuffers(aPos, aUv, aIdx),
    line: buildGeometryFromBuffers(lPos, lUv, lIdx),
    skirt: buildGeometryFromBuffers(sPos, sUv, sIdx),
    cx,
    cz,
    radius,
  };
}

function buildTrackChunkGeometries(
  samples: readonly TrackWorldSample[],
  startIdx: number,
  endIdx: number,
): {
  asphalt: THREE.BufferGeometry;
  kerbs: THREE.BufferGeometry;
  runoff: THREE.BufferGeometry;
  gravel: THREE.BufferGeometry;
  grass: THREE.BufferGeometry;
  walls: THREE.BufferGeometry;
  lines: THREE.BufferGeometry;
  cx: number;
  cz: number;
  radius: number;
} {
  const n = samples.length;
  const aPos: number[] = [], aUv: number[] = [], aIdx: number[] = [];
  const kPos: number[] = [], kUv: number[] = [], kIdx: number[] = [];
  const rPos: number[] = [], rUv: number[] = [], rIdx: number[] = [];
  const gPos: number[] = [], gUv: number[] = [], gIdx: number[] = [];
  const grPos: number[] = [], grUv: number[] = [], grIdx: number[] = [];
  const wPos: number[] = [], wUv: number[] = [], wIdx: number[] = [];
  const lPos: number[] = [], lUv: number[] = [], lIdx: number[] = [];

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;

  for (let i = startIdx; i < endIdx; i++) {
    const a = samples[i % n];
    const b = samples[(i + 1) % n];
    const ds = Math.hypot(b.wx - a.wx, b.wz - a.wz);
    const v0 = a.s * 0.08;
    const v1 = (a.s + ds) * 0.08;

    const ptAt = (s: TrackWorldSample, lat: number, yAdd = 0): [number, number, number] => [
      s.wx + s.rx * lat,
      interpYProf(s.yProf, lat) + yAdd,
      s.wz + s.rz * lat,
    ];

    // 1. Main track asphalt ribbon (split into 3 transverse strips to faithfully capture camber/banking)
    const aLats = [-a.halfWidth, -a.halfWidth * 0.5, 0, a.halfWidth * 0.5, a.halfWidth];
    const bLats = [-b.halfWidth, -b.halfWidth * 0.5, 0, b.halfWidth * 0.5, b.halfWidth];
    for (let strip = 0; strip < 4; strip++) {
      const [ax1, ay1, az1] = ptAt(a, aLats[strip], 0.015);
      const [ax2, ay2, az2] = ptAt(a, aLats[strip + 1], 0.015);
      const [bx2, by2, bz2] = ptAt(b, bLats[strip + 1], 0.015);
      const [bx1, by1, bz1] = ptAt(b, bLats[strip], 0.015);
      addQuad(aPos, aUv, aIdx, ax1, ay1, az1, ax2, ay2, az2, bx2, by2, bz2, bx1, by1, bz1, strip * 0.5, v0, (strip + 1) * 0.5, v1);
      minX = Math.min(minX, ax1, ax2, bx1, bx2);
      maxX = Math.max(maxX, ax1, ax2, bx1, bx2);
      minZ = Math.min(minZ, az1, az2, bz1, bz2);
      maxZ = Math.max(maxZ, az1, az2, bz1, bz2);
    }

    // Crisp white track-limit border lines
    for (const side of [-1, 1] as const) {
      const [lx1, ly1, lz1] = ptAt(a, side * (a.halfWidth - 0.35), 0.025);
      const [lx2, ly2, lz2] = ptAt(a, side * (a.halfWidth - 0.05), 0.025);
      const [lx3, ly3, lz3] = ptAt(b, side * (b.halfWidth - 0.05), 0.025);
      const [lx4, ly4, lz4] = ptAt(b, side * (b.halfWidth - 0.35), 0.025);
      if (side > 0) {
        addQuad(lPos, lUv, lIdx, lx1, ly1, lz1, lx2, ly2, lz2, lx3, ly3, lz3, lx4, ly4, lz4, 0, v0, 1, v1);
      } else {
        addQuad(lPos, lUv, lIdx, lx2, ly2, lz2, lx1, ly1, lz1, lx4, ly4, lz4, lx3, ly3, lz3, 0, v0, 1, v1);
      }
    }

    // 2. Left & Right Kerbs + Concrete Runoff + Gravel Trap + Grass Embankment + Concrete Barrier Walls
    for (const side of [-1, 1] as const) {
      const isLeft = side < 0;
      const hasKerb = (isLeft ? a.kL : a.kR) > 0;
      const kerbW = 1.25;
      const rSpan = isLeft ? a.rL : a.rR;
      const bSpan = isLeft ? b.rL : b.rR;
      const gSpanA = isLeft ? a.gL : a.gR;
      const gSpanB = isLeft ? b.gL : b.gR;
      const wSpanA = isLeft ? a.wL : a.wR;
      const wSpanB = isLeft ? b.wL : b.wR;
      const openGate = !isLeft && isEntryGateSample(a.index);

      const startEdgeA = a.halfWidth;
      const startEdgeB = b.halfWidth;

      if (hasKerb) {
        const kInA = side * startEdgeA;
        const kOutA = side * (startEdgeA + kerbW);
        const kInB = side * startEdgeB;
        const kOutB = side * (startEdgeB + kerbW);
        const [p1x, p1y, p1z] = ptAt(a, kInA, 0.028);
        const [p2x, p2y, p2z] = ptAt(a, kOutA, 0.042);
        const [p3x, p3y, p3z] = ptAt(b, kOutB, 0.042);
        const [p4x, p4y, p4z] = ptAt(b, kInB, 0.028);
        if (side > 0) {
          addQuad(kPos, kUv, kIdx, p1x, p1y, p1z, p2x, p2y, p2z, p3x, p3y, p3z, p4x, p4y, p4z, 0, a.s * 0.32, 1, (a.s + ds) * 0.32);
        } else {
          addQuad(kPos, kUv, kIdx, p2x, p2y, p2z, p1x, p1y, p1z, p4x, p4y, p4z, p3x, p3y, p3z, 0, a.s * 0.32, 1, (a.s + ds) * 0.32);
        }
      }

      const rInA = startEdgeA + (hasKerb ? kerbW : 0);
      const rInB = startEdgeB + (hasKerb ? kerbW : 0);
      const rOutA = Math.min(wSpanA, startEdgeA + Math.max(rSpan, openGate ? 34 : 2.5));
      const rOutB = Math.min(wSpanB, startEdgeB + Math.max(bSpan, openGate ? 34 : 2.5));

      if (rOutA > rInA + 0.1) {
        const [p1x, p1y, p1z] = ptAt(a, side * rInA, 0.0);
        const [p2x, p2y, p2z] = ptAt(a, side * rOutA, 0.0);
        const [p3x, p3y, p3z] = ptAt(b, side * rOutB, 0.0);
        const [p4x, p4y, p4z] = ptAt(b, side * rInB, 0.0);
        if (side > 0) {
          addQuad(rPos, rUv, rIdx, p1x, p1y, p1z, p2x, p2y, p2z, p3x, p3y, p3z, p4x, p4y, p4z, 0, v0, 1.5, v1);
        } else {
          addQuad(rPos, rUv, rIdx, p2x, p2y, p2z, p1x, p1y, p1z, p4x, p4y, p4z, p3x, p3y, p3z, 0, v0, 1.5, v1);
        }
      }

      // Gravel trap band outside runoff when gL/gR > 0 (never inside the open entry gate)
      const gOutA = !openGate && gSpanA > 0.5 ? Math.min(wSpanA, rOutA + gSpanA) : rOutA;
      const gOutB = !openGate && gSpanB > 0.5 ? Math.min(wSpanB, rOutB + gSpanB) : rOutB;
      if (gOutA > rOutA + 0.25) {
        const [p1x, p1y, p1z] = ptAt(a, side * rOutA, -0.02);
        const [p2x, p2y, p2z] = ptAt(a, side * gOutA, -0.02);
        const [p3x, p3y, p3z] = ptAt(b, side * gOutB, -0.02);
        const [p4x, p4y, p4z] = ptAt(b, side * rOutB, -0.02);
        if (side > 0) {
          addQuad(gPos, gUv, gIdx, p1x, p1y, p1z, p2x, p2y, p2z, p3x, p3y, p3z, p4x, p4y, p4z, 0, v0, 1.2, v1);
        } else {
          addQuad(gPos, gUv, gIdx, p2x, p2y, p2z, p1x, p1y, p1z, p4x, p4y, p4z, p3x, p3y, p3z, 0, v0, 1.2, v1);
        }
      }

      // Grass infield verge + outer terrain embankment sloping cleanly down to level earth (y = -0.04)
      const vergeInA = Math.max(rOutA, gOutA);
      const vergeInB = Math.max(rOutB, gOutB);
      if (wSpanA > vergeInA + 0.2) {
        const [p1x, p1y, p1z] = ptAt(a, side * vergeInA, -0.02);
        const [p2x, p2y, p2z] = ptAt(a, side * wSpanA, -0.02);
        const [p3x, p3y, p3z] = ptAt(b, side * wSpanB, -0.02);
        const [p4x, p4y, p4z] = ptAt(b, side * vergeInB, -0.02);
        if (side > 0) {
          addQuad(grPos, grUv, grIdx, p1x, p1y, p1z, p2x, p2y, p2z, p3x, p3y, p3z, p4x, p4y, p4z, 0, v0, 2, v1);
        } else {
          addQuad(grPos, grUv, grIdx, p2x, p2y, p2z, p1x, p1y, p1z, p4x, p4y, p4z, p3x, p3y, p3z, 0, v0, 2, v1);
        }
      }

      // Outer grass slope skirt down to ground level (skipped inside entry gate)
      if (!openGate) {
        const [w1x, w1y, w1z] = ptAt(a, side * wSpanA, -0.02);
        const [w2x, , w2z] = ptAt(a, side * (wSpanA + 16), 0);
        const [w3x, , w3z] = ptAt(b, side * (wSpanB + 16), 0);
        const [w4x, w4y, w4z] = ptAt(b, side * wSpanB, -0.02);
        if (side > 0) {
          addQuad(grPos, grUv, grIdx, w1x, w1y, w1z, w2x, -0.04, w2z, w3x, -0.04, w3z, w4x, w4y, w4z, 0, v0, 1.5, v1);
        } else {
          addQuad(grPos, grUv, grIdx, w2x, -0.04, w2z, w1x, w1y, w1z, w4x, w4y, w4z, w3x, -0.04, w3z, 0, v0, 1.5, v1);
        }
      }

      // Concrete FIA safety barrier wall (height 1.05m, thickness 0.85m; omitted at open Entry Gate!)
      if (!openGate) {
        const wallH = 1.05;
        const wallT = 0.85;
        const [wi1x, wi1y, wi1z] = ptAt(a, side * wSpanA, 0);
        const [wi2x, wi2y, wi2z] = ptAt(b, side * wSpanB, 0);
        const [wo1x, wo1y, wo1z] = ptAt(a, side * (wSpanA + wallT), 0);
        const [wo2x, wo2y, wo2z] = ptAt(b, side * (wSpanB + wallT), 0);
        // Inner face
        if (side > 0) {
          addQuad(wPos, wUv, wIdx, wi1x, wi1y, wi1z, wi1x, wi1y + wallH, wi1z, wi2x, wi2y + wallH, wi2z, wi2x, wi2y, wi2z, 0, 0, 1, 1);
          addQuad(wPos, wUv, wIdx, wo1x, wo1y + wallH, wo1z, wo1x, wo1y, wo1z, wo2x, wo2y, wo2z, wo2x, wo2y + wallH, wo2z, 0, 0, 1, 1);
          addQuad(wPos, wUv, wIdx, wi1x, wi1y + wallH, wi1z, wo1x, wo1y + wallH, wo1z, wo2x, wo2y + wallH, wo2z, wi2x, wi2y + wallH, wi2z, 0, 0, 1, 1);
        } else {
          addQuad(wPos, wUv, wIdx, wi2x, wi2y, wi2z, wi2x, wi2y + wallH, wi2z, wi1x, wi1y + wallH, wi1z, wi1x, wi1y, wi1z, 0, 0, 1, 1);
          addQuad(wPos, wUv, wIdx, wo2x, wo2y + wallH, wo2z, wo2x, wo2y, wo2z, wo1x, wo1y, wo1z, wo1x, wo1y + wallH, wo1z, 0, 0, 1, 1);
          addQuad(wPos, wUv, wIdx, wo1x, wo1y + wallH, wo1z, wi1x, wi1y + wallH, wi1z, wi2x, wi2y + wallH, wi2z, wo2x, wo2y + wallH, wo2z, 0, 0, 1, 1);
        }
      }
    }
  }

  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const radius = Math.max(80, Math.hypot(maxX - minX, maxZ - minZ) * 0.55);

  return {
    asphalt: buildGeometryFromBuffers(aPos, aUv, aIdx),
    kerbs: buildGeometryFromBuffers(kPos, kUv, kIdx),
    runoff: buildGeometryFromBuffers(rPos, rUv, rIdx),
    gravel: buildGeometryFromBuffers(gPos, gUv, gIdx),
    grass: buildGeometryFromBuffers(grPos, grUv, grIdx),
    walls: buildGeometryFromBuffers(wPos, wUv, wIdx),
    lines: buildGeometryFromBuffers(lPos, lUv, lIdx),
    cx,
    cz,
    radius,
  };
}

export async function mountLibreCorsaTrack(options: {
  parent: THREE.Group;
  maxAnisotropy: number;
  isMobile: boolean;
  isSoftwareGl: boolean;
}): Promise<LibreCorsaTrackHandle> {
  const { parent, maxAnisotropy, isMobile, isSoftwareGl } = options;

  const res = await fetch('/tracks/rwanda_official/track_data.json');
  if (!res.ok) {
    throw new Error(`Failed to fetch LibreCorsa track_data.json (${res.status})`);
  }
  const raw = (await res.json()) as RawLibreCorsaTrackData;
  const index = buildLibreCorsaTrackIndex(raw);

  const root = new THREE.Group();
  root.name = 'LibreCorsaRiseGpCircuit';
  parent.add(root);

  const texLoader = new THREE.TextureLoader();
  const asphaltTex = loadRepeatingTex(texLoader, '/surface/asphalt-nr.jpg', maxAnisotropy, 1, 1, true);
  const kerbTex = loadRepeatingTex(texLoader, '/surface/kerb-nr.jpg', maxAnisotropy, 1, 1, true);
  const concreteTex = loadRepeatingTex(texLoader, '/surface/concrete-nr.jpg', maxAnisotropy, 1, 1, true);
  const gravelTex = loadRepeatingTex(texLoader, '/surface/gravel-nr.jpg', maxAnisotropy, 1, 1, true);
  const grassTex = loadRepeatingTex(texLoader, '/surface/grass-nr.jpg', maxAnisotropy, 1, 1, true);
  const chequeredTex = makeChequeredTexture();
  const gantrySignTex = makePortalSignTexture('RISE MOTORDROME', 'GRAND PRIX CIRCUIT · SECTOR 1', maxAnisotropy);
  const gateSignTex = makePortalSignTexture('CIRCUIT PADDOCK ENTRY', 'UNLIMITED ACCESS · FREE LAP', maxAnisotropy);

  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    color: 0x5c6370,
    roughness: 0.86,
    metalness: 0.04,
    envMapIntensity: 0.25,
  });
  const kerbMat = new THREE.MeshStandardMaterial({
    map: kerbTex,
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.04,
    envMapIntensity: 0.25,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    map: concreteTex,
    color: 0x9ca3af,
    roughness: 0.88,
    metalness: 0.05,
    envMapIntensity: 0.25,
  });
  const gravelMat = new THREE.MeshStandardMaterial({
    map: gravelTex,
    color: 0xc2b298,
    roughness: 0.96,
    metalness: 0.02,
    envMapIntensity: 0.18,
  });
  const grassMat = new THREE.MeshStandardMaterial({
    map: grassTex,
    color: 0x5c7f48,
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.18,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2ea,
    roughness: 0.78,
    metalness: 0.08,
    envMapIntensity: 0.3,
  });
  const lineMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.65,
    metalness: 0.02,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.42,
    metalness: 0.72,
  });
  const startMat = new THREE.MeshStandardMaterial({
    map: chequeredTex,
    roughness: 0.62,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const gantrySignMat = new THREE.MeshStandardMaterial({
    map: gantrySignTex,
    roughness: 0.4,
    metalness: 0.1,
  });
  const gateSignMat = new THREE.MeshStandardMaterial({
    map: gateSignTex,
    roughness: 0.4,
    metalness: 0.1,
  });
  const lightPodMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  const disposables: THREE.BufferGeometry[] = [];
  const chunks: SpatialTrackChunk[] = [];
  const receiveShadow = !isSoftwareGl;

  // 1. Build chunked circuit loop meshes (48 samples ~ 240m per chunk for smooth distance culling)
  const SAMPLES_PER_CHUNK = 48;
  const totalSamples = index.samples.length;
  for (let start = 0; start < totalSamples; start += SAMPLES_PER_CHUNK) {
    const end = Math.min(totalSamples, start + SAMPLES_PER_CHUNK);
    const built = buildTrackChunkGeometries(index.samples, start, end);
    const chunkGroup = new THREE.Group();
    chunkGroup.name = `TrackChunk_${start}`;

    const addPart = (geo: THREE.BufferGeometry, mat: THREE.Material, castShad = false) => {
      if (geo.attributes.position.count === 0) {
        geo.dispose();
        return;
      }
      disposables.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = receiveShadow;
      mesh.castShadow = castShad && !isSoftwareGl && !isMobile;
      chunkGroup.add(mesh);
    };

    addPart(built.asphalt, asphaltMat);
    addPart(built.kerbs, kerbMat);
    addPart(built.runoff, concreteMat);
    addPart(built.gravel, gravelMat);
    addPart(built.grass, grassMat);
    addPart(built.walls, wallMat, true);
    addPart(built.lines, lineMat);

    root.add(chunkGroup);
    chunks.push({ group: chunkGroup, cx: built.cx, cz: built.cz, radius: built.radius });
  }

  // 2. Build chunked curved connector expressway & city link spurs
  const CONNECTOR_PTS_PER_CHUNK = 28;
  for (let b = 0; b < index.allConnectorPolylines.length; b++) {
    const poly = index.allConnectorPolylines[b];
    for (let start = 0; start < poly.length - 1; start += CONNECTOR_PTS_PER_CHUNK) {
      const end = Math.min(poly.length - 1, start + CONNECTOR_PTS_PER_CHUNK);
      const built = buildConnectorChunkGeometry(poly, start, end);
      const chunkGroup = new THREE.Group();
      chunkGroup.name = `ConnectorChunk_${b}_${start}`;

      const addPart = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
        if (geo.attributes.position.count === 0) {
          geo.dispose();
          return;
        }
        disposables.push(geo);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.receiveShadow = receiveShadow;
        chunkGroup.add(mesh);
      };

      addPart(built.asphalt, asphaltMat);
      addPart(built.line, lineMat);
      addPart(built.skirt, grassMat);

      root.add(chunkGroup);
      chunks.push({ group: chunkGroup, cx: built.cx, cz: built.cz, radius: built.radius });
    }
  }

  // 3. Start/Finish Chequered Strip (camber-matched world ribbon) + Overhead FIA Lights Gantry at samples[0]
  const s0 = index.samples[0];
  const sNext = index.samples[1] ?? s0;
  const sfPos: number[] = [];
  const sfUv: number[] = [];
  const sfIdx: number[] = [];
  const sfLats = [-s0.halfWidth, -s0.halfWidth * 0.5, 0, s0.halfWidth * 0.5, s0.halfWidth];
  const sfHalfLen = 1.6;
  const sfYBias = 0.045;
  for (let strip = 0; strip < 4; strip++) {
    const l0 = sfLats[strip];
    const l1 = sfLats[strip + 1];
    const y0 = interpYProf(s0.yProf, l0) + sfYBias;
    const y1 = interpYProf(s0.yProf, l1) + sfYBias;
    const slope = (sNext.wy - s0.wy) / Math.max(0.1, Math.hypot(sNext.wx - s0.wx, sNext.wz - s0.wz));
    const dyBack = -sfHalfLen * slope;
    const dyFwd = sfHalfLen * slope;
    addQuad(
      sfPos,
      sfUv,
      sfIdx,
      s0.wx + s0.rx * l0 - s0.tx * sfHalfLen,
      y0 + dyBack,
      s0.wz + s0.rz * l0 - s0.tz * sfHalfLen,
      s0.wx + s0.rx * l1 - s0.tx * sfHalfLen,
      y1 + dyBack,
      s0.wz + s0.rz * l1 - s0.tz * sfHalfLen,
      s0.wx + s0.rx * l1 + s0.tx * sfHalfLen,
      y1 + dyFwd,
      s0.wz + s0.rz * l1 + s0.tz * sfHalfLen,
      s0.wx + s0.rx * l0 + s0.tx * sfHalfLen,
      y0 + dyFwd,
      s0.wz + s0.rz * l0 + s0.tz * sfHalfLen,
      strip * 0.25,
      0,
      (strip + 1) * 0.25,
      1,
    );
  }
  const sfGeo = buildGeometryFromBuffers(sfPos, sfUv, sfIdx);
  disposables.push(sfGeo);
  const sfGroup = new THREE.Group();
  const sfMesh = new THREE.Mesh(sfGeo, startMat);
  sfMesh.receiveShadow = receiveShadow;
  sfGroup.add(sfMesh);
  root.add(sfGroup);
  chunks.push({ group: sfGroup, cx: s0.wx, cz: s0.wz, radius: 40 });

  const gantryGroup = new THREE.Group();

  const gantrySpan = s0.halfWidth * 2 + 4.4;
  const pillarGeo = new THREE.BoxGeometry(0.75, 6.2, 0.75);
  const beamGeo = new THREE.BoxGeometry(gantrySpan, 1.35, 0.9);
  const podGeo = new THREE.BoxGeometry(1.1, 0.52, 0.25);
  disposables.push(pillarGeo, beamGeo, podGeo);

  const leftPillar = new THREE.Mesh(pillarGeo, steelMat);
  leftPillar.position.set(-gantrySpan * 0.5 + 0.35, 3.1, 0);
  const rightPillar = new THREE.Mesh(pillarGeo, steelMat);
  rightPillar.position.set(gantrySpan * 0.5 - 0.35, 3.1, 0);
  const topBeam = new THREE.Mesh(beamGeo, gantrySignMat);
  topBeam.position.set(0, 5.75, 0);
  gantryGroup.add(leftPillar, rightPillar, topBeam);

  for (let p = -2; p <= 2; p++) {
    const pod = new THREE.Mesh(podGeo, lightPodMat);
    pod.position.set(p * 1.85, 4.75, 0);
    gantryGroup.add(pod);
  }

  const s0Yaw = Math.atan2(s0.tx, s0.tz);
  gantryGroup.position.set(s0.wx, s0.wy, s0.wz);
  gantryGroup.rotation.y = s0Yaw;
  root.add(gantryGroup);
  chunks.push({ group: gantryGroup, cx: s0.wx, cz: s0.wz, radius: 40 });

  // 4. Open Paddock Entry Gate Arch flanking samples[1073..1085] (never blocks drivable road!)
  const gateMid = index.samples[Math.floor((ENTRY_GATE_SAMPLE_START + ENTRY_GATE_SAMPLE_END) * 0.5)];
  const gateArch = new THREE.Group();
  const gateHalfSpan = 16.5;
  const gatePillarGeo = new THREE.BoxGeometry(1.2, 6.8, 1.2);
  const gateBannerGeo = new THREE.BoxGeometry(gateHalfSpan * 2 + 1.2, 1.8, 1.1);
  disposables.push(gatePillarGeo, gateBannerGeo);
  const gP1 = new THREE.Mesh(gatePillarGeo, steelMat);
  gP1.position.set(-gateHalfSpan, 3.4, 0);
  const gP2 = new THREE.Mesh(gatePillarGeo, steelMat);
  gP2.position.set(gateHalfSpan, 3.4, 0);
  const gBan = new THREE.Mesh(gateBannerGeo, gateSignMat);
  gBan.position.set(0, 6.4, 0);
  gateArch.add(gP1, gP2, gBan);

  const gateOutX = gateMid.wx + gateMid.rx * 28;
  const gateOutZ = gateMid.wz + gateMid.rz * 28;
  gateArch.position.set(gateOutX, index.entryGateCenter.y, gateOutZ);
  gateArch.rotation.y = Math.atan2(gateMid.rx, gateMid.rz);
  root.add(gateArch);
  chunks.push({ group: gateArch, cx: gateOutX, cz: gateOutZ, radius: 36 });

  const cullRadius = isMobile ? 560 : 980;
  let lastCullX = NaN;
  let lastCullZ = NaN;

  const update = (camX: number, camZ: number) => {
    if (Math.hypot(camX - lastCullX, camZ - lastCullZ) < 18) return;
    lastCullX = camX;
    lastCullZ = camZ;
    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      const maxD = cullRadius + ch.radius;
      const dx = camX - ch.cx;
      const dz = camZ - ch.cz;
      ch.group.visible = dx * dx + dz * dz <= maxD * maxD;
    }
  };

  return {
    index,
    root,
    sampleGround: (x: number, z: number, hintY?: number) => {
      const hit = sampleLibreCorsaGround(index, x, z, hintY);
      if (!hit) return null;
      return { y: hit.y, surface: hit.surface };
    },
    resolveCircle: (x: number, z: number, r: number, carY?: number) =>
      resolveLibreCorsaBarriers(index, x, z, r, carY),
    update,
    dispose: () => {
      parent.remove(root);
      for (const g of disposables) g.dispose();
      asphaltTex.dispose();
      kerbTex.dispose();
      concreteTex.dispose();
      gravelTex.dispose();
      grassTex.dispose();
      chequeredTex.dispose();
      gantrySignTex.dispose();
      gateSignTex.dispose();
      asphaltMat.dispose();
      kerbMat.dispose();
      concreteMat.dispose();
      gravelMat.dispose();
      grassMat.dispose();
      wallMat.dispose();
      lineMat.dispose();
      steelMat.dispose();
      startMat.dispose();
      gantrySignMat.dispose();
      gateSignMat.dispose();
      lightPodMat.dispose();
    },
  };
}
