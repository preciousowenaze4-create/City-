import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const EARTH_CIRCUMFERENCE = 40075016.686;
export const DATA_ZOOM = 14;
export const DAVIS_TILE_X = 2651;
export const DAVIS_TILE_Y = 6288;
export const DAVIS_ORIGIN_LAT = 38.54428;
export const DAVIS_ORIGIN_LON = -121.7438;
export const TILE_EXTENT = 4096;

export interface Rect2D {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export type Vec2Tuple = [number, number];
export type Vec3Tuple = [number, number, number];

export interface RoadSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
  s: number;
}

export const clamp = (x: number, a: number, b: number): number =>
  Math.max(a, Math.min(b, x));

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const damp = (a: number, b: number, lambda: number, dt: number): number =>
  lerp(a, b, 1 - Math.exp(-lambda * dt));

export function angleDelta(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function hash01(n: number): number {
  let h = (n ^ 61) ^ (n >>> 16);
  h = h + (h << 3);
  h = h ^ (h >>> 4);
  h = Math.imul(h, 0x27d4eb2d);
  h = h ^ (h >>> 15);
  return (h >>> 0) / 4294967296;
}

const clampLat = (lat: number): number =>
  Math.max(-85.05112878, Math.min(85.05112878, lat));

export function toMerc(lat: number, lon: number): [number, number] {
  const s = Math.sin((clampLat(lat) * Math.PI) / 180);
  return [(lon + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
}

export class GeoFrame {
  public readonly lat: number;
  public readonly lon: number;
  public readonly mx0: number;
  public readonly my0: number;
  public readonly scale: number;

  constructor(lat = DAVIS_ORIGIN_LAT, lon = DAVIS_ORIGIN_LON) {
    this.lat = lat;
    this.lon = lon;
    const [mx, my] = toMerc(lat, lon);
    this.mx0 = mx;
    this.my0 = my;
    this.scale = EARTH_CIRCUMFERENCE * Math.cos((lat * Math.PI) / 180);
  }

  public tileProjector(
    z: number,
    x: number,
    y: number,
    extent = TILE_EXTENT,
  ): (px: number, py: number) => Vec2Tuple {
    const n = 2 ** z;
    const k = this.scale / (n * extent);
    const ox = (x / n - this.mx0) * this.scale;
    const oz = (y / n - this.my0) * this.scale;
    return (px: number, py: number) => [ox + px * k, oz + py * k];
  }

  public tileRect(z: number, x: number, y: number): Rect2D {
    const n = 2 ** z;
    return {
      minX: (x / n - this.mx0) * this.scale,
      maxX: ((x + 1) / n - this.mx0) * this.scale,
      minZ: (y / n - this.my0) * this.scale,
      maxZ: ((y + 1) / n - this.my0) * this.scale,
    };
  }
}

export function bboxOf(pts: ReadonlyArray<Vec2Tuple>): Rect2D {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const x = pts[i][0];
    const z = pts[i][1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, minZ, maxX, maxZ };
}

export function rectsOverlap(a: Rect2D, b: Rect2D, pad = 0): boolean {
  return !(
    a.maxX < b.minX - pad ||
    a.minX > b.maxX + pad ||
    a.maxZ < b.minZ - pad ||
    a.minZ > b.maxZ + pad
  );
}

export function polyArea(ring: ReadonlyArray<Vec2Tuple>): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a * 0.5;
}

export function ensureCCW(ring: Vec2Tuple[]): Vec2Tuple[] {
  return polyArea(ring) < 0 ? [...ring].reverse() : ring;
}

export function pointInRing(x: number, z: number, ring: ReadonlyArray<Vec2Tuple>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const zi = ring[i][1];
    const xj = ring[j][0];
    const zj = ring[j][1];
    const intersect =
      zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointInShape(
  x: number,
  z: number,
  outer: ReadonlyArray<Vec2Tuple>,
  holes?: ReadonlyArray<ReadonlyArray<Vec2Tuple>>,
): boolean {
  if (!pointInRing(x, z, outer)) return false;
  if (holes) {
    for (let i = 0; i < holes.length; i++) {
      if (pointInRing(x, z, holes[i])) return false;
    }
  }
  return true;
}

export function closestOnSeg(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { x: number; z: number; d: number; t: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 1e-12 ? clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1) : 0;
  const x = ax + dx * t;
  const z = az + dz * t;
  return { x, z, d: Math.hypot(px - x, pz - z), t };
}

export function clipPolyline(pts: ReadonlyArray<Vec2Tuple>, rect: Rect2D): Vec2Tuple[][] {
  const out: Vec2Tuple[][] = [];
  let cur: Vec2Tuple[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    let t0 = 0;
    let t1 = 1;
    const checks: Array<[number, number]> = [
      [-dx, a[0] - rect.minX],
      [dx, rect.maxX - a[0]],
      [-dz, a[1] - rect.minZ],
      [dz, rect.maxZ - a[1]],
    ];
    let ok = true;
    for (let c = 0; c < 4; c++) {
      const p = checks[c][0];
      const q = checks[c][1];
      if (Math.abs(p) < 1e-12) {
        if (q < 0) {
          ok = false;
          break;
        }
      } else {
        const r = q / p;
        if (p < 0) {
          if (r > t1) {
            ok = false;
            break;
          }
          if (r > t0) t0 = r;
        } else {
          if (r < t0) {
            ok = false;
            break;
          }
          if (r < t1) t1 = r;
        }
      }
    }
    if (!ok || t1 <= t0) {
      if (cur.length > 1) out.push(cur);
      cur = [];
      continue;
    }
    const p0: Vec2Tuple = [a[0] + dx * t0, a[1] + dz * t0];
    const p1: Vec2Tuple = [a[0] + dx * t1, a[1] + dz * t1];
    if (cur.length === 0) {
      cur.push(p0, p1);
    } else {
      const last = cur[cur.length - 1];
      if (Math.hypot(last[0] - p0[0], last[1] - p0[1]) > 0.05) {
        if (cur.length > 1) out.push(cur);
        cur = [p0, p1];
      } else {
        cur.push(p1);
      }
    }
    if (t1 < 1) {
      if (cur.length > 1) out.push(cur);
      cur = [];
    }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

export function resamplePolyline(
  pts: ReadonlyArray<Vec2Tuple>,
  step: number,
): RoadSample[] {
  const out: RoadSample[] = [];
  if (pts.length < 2) return out;
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) continue;
    const tx = dx / len;
    const tz = dz / len;
    const segs = Math.max(1, Math.ceil(len / step));
    for (let j = 0; j < segs; j++) {
      const t = j / segs;
      out.push({
        x: a[0] + dx * t,
        z: a[1] + dz * t,
        tx,
        tz,
        s: total + len * t,
      });
    }
    total += len;
    if (i === pts.length - 2) {
      out.push({ x: b[0], z: b[1], tx, tz, s: total });
    }
  }
  return out;
}

export function offsetPolyline(
  pts: ReadonlyArray<Vec2Tuple>,
  d: number,
): Vec2Tuple[] {
  const n = pts.length;
  const out: Vec2Tuple[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[i];
    const c = pts[Math.min(n - 1, i + 1)];
    let dx1 = b[0] - a[0];
    let dz1 = b[1] - a[1];
    let l1 = Math.hypot(dx1, dz1);
    let dx2 = c[0] - b[0];
    let dz2 = c[1] - b[1];
    let l2 = Math.hypot(dx2, dz2);
    if (l1 < 1e-6) {
      dx1 = dx2;
      dz1 = dz2;
      l1 = l2;
    }
    if (l2 < 1e-6) {
      dx2 = dx1;
      dz2 = dz1;
      l2 = l1;
    }
    if (l1 < 1e-6) {
      out.push([b[0], b[1]]);
      continue;
    }
    const nx1 = -dz1 / l1;
    const nz1 = dx1 / l1;
    const nx2 = -dz2 / l2;
    const nz2 = dx2 / l2;
    let mx = nx1 + nx2;
    let mz = nz1 + nz2;
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-4) {
      out.push([b[0] + nx1 * d, b[1] + nz1 * d]);
      continue;
    }
    mx /= ml;
    mz /= ml;
    const dot = mx * nx1 + mz * nz1;
    const scale = dot > 0.35 ? clamp(1 / dot, 1, 2.2) : 1;
    out.push([b[0] + mx * d * scale, b[1] + mz * d * scale]);
  }
  return out;
}

export interface OrientedBox {
  cx: number;
  cz: number;
  ux: number;
  uz: number;
  vx: number;
  vz: number;
  hu: number;
  hv: number;
}

export function orientedBox(ring: ReadonlyArray<Vec2Tuple>): OrientedBox {
  let bestLen = 0;
  let ux = 1;
  let uz = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len > bestLen) {
      bestLen = len;
      ux = dx / len;
      uz = dz / len;
    }
  }
  const vx = -uz;
  const vz = ux;
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const x = ring[i][0];
    const z = ring[i][1];
    const u = x * ux + z * uz;
    const v = x * vx + z * vz;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const cu = (minU + maxU) * 0.5;
  const cv = (minV + maxV) * 0.5;
  let hu = (maxU - minU) * 0.5;
  let hv = (maxV - minV) * 0.5;
  if (hv > hu) {
    return {
      cx: ux * cu + vx * cv,
      cz: uz * cu + vz * cv,
      ux: vx,
      uz: vz,
      vx: -ux,
      vz: -uz,
      hu: hv,
      hv: hu,
    };
  }
  return {
    cx: ux * cu + vx * cv,
    cz: uz * cu + vz * cv,
    ux,
    uz,
    vx,
    vz,
    hu,
    hv,
  };
}

export class SpatialHash<T> {
  private readonly cell: number;
  private readonly map = new Map<string, T[]>();

  constructor(cell = 32) {
    this.cell = cell;
  }

  public insert(minX: number, minZ: number, maxX: number, maxZ: number, item: T): void {
    const c = this.cell;
    const x0 = Math.floor(minX / c);
    const x1 = Math.floor(maxX / c);
    const z0 = Math.floor(minZ / c);
    const z1 = Math.floor(maxZ / c);
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const k = `${x}:${z}`;
        let list = this.map.get(k);
        if (!list) {
          list = [];
          this.map.set(k, list);
        }
        list.push(item);
      }
    }
  }

  public near(x: number, z: number, r = 0): T[] {
    const c = this.cell;
    const x0 = Math.floor((x - r) / c);
    const x1 = Math.floor((x + r) / c);
    const z0 = Math.floor((z - r) / c);
    const z1 = Math.floor((z + r) / c);
    const seen = new Set<T>();
    const out: T[] = [];
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const list = this.map.get(`${ix}:${iz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          if (!seen.has(item)) {
            seen.add(item);
            out.push(item);
          }
        }
      }
    }
    return out;
  }

  public clear(): void {
    this.map.clear();
  }
}

export type OpenWorldMaterialKey =
  | 'grass'
  | 'pathGravel'
  | 'lot'
  | 'paving'
  | 'road'
  | 'sidewalk'
  | 'gravel'
  | 'stucco'
  | 'siding'
  | 'brick'
  | 'brick_light'
  | 'concrete'
  | 'metal'
  | 'shingles'
  | 'clay_tiles'
  | 'ogw_modern'
  | 'ogw_modern_alt'
  | 'ogw_stone'
  | 'ogw_render'
  | 'ogw_brick'
  | 'ogw_house'
  | 'ogw_shop'
  | 'ogw_shop_alt'
  | 'ogw_slate'
  | 'ogw_tiles'
  | 'ogw_zinc'
  | 'plain'
  | 'paint'
  | 'glass'
  | 'water';

export interface OpenWorldMaterialSet {
  materials: Record<OpenWorldMaterialKey, THREE.MeshStandardMaterial>;
  scales: Record<OpenWorldMaterialKey, number>;
  updateWater: (elapsed: number) => void;
  dispose: () => void;
}

function applyGroundLayerBias(mat: THREE.MeshStandardMaterial, layer: number): void {
  if (!layer) return;
  const rel = (layer * 0.0004).toFixed(5);
  const abs = (layer * 0.02).toFixed(3);
  mat.customProgramCacheKey = () => `ow-ground-layer-${layer}`;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      {
        float viewDist = length(mvPosition.xyz);
        float bias = ${rel} + ${abs} / max(viewDist, 0.5);
        mvPosition.xyz *= max(0.0, 1.0 - bias);
        gl_Position = projectionMatrix * mvPosition;
      }`,
    );
  };
}

export function createOpenWorldMaterials(
  maxAnisotropy: number,
  isIOS: boolean,
  isMobile: boolean,
  isSoftwareGl: boolean,
): OpenWorldMaterialSet {
  const loader = new THREE.TextureLoader();
  const disposables: Array<{ dispose: () => void }> = [];
  const loadedTex = new Map<string, THREE.Texture>();
  const aniso = isIOS ? 1 : Math.min(maxAnisotropy, isMobile ? 2 : 6);
  const useNormals = !isIOS && !isSoftwareGl;

  const loadTex = (name: string, kind: 'color' | 'normal'): THREE.Texture => {
    const key = `${name}:${kind}`;
    const existing = loadedTex.get(key);
    if (existing) return existing;
    const tex = loader.load(`/openworld/textures/${name}_${kind}.jpg`);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = aniso;
    if (kind === 'color') tex.colorSpace = THREE.SRGBColorSpace;
    loadedTex.set(key, tex);
    disposables.push(tex);
    return tex;
  };

  const loadFacadeTex = (file: string): THREE.Texture => {
    const key = `ogw:${file}`;
    const existing = loadedTex.get(key);
    if (existing) return existing;
    const tex = loader.load(`/opengeoworld/facades/${file}`);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = aniso;
    tex.colorSpace = THREE.SRGBColorSpace;
    loadedTex.set(key, tex);
    disposables.push(tex);
    return tex;
  };

  const makeTextured = (
    texName: string,
    roughness = 0.9,
    normalScale = 0.75,
    layer = 0,
  ): THREE.MeshStandardMaterial => {
    const mat = new THREE.MeshStandardMaterial({
      map: loadTex(texName, 'color'),
      normalMap: useNormals ? loadTex(texName, 'normal') : null,
      normalScale: new THREE.Vector2(normalScale, normalScale),
      vertexColors: true,
      roughness,
      metalness: 0,
      envMapIntensity: 0.42,
    });
    if (layer > 0) applyGroundLayerBias(mat, layer);
    disposables.push(mat);
    return mat;
  };

  const makeFacade = (
    file: string,
    roughness = 0.82,
    metalness = 0.04,
    envMapIntensity = 0.55,
  ): THREE.MeshStandardMaterial => {
    const mat = new THREE.MeshStandardMaterial({
      map: loadFacadeTex(file),
      vertexColors: true,
      roughness,
      metalness,
      envMapIntensity,
    });
    disposables.push(mat);
    return mat;
  };

  const plain = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
    metalness: 0,
    envMapIntensity: 0.42,
  });
  const paint = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0,
    envMapIntensity: 0.36,
  });
  applyGroundLayerBias(paint, 5);

  const glass = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.14,
    metalness: 0.22,
    envMapIntensity: 1.28,
  });

  const water = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.1,
    metalness: 0.1,
    envMapIntensity: 1.05,
  });
  const waveTime = { value: 0 };
  water.customProgramCacheKey = () => 'ow-water-ripples-1';
  water.onBeforeCompile = (sh) => {
    sh.uniforms.uWaveTime = waveTime;
    sh.vertexShader = 'varying vec2 vWaterXZ;\n' + sh.vertexShader;
    sh.vertexShader = sh.vertexShader.replace(
      '#include <project_vertex>',
      `vWaterXZ = (modelMatrix * vec4(transformed, 1.0)).xz;
      #include <project_vertex>
      {
        float viewDist = length(mvPosition.xyz);
        float bias = 0.00040 + 0.020 / max(viewDist, 0.5);
        mvPosition.xyz *= max(0.0, 1.0 - bias);
        gl_Position = projectionMatrix * mvPosition;
      }`,
    );
    sh.fragmentShader =
      'uniform float uWaveTime;\nvarying vec2 vWaterXZ;\n' + sh.fragmentShader;
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      `#include <normal_fragment_begin>
      vec2 ripple = vec2(
        cos(vWaterXZ.x * 1.7 + vWaterXZ.y * 0.6 + uWaveTime * 1.2),
        sin(vWaterXZ.y * 2.1 - vWaterXZ.x * 0.4 - uWaveTime * 0.9)
      );
      normal = normalize(normal + mat3(viewMatrix) * vec3(ripple.x, 0.0, ripple.y) * 0.045);`,
    );
  };
  disposables.push(plain, paint, glass, water);

  const materials: Record<OpenWorldMaterialKey, THREE.MeshStandardMaterial> = {
    grass: makeTextured('grass', 0.98, 0.55, 1),
    pathGravel: makeTextured('gravel', 0.98, 0.65, 2),
    lot: makeTextured('asphalt_light', 0.94, 0.7, 2),
    paving: makeTextured('paving', 0.9, 0.75, 2),
    road: makeTextured('asphalt', 0.92, 0.75, 3),
    sidewalk: makeTextured('sidewalk', 0.9, 0.65, 4),
    gravel: makeTextured('gravel', 0.98, 0.65, 0),
    stucco: makeTextured('stucco', 0.9, 0.45, 0),
    siding: makeTextured('siding', 0.88, 0.85, 0),
    brick: makeTextured('brick', 0.9, 0.85, 0),
    brick_light: makeTextured('brick_light', 0.9, 0.85, 0),
    concrete: makeTextured('concrete', 0.9, 0.5, 0),
    metal: makeTextured('metal', 0.58, 0.85, 0),
    shingles: makeTextured('shingles', 0.9, 0.85, 0),
    clay_tiles: makeTextured('clay_tiles', 0.88, 0.85, 0),
    ogw_modern: makeFacade('modern-1.jpg', 0.32, 0.25, 0.95),
    ogw_modern_alt: makeFacade('modern-3.jpg', 0.34, 0.22, 0.92),
    ogw_stone: makeFacade('stone-1.jpg', 0.86, 0.02, 0.45),
    ogw_render: makeFacade('render-2.jpg', 0.88, 0.02, 0.42),
    ogw_brick: makeFacade('brick-2.jpg', 0.88, 0.02, 0.4),
    ogw_house: makeFacade('house-render-1.jpg', 0.84, 0.03, 0.48),
    ogw_shop: makeFacade('shop-2.jpg', 0.62, 0.05, 0.55),
    ogw_shop_alt: makeFacade('shop-5.jpg', 0.62, 0.05, 0.55),
    ogw_slate: makeFacade('roof-slate.jpg', 0.82, 0.06, 0.48),
    ogw_tiles: makeFacade('roof-tiles.jpg', 0.82, 0.04, 0.45),
    ogw_zinc: makeFacade('roof-zinc.jpg', 0.55, 0.25, 0.72),
    plain,
    paint,
    glass,
    water,
  };

  const scales: Record<OpenWorldMaterialKey, number> = {
    grass: 4,
    pathGravel: 3,
    lot: 7,
    paving: 3,
    road: 7,
    sidewalk: 4.5,
    gravel: 3,
    stucco: 2.5,
    siding: 1.4,
    brick: 1.2,
    brick_light: 1.3,
    concrete: 3,
    metal: 3,
    shingles: 1.6,
    clay_tiles: 1.4,
    ogw_modern: 4.0,
    ogw_modern_alt: 4.0,
    ogw_stone: 3.4,
    ogw_render: 3.2,
    ogw_brick: 2.8,
    ogw_house: 3.4,
    ogw_shop: 4.2,
    ogw_shop_alt: 4.2,
    ogw_slate: 2.5,
    ogw_tiles: 2.4,
    ogw_zinc: 2.8,
    plain: 1,
    paint: 1,
    glass: 1,
    water: 1,
  };

  return {
    materials,
    scales,
    updateWater: (elapsed: number) => {
      waveTime.value = elapsed;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export class GeoBuilder {
  public readonly scale: number;
  private readonly pos: number[] = [];
  private readonly norm: number[] = [];
  private readonly col: number[] = [];
  private readonly uv: number[] = [];
  private uvFn: (x: number, y: number, z: number) => [number, number];

  constructor(scale = 1) {
    this.scale = scale;
    this.uvFn = (x, _y, z) => [x / this.scale, z / this.scale];
  }

  public uvPlanar(): this {
    const s = this.scale;
    this.uvFn = (x, _y, z) => [x / s, z / s];
    return this;
  }

  public uvWall(tx: number, tz: number): this {
    const s = this.scale;
    this.uvFn = (x, y, z) => [(x * tx + z * tz) / s, y / s];
    return this;
  }

  public uvAlong(tx: number, tz: number): this {
    const s = this.scale;
    const nx = -tz;
    const nz = tx;
    this.uvFn = (x, _y, z) => [(x * nx + z * nz) / s, (x * tx + z * tz) / s];
    return this;
  }

  public uvCustom(fn: (x: number, y: number, z: number) => [number, number]): this {
    this.uvFn = fn;
    return this;
  }

  public tri(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    x3: number,
    y3: number,
    z3: number,
    c: THREE.Color,
    nx: number,
    ny: number,
    nz: number,
  ): void {
    const l = Math.hypot(nx, ny, nz) || 1;
    const ux = nx / l;
    const uy = ny / l;
    const uz = nz / l;

    this.pos.push(x1, y1, z1, x2, y2, z2, x3, y3, z3);
    this.norm.push(ux, uy, uz, ux, uy, uz, ux, uy, uz);
    this.col.push(c.r, c.g, c.b, c.r, c.g, c.b, c.r, c.g, c.b);
    const u1 = this.uvFn(x1, y1, z1);
    const u2 = this.uvFn(x2, y2, z2);
    const u3 = this.uvFn(x3, y3, z3);
    this.uv.push(u1[0], u1[1], u2[0], u2[1], u3[0], u3[1]);
  }

  public quad(
    a: Vec3Tuple,
    b: Vec3Tuple,
    c: Vec3Tuple,
    d: Vec3Tuple,
    color: THREE.Color,
    n: Vec3Tuple,
  ): void {
    // Orient front face to match given normal n
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const abz = b[2] - a[2];
    const acx = c[0] - a[0];
    const acy = c[1] - a[1];
    const acz = c[2] - a[2];
    const cx = aby * acz - abz * acy;
    const cy = abz * acx - abx * acz;
    const cz = abx * acy - aby * acx;
    if (cx * n[0] + cy * n[1] + cz * n[2] >= 0) {
      this.tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], color, n[0], n[1], n[2]);
      this.tri(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], color, n[0], n[1], n[2]);
    } else {
      this.tri(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2], color, n[0], n[1], n[2]);
      this.tri(a[0], a[1], a[2], d[0], d[1], d[2], c[0], c[1], c[2], color, n[0], n[1], n[2]);
    }
  }

  public fillShape(
    outer: ReadonlyArray<Vec2Tuple>,
    holes: ReadonlyArray<ReadonlyArray<Vec2Tuple>>,
    y: number,
    c: THREE.Color,
    normalY = 1,
  ): void {
    if (outer.length < 3) return;
    const contour = outer.map((p) => new THREE.Vector2(p[0], p[1]));
    const holeVecs = holes.map((h) => h.map((p) => new THREE.Vector2(p[0], p[1])));
    const tris = THREE.ShapeUtils.triangulateShape(contour, holeVecs);
    const pts: Vec2Tuple[] = [...outer];
    for (let i = 0; i < holes.length; i++) {
      for (let j = 0; j < holes[i].length; j++) pts.push(holes[i][j]);
    }
    for (let i = 0; i < tris.length; i++) {
      const [i0, i1, i2] = tris[i];
      const p0 = pts[i0];
      const p1 = pts[i1];
      const p2 = pts[i2];
      if (!p0 || !p1 || !p2) continue;
      // Compute XZ cross product to guarantee triangle winds toward normalY
      const area2 = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
      // In Y-up coords (X right, Z forward), (b-a) x (c-a) has Y component = (bz-az)*(cx-ax) - (bx-ax)*(cz-az) = -area2
      const up = -area2;
      if ((normalY >= 0 && up >= 0) || (normalY < 0 && up <= 0)) {
        this.tri(p0[0], y, p0[1], p1[0], y, p1[1], p2[0], y, p2[1], c, 0, normalY, 0);
      } else {
        this.tri(p0[0], y, p0[1], p2[0], y, p2[1], p1[0], y, p1[1], c, 0, normalY, 0);
      }
    }
  }

  public build(): THREE.BufferGeometry | null {
    if (this.pos.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
}

export class MultiBuilder {
  private readonly matSet: OpenWorldMaterialSet;
  private readonly builders = new Map<OpenWorldMaterialKey, GeoBuilder>();

  constructor(matSet: OpenWorldMaterialSet) {
    this.matSet = matSet;
  }

  public get(key: OpenWorldMaterialKey): GeoBuilder {
    let b = this.builders.get(key);
    if (!b) {
      b = new GeoBuilder(this.matSet.scales[key] || 1);
      this.builders.set(key, b);
    }
    return b;
  }

  public buildMeshes(
    castShadow: boolean,
    receiveShadow: boolean,
  ): { meshes: THREE.Mesh[]; geos: THREE.BufferGeometry[] } {
    const meshes: THREE.Mesh[] = [];
    const geos: THREE.BufferGeometry[] = [];
    for (const [key, builder] of this.builders.entries()) {
      const geo = builder.build();
      if (!geo) continue;
      geo.computeBoundingSphere();
      geos.push(geo);
      const mesh = new THREE.Mesh(geo, this.matSet.materials[key]);
      const isGround =
        key === 'grass' ||
        key === 'pathGravel' ||
        key === 'lot' ||
        key === 'paving' ||
        key === 'road' ||
        key === 'sidewalk' ||
        key === 'paint' ||
        key === 'water';
      mesh.castShadow = castShadow && !isGround;
      mesh.receiveShadow = receiveShadow;
      meshes.push(mesh);
    }
    return { meshes, geos };
  }
}

export function mergeSimpleGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geos.length === 0) return null;
  if (geos.length === 1) return geos[0].clone();
  return mergeGeometries(geos, false);
}
