import * as THREE from 'three';

const EXPLICIT_SKY_NAME_RE =
  /(?:^|[/_.\s-])(sky_?dome|sky_?box|sky_?sphere|sky_?bg|env_?sphere|world_?sphere|treehorizon|tree_?fon|atmosphere|backdrop|background)(?:$|[/_.\s-]|\d)/i;
const TOKEN_SKY_NAME_RE = /(?:^|[/_.\s-])(sky|horizon)(?:$|[/_.\s-]|\d)/i;

export function isSkyDomeOrBackdropName(
  fullName: string,
  matNames: string,
  stripSkyDomes = true,
): boolean {
  if (/background/i.test(fullName)) return true;
  if (!stripSkyDomes) return false;
  if (EXPLICIT_SKY_NAME_RE.test(fullName) || EXPLICIT_SKY_NAME_RE.test(matNames)) {
    return true;
  }
  if (TOKEN_SKY_NAME_RE.test(fullName) || TOKEN_SKY_NAME_RE.test(matNames)) {
    return true;
  }
  return false;
}

export interface SkyShellPieceInfo {
  id: number;
  box: THREE.Box3;
  size: THREE.Vector3;
  center: THREE.Vector3;
  isGroundOrRoad: boolean;
  isBackSide: boolean;
  isUnlitBasic: boolean;
  posAttr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null;
}

export function isGeometricSkyShellCandidate(
  piece: SkyShellPieceInfo,
  allPieces: readonly SkyShellPieceInfo[],
): boolean {
  const maxHoriz = Math.max(piece.size.x, piece.size.z);
  if (maxHoriz <= 45 || piece.size.y <= 12) return false;

  let enclosedCount = 0;
  const pMinX = piece.box.min.x + 2;
  const pMaxX = piece.box.max.x - 2;
  const pMinZ = piece.box.min.z + 2;
  const pMaxZ = piece.box.max.z - 2;

  for (let i = 0; i < allPieces.length; i++) {
    const other = allPieces[i];
    if (other.id === piece.id) continue;
    const oHoriz = Math.max(other.size.x, other.size.z);
    if (
      other.box.min.x >= pMinX &&
      other.box.max.x <= pMaxX &&
      other.box.min.z >= pMinZ &&
      other.box.max.z <= pMaxZ &&
      oHoriz <= maxHoriz * 0.82
    ) {
      enclosedCount++;
    }
  }

  const minEnclosed = allPieces.length <= 4 ? 1 : 2;
  if (enclosedCount < minEnclosed) return false;

  if ((piece.isBackSide || piece.isUnlitBasic) && maxHoriz >= 65 && piece.size.y >= 16) {
    return true;
  }

  const pos = piece.posAttr;
  if (!pos || pos.count < 12) return false;

  const stride = Math.max(1, Math.floor(pos.count / 160));
  let count = 0;
  let sumR3 = 0;
  let sumRXZ = 0;
  const r3List: number[] = [];
  const rXZList: number[] = [];

  for (let i = 0; i < pos.count; i += stride) {
    const dx = pos.getX(i) - piece.center.x;
    const dy = pos.getY(i) - piece.center.y;
    const dz = pos.getZ(i) - piece.center.z;
    const rXZ = Math.hypot(dx, dz);
    const r3 = Math.hypot(dx, dy, dz);
    sumR3 += r3;
    sumRXZ += rXZ;
    r3List.push(r3);
    rXZList.push(rXZ);
    count++;
  }
  if (count < 8) return false;

  const meanR3 = sumR3 / count;
  const meanRXZ = sumRXZ / count;
  let var3 = 0;
  let varXZ = 0;
  let innerVerts = 0;
  const innerCutoff = meanRXZ * 0.45;

  for (let i = 0; i < count; i++) {
    const d3 = r3List[i] - meanR3;
    const dxz = rXZList[i] - meanRXZ;
    var3 += d3 * d3;
    varXZ += dxz * dxz;
    if (rXZList[i] < innerCutoff) innerVerts++;
  }

  const std3 = Math.sqrt(var3 / count);
  const stdXZ = Math.sqrt(varXZ / count);
  const innerRatio = innerVerts / count;

  if (meanR3 > 25 && std3 / meanR3 < 0.26) {
    return true;
  }
  if (meanRXZ > 28 && piece.size.y > 14 && stdXZ / meanRXZ < 0.24 && innerRatio < 0.12) {
    return true;
  }
  return false;
}

export function distToBoxXZ(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  x: number,
  z: number,
): number {
  const dx = x < minX ? minX - x : x > maxX ? x - maxX : 0;
  const dz = z < minZ ? minZ - z : z > maxZ ? z - maxZ : 0;
  return Math.hypot(dx, dz);
}

export function isDistrictVisibleFromCamera(
  bounds: { clearMinX: number; clearMaxX: number; clearMinZ: number; clearMaxZ: number },
  camX: number,
  camZ: number,
  maxDist: number,
): boolean {
  return distToBoxXZ(bounds.clearMinX, bounds.clearMaxX, bounds.clearMinZ, bounds.clearMaxZ, camX, camZ) <= maxDist;
}

export function isChunkVisibleFromCamera(
  chunkWorldX: number,
  chunkWorldZ: number,
  chunkHalfSpan: number,
  camX: number,
  camZ: number,
  renderDist: number,
  isGroundOrRoad: boolean,
): boolean {
  const effectiveDist = (isGroundOrRoad ? Math.max(950, renderDist * 1.8) : Math.max(520, renderDist * 1.15)) + chunkHalfSpan;
  const dx = chunkWorldX - camX;
  const dz = chunkWorldZ - camZ;
  return dx * dx + dz * dz <= effectiveDist * effectiveDist;
}

export interface SpatialChunkPiece {
  key: string;
  centerX: number;
  centerZ: number;
  halfSpan: number;
  geometry: THREE.BufferGeometry;
}

export function splitGeometryIntoSpatialChunks(
  geo: THREE.BufferGeometry,
  chunkSize: number,
): SpatialChunkPiece[] {
  const pos = geo.attributes.position;
  if (!pos || pos.count < 3) return [];
  const safeChunkSize = Math.max(80, chunkSize);

  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  const nPos = nonIdx.attributes.position;
  const nNorm = nonIdx.attributes.normal;
  const nUv = nonIdx.attributes.uv;
  const nCol = nonIdx.attributes.color;

  interface Bucket {
    cx: number;
    cz: number;
    pos: number[];
    norm: number[];
    uv: number[];
    col: number[];
  }
  const buckets = new Map<string, Bucket>();

  for (let i = 0; i + 2 < nPos.count; i += 3) {
    const midX = (nPos.getX(i) + nPos.getX(i + 1) + nPos.getX(i + 2)) / 3;
    const midZ = (nPos.getZ(i) + nPos.getZ(i + 1) + nPos.getZ(i + 2)) / 3;
    const gx = Math.floor(midX / safeChunkSize);
    const gz = Math.floor(midZ / safeChunkSize);
    const key = `${gx}_${gz}`;
    let b = buckets.get(key);
    if (!b) {
      b = { cx: gx, cz: gz, pos: [], norm: [], uv: [], col: [] };
      buckets.set(key, b);
    }
    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      b.pos.push(nPos.getX(idx), nPos.getY(idx), nPos.getZ(idx));
      if (nNorm) b.norm.push(nNorm.getX(idx), nNorm.getY(idx), nNorm.getZ(idx));
      if (nUv) b.uv.push(nUv.getX(idx), nUv.getY(idx));
      if (nCol) {
        b.col.push(nCol.getX(idx), nCol.getY(idx), nCol.getZ(idx));
        if (nCol.itemSize === 4) b.col.push(nCol.getW(idx));
      }
    }
  }

  if (nonIdx !== geo) nonIdx.dispose();

  const out: SpatialChunkPiece[] = [];
  for (const [key, b] of buckets.entries()) {
    if (b.pos.length < 9) continue;
    const chunkGeo = new THREE.BufferGeometry();
    chunkGeo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    if (nNorm && b.norm.length > 0) {
      chunkGeo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
    }
    if (nUv && b.uv.length > 0) {
      chunkGeo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    }
    if (nCol && b.col.length > 0) {
      chunkGeo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, nCol.itemSize));
    }
    chunkGeo.computeBoundingBox();
    chunkGeo.computeBoundingSphere();
    const bb = chunkGeo.boundingBox;
    const centerX = bb ? (bb.min.x + bb.max.x) * 0.5 : (b.cx + 0.5) * safeChunkSize;
    const centerZ = bb ? (bb.min.z + bb.max.z) * 0.5 : (b.cz + 0.5) * safeChunkSize;
    const halfSpan = bb
      ? Math.max((bb.max.x - bb.min.x) * 0.5, (bb.max.z - bb.min.z) * 0.5)
      : safeChunkSize * 0.5;
    out.push({ key, centerX, centerZ, halfSpan, geometry: chunkGeo });
  }
  return out;
}

export function stripTriangleOutliersByBounds(
  geo: THREE.BufferGeometry,
  isOutlier: (x: number, y: number, z: number) => boolean,
): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  if (!pos || pos.count < 3) return geo;

  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const color = geo.attributes.color;

  const outPos: number[] = [];
  const outNorm: number[] = [];
  const outUv: number[] = [];
  const outCol: number[] = [];
  let stripped = false;

  for (let i = 0; i + 2 < pos.count; i += 3) {
    let keep = true;
    for (let k = 0; k < 3; k++) {
      if (isOutlier(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k))) {
        keep = false;
        break;
      }
    }
    if (!keep) {
      stripped = true;
      continue;
    }
    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      outPos.push(pos.getX(idx), pos.getY(idx), pos.getZ(idx));
      if (norm) outNorm.push(norm.getX(idx), norm.getY(idx), norm.getZ(idx));
      if (uv) outUv.push(uv.getX(idx), uv.getY(idx));
      if (color) {
        outCol.push(color.getX(idx), color.getY(idx), color.getZ(idx));
        if (color.itemSize === 4) outCol.push(color.getW(idx));
      }
    }
  }

  if (!stripped) return geo;
  geo.dispose();
  const clean = new THREE.BufferGeometry();
  clean.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  if (norm && outNorm.length > 0) clean.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
  if (uv && outUv.length > 0) clean.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  if (color && outCol.length > 0) {
    clean.setAttribute('color', new THREE.Float32BufferAttribute(outCol, color.itemSize));
  }
  return clean;
}

export function applyDistrictOutlierTrim(
  geo: THREE.BufferGeometry,
  dedupeKey: string,
): THREE.BufferGeometry {
  if (dedupeKey === 'london_city') {
    return stripTriangleOutliersByBounds(
      geo,
      (vx, vy, vz) => vy < -28 || vy > 340 || vx < -440 || vx > 440 || vz < -1220 || vz > 180,
    );
  }
  if (dedupeKey === 'russian_apt') {
    return stripTriangleOutliersByBounds(
      geo,
      (vx, _vy, vz) => vx < -12 || vx > 44 || vz < -18 || vz > 18,
    );
  }
  if (dedupeKey === 'old_parking_cpm') {
    return stripTriangleOutliersByBounds(geo, (_vx, vy, _vz) => vy < -25);
  }
  if (dedupeKey === 'diner') {
    return stripTriangleOutliersByBounds(geo, (_vx, vy, _vz) => vy < -2.5);
  }
  if (dedupeKey === 'army_menu_map') {
    return stripTriangleOutliersByBounds(
      geo,
      (vx, _vy, vz) => Math.abs(vx) > 215 || Math.abs(vz) > 215,
    );
  }
  return geo;
}

export function computeAutoNormalizationScale(
  box: THREE.Box3,
  autoTargetSpan?: number,
  minBuildHeight?: number,
): number {
  if (box.isEmpty()) return 1;
  const spanX = Math.max(0.01, box.max.x - box.min.x);
  const spanZ = Math.max(0.01, box.max.z - box.min.z);
  const height = Math.max(0.01, box.max.y - box.min.y);
  const maxHoriz = Math.max(spanX, spanZ);

  let scale = 1;
  if (typeof autoTargetSpan === 'number' && autoTargetSpan > 0) {
    scale = autoTargetSpan / maxHoriz;
  }
  if (typeof minBuildHeight === 'number' && minBuildHeight > 0 && height * scale < minBuildHeight) {
    scale = Math.max(scale, minBuildHeight / height);
  }
  return Math.max(0.05, Math.min(60, scale));
}

export interface DistrictSurfacePartInput {
  geometry: THREE.BufferGeometry;
  isRoadSurface: boolean;
}

const MAX_GRID_DIM = 64;
const MAX_CELLS_PER_PRIM = 25;
const MAX_SURFACE_TRIS = 80_000;
const MAX_WALL_SEGS = 48_000;

export class DistrictSurfaceSampler {
  private readonly minX: number;
  private readonly minZ: number;
  private readonly cellSize: number;
  private readonly cols: number;
  private readonly rows: number;
  private readonly cellOffsets: Int32Array;
  private readonly cellTris: Uint32Array;
  private readonly wideTris: Uint32Array;
  private readonly ax: Float32Array;
  private readonly ay: Float32Array;
  private readonly az: Float32Array;
  private readonly bx: Float32Array;
  private readonly by: Float32Array;
  private readonly bz: Float32Array;
  private readonly cx: Float32Array;
  private readonly cy: Float32Array;
  private readonly cz: Float32Array;
  private readonly isRoadArr: Uint8Array;
  private readonly hitOut = { y: 0, isRoad: false };

  constructor(
    parts: readonly DistrictSurfacePartInput[],
    maxSpan: number,
  ) {
    const triAx: number[] = [];
    const triAy: number[] = [];
    const triAz: number[] = [];
    const triBx: number[] = [];
    const triBy: number[] = [];
    const triBz: number[] = [];
    const triCx: number[] = [];
    const triCy: number[] = [];
    const triCz: number[] = [];
    const triRoad: number[] = [];

    let bMinX = Infinity;
    let bMaxX = -Infinity;
    let bMinZ = Infinity;
    let bMaxZ = -Infinity;

    // Pre-estimate total triangles to apply uniform stride if a raw mesh is huge
    let totalRawTris = 0;
    for (let p = 0; p < parts.length; p++) {
      const pos = parts[p].geometry.attributes.position;
      if (pos && pos.count >= 3) totalRawTris += Math.floor(pos.count / 3);
    }
    const triStride = totalRawTris > MAX_SURFACE_TRIS ? Math.ceil(totalRawTris / MAX_SURFACE_TRIS) : 1;

    for (let p = 0; p < parts.length; p++) {
      const part = parts[p];
      const pos = part.geometry.attributes.position;
      if (!pos || pos.count < 3) continue;

      const step = triStride * 3;
      for (let i = 0; i + 2 < pos.count; i += step) {
        if (triAx.length >= MAX_SURFACE_TRIS) break;
        const ax = pos.getX(i);
        const ay = pos.getY(i);
        const az = pos.getZ(i);
        const bx = pos.getX(i + 1);
        const by = pos.getY(i + 1);
        const bz = pos.getZ(i + 1);
        const cx = pos.getX(i + 2);
        const cy = pos.getY(i + 2);
        const cz = pos.getZ(i + 2);

        const ux = bx - ax;
        const uy = by - ay;
        const uz = bz - az;
        const vx = cx - ax;
        const vy = cy - ay;
        const vz = cz - az;

        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz);
        if (len < 1e-6) continue;
        const unitNy = ny / len;
        if (unitNy < 0.55) continue;

        triAx.push(ax);
        triAy.push(ay);
        triAz.push(az);
        triBx.push(bx);
        triBy.push(by);
        triBz.push(bz);
        triCx.push(cx);
        triCy.push(cy);
        triCz.push(cz);
        triRoad.push(part.isRoadSurface || unitNy >= 0.72 ? 1 : 0);

        const tMinX = Math.min(ax, bx, cx);
        const tMaxX = Math.max(ax, bx, cx);
        const tMinZ = Math.min(az, bz, cz);
        const tMaxZ = Math.max(az, bz, cz);
        if (tMinX < bMinX) bMinX = tMinX;
        if (tMaxX > bMaxX) bMaxX = tMaxX;
        if (tMinZ < bMinZ) bMinZ = tMinZ;
        if (tMaxZ > bMaxZ) bMaxZ = tMaxZ;
      }
    }

    const triCount = triAx.length;
    this.ax = new Float32Array(triAx);
    this.ay = new Float32Array(triAy);
    this.az = new Float32Array(triAz);
    this.bx = new Float32Array(triBx);
    this.by = new Float32Array(triBy);
    this.bz = new Float32Array(triBz);
    this.cx = new Float32Array(triCx);
    this.cy = new Float32Array(triCy);
    this.cz = new Float32Array(triCz);
    this.isRoadArr = new Uint8Array(triRoad);

    if (triCount === 0 || !Number.isFinite(bMinX)) {
      this.minX = 0;
      this.minZ = 0;
      this.cellSize = 10;
      this.cols = 1;
      this.rows = 1;
      this.cellOffsets = new Int32Array(2);
      this.cellTris = new Uint32Array(0);
      this.wideTris = new Uint32Array(0);
      return;
    }

    this.minX = bMinX - 0.5;
    this.minZ = bMinZ - 0.5;
    const spanX = Math.max(4, bMaxX - bMinX + 1);
    const spanZ = Math.max(4, bMaxZ - bMinZ + 1);
    const effectiveSpan = Math.max(maxSpan, spanX, spanZ);
    this.cellSize = Math.max(3.0, effectiveSpan / MAX_GRID_DIM);
    this.cols = Math.max(1, Math.min(MAX_GRID_DIM, Math.ceil(spanX / this.cellSize)));
    this.rows = Math.max(1, Math.min(MAX_GRID_DIM, Math.ceil(spanZ / this.cellSize)));
    const totalCells = this.cols * this.rows;
    const buckets: number[][] = Array.from({ length: totalCells }, () => []);
    const wide: number[] = [];

    for (let t = 0; t < triCount; t++) {
      const tMinX = Math.min(this.ax[t], this.bx[t], this.cx[t]);
      const tMaxX = Math.max(this.ax[t], this.bx[t], this.cx[t]);
      const tMinZ = Math.min(this.az[t], this.bz[t], this.cz[t]);
      const tMaxZ = Math.max(this.az[t], this.bz[t], this.cz[t]);
      const gx0 = Math.max(0, Math.min(this.cols - 1, Math.floor((tMinX - this.minX) / this.cellSize)));
      const gx1 = Math.max(0, Math.min(this.cols - 1, Math.floor((tMaxX - this.minX) / this.cellSize)));
      const gz0 = Math.max(0, Math.min(this.rows - 1, Math.floor((tMinZ - this.minZ) / this.cellSize)));
      const gz1 = Math.max(0, Math.min(this.rows - 1, Math.floor((tMaxZ - this.minZ) / this.cellSize)));
      const cellSpanCount = (gx1 - gx0 + 1) * (gz1 - gz0 + 1);
      if (cellSpanCount > MAX_CELLS_PER_PRIM) {
        wide.push(t);
        continue;
      }
      for (let gz = gz0; gz <= gz1; gz++) {
        const rowOff = gz * this.cols;
        for (let gx = gx0; gx <= gx1; gx++) {
          buckets[rowOff + gx].push(t);
        }
      }
    }

    this.wideTris = new Uint32Array(wide);
    this.cellOffsets = new Int32Array(totalCells + 1);
    let totalRefs = 0;
    for (let c = 0; c < totalCells; c++) {
      this.cellOffsets[c] = totalRefs;
      totalRefs += buckets[c].length;
    }
    this.cellOffsets[totalCells] = totalRefs;
    this.cellTris = new Uint32Array(totalRefs);
    for (let c = 0; c < totalCells; c++) {
      const list = buckets[c];
      let write = this.cellOffsets[c];
      for (let i = 0; i < list.length; i++) {
        this.cellTris[write++] = list[i];
      }
    }
  }

  public sampleAt(
    lx: number,
    lz: number,
    lHintY: number | undefined,
    localClimbTol: number,
    localDefaultFloorCap: number,
  ): { y: number; isRoad: boolean } | null {
    if (this.cellTris.length === 0 && this.wideTris.length === 0) return null;
    const gx = Math.floor((lx - this.minX) / this.cellSize);
    const gz = Math.floor((lz - this.minZ) / this.cellSize);
    if (gx < 0 || gx >= this.cols || gz < 0 || gz >= this.rows) return null;

    const cellIdx = gz * this.cols + gx;
    const start = this.cellOffsets[cellIdx];
    const end = this.cellOffsets[cellIdx + 1];
    if (start >= end && this.wideTris.length === 0) return null;

    const hasHint = typeof lHintY === 'number' && Number.isFinite(lHintY);
    const maxAllowedY = hasHint ? (lHintY as number) + localClimbTol : localDefaultFloorCap;

    let bestBelowY = -Infinity;
    let bestBelowRoad = false;
    let lowestY = Infinity;
    let lowestRoad = false;
    let found = false;

    const testTri = (t: number) => {
      const ax = this.ax[t];
      const az = this.az[t];
      const bx = this.bx[t];
      const bz = this.bz[t];
      const cx = this.cx[t];
      const cz = this.cz[t];

      const v0x = cx - ax;
      const v0z = cz - az;
      const v1x = bx - ax;
      const v1z = bz - az;
      const v2x = lx - ax;
      const v2z = lz - az;

      const dot00 = v0x * v0x + v0z * v0z;
      const dot01 = v0x * v1x + v0z * v1z;
      const dot02 = v0x * v2x + v0z * v2z;
      const dot11 = v1x * v1x + v1z * v1z;
      const dot12 = v1x * v2x + v1z * v2z;
      const denom = dot00 * dot11 - dot01 * dot01;
      if (Math.abs(denom) < 1e-8) return;

      const inv = 1 / denom;
      const u = (dot11 * dot02 - dot01 * dot12) * inv;
      const v = (dot00 * dot12 - dot01 * dot02) * inv;
      if (u < -0.002 || v < -0.002 || u + v > 1.002) return;

      const w = 1 - u - v;
      const y = w * this.ay[t] + v * this.by[t] + u * this.cy[t];
      const road = this.isRoadArr[t] === 1;
      found = true;

      if (y <= maxAllowedY && y > bestBelowY) {
        bestBelowY = y;
        bestBelowRoad = road;
      }
      if (y < lowestY) {
        lowestY = y;
        lowestRoad = road;
      }
    };

    for (let idx = start; idx < end; idx++) {
      testTri(this.cellTris[idx]);
    }
    for (let wIdx = 0; wIdx < this.wideTris.length; wIdx++) {
      testTri(this.wideTris[wIdx]);
    }

    if (!found) return null;
    if (bestBelowY > -Infinity) {
      this.hitOut.y = bestBelowY;
      this.hitOut.isRoad = bestBelowRoad;
      return this.hitOut;
    }
    this.hitOut.y = lowestY;
    this.hitOut.isRoad = lowestRoad;
    return this.hitOut;
  }
}

export class DistrictWallSampler {
  private readonly minX: number;
  private readonly minZ: number;
  private readonly cellSize: number;
  private readonly cols: number;
  private readonly rows: number;
  private readonly cellOffsets: Int32Array;
  private readonly cellSegs: Uint32Array;
  private readonly wideSegs: Uint32Array;
  private readonly x1: Float32Array;
  private readonly z1: Float32Array;
  private readonly x2: Float32Array;
  private readonly z2: Float32Array;
  private readonly minY: Float32Array;
  private readonly maxY: Float32Array;
  private readonly resolveOut: [number, number] = [0, 0];

  constructor(
    parts: readonly DistrictSurfacePartInput[],
    localWallMinHeight: number,
    maxSpan: number,
  ) {
    const sx1: number[] = [];
    const sz1: number[] = [];
    const sx2: number[] = [];
    const sz2: number[] = [];
    const sMinY: number[] = [];
    const sMaxY: number[] = [];

    let bMinX = Infinity;
    let bMaxX = -Infinity;
    let bMinZ = Infinity;
    let bMaxZ = -Infinity;

    let totalRawTris = 0;
    for (let p = 0; p < parts.length; p++) {
      if (parts[p].isRoadSurface) continue;
      const pos = parts[p].geometry.attributes.position;
      if (pos && pos.count >= 3) totalRawTris += Math.floor(pos.count / 3);
    }
    const triStride = totalRawTris > MAX_WALL_SEGS ? Math.ceil(totalRawTris / MAX_WALL_SEGS) : 1;

    for (let p = 0; p < parts.length; p++) {
      const part = parts[p];
      if (part.isRoadSurface) continue;
      const pos = part.geometry.attributes.position;
      if (!pos || pos.count < 3) continue;

      const step = triStride * 3;
      for (let i = 0; i + 2 < pos.count; i += step) {
        if (sx1.length >= MAX_WALL_SEGS) break;
        const ax = pos.getX(i);
        const ay = pos.getY(i);
        const az = pos.getZ(i);
        const bx = pos.getX(i + 1);
        const by = pos.getY(i + 1);
        const bz = pos.getZ(i + 1);
        const cx = pos.getX(i + 2);
        const cy = pos.getY(i + 2);
        const cz = pos.getZ(i + 2);

        const ux = bx - ax;
        const uy = by - ay;
        const uz = bz - az;
        const vx = cx - ax;
        const vy = cy - ay;
        const vz = cz - az;

        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz);
        if (len < 1e-6) continue;
        // Skip flat walkable floors/roofs
        if (Math.abs(ny / len) >= 0.48) continue;

        const tMinY = Math.min(ay, by, cy);
        const tMaxY = Math.max(ay, by, cy);
        // Ignore small stair risers and road kerbs so avatars/cars climb smoothly
        if (tMaxY - tMinY < localWallMinHeight) continue;

        // Pick longest XZ edge as the wall line segment
        const e01 = Math.hypot(bx - ax, bz - az);
        const e12 = Math.hypot(cx - bx, cz - bz);
        const e20 = Math.hypot(ax - cx, az - cz);
        let p1x = ax;
        let p1z = az;
        let p2x = bx;
        let p2z = bz;
        let bestEdge = e01;
        if (e12 > bestEdge) {
          bestEdge = e12;
          p1x = bx;
          p1z = bz;
          p2x = cx;
          p2z = cz;
        }
        if (e20 > bestEdge) {
          bestEdge = e20;
          p1x = cx;
          p1z = cz;
          p2x = ax;
          p2z = az;
        }
        if (bestEdge < 0.12) continue;

        sx1.push(p1x);
        sz1.push(p1z);
        sx2.push(p2x);
        sz2.push(p2z);
        sMinY.push(tMinY);
        sMaxY.push(tMaxY);

        const eMinX = Math.min(p1x, p2x);
        const eMaxX = Math.max(p1x, p2x);
        const eMinZ = Math.min(p1z, p2z);
        const eMaxZ = Math.max(p1z, p2z);
        if (eMinX < bMinX) bMinX = eMinX;
        if (eMaxX > bMaxX) bMaxX = eMaxX;
        if (eMinZ < bMinZ) bMinZ = eMinZ;
        if (eMaxZ > bMaxZ) bMaxZ = eMaxZ;
      }
    }

    const segCount = sx1.length;
    this.x1 = new Float32Array(sx1);
    this.z1 = new Float32Array(sz1);
    this.x2 = new Float32Array(sx2);
    this.z2 = new Float32Array(sz2);
    this.minY = new Float32Array(sMinY);
    this.maxY = new Float32Array(sMaxY);

    if (segCount === 0 || !Number.isFinite(bMinX)) {
      this.minX = 0;
      this.minZ = 0;
      this.cellSize = 10;
      this.cols = 1;
      this.rows = 1;
      this.cellOffsets = new Int32Array(2);
      this.cellSegs = new Uint32Array(0);
      this.wideSegs = new Uint32Array(0);
      return;
    }

    this.minX = bMinX - 0.5;
    this.minZ = bMinZ - 0.5;
    const spanX = Math.max(4, bMaxX - bMinX + 1);
    const spanZ = Math.max(4, bMaxZ - bMinZ + 1);
    const effectiveSpan = Math.max(maxSpan, spanX, spanZ);
    this.cellSize = Math.max(2.0, effectiveSpan / MAX_GRID_DIM);
    this.cols = Math.max(1, Math.min(MAX_GRID_DIM, Math.ceil(spanX / this.cellSize)));
    this.rows = Math.max(1, Math.min(MAX_GRID_DIM, Math.ceil(spanZ / this.cellSize)));
    const totalCells = this.cols * this.rows;
    const buckets: number[][] = Array.from({ length: totalCells }, () => []);
    const wide: number[] = [];

    for (let s = 0; s < segCount; s++) {
      const eMinX = Math.min(this.x1[s], this.x2[s]);
      const eMaxX = Math.max(this.x1[s], this.x2[s]);
      const eMinZ = Math.min(this.z1[s], this.z2[s]);
      const eMaxZ = Math.max(this.z1[s], this.z2[s]);
      const gx0 = Math.max(0, Math.min(this.cols - 1, Math.floor((eMinX - this.minX) / this.cellSize)));
      const gx1 = Math.max(0, Math.min(this.cols - 1, Math.floor((eMaxX - this.minX) / this.cellSize)));
      const gz0 = Math.max(0, Math.min(this.rows - 1, Math.floor((eMinZ - this.minZ) / this.cellSize)));
      const gz1 = Math.max(0, Math.min(this.rows - 1, Math.floor((eMaxZ - this.minZ) / this.cellSize)));
      const cellSpanCount = (gx1 - gx0 + 1) * (gz1 - gz0 + 1);
      if (cellSpanCount > MAX_CELLS_PER_PRIM) {
        wide.push(s);
        continue;
      }
      for (let gz = gz0; gz <= gz1; gz++) {
        const rowOff = gz * this.cols;
        for (let gx = gx0; gx <= gx1; gx++) {
          buckets[rowOff + gx].push(s);
        }
      }
    }

    this.wideSegs = new Uint32Array(wide);
    this.cellOffsets = new Int32Array(totalCells + 1);
    let totalRefs = 0;
    for (let c = 0; c < totalCells; c++) {
      this.cellOffsets[c] = totalRefs;
      totalRefs += buckets[c].length;
    }
    this.cellOffsets[totalCells] = totalRefs;
    this.cellSegs = new Uint32Array(totalRefs);
    for (let c = 0; c < totalCells; c++) {
      const list = buckets[c];
      let write = this.cellOffsets[c];
      for (let i = 0; i < list.length; i++) {
        this.cellSegs[write++] = list[i];
      }
    }
  }

  public resolveCircle(
    lx: number,
    lz: number,
    lr: number,
    lCarY: number | undefined,
    localBodyHeight: number,
    localStepClearance: number,
  ): [number, number] {
    if (this.cellSegs.length === 0 && this.wideSegs.length === 0) {
      this.resolveOut[0] = lx;
      this.resolveOut[1] = lz;
      return this.resolveOut;
    }

    let rx = lx;
    let rz = lz;
    const hasCarY = typeof lCarY === 'number' && Number.isFinite(lCarY);
    const rSq = lr * lr;

    const testSeg = (s: number) => {
      if (hasCarY) {
        if ((lCarY as number) > this.maxY[s] - localStepClearance) return;
        if ((lCarY as number) + localBodyHeight < this.minY[s]) return;
      }
      const x1 = this.x1[s];
      const z1 = this.z1[s];
      const dx = this.x2[s] - x1;
      const dz = this.z2[s] - z1;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 1e-8) return;

      let t = ((rx - x1) * dx + (rz - z1) * dz) / lenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;

      const qx = x1 + dx * t;
      const qz = z1 + dz * t;
      const ox = rx - qx;
      const oz = rz - qz;
      const dSq = ox * ox + oz * oz;
      if (dSq >= rSq) return;

      if (dSq > 1e-8) {
        const d = Math.sqrt(dSq);
        const inv = lr / d;
        rx = qx + ox * inv;
        rz = qz + oz * inv;
      } else {
        const len = Math.sqrt(lenSq);
        const nx = -dz / len;
        const nz = dx / len;
        rx = qx + nx * lr;
        rz = qz + nz * lr;
      }
    };

    for (let iter = 0; iter < 2; iter++) {
      const gx0 = Math.max(0, Math.min(this.cols - 1, Math.floor((rx - lr - this.minX) / this.cellSize)));
      const gx1 = Math.max(0, Math.min(this.cols - 1, Math.floor((rx + lr - this.minX) / this.cellSize)));
      const gz0 = Math.max(0, Math.min(this.rows - 1, Math.floor((rz - lr - this.minZ) / this.cellSize)));
      const gz1 = Math.max(0, Math.min(this.rows - 1, Math.floor((rz + lr - this.minZ) / this.cellSize)));

      for (let gz = gz0; gz <= gz1; gz++) {
        const rowOff = gz * this.cols;
        for (let gx = gx0; gx <= gx1; gx++) {
          const cellIdx = rowOff + gx;
          const start = this.cellOffsets[cellIdx];
          const end = this.cellOffsets[cellIdx + 1];
          for (let idx = start; idx < end; idx++) {
            testSeg(this.cellSegs[idx]);
          }
        }
      }
      for (let wIdx = 0; wIdx < this.wideSegs.length; wIdx++) {
        testSeg(this.wideSegs[wIdx]);
      }
    }

    this.resolveOut[0] = rx;
    this.resolveOut[1] = rz;
    return this.resolveOut;
  }
}
