import * as THREE from 'three';
import { TextureSets } from '@vibe/engine/render';
import { MapWorld } from '@vibe/engine/world';
import { prepareMiamiData } from './samples/miami-drive/world.js';
import { loadOceanDriveDistrict } from './samples/city/ocean-drive.js';
import { streetPlan } from './samples/ocean-drive/world/hotels.js';
import { CROSS, CROSS_STREETS } from './samples/ocean-drive/world/layout.js';
import { mulberry32 } from './samples/ocean-drive/textures/noise.js';
import {
  CUSTOM_DISTRICTS,
  DISTRICT_CONNECTING_ROADS,
  MIAMI_WORLD_OFFSET,
  OCEAN_DRIVE_WORLD_OFFSET,
} from '../world/worldLayout';
import { classifyBuildingPinCategory } from '../world/mapNavigation';
import { carAudioEngine } from '../world/carAudioEngine';
import {
  createKnockableRoadProps,
  generatePropsAlongRoadPolylines,
} from '../world/knockableRoadProps';
import type { CityId } from '../world/spawnCatalog';
import { makeFurnitureGeometry } from './engine/world/Furniture.js';
import { mountLibreCorsaTrack } from '../world/libreCorsaTrack';
import { LIBRE_CORSA_TRACK_CENTER } from '../world/libreCorsaTrackMath';
import { getCityVegetationBudget } from '../world/renderClarity';

export type StreamRegionId = 'nyc' | 'miami' | 'ocean-drive' | 'rise-circuit';

export type RegionSurfaceTag = 'road' | 'sidewalk' | 'grass' | 'gravel' | 'water';

export interface RegionKnockedPropHit {
  type: string;
  kind: 'pole' | 'bollard' | 'hydrant' | 'cone' | 'barrier';
  hitX: number;
  hitY: number;
  hitZ: number;
  dragRatio: number;
  isMetallic?: boolean;
}

export interface RegionLandmark {
  name: string;
  x: number;
  z: number;
  h: number;
  color: string;
  group: string;
  district: string;
}

export interface StreamedRegionHandle {
  id: StreamRegionId;
  isMapWorld: boolean;
  group: THREE.Group;
  waterMesh: THREE.Object3D | null;
  groundAt: (x: number, z: number, hintY?: number) => number | null;
  surfaceAt: (x: number, z: number, hintY?: number) => RegionSurfaceTag | null;
  resolveCircle: (x: number, z: number, r: number, carY?: number) => [number, number];
  snapToRoad: (
    x: number,
    z: number,
    preferredYaw?: number,
    maxRadius?: number,
  ) => { x: number; z: number; yaw: number } | null;
  tryKnockPropAt: (
    x: number,
    z: number,
    r: number,
    velX: number,
    velZ: number,
    carY?: number,
  ) => RegionKnockedPropHit | null;
  warmAt: (x: number, z: number, budgetMs?: number) => { pending: number; building: number };
  syncTimeOfDay: (hours: number) => void;
  setSize: (width: number, height: number, pixelRatio: number) => void;
  update: (dt: number, elapsed: number, cam: THREE.Camera | null) => void;
  describeLocation: (x: number, z: number) => string | null;
  minimapRoads: Array<Array<[number, number]>>;
  minimapRoadClasses: string[];
  minimapBuildings: Array<Array<[number, number]>>;
  minimapLand: Array<Array<[number, number]>>;
  minimapParks: Array<Array<[number, number]>>;
  minimapWater: Array<Array<[number, number]>>;
  landmarks: RegionLandmark[];
  dispose: () => void;
}

export const STREAM_REGION_BOUNDS: Record<
  StreamRegionId,
  { minX: number; maxX: number; minZ: number; maxZ: number }
> = {
  nyc: { minX: -960, maxX: 980, minZ: -960, maxZ: 980 },
  miami: { minX: -1850, maxX: 1450, minZ: -3900, maxZ: -880 },
  'ocean-drive': { minX: -2150, maxX: -1440, minZ: -980, maxZ: 980 },
  'rise-circuit': { minX: -1450, maxX: 900, minZ: 680, maxZ: 2250 },
};

export function distToStreamRegionBounds(id: StreamRegionId, x: number, z: number): number {
  const b = STREAM_REGION_BOUNDS[id];
  const dx = Math.max(b.minX - x, 0, x - b.maxX);
  const dz = Math.max(b.minZ - z, 0, z - b.maxZ);
  return Math.hypot(dx, dz);
}

export function cityIdToInitialStreamRegion(cityId: CityId): StreamRegionId | null {
  if (cityId === 'nyc') return 'nyc';
  if (cityId === 'miami') return 'miami';
  if (cityId === 'ocean-drive') return 'ocean-drive';
  if (cityId === 'rise-circuit') return 'rise-circuit';
  if (cityId === 'metropolis') return null;
  return null;
}

export interface RegionLoadContext {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  camera: THREE.Camera;
  maxAnisotropy: number;
  isIOS: boolean;
  isMobile: boolean;
  isSoftwareGl: boolean;
  isSmartTv: boolean;
  desk: boolean;
  initialTimeOfDay: number;
  warmOrigin?: { x: number; z: number; yaw?: number };
  sharedEnv: THREE.Texture | null;
  onProgress?: (fraction: number, label?: string) => void;
}

export function pushCircleOutAabb(
  cx: number,
  cz: number,
  r: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): [number, number] {
  const qx = Math.max(minX, Math.min(maxX, cx));
  const qz = Math.max(minZ, Math.min(maxZ, cz));
  const dx = cx - qx;
  const dz = cz - qz;
  const dSq = dx * dx + dz * dz;
  if (dSq >= r * r) return [cx, cz];
  if (dSq > 1e-6) {
    const d = Math.sqrt(dSq);
    return [qx + (dx / d) * r, qz + (dz / d) * r];
  }
  const penL = cx - minX;
  const penR = maxX - cx;
  const penT = cz - minZ;
  const penB = maxZ - cz;
  const m = Math.min(penL, penR, penT, penB);
  if (m === penL) return [minX - r, cz];
  if (m === penR) return [maxX + r, cz];
  if (m === penT) return [cx, minZ - r];
  return [cx, maxZ + r];
}

interface OdColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
  obb?: {
    cx: number;
    cz: number;
    hx: number;
    hz: number;
    cos: number;
    sin: number;
  };
}

function pushCircleOutObb(
  cx: number,
  cz: number,
  r: number,
  obb: NonNullable<OdColliderBox['obb']>,
): [number, number] {
  const dx = cx - obb.cx;
  const dz = cz - obb.cz;
  const lx = dx * obb.cos - dz * obb.sin;
  const lz = dx * obb.sin + dz * obb.cos;
  const [px, pz] = pushCircleOutAabb(lx, lz, r, -obb.hx, obb.hx, -obb.hz, obb.hz);
  if (px === lx && pz === lz) return [cx, cz];
  const dlx = px - lx;
  const dlz = pz - lz;
  return [cx + dlx * obb.cos + dlz * obb.sin, cz - dlx * obb.sin + dlz * obb.cos];
}

const MATERIAL_TEX_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'bumpMap',
  'alphaMap',
  'lightMap',
  'displacementMap',
  'clearcoatMap',
  'clearcoatRoughnessMap',
  'clearcoatNormalMap',
  'specularMap',
  'specularColorMap',
  'transmissionMap',
  'thicknessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'gradientMap',
] as const;

export function disposeTextureSafe(
  tex: unknown,
  disposedTex: Set<THREE.Texture>,
  sharedEnv: THREE.Texture | null,
): void {
  if (!tex || !(tex instanceof THREE.Texture)) return;
  if (tex === sharedEnv || disposedTex.has(tex)) return;
  disposedTex.add(tex);
  try {
    const img = tex.image as { close?: () => void } | undefined;
    tex.dispose();
    if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) {
      img.close();
    }
  } catch {
    // Ignore already-closed textures
  }
}

export function disposeMaterialTree(
  mat: unknown,
  disposedMat: Set<THREE.Material>,
  disposedTex: Set<THREE.Texture>,
  sharedEnv: THREE.Texture | null,
): void {
  if (!mat || !(mat instanceof THREE.Material) || disposedMat.has(mat)) return;
  disposedMat.add(mat);
  const rec = mat as unknown as Record<string, unknown>;
  for (const key of MATERIAL_TEX_KEYS) {
    disposeTextureSafe(rec[key], disposedTex, sharedEnv);
  }
  const uniforms = rec.uniforms as Record<string, { value?: unknown }> | undefined;
  if (uniforms && typeof uniforms === 'object') {
    for (const u of Object.values(uniforms)) {
      if (u && u.value) disposeTextureSafe(u.value, disposedTex, sharedEnv);
    }
  }
  try {
    mat.dispose();
  } catch {
    // Ignore
  }
}

export function disposeDetachedGroup(
  group: THREE.Object3D | null | undefined,
  parent: THREE.Object3D,
  sharedEnv: THREE.Texture | null,
  disposedTex: Set<THREE.Texture>,
  disposedMat: Set<THREE.Material>,
): void {
  if (!group) return;
  parent.remove(group);
  const disposedGeo = new Set<THREE.BufferGeometry>();
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !disposedGeo.has(mesh.geometry)) {
      disposedGeo.add(mesh.geometry);
      try {
        mesh.geometry.dispose();
      } catch {
        // Ignore
      }
    }
    const mats = mesh.material
      ? Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material]
      : [];
    for (const m of mats) {
      disposeMaterialTree(m, disposedMat, disposedTex, sharedEnv);
    }
  });
}

export function disposeNestedTextures(
  obj: unknown,
  disposedTex: Set<THREE.Texture>,
  sharedEnv: THREE.Texture | null,
  visited: Set<unknown>,
  depth = 0,
): void {
  if (!obj || typeof obj !== 'object' || depth > 4 || visited.has(obj)) return;
  visited.add(obj);
  if (obj instanceof THREE.Texture) {
    disposeTextureSafe(obj, disposedTex, sharedEnv);
    return;
  }
  if (Array.isArray(obj)) {
    for (const item of obj) disposeNestedTextures(item, disposedTex, sharedEnv, visited, depth + 1);
    return;
  }
  for (const val of Object.values(obj as Record<string, unknown>)) {
    disposeNestedTextures(val, disposedTex, sharedEnv, visited, depth + 1);
  }
}

function polyOverlapsWorldBox(
  pts: Array<[number, number]> | undefined,
  shiftX: number,
  shiftZ: number,
  box: { minX: number; maxX: number; minZ: number; maxZ: number },
): boolean {
  if (!pts || pts.length === 0) return false;
  let pMinX = Infinity;
  let pMaxX = -Infinity;
  let pMinZ = Infinity;
  let pMaxZ = -Infinity;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < pts.length; i++) {
    const wx = pts[i][0] - shiftX;
    const wz = pts[i][1] - shiftZ;
    if (wx < pMinX) pMinX = wx;
    if (wx > pMaxX) pMaxX = wx;
    if (wz < pMinZ) pMinZ = wz;
    if (wz > pMaxZ) pMaxZ = wz;
    cx += wx;
    cz += wz;
  }
  cx /= pts.length;
  cz /= pts.length;
  if (cx >= box.minX && cx <= box.maxX && cz >= box.minZ && cz <= box.maxZ) {
    return true;
  }
  return !(pMaxX < box.minX || pMinX > box.maxX || pMaxZ < box.minZ || pMinZ > box.maxZ);
}

function prepareMapWorldRegionData(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  map: any,
  isolatedCity: 'nyc' | 'miami',
): void {
  if (isolatedCity === 'nyc') {
    const metroBox = CUSTOM_DISTRICTS.find((d) => d.id === 'metropolis');
    const clearBoxes = metroBox
      ? [
          {
            minX: metroBox.clearMinX,
            maxX: metroBox.clearMaxX,
            minZ: metroBox.clearMinZ,
            maxZ: metroBox.clearMaxZ,
          },
        ]
      : [];

    if (clearBoxes.length > 0) {
      map.buildings = map.buildings.filter(
        (b: { p?: Array<[number, number]> }) =>
          !clearBoxes.some((box) => polyOverlapsWorldBox(b?.p, 0, 0, box)),
      );
      const overlapsBox = (p: { p?: Array<[number, number]> } | undefined) =>
        clearBoxes.some((box) => polyOverlapsWorldBox(p?.p, 0, 0, box));
      map.parks = map.parks.filter((p: { p?: Array<[number, number]> }) => !overlapsBox(p));
      map.water = map.water.filter((w: { p?: Array<[number, number]> }) => !overlapsBox(w));
      map.piers = map.piers.filter((p: { p?: Array<[number, number]> }) => !overlapsBox(p));
      map.parking = map.parking.filter((p: { p?: Array<[number, number]> }) => !overlapsBox(p));
      map.plazas = map.plazas.filter((p: { p?: Array<[number, number]> }) => !overlapsBox(p));
    }

    const isPropBlocked = (pt: [number, number]): boolean => {
      const wx = pt[0];
      const wz = pt[1];
      return (
        wz >= 736 &&
        wz <= 820 &&
        (Math.abs(wx - 588.9) <= 22 || Math.abs(wx - 245.2) <= 20)
      );
    };
    map.trees = map.trees.filter((t: [number, number]) => !isPropBlocked(t));
    map.signals = map.signals.filter((s: [number, number]) => !isPropBlocked(s));
    map.lamps = map.lamps.filter((l: [number, number]) => !isPropBlocked(l));
    map.roads = map.roads.filter((r: { p?: Array<[number, number]> }) => Boolean(r?.p && r.p.length >= 2));

    const existingLand = Array.isArray(map.land)
      ? map.land.filter((l: { p?: Array<[number, number]> }) => l && Array.isArray(l.p) && l.p.length >= 3)
      : [];
    map.land = [
      ...existingLand,
      {
        p: [
          [-860, -860],
          [940, -860],
          [940, 940],
          [-860, 940],
        ],
      },
      {
        p: [
          [72, -940],
          [112, -940],
          [112, -740],
          [72, -740],
        ],
      },
      {
        p: [
          [-940, 2],
          [-740, 2],
          [-740, 46],
          [-940, 46],
        ],
      },
    ];
    map.outer = Math.max(Number(map.outer) || 3200, 3600);

    for (const seg of DISTRICT_CONNECTING_ROADS) {
      if (!seg.points || seg.points.length < 2) continue;
      const firstZ = seg.points[0][1];
      const firstX = seg.points[0][0];
      if (firstZ < -980 || firstX < -960 || firstX > 960) continue;
      map.roads.push({
        p: seg.points.map(([wx, wz]): [number, number] => [wx, wz]),
        c: seg.roadClass,
        l: seg.lanes,
        n: seg.name,
        _district: 'nyc',
      });
    }
  } else {
    const existingLand = Array.isArray(map.land)
      ? map.land.filter((l: { p?: Array<[number, number]> }) => l && Array.isArray(l.p) && l.p.length >= 3)
      : [];
    map.land = [
      ...existingLand,
      {
        p: [
          [72, -1320],
          [112, -1320],
          [112, -1080],
          [72, -1080],
        ],
      },
      {
        p: [
          [-1720, -1696],
          [-1260, -1696],
          [-1260, -1654],
          [-1720, -1654],
        ],
      },
      {
        p: [
          [818, -2485],
          [862, -2485],
          [862, -1180],
          [818, -1180],
        ],
      },
      {
        p: [
          [580, -2485],
          [862, -2485],
          [862, -2442],
          [580, -2442],
        ],
      },
    ];
    map.outer = Math.max(Number(map.outer) || 4400, 4800);

    for (const seg of DISTRICT_CONNECTING_ROADS) {
      if (!seg.points || seg.points.length < 2) continue;
      const minZ = Math.min(...seg.points.map((p) => p[1]));
      if (minZ > -980) continue;
      map.roads.push({
        p: seg.points.map(([wx, wz]): [number, number] => [wx, wz]),
        c: seg.roadClass,
        l: seg.lanes,
        n: seg.name,
        _district: 'miami',
      });
    }
  }

  if (Array.isArray(map.buildings)) {
    const kept: Array<{ p?: Array<[number, number]>; h?: number; mh?: number; t?: string }> = [];
    for (let i = 0; i < map.buildings.length; i++) {
      const b = map.buildings[i];
      if (!b) continue;
      const h = Number(b.h) || 0;
      const mh = Number(b.mh) || 0;
      if (mh > 0.5) {
        if (b.t === 'roof' && h - mh <= 3.0) {
          continue;
        }
        b.mh = 0;
      }
      kept.push(b);
    }
    map.buildings = kept;
  }
}

export async function loadMapWorldRegion(
  regionId: 'nyc' | 'miami',
  ctx: RegionLoadContext,
): Promise<StreamedRegionHandle> {
  const isMiamiOnly = regionId === 'miami';
  const base = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/');
  TextureSets.configure({
    base: `${base}nyc/textures-512/`,
    manifestIds: true,
    basisPath: `${base}miami/basis/`,
    proceduralWorkers: ctx.desk ? 2 : 1,
    maxAnisotropy: ctx.isSoftwareGl || ctx.isSmartTv ? 1 : Math.min(8, ctx.maxAnisotropy),
  });

  const prevFog = ctx.scene.fog;
  const prevEnv = ctx.scene.environment;
  const prevEnvIntensity = ctx.scene.environmentIntensity;

  ctx.onProgress?.(0.05, isMiamiOnly ? 'Loading Miami Beach' : 'Loading Midtown NYC');
  const cityUrl = isMiamiOnly ? `${base}miami/map/city.json` : `${base}nyc/map/city.json`;
  const cityRes = await fetch(cityUrl);
  if (!cityRes.ok) throw new Error(`Failed to load ${cityUrl}: HTTP ${cityRes.status}`);
  const rawCityJson = await cityRes.json();
  ctx.onProgress?.(0.16, isMiamiOnly ? 'Preparing Miami Beach' : 'Preparing Midtown NYC');

  const miamiDx = MIAMI_WORLD_OFFSET.dx;
  const miamiDz = MIAMI_WORLD_OFFSET.dz;
  const shiftPt = (p: [number, number] | undefined, dx: number, dz: number) => {
    if (!p) return;
    p[0] += dx;
    p[1] += dz;
  };
  const shiftRing = (ring: Array<[number, number]> | undefined, dx: number, dz: number) => {
    if (!Array.isArray(ring)) return;
    for (let i = 0; i < ring.length; i++) shiftPt(ring[i], dx, dz);
  };
  const shiftPoly = (
    poly: { p?: Array<[number, number]>; hl?: Array<Array<[number, number]>> } | undefined,
    dx: number,
    dz: number,
  ) => {
    if (!poly) return;
    shiftRing(poly.p, dx, dz);
    if (Array.isArray(poly.hl)) {
      for (let i = 0; i < poly.hl.length; i++) shiftRing(poly.hl[i], dx, dz);
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const map: any = isMiamiOnly ? (prepareMiamiData(rawCityJson) as any) : (rawCityJson as any);
  map.source = isMiamiOnly ? 'miami' : 'nyc';
  map.buildings = Array.isArray(map.buildings) ? map.buildings : [];
  map.roads = Array.isArray(map.roads) ? map.roads : [];
  map.water = Array.isArray(map.water) ? map.water : [];
  map.land = Array.isArray(map.land) ? map.land : [];
  map.piers = Array.isArray(map.piers) ? map.piers : [];
  map.parks = Array.isArray(map.parks) ? map.parks : [];
  map.parking = Array.isArray(map.parking) ? map.parking : [];
  map.plazas = Array.isArray(map.plazas) ? map.plazas : [];
  map.rail = Array.isArray(map.rail) ? map.rail : [];
  map.trees = Array.isArray(map.trees) ? map.trees : [];
  map.signals = Array.isArray(map.signals) ? map.signals : [];
  map.lamps = Array.isArray(map.lamps) ? map.lamps : [];

  const miamiRoadSet = new Set<string>();
  if (isMiamiOnly) {
    for (const b of map.buildings) {
      if (!b?.p || b.p.length < 3) continue;
      shiftPoly(b, miamiDx, miamiDz);
      b._district = 'miami';
    }
    for (const r of map.roads) {
      if (!r?.p) continue;
      shiftRing(r.p, miamiDx, miamiDz);
      r._district = 'miami';
      if (r.n) miamiRoadSet.add(r.n);
    }
    for (const key of ['water', 'piers', 'parks', 'parking', 'plazas'] as const) {
      for (const poly of map[key]) {
        if (poly) shiftPoly(poly, miamiDx, miamiDz);
      }
    }
    for (const L of map.land) {
      if (L?.p && L.p.length >= 3) shiftPoly(L, miamiDx, miamiDz);
    }
    for (const rl of map.rail) {
      if (rl?.p) shiftRing(rl.p, miamiDx, miamiDz);
    }
    for (const key of ['trees', 'signals', 'lamps'] as const) {
      for (const pt of map[key]) {
        if (pt) shiftPt(pt, miamiDx, miamiDz);
      }
    }
    map.bounds = { ...STREAM_REGION_BOUNDS.miami };
  } else {
    map.bounds = { ...STREAM_REGION_BOUNDS.nyc };
  }

  prepareMapWorldRegionData(map, regionId);

  const extractedNamedBuildings: RegionLandmark[] = [];
  const rawNamedCands: Array<RegionLandmark & { score: number }> = [];
  for (const b of map.buildings || []) {
    if (!b || !b.n || !Array.isArray(b.p) || b.p.length < 3) continue;
    const cleanName = String(b.n).trim();
    if (!cleanName || cleanName.length > 34) continue;
    let cx = 0;
    let cz = 0;
    for (let k = 0; k < b.p.length; k++) {
      cx += b.p[k][0];
      cz += b.p[k][1];
    }
    cx /= b.p.length;
    cz /= b.p.length;
    const h = Number(b.h) || 12;
    const cat = classifyBuildingPinCategory(String(b.t || ''), h);
    const boost =
      cat.group === 'hotel'
        ? 50
        : cat.group === 'civic'
          ? 44
          : cat.group === 'tower'
            ? 38
            : cat.group === 'commercial'
              ? 24
              : 18;
    rawNamedCands.push({
      name: cleanName,
      x: cx,
      z: cz,
      h,
      color: cat.color,
      group: cat.group,
      district: b._district || regionId,
      score: h + boost,
    });
  }
  rawNamedCands.sort((a, b) => b.score - a.score);
  for (let i = 0; i < rawNamedCands.length && extractedNamedBuildings.length < 135; i++) {
    const c = rawNamedCands[i];
    if (extractedNamedBuildings.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 72)) continue;
    extractedNamedBuildings.push({
      name: c.name,
      x: c.x,
      z: c.z,
      h: c.h,
      color: c.color,
      group: c.group,
      district: c.district,
    });
  }

  const vegBudget = getCityVegetationBudget({
    desk: ctx.desk,
    isIOS: ctx.isIOS,
    isSmartTv: ctx.isSmartTv,
  });

  TextureSets.resetStats();
  const world = new MapWorld({
    scene: ctx.scene,
    renderer: ctx.renderer,
    data: { map, farlandUrl: false },
    terrain: false,
    filler: false,
    skipAtmosphere: true,
    timeOfDay: ctx.initialTimeOfDay,
    atmosphere: { camera: ctx.camera },
    spawn: {
      at: isMiamiOnly ? { x: 666.6, z: -2557.8, heading: 2.948 } : { x: 0, z: 0, heading: 0 },
    },
    buildings: {
      fastGlass: ctx.isSoftwareGl || ctx.isSmartTv || !ctx.desk,
      castShadow: ctx.desk && !ctx.isSmartTv,
      lodDist: ctx.isSmartTv ? 72 : ctx.desk ? 240 : ctx.isIOS ? 105 : 125,
      detailFloors: ctx.desk && !ctx.isSmartTv ? 4 : 0,
      style: {
        oldProb: () => 0.35,
        victorianProb: () => 0.02,
        storeProb: { prewar: 0.9, other: 0.8, curtain: 0.75, anyType: true },
        storeDressing: false,
      },
    },
    shore: {
      dressing: ctx.desk && !ctx.isSmartTv,
    },
    chunk: ctx.desk
      ? undefined
      : ctx.isSmartTv
        ? { buildings: 320, structures: 480, ground: 640 }
        : { buildings: 640, structures: 900, ground: 1200 },
    props: {
      parkedCars: false,
      castShadow: ctx.desk && !ctx.isSmartTv,
      signAtlasSize: ctx.isSmartTv ? 256 : ctx.desk ? 2048 : ctx.isIOS ? 512 : 1024,
      streets: {
        boulevard: () => true,
        lampStyle: (name: string) => (/^Ocean Drive$/.test(name) ? 'acorn' : null),
      },
    },
    vegetation: {
      ...(miamiRoadSet.size
        ? {
            rules: [
              {
                road: (name: string) => miamiRoadSet.has(name),
                species: 'palm',
                share: 0.86,
                other: 'round',
                radius: 40,
              },
            ],
          }
        : {}),
      impostors: ctx.desk && !ctx.isSmartTv,
      nearMax: vegBudget.nearMax,
      atlasSize: vegBudget.atlasSize,
      maxShrubs: vegBudget.maxShrubs,
      maxGrass: vegBudget.maxGrass,
    },
    traffic: false,
    streaming: {
      radius: ctx.isSmartTv ? 120 : ctx.desk ? 480 : ctx.isIOS ? 165 : 200,
      spawnRadius: ctx.isSmartTv ? 56 : ctx.desk ? 180 : 85,
      fillerRadius: 0,
      keep: ctx.isSmartTv ? 14 : ctx.desk ? 180 : ctx.isIOS ? 40 : 60,
      maxReach: ctx.isSmartTv ? 68 : ctx.desk ? 240 : ctx.isIOS ? 95 : 115,
      openRadius: ctx.isSmartTv ? 68 : ctx.desk ? 200 : ctx.isIOS ? 90 : 110,
      altitudeScale: ctx.isSmartTv ? 1.5 : 3,
      detailMargin: ctx.isSmartTv ? 6 : ctx.desk ? 34 : 12,
      detailKeep: ctx.isSmartTv ? 4 : ctx.desk ? 20 : 6,
      budgetMs: ctx.isSmartTv ? 0.65 : ctx.desk ? 1.85 : 0.85,
      maxConcurrent: ctx.desk ? 2 : 1,
      uploadBytesPerFrame: ctx.isSmartTv ? 220_000 : ctx.desk ? 2.0e6 : 0.55e6,
      prewarmAt: ctx.warmOrigin ? { x: ctx.warmOrigin.x, z: ctx.warmOrigin.z } : undefined,
    },
    lights: { clustered: false },
    physics: false,
    texSize: ctx.isSmartTv ? 128 : ctx.isSoftwareGl ? 128 : !ctx.desk ? 384 : 512,
    pbrSize: ctx.isSmartTv ? 64 : ctx.isSoftwareGl ? 96 : !ctx.desk ? 256 : 256,
  });

  await world.load((f: number) =>
    ctx.onProgress?.(0.2 + f * 0.74, isMiamiOnly ? 'Building Miami Beach' : 'Building Midtown NYC'),
  );
  ctx.scene.fog = prevFog;
  ctx.scene.environment = prevEnv;
  ctx.scene.environmentIntensity = prevEnvIntensity;

  const memoryTrimmer = !ctx.desk
    ? world.trimMemory(ctx.renderer, {
        interval: ctx.isSmartTv ? 1.5 : 3,
        minBytes: ctx.isSmartTv ? 196_000 : 512_000,
      })
    : null;

  const regionGroup = new THREE.Group();
  regionGroup.name = `UnifiedRegion_${regionId}`;
  if (world.group) regionGroup.add(world.group);

  const waterMesh =
    ((world as { waterfront?: { water?: { mesh?: THREE.Object3D } } }).waterfront?.water?.mesh) ?? null;

  const bounds = STREAM_REGION_BOUNDS[regionId];
  const worldOffsetX = world.offset?.x ?? 0;
  const worldOffsetZ = world.offset?.z ?? 0;
  const insideBounds = (x: number, z: number, pad = 25): boolean =>
    x >= bounds.minX - pad &&
    x <= bounds.maxX + pad &&
    z >= bounds.minZ - pad &&
    z <= bounds.maxZ + pad;

  const minimapRaw = world.getMinimapData();
  const minimapRoads: Array<Array<[number, number]>> = minimapRaw.roads ? [...minimapRaw.roads] : [];
  const minimapRoadClasses: string[] = minimapRaw.roadClasses ? [...minimapRaw.roadClasses] : [];
  const minimapBuildings: Array<Array<[number, number]>> = minimapRaw.buildings ? [...minimapRaw.buildings] : [];
  const minimapLand: Array<Array<[number, number]>> = minimapRaw.land ? [...minimapRaw.land] : [];
  const minimapParks: Array<Array<[number, number]>> = minimapRaw.parks ? [...minimapRaw.parks] : [];
  const minimapWater: Array<Array<[number, number]>> =
    ((minimapRaw as { water?: Array<Array<[number, number]>> }).water || []);

  const landmarks: RegionLandmark[] = [
    ...(isMiamiOnly
      ? [
          { name: 'Miami Beach', x: 666.6, z: -2557.8, h: 45, color: '#3b82f6', group: 'city', district: 'miami' },
          { name: 'Portofino Tower', x: 174.8, z: -1249.1, h: 110, color: '#0284c7', group: 'city', district: 'miami' },
        ]
      : [{ name: 'Midtown NYC', x: 6.3, z: 50.9, h: 90, color: '#3b82f6', group: 'city', district: 'nyc' }]),
    ...extractedNamedBuildings.map((lm) => ({
      ...lm,
      x: lm.x - worldOffsetX,
      z: lm.z - worldOffsetZ,
    })),
  ];

  const isOnLocalCauseway = (x: number, z: number): boolean => {
    if (!isMiamiOnly) {
      if (x >= -960 && x <= -740 && Math.abs(z - 24.4) <= 16) return true;
      if (Math.abs(x - 90.5) <= 16 && z >= -960 && z <= -740) return true;
      return false;
    }
    if (Math.abs(x - 90.5) <= 16 && z >= -1320 && z <= -1080) return true;
    if (x >= 88 && x <= 272 && z >= -1068 && z <= -932) return true;
    if (Math.abs(x - -1698) <= 16 && z >= -1686 && z <= -1260) return true;
    if (Math.abs(z - -1674.9) <= 16 && x >= -1706 && x <= -1270) return true;
    if (Math.abs(x - 840) <= 16 && z >= -2475 && z <= -1180) return true;
    if (Math.abs(z - -2463.5) <= 16 && x >= 590 && x <= 855) return true;
    if (x >= 850 && x <= 1068 && z >= -1458 && z <= -1302) return true;
    return false;
  };

  const groundAt = (x: number, z: number, hintY?: number): number | null => {
    if (!insideBounds(x, z, 25)) return null;
    if (isOnLocalCauseway(x, z)) {
      const mwBridgeH = world.getGroundHeight(x, z, hintY, 1.25);
      return Number.isFinite(mwBridgeH) && mwBridgeH > -0.1 ? mwBridgeH : 0;
    }
    const mwH = world.getGroundHeight(x, z, hintY, 1.25);
    return Number.isFinite(mwH) ? mwH : 0;
  };

  const scratchSurface = { tag: 'ground' };
  const surfaceAt = (x: number, z: number, hintY?: number): RegionSurfaceTag | null => {
    if (!insideBounds(x, z, 25)) return null;
    if (isOnLocalCauseway(x, z)) return 'road';
    if (world.deckHash) {
      let deckH = -Infinity;
      const lim = Number.isFinite(hintY) ? (hintY as number) + 1.25 : Infinity;
      world.deckHash.forEachNear(x, z, 0, (s: { ha: number; hb: number }, t: number) => {
        const h = s.ha + (s.hb - s.ha) * t;
        if (h > deckH && h <= lim) deckH = h;
      });
      if (deckH > -Infinity) {
        const baseTerrain = world.isLand(x, z)
          ? (world.terrain ? world.terrain.heightAt(x, z) : 0) + world.pavingLift(x, z)
          : world.waterLevel;
        if (deckH > baseTerrain + 0.15 && (!Number.isFinite(hintY) || (hintY as number) >= deckH - 1.1)) {
          return 'road';
        }
      }
    }
    world.surfaceAt(x, z, scratchSurface);
    const t = scratchSurface.tag;
    if (t === 'asphalt') return 'road';
    if (t === 'paving') return 'sidewalk';
    if (t === 'water') return 'water';
    if (t === 'grass') return 'grass';
    const g = groundAt(x, z, hintY);
    if (g !== null && g < -0.45) return 'water';
    return 'gravel';
  };

  const colliderScratch: Array<{
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    minZ: number;
    maxZ: number;
    kind?: number;
  }> = [];

  const resolveCircle = (x: number, z: number, r: number, carY?: number): [number, number] => {
    if (!insideBounds(x, z, 30) || !world.colliders) return [x, z];
    let cx = x;
    let cz = z;
    const hasCarY = typeof carY === 'number' && Number.isFinite(carY);
    for (let iter = 0; iter < 2; iter++) {
      colliderScratch.length = 0;
      const hits = world.colliders.query(cx, cz, r + 2.0, colliderScratch);
      for (let i = 0; i < hits.length; i++) {
        const b = hits[i];
        if (!b || b.maxY <= 0.4) continue;
        if (hasCarY) {
          if ((carY as number) > b.maxY - 0.25) continue;
          if ((carY as number) + 1.6 < b.minY) continue;
        }
        [cx, cz] = pushCircleOutAabb(cx, cz, r, b.minX, b.maxX, b.minZ, b.maxZ);
      }
    }
    return [cx, cz];
  };

  const snapScratch: Array<{
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  }> = [];
  const isSpawnSpotBlocked = (x: number, z: number): boolean => {
    if (!world.isLand(x, z)) return true;
    if (!world.colliders) return false;
    snapScratch.length = 0;
    const hits = world.colliders.query(x, z, 2.7, snapScratch);
    for (let i = 0; i < hits.length; i++) {
      const b = hits[i];
      if (!b || b.maxY <= 0.45 || b.minY > 2.2) continue;
      return true;
    }
    return false;
  };

  const snapToRoad = (
    x: number,
    z: number,
    preferredYaw?: number,
    maxRadius = 140,
  ): { x: number; z: number; yaw: number } | null => {
    if (!insideBounds(x, z, maxRadius)) return null;
    const segHash = world.net?.segHash;
    if (!segHash || typeof segHash.forEachNear !== 'function') return null;
    const radii = [16, 40, 80, maxRadius];
    let best: { x: number; z: number; yaw: number; score: number } | null = null;
    const hasPref = typeof preferredYaw === 'number' && Number.isFinite(preferredYaw);
    const pfx = hasPref ? -Math.sin(preferredYaw as number) : 0;
    const pfz = hasPref ? -Math.cos(preferredYaw as number) : -1;

    for (const r of radii) {
      segHash.forEachNear(
        x,
        z,
        r,
        (
          sg: {
            ax: number;
            az: number;
            bx: number;
            bz: number;
            hw?: number;
            road?: { st?: { minor?: boolean; base?: string } };
          },
          t: number,
        ) => {
          const sdx = sg.bx - sg.ax;
          const sdz = sg.bz - sg.az;
          const sLen = Math.hypot(sdx, sdz);
          if (sLen < 2.5) return;
          const tt = Math.max(0, Math.min(1, t));
          const px = sg.ax + sdx * tt;
          const pz = sg.az + sdz * tt;
          if (isSpawnSpotBlocked(px, pz)) return;
          const dist = Math.hypot(px - x, pz - z);
          const hw = sg.hw ?? 4;
          const st = sg.road?.st;
          const isMinor = Boolean(st?.minor || st?.base === 'service');
          let rdx = sdx / sLen;
          let rdz = sdz / sLen;
          let align = 1;
          if (hasPref) {
            const dot = rdx * pfx + rdz * pfz;
            if (dot < 0) {
              rdx = -rdx;
              rdz = -rdz;
              align = -dot;
            } else {
              align = dot;
            }
          }
          const score = dist + (isMinor ? 38 : 0) - Math.min(hw, 10) * 1.8 - align * 6;
          if (!best || score < best.score) {
            best = { x: px, z: pz, yaw: Math.atan2(-rdx, -rdz), score };
          }
        },
      );
      if (best && (best as { score: number }).score < r + 4) break;
    }
    return best
      ? {
          x: (best as { x: number }).x,
          z: (best as { z: number }).z,
          yaw: (best as { yaw: number }).yaw,
        }
      : null;
  };

  interface FallingIronProp {
    mesh: THREE.Mesh;
    vx: number;
    vy: number;
    vz: number;
    fallAxis: THREE.Vector3;
    fallAngle: number;
    fallVel: number;
    baseQuat: THREE.Quaternion;
    groundY: number;
    bounces: number;
    settled: boolean;
  }
  const fallingProps: FallingIronProp[] = [];
  const knockScratch: Array<{
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    minZ: number;
    maxZ: number;
    kind?: number;
  }> = [];
  const _fallQ = new THREE.Quaternion();
  const _ironMatFallback = new THREE.MeshStandardMaterial({
    color: 0x3b4450,
    metalness: 0.78,
    roughness: 0.34,
  });
  const isKnockableFurniture = (t: string): boolean => {
    if (!t || t.startsWith('wire:')) return false;
    return /^(cobra|cobraRes|pathOfGold|doubleGlobe|acorn|bollard|hydrant|trashCan|mailbox|newsBox|pedPole|mastPole|meter|signPost|stopSign|bikeRack)$/i.test(
      t,
    );
  };
  const classifyPropKind = (t: string): 'pole' | 'bollard' | 'hydrant' => {
    if (/hydrant/i.test(t)) return 'hydrant';
    if (/bollard|trashCan|mailbox|newsBox|meter|bikeRack/i.test(t)) return 'bollard';
    return 'pole';
  };

  const tryKnockPropAt = (
    x: number,
    z: number,
    r: number,
    velX: number,
    velZ: number,
    carY?: number,
  ): RegionKnockedPropHit | null => {
    const speed = Math.hypot(velX, velZ);
    if (speed < 2.2 || !insideBounds(x, z, 20) || !world.colliders) return null;
    const F = world.props?.furniture;
    if (!F || !F.types || !F.knocked) return null;
    knockScratch.length = 0;
    const hits = world.colliders.query(x, z, r + 0.35, knockScratch);
    const hasCarY = typeof carY === 'number' && Number.isFinite(carY);

    for (let h = 0; h < hits.length; h++) {
      const b = hits[h];
      if (!b || b.kind !== 3 || b.maxY <= 0.4) continue;
      if (hasCarY) {
        if ((carY as number) > b.maxY - 0.2) continue;
        if ((carY as number) + 1.6 < b.minY) continue;
      }
      const qx = Math.max(b.minX, Math.min(b.maxX, x));
      const qz = Math.max(b.minZ, Math.min(b.maxZ, z));
      const dx = x - qx;
      const dz = z - qz;
      if (dx * dx + dz * dz >= (r + 0.12) * (r + 0.12)) continue;

      const bcx = (b.minX + b.maxX) * 0.5;
      const bcz = (b.minZ + b.maxZ) * 0.5;
      let bestIdx = -1;
      let bestD2 = 1.15 * 1.15;
      for (let i = 0; i < F.n; i++) {
        if (F.knocked[i]) continue;
        const type = F.types[i];
        if (!isKnockableFurniture(type)) continue;
        const ddx = F.cx[i] - bcx;
        const ddz = F.cz[i] - bcz;
        const d2 = ddx * ddx + ddz * ddz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestIdx = i;
        }
      }
      b.maxY = -999;
      b.minY = -1000;
      if (bestIdx < 0) continue;

      const type = F.types[bestIdx];
      const propKind = classifyPropKind(type);
      const px = F.cx[bestIdx];
      const py = F.cy[bestIdx];
      const pz = F.cz[bestIdx];
      const yaw = F.yaws ? F.yaws[bestIdx] : 0;
      F.knocked[bestIdx] = 1;
      F.vis[bestIdx] = 0;
      F.mesh.setVisibleAt(F.ids[bestIdx], false);

      const geo = makeFurnitureGeometry(type);
      const mat = world.props?.furnMat || _ironMatFallback;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = ctx.desk;
      mesh.receiveShadow = !ctx.isSoftwareGl;
      mesh.position.set(px, py, pz);
      const baseQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      mesh.quaternion.copy(baseQuat);
      regionGroup.add(mesh);

      const dirX = velX / speed;
      const dirZ = velZ / speed;
      const fallAxis = new THREE.Vector3(dirZ, 0, -dirX).normalize();
      const groundH = groundAt(px, pz, py) ?? py;

      fallingProps.push({
        mesh,
        vx: dirX * (speed * (propKind === 'bollard' ? 0.85 : 0.52) + 1.8),
        vy: propKind === 'bollard' ? 3.8 + speed * 0.16 : 2.1 + speed * 0.1,
        vz: dirZ * (speed * (propKind === 'bollard' ? 0.85 : 0.52) + 1.8),
        fallAxis,
        fallAngle: 0,
        fallVel: propKind === 'bollard' ? 4.8 + speed * 0.24 : 2.8 + speed * 0.16,
        baseQuat,
        groundY: groundH + 0.14,
        bounces: 0,
        settled: false,
      });
      while (fallingProps.length > 24) {
        const old = fallingProps.shift();
        if (old) regionGroup.remove(old.mesh);
      }

      return {
        type,
        kind: propKind,
        hitX: px,
        hitY: Math.max(py + 0.65, (carY ?? py) + 0.65),
        hitZ: pz,
        dragRatio: propKind === 'pole' ? 0.08 : propKind === 'hydrant' ? 0.12 : 0.04,
        isMetallic: true,
      };
    }
    return null;
  };

  const warmFocusVec = new THREE.Vector3();
  let lastSyncedTime = ctx.initialTimeOfDay;

  return {
    id: regionId,
    isMapWorld: true,
    group: regionGroup,
    waterMesh,
    groundAt,
    surfaceAt,
    resolveCircle,
    snapToRoad,
    tryKnockPropAt,
    warmAt: (x: number, z: number, budgetMs = ctx.desk ? 24 : 10) => {
      const streamer = world.streamer as
        | { budgetMs?: number; stats?: { pending?: number; building?: number } }
        | undefined;
      const prevBudget = streamer?.budgetMs;
      if (streamer && typeof prevBudget === 'number') {
        streamer.budgetMs = Math.max(prevBudget, budgetMs);
      }
      try {
        warmFocusVec.set(x, 12, z);
        world.update(0.016, warmFocusVec);
      } finally {
        if (streamer && typeof prevBudget === 'number') {
          streamer.budgetMs = prevBudget;
        }
      }
      return {
        pending: streamer?.stats?.pending ?? 0,
        building: streamer?.stats?.building ?? 0,
      };
    },
    syncTimeOfDay: (hours: number) => {
      const normalized = ((hours % 24) + 24) % 24;
      const diff = Math.abs(normalized - lastSyncedTime);
      if (diff < 0.25 || diff > 23.75) return;
      lastSyncedTime = normalized;
      world.setTimeOfDay(normalized);
    },
    setSize: (w: number, h: number, pr: number) => {
      world.setSize(w, h, pr);
    },
    update: (dt: number, _elapsed: number, cam: THREE.Camera | null) => {
      world.update(dt, cam ? cam.position : null);
      memoryTrimmer?.update(dt);
      if (fallingProps.length > 0) {
        const safeDt = Math.min(0.05, Math.max(0.001, dt));
        for (let i = 0; i < fallingProps.length; i++) {
          const p = fallingProps[i];
          if (p.settled) continue;
          p.vy -= 19.6 * safeDt;
          p.mesh.position.x += p.vx * safeDt;
          p.mesh.position.y += p.vy * safeDt;
          p.mesh.position.z += p.vz * safeDt;
          p.fallAngle = Math.min(Math.PI * 0.52, p.fallAngle + p.fallVel * safeDt);
          _fallQ.setFromAxisAngle(p.fallAxis, p.fallAngle);
          p.mesh.quaternion.copy(_fallQ).multiply(p.baseQuat);
          if (p.mesh.position.y <= p.groundY) {
            p.mesh.position.y = p.groundY;
            const impactVy = Math.abs(p.vy);
            if (impactVy > 1.8 && p.bounces < 2) {
              p.vy = impactVy * 0.34;
              p.vx *= 0.62;
              p.vz *= 0.62;
              p.bounces += 1;
              carAudioEngine.triggerIronImpact(Math.min(1, impactVy / 8.5), 'clang', 1700);
            } else {
              p.vy = 0;
              p.vx *= Math.max(0, 1 - 6.5 * safeDt);
              p.vz *= Math.max(0, 1 - 6.5 * safeDt);
              if (Math.hypot(p.vx, p.vz) < 0.18 && p.fallAngle >= Math.PI * 0.48) {
                p.settled = true;
              }
            }
          }
        }
      }
    },
    describeLocation: (x: number, z: number): string | null => {
      if (!insideBounds(x, z, 0)) return null;
      if (isMiamiOnly) {
        return z > -1450 && x < 420 ? 'Portofino Tower · South Beach' : 'Miami Beach';
      }
      return 'Midtown NYC';
    },
    minimapRoads,
    minimapRoadClasses,
    minimapBuildings,
    minimapLand,
    minimapParks,
    minimapWater,
    landmarks,
    dispose: () => {
      const disposedTex = new Set<THREE.Texture>();
      const disposedMat = new Set<THREE.Material>();
      disposeDetachedGroup(world.group, regionGroup, ctx.sharedEnv, disposedTex, disposedMat);
      if (world.mat && typeof world.mat === 'object') {
        for (const m of Object.values(world.mat)) {
          disposeMaterialTree(m, disposedMat, disposedTex, ctx.sharedEnv);
        }
      }
      disposeNestedTextures(world.tex, disposedTex, ctx.sharedEnv, new Set());
      if (typeof world.dispose === 'function') {
        world.dispose();
      }
      fallingProps.length = 0;
      _ironMatFallback.dispose();
    },
  };
}

function buildOceanDriveColliders(
  odOffsetX: number,
  beachColliders?: Array<{
    min: { x: number; y: number; z: number };
    max: { x: number; y: number; z: number };
  }>,
): OdColliderBox[] {
  const boxes: OdColliderBox[] = [];
  try {
    const specs = streetPlan() as Array<{
      fx?: number;
      z0?: number;
      z1?: number;
      depth?: number;
      floors?: number;
    }>;
    for (const s of specs) {
      if (!s || typeof s.z0 !== 'number' || typeof s.z1 !== 'number') continue;
      const fx = typeof s.fx === 'number' ? s.fx : -30;
      const depth = typeof s.depth === 'number' ? s.depth : 22;
      const maxY = Math.max(4, (Number(s.floors) || 3) * 3.5 + 1.5);
      boxes.push({
        minX: odOffsetX + fx - depth,
        maxX: odOffsetX + fx,
        minZ: Math.min(s.z0, s.z1),
        maxZ: Math.max(s.z0, s.z1),
        minY: -1,
        maxY,
      });
    }
  } catch {
    // Ignore optional hotel collider parse
  }

  try {
    const rnd = mulberry32(1234);
    const bgSpecs: Array<{
      x0: number;
      x1: number;
      z0: number;
      w: number;
      h: number;
      rot: number;
      kind: number;
    }> = [];
    for (let i = 0; i < 90; i++) {
      const x1 = -62 - rnd() * 140;
      const w = 14 + rnd() * 30;
      const h = 14 + rnd() * rnd() * 55;
      const x0 = x1 - (12 + rnd() * 25);
      const z0 = -1000 + rnd() * 2000;
      const rot = (rnd() - 0.5) * 0.9;
      const kind = h > 24 ? (rnd() < 0.75 ? 0 : 2) : 1;
      bgSpecs.push({ x0, x1, z0, w, h, rot, kind });
      if (h > 30 && rnd() < 0.55) {
        rnd();
        if (rnd() < 0.5) rnd();
      }
      const rooftopCount = h > 20 ? 1 + Math.floor(rnd() * 2) : 0;
      for (let k = 0; k < rooftopCount; k++) {
        rnd();
        rnd();
        rnd();
        rnd();
        rnd();
      }
    }
    for (let z = -1000; z < 1000; ) {
      const w = 12 + rnd() * 22;
      const x1 = -58 - rnd() * 4;
      const d = 14 + rnd() * 16;
      const h = 7 + rnd() * rnd() * 16;
      bgSpecs.push({ x0: x1 - d, x1, z0: z, w, h, rot: 0, kind: 1 });
      z += w + 1 + rnd() * 5;
    }
    const r2 = mulberry32(4321);
    const pastelLen = 8;
    for (const c of (CROSS_STREETS as Array<{ z: number; far?: boolean }>).filter((q) => !q.far)) {
      for (const s of [-1, 1]) {
        for (let x1 = -94 - r2() * 3; x1 > -300; ) {
          const len = 11 + r2() * 15;
          const depth = 12 + r2() * 10;
          const h = 7 + r2() * r2() * 15;
          const zEdge = c.z + s * (CROSS.hw + 3.6 + r2() * 0.6);
          Math.floor(r2() * pastelLen);
          bgSpecs.push({
            x0: x1 - len,
            x1,
            z0: s > 0 ? zEdge : zEdge - depth,
            w: depth,
            h,
            rot: 0,
            kind: 1,
          });
          x1 -= len + (r2() < 0.25 ? 2 + r2() * 5 : 0.3);
        }
      }
    }

    for (const b of bgSpecs) {
      const backRow = b.kind === 1 && b.x1 > -64;
      const dx = b.x1 - b.x0;
      const slack = Math.abs(Math.sin(b.rot)) * dx;
      const hidden = (CROSS_STREETS as Array<{ z: number; far?: boolean }>).some(
        (c) =>
          (c.far ? backRow : true) &&
          b.z0 - slack < c.z + CROSS.hw + 1 &&
          b.z0 + b.w + slack > c.z - CROSS.hw - 1,
      );
      if (hidden) continue;
      if (Math.abs(b.rot) < 1e-4) {
        boxes.push({
          minX: odOffsetX + b.x0,
          maxX: odOffsetX + b.x1,
          minZ: b.z0,
          maxZ: b.z0 + b.w,
          minY: -1,
          maxY: b.h,
        });
      } else {
        const hx = dx * 0.5;
        const hz = b.w * 0.5;
        const cos = Math.cos(b.rot);
        const sin = Math.sin(b.rot);
        const cx = odOffsetX + b.x0 + hx * cos + hz * sin;
        const cz = b.z0 - hx * sin + hz * cos;
        const boundHalfX = Math.abs(hx * cos) + Math.abs(hz * sin);
        const boundHalfZ = Math.abs(hx * sin) + Math.abs(hz * cos);
        boxes.push({
          minX: cx - boundHalfX,
          maxX: cx + boundHalfX,
          minZ: cz - boundHalfZ,
          maxZ: cz + boundHalfZ,
          minY: -1,
          maxY: b.h,
          obb: { cx, cz, hx, hz, cos, sin },
        });
      }
    }
  } catch {
    // Ignore optional background collider parse
  }

  if (Array.isArray(beachColliders)) {
    for (let i = 0; i < beachColliders.length; i++) {
      const bc = beachColliders[i];
      if (!bc?.min || !bc?.max) continue;
      if (bc.max.y <= 0.4) continue;
      if (bc.max.x - bc.min.x < 0.08 && bc.max.z - bc.min.z < 0.08) continue;
      boxes.push({
        minX: odOffsetX + Math.min(bc.min.x, bc.max.x),
        maxX: odOffsetX + Math.max(bc.min.x, bc.max.x),
        minZ: Math.min(bc.min.z, bc.max.z),
        maxZ: Math.max(bc.min.z, bc.max.z),
        minY: bc.min.y,
        maxY: bc.max.y,
      });
    }
  }

  return boxes;
}

export async function loadOceanDriveRegion(ctx: RegionLoadContext): Promise<StreamedRegionHandle> {
  const odOffsetX = OCEAN_DRIVE_WORLD_OFFSET.dx;
  const prevFog = ctx.scene.fog;
  const prevEnv = ctx.scene.environment;
  const prevEnvIntensity = ctx.scene.environmentIntensity;

  const oceanDrive = await loadOceanDriveDistrict({
    scene: ctx.scene,
    renderer: ctx.renderer,
    offsetX: odOffsetX,
    carsPreload: Promise.resolve([]),
    skipCars: true,
    onProgress: (f: number) => ctx.onProgress?.(0.05 + f * 0.88, 'Building Ocean Drive'),
  });

  ctx.scene.fog = prevFog;
  ctx.scene.environment = prevEnv;
  ctx.scene.environmentIntensity = prevEnvIntensity;

  const regionGroup = new THREE.Group();
  regionGroup.name = 'UnifiedRegion_ocean-drive';
  if (oceanDrive.root) regionGroup.add(oceanDrive.root);

  const odExitMat = new THREE.MeshStandardMaterial({
    color: 0x353b43,
    roughness: 0.9,
    metalness: 0.04,
  });
  const odExitRampGeo = new THREE.BoxGeometry(102, 0.36, 22);
  const odExitRamp = new THREE.Mesh(odExitRampGeo, odExitMat);
  odExitRamp.position.set(odOffsetX + 73, 0.18, 24.4);
  odExitRamp.receiveShadow = !ctx.isSoftwareGl;
  regionGroup.add(odExitRamp);

  oceanDrive.update(0.016, 0, ctx.camera);

  const rawOdBoxes = buildOceanDriveColliders(
    odOffsetX,
    (oceanDrive as { beachColliders?: Array<{ min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }> }).beachColliders,
  );
  const odHotelBoxes = rawOdBoxes.filter((b) => {
    const touchesBridgeCross =
      b.minZ <= 37 && b.maxZ >= 12 && b.maxX >= odOffsetX + 2 && b.minX <= odOffsetX + 24;
    return !touchesBridgeCross;
  });

  const groundAt = (x: number, z: number): number | null => {
    if (x < odOffsetX - 520 || x > odOffsetX + 360 || Math.abs(z) > 1050) return null;
    if (x >= odOffsetX + 22 && x <= odOffsetX + 124 && Math.abs(z - 24.4) <= 12) return 0.36;
    const h = oceanDrive.getMinHeightAt(x, z);
    return Number.isFinite(h) && h > -50 ? h : 0;
  };

  const surfaceAt = (x: number, z: number): RegionSurfaceTag | null => {
    if (x < odOffsetX - 520 || x > odOffsetX + 360 || Math.abs(z) > 1050) return null;
    if (x >= odOffsetX + 22 && x <= odOffsetX + 124 && Math.abs(z - 24.4) <= 12) return 'road';
    const h = oceanDrive.getMinHeightAt(x, z);
    if (Number.isFinite(h) && h < -0.55) return 'water';
    const localX = x - odOffsetX;
    if (localX > 12) return 'gravel';
    if (localX >= -10 && localX <= 12) return 'grass';
    if ((localX >= -30 && localX < -24) || (localX > -14.5 && localX < -10)) return 'sidewalk';
    return 'road';
  };

  const resolveCircle = (x: number, z: number, r: number, carY?: number): [number, number] => {
    if (x < odOffsetX - 520 || x > odOffsetX + 240 || Math.abs(z) > 1060) return [x, z];
    let cx = x;
    let cz = z;
    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < odHotelBoxes.length; i++) {
        const hb = odHotelBoxes[i];
        if (typeof carY === 'number' && Number.isFinite(carY)) {
          if (typeof hb.maxY === 'number' && carY > hb.maxY - 0.25) continue;
          if (typeof hb.minY === 'number' && carY + 1.6 < hb.minY) continue;
        }
        if (cx + r < hb.minX || cx - r > hb.maxX || cz + r < hb.minZ || cz - r > hb.maxZ) {
          continue;
        }
        if (hb.obb) {
          [cx, cz] = pushCircleOutObb(cx, cz, r, hb.obb);
        } else {
          [cx, cz] = pushCircleOutAabb(cx, cz, r, hb.minX, hb.maxX, hb.minZ, hb.maxZ);
        }
      }
    }
    return [cx, cz];
  };

  const odPolylines: Array<{
    points: ReadonlyArray<readonly [number, number]>;
    halfWidth: number;
    isHighway?: boolean;
  }> = [];
  const odRoads = (oceanDrive.roads || []) as Array<Array<[number, number]>>;
  for (let i = 0; i < odRoads.length; i++) {
    const rPts = odRoads[i];
    if (!rPts || rPts.length < 2) continue;
    odPolylines.push({
      points: rPts,
      halfWidth: i === 0 ? 9.5 : 6.2,
      isHighway: i === 0,
    });
  }
  const odRoadProps = createKnockableRoadProps(
    generatePropsAlongRoadPolylines(odPolylines, 4109),
    (x, z) => groundAt(x, z) ?? 0,
    { castShadow: ctx.desk, maxVisible: ctx.isMobile ? 14 : 30 },
  );
  regionGroup.add(odRoadProps.root);

  const odWarmCam = new THREE.PerspectiveCamera(60, 1, 0.5, 1400);
  const odFocus = new THREE.Vector3(odOffsetX - 18, 0, 24);
  const waterMesh = oceanDrive.root?.getObjectByName('ocean') ?? null;

  return {
    id: 'ocean-drive',
    isMapWorld: false,
    group: regionGroup,
    waterMesh,
    groundAt,
    surfaceAt,
    resolveCircle,
    snapToRoad: (x: number, z: number, preferredYaw?: number) => {
      if (x < odOffsetX - 420 || x > odOffsetX + 260 || Math.abs(z) > 1020) return null;
      const clampedZ = Math.max(-820, Math.min(820, Number.isFinite(z) ? z : 24));
      const yaw = typeof preferredYaw === 'number' && Number.isFinite(preferredYaw) ? preferredYaw : 0;
      return { x: odOffsetX - 18, z: clampedZ, yaw };
    },
    tryKnockPropAt: (x: number, z: number, r: number, velX: number, velZ: number, carY?: number) => {
      if (x < odOffsetX - 420 || x > odOffsetX + 240 || Math.abs(z) > 1020) return null;
      const hit = odRoadProps.tryKnockAt(x, z, r, velX, velZ, carY);
      if (!hit) return null;
      return { type: hit.kind, ...hit };
    },
    warmAt: (x: number, z: number) => {
      odWarmCam.position.set(x, 10, z);
      odWarmCam.lookAt(x - 10, 6, z - 40);
      odWarmCam.updateMatrixWorld();
      oceanDrive.update(0.016, 0, odWarmCam);
      return { pending: 0, building: 0 };
    },
    syncTimeOfDay: () => {},
    setSize: () => {},
    update: (dt: number, elapsed: number, cam: THREE.Camera | null) => {
      oceanDrive.update(dt, elapsed, cam);
      if (cam) odFocus.copy(cam.position);
      odRoadProps.update(
        dt,
        odFocus.x,
        odFocus.z,
        (px, pz, hy) => groundAt(px, pz) ?? hy ?? 0,
        (kind, impSpd) => {
          carAudioEngine.triggerPropImpact(kind, Math.min(1, impSpd / 8.0), 1700);
        },
      );
    },
    describeLocation: (x: number, z: number) =>
      x <= odOffsetX + 260 && x >= odOffsetX - 520 && Math.abs(z) <= 1050 ? 'Ocean Drive' : null,
    minimapRoads: (oceanDrive.roads || []) as [number, number][][],
    minimapRoadClasses: oceanDrive.roadClasses || [],
    minimapBuildings: [],
    minimapLand: [],
    minimapParks: [],
    minimapWater: [],
    landmarks: (oceanDrive.landmarks || []) as RegionLandmark[],
    dispose: () => {
      odRoadProps.dispose();
      odExitRampGeo.dispose();
      odExitMat.dispose();
      const disposedTex = new Set<THREE.Texture>();
      const disposedMat = new Set<THREE.Material>();
      disposeDetachedGroup(oceanDrive.root, regionGroup, ctx.sharedEnv, disposedTex, disposedMat);
    },
  };
}

export async function loadRiseCircuitRegion(ctx: RegionLoadContext): Promise<StreamedRegionHandle> {
  const gpBounds = STREAM_REGION_BOUNDS['rise-circuit'];
  const gpDeckW = gpBounds.maxX - gpBounds.minX;
  const gpDeckD = gpBounds.maxZ - gpBounds.minZ;
  const gpDeckCx = (gpBounds.minX + gpBounds.maxX) * 0.5;
  const gpDeckCz = (gpBounds.minZ + gpBounds.maxZ) * 0.5;

  const regionGroup = new THREE.Group();
  regionGroup.name = 'UnifiedRegion_rise-circuit';

  const gpDeckGeo = new THREE.PlaneGeometry(gpDeckW, gpDeckD);
  gpDeckGeo.rotateX(-Math.PI / 2);
  const gpDeckMat = new THREE.MeshStandardMaterial({
    color: 0x354334,
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.25,
  });
  const gpDeckMesh = new THREE.Mesh(gpDeckGeo, gpDeckMat);
  gpDeckMesh.position.set(gpDeckCx, -0.09, gpDeckCz);
  gpDeckMesh.receiveShadow = !ctx.isSoftwareGl;
  regionGroup.add(gpDeckMesh);

  const libreCorsaTrack = await mountLibreCorsaTrack({
    parent: regionGroup,
    maxAnisotropy: ctx.maxAnisotropy,
    isMobile: ctx.isMobile,
    isSoftwareGl: ctx.isSoftwareGl,
  });

  const warmOrigin = ctx.warmOrigin ?? { x: 169.1, z: 1620.0, yaw: 1.348 };
  libreCorsaTrack.update(warmOrigin.x, warmOrigin.z);

  const gpProps = createKnockableRoadProps(
    generatePropsAlongRoadPolylines(
      libreCorsaTrack.index.allConnectorPolylines.map((poly) => ({
        points: poly.map((p): readonly [number, number] => [p.x, p.z]),
        halfWidth: 8.5,
        isHighway: true,
      })),
      9041,
    ),
    (x, z) => libreCorsaTrack.sampleGround(x, z)?.y ?? 0,
    { castShadow: ctx.desk, maxVisible: ctx.isMobile ? 14 : 28 },
  );
  regionGroup.add(gpProps.root);

  const gpGroundAt = (x: number, z: number, hintY?: number): number | null => {
    if (x < gpBounds.minX || x > gpBounds.maxX || z < gpBounds.minZ || z > gpBounds.maxZ) {
      return null;
    }
    const hit = libreCorsaTrack.sampleGround(x, z, hintY);
    return hit ? hit.y : 0;
  };

  const gpSurfaceAt = (x: number, z: number, hintY?: number): RegionSurfaceTag | null => {
    if (x < gpBounds.minX || x > gpBounds.maxX || z < gpBounds.minZ || z > gpBounds.maxZ) {
      return null;
    }
    const hit = libreCorsaTrack.sampleGround(x, z, hintY);
    return hit ? hit.surface : 'grass';
  };

  const gpFocus = new THREE.Vector3(warmOrigin.x, 0, warmOrigin.z);

  return {
    id: 'rise-circuit',
    isMapWorld: false,
    group: regionGroup,
    waterMesh: null,
    groundAt: gpGroundAt,
    surfaceAt: gpSurfaceAt,
    resolveCircle: (x: number, z: number, r: number, carY?: number) => {
      if (x < gpBounds.minX || x > gpBounds.maxX || z < gpBounds.minZ || z > gpBounds.maxZ) {
        return [x, z];
      }
      return libreCorsaTrack.resolveCircle(x, z, r, carY);
    },
    snapToRoad: (x: number, z: number, _preferredYaw?: number, maxRadius = 180) => {
      if (x < gpBounds.minX - 60 || x > gpBounds.maxX + 60 || z < gpBounds.minZ - 60 || z > gpBounds.maxZ + 60) {
        return null;
      }
      let bestSq = maxRadius * maxRadius;
      let best: { x: number; z: number; yaw: number } | null = null;
      for (const s of libreCorsaTrack.index.samples) {
        const dSq = (s.wx - x) * (s.wx - x) + (s.wz - z) * (s.wz - z);
        if (dSq < bestSq) {
          bestSq = dSq;
          best = { x: s.wx, z: s.wz, yaw: Math.atan2(-s.tx, -s.tz) };
        }
      }
      for (const poly of libreCorsaTrack.index.allConnectorPolylines) {
        for (const p of poly) {
          const dSq = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
          if (dSq < bestSq) {
            bestSq = dSq;
            best = { x: p.x, z: p.z, yaw: Math.atan2(-p.tx, -p.tz) };
          }
        }
      }
      return best;
    },
    tryKnockPropAt: (x: number, z: number, r: number, velX: number, velZ: number, carY?: number) => {
      if (x < gpBounds.minX || x > gpBounds.maxX || z < gpBounds.minZ || z > gpBounds.maxZ) {
        return null;
      }
      const hit = gpProps.tryKnockAt(x, z, r, velX, velZ, carY);
      if (!hit) return null;
      return { type: hit.kind, ...hit };
    },
    warmAt: (x: number, z: number) => {
      libreCorsaTrack.update(x, z);
      return { pending: 0, building: 0 };
    },
    syncTimeOfDay: () => {},
    setSize: () => {},
    update: (dt: number, _elapsed: number, cam: THREE.Camera | null) => {
      if (cam) gpFocus.copy(cam.position);
      libreCorsaTrack.update(gpFocus.x, gpFocus.z);
      gpProps.update(
        dt,
        gpFocus.x,
        gpFocus.z,
        (px, pz, hy) => gpGroundAt(px, pz, hy) ?? hy ?? 0,
        (kind, impSpd) => {
          carAudioEngine.triggerPropImpact(kind, Math.min(1, impSpd / 8.0), 1700);
        },
      );
    },
    describeLocation: (x: number, z: number) =>
      x >= gpBounds.minX && x <= gpBounds.maxX && z >= gpBounds.minZ && z <= gpBounds.maxZ
        ? 'RISE Motordrome GP'
        : null,
    minimapRoads: libreCorsaTrack.index.minimapPolylines.map((p) => p.points),
    minimapRoadClasses: libreCorsaTrack.index.minimapPolylines.map((p) => p.roadClass),
    minimapBuildings: [],
    minimapLand: [
      [
        [gpBounds.minX, gpBounds.minZ],
        [gpBounds.maxX, gpBounds.minZ],
        [gpBounds.maxX, gpBounds.maxZ],
        [gpBounds.minX, gpBounds.maxZ],
      ],
    ],
    minimapParks: [],
    minimapWater: [],
    landmarks: [
      {
        name: 'RISE GP Circuit',
        x: LIBRE_CORSA_TRACK_CENTER.x,
        z: LIBRE_CORSA_TRACK_CENTER.z,
        h: 22,
        color: '#ef4444',
        group: 'race',
        district: 'rise_gp',
      },
    ],
    dispose: () => {
      gpProps.dispose();
      libreCorsaTrack.dispose();
      gpDeckGeo.dispose();
      gpDeckMat.dispose();
    },
  };
}
