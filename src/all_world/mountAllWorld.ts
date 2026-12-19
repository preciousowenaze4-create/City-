import * as THREE from 'three';
import { TextureSets } from '@vibe/engine/render';
import { MapWorld } from '@vibe/engine/world';
import { prepareMiamiData } from './samples/miami-drive/world.js';
import { loadAndMergeCities } from './samples/city/merge.js';
import { loadOceanDriveDistrict } from './samples/city/ocean-drive.js';
import { preloadCars } from './samples/ocean-drive/world/cars-glb.js';
import { streetPlan } from './samples/ocean-drive/world/hotels.js';
import { SAVED_GARAGE_CONFIG } from '../world/worldLayout';

export type CityId = 'garage' | 'nyc' | 'miami' | 'ocean-drive';

export interface AllWorldLandmark {
  name: string;
  x: number;
  z: number;
  h: number;
  color: string;
  group: string;
  district: string;
}

export interface AllWorldMinimapSnapshot {
  cityId: CityId;
  roads: Array<Array<[number, number]>>;
  roadClasses: string[];
  buildings: Array<Array<[number, number]>>;
  land: Array<Array<[number, number]>>;
  parks: Array<Array<[number, number]>>;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  landmarks: AllWorldLandmark[];
  oceanDriveOffsetX: number;
  miamiStartX: number;
  districtVantages: Array<{ id: string; label: string; x: number; z: number }>;
}

export type AllWorldSurfaceTag = 'road' | 'sidewalk' | 'grass' | 'gravel' | 'water';

export interface AllWorldHandle {
  cityId: CityId;
  getSpawnPoint: () => { x: number; z: number; yaw: number };
  groundAt: (x: number, z: number, hintY?: number) => number | null;
  surfaceAt: (x: number, z: number, hintY?: number) => AllWorldSurfaceTag | null;
  resolveCircle: (x: number, z: number, r: number, carY?: number) => [number, number];
  describeLocation: (x: number, z: number) => string;
  syncTimeOfDay: (hours: number) => void;
  setSize: (width: number, height: number, pixelRatio: number) => void;
  update: (dt: number, elapsed: number, camera: THREE.Camera | null) => void;
  getMinimapSnapshot: () => AllWorldMinimapSnapshot;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
}

// Bounding rectangle enclosing a single loaded standalone city world
export const ALL_WORLD_FOOTPRINT = {
  minX: -2600,
  maxX: 3600,
  minZ: -2800,
  maxZ: 2800,
} as const;

export function isInsideAllWorldFootprint(x: number, z: number): boolean {
  return (
    x >= ALL_WORLD_FOOTPRINT.minX &&
    x <= ALL_WORLD_FOOTPRINT.maxX &&
    z >= ALL_WORLD_FOOTPRINT.minZ &&
    z <= ALL_WORLD_FOOTPRINT.maxZ
  );
}

/**
 * Exact analytic floor height of cpm_garage_v2.glb transformed by SAVED_GARAGE_CONFIG
 * (center: (-180, 0.24, 189), rotY: PI, scale: 1.15):
 * - interior `floor` and exterior apron `pad` top sit at local y = 0.0142 -> world y = 0.25633
 * - outer `asphalt` parking lot sits at local y = 0.0 -> world y = 0.24
 * Returns null outside the garage pad footprint.
 */
export function getGaragePadFloorY(x: number, z: number, pad = 0): number | null {
  const c = SAVED_GARAGE_CONFIG.center;
  const s = SAVED_GARAGE_CONFIG.scale;
  // rotY = Math.PI => localX = -(x - c.x) / s, localZ = -(z - c.z) / s
  const lx = -(x - c.x) / s;
  const lz = -(z - c.z) / s;

  // Interior floor: x in [-23.088, 23.088], z in [-31.744, -0.496]
  if (lx >= -23.15 && lx <= 23.15 && lz >= -31.8 && lz <= 0.1) {
    return c.y + 0.0142 * s;
  }
  // Exterior concrete apron pad: x in [-38.48, 38.48], z in [-0.62, 18.6]
  if (lx >= -38.55 && lx <= 38.55 && lz >= -0.7 && lz <= 18.65) {
    return c.y + 0.0142 * s;
  }
  // Outer asphalt parking lot: x in [-58, 58], z in [0, 66]
  const g = SAVED_GARAGE_CONFIG.clearBounds;
  if (x >= g.minX - pad && x <= g.maxX + pad && z >= g.minZ - pad && z <= g.maxZ + pad) {
    return c.y;
  }
  return null;
}

const STANDALONE_VANTAGES = [
  { id: 'garage', label: 'Garage', x: SAVED_GARAGE_CONFIG.spawnOutside.x, z: SAVED_GARAGE_CONFIG.spawnOutside.z },
  { id: 'nyc', label: 'Midtown NYC', x: 0, z: 0 },
  { id: 'miami', label: 'Miami Beach', x: 0, z: 0 },
  { id: 'ocean-drive', label: 'Ocean Drive', x: -18, z: 24 },
];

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

function clearAndConnectGarageZone(
  map: {
    buildings: Array<{ p?: Array<[number, number]> }>;
    roads: Array<{ p?: Array<[number, number]>; c?: string; l?: number; n?: string; _district?: string }>;
    parks: Array<{ p?: Array<[number, number]> }>;
    water: Array<{ p?: Array<[number, number]> }>;
    piers: Array<{ p?: Array<[number, number]> }>;
    parking: Array<{ p?: Array<[number, number]> }>;
    plazas: Array<{ p?: Array<[number, number]> }>;
    trees: Array<[number, number]>;
    signals: Array<[number, number]>;
    lamps: Array<[number, number]>;
  },
  nycCenter: { x: number; z: number },
): void {
  const sx = nycCenter.x;
  const sz = nycCenter.z;
  const g = SAVED_GARAGE_CONFIG.clearBounds;
  const so = SAVED_GARAGE_CONFIG.spawnOutside;

  const buildingClearBox = {
    minX: g.minX - 10,
    maxX: g.maxX + 8,
    minZ: Math.min(g.minZ, so.z - 16),
    maxZ: g.maxZ + 8,
  };
  map.buildings = map.buildings.filter((b) => !polyOverlapsWorldBox(b?.p, sx, sz, buildingClearBox));

  const surfaceClearBox = {
    minX: g.minX - 4,
    maxX: g.maxX + 4,
    minZ: g.minZ - 4,
    maxZ: g.maxZ + 4,
  };
  map.parks = map.parks.filter((p) => !polyOverlapsWorldBox(p?.p, sx, sz, surfaceClearBox));
  map.water = map.water.filter((w) => !polyOverlapsWorldBox(w?.p, sx, sz, surfaceClearBox));
  map.piers = map.piers.filter((p) => !polyOverlapsWorldBox(p?.p, sx, sz, surfaceClearBox));
  map.parking = map.parking.filter((p) => !polyOverlapsWorldBox(p?.p, sx, sz, surfaceClearBox));
  map.plazas = map.plazas.filter((p) => !polyOverlapsWorldBox(p?.p, sx, sz, surfaceClearBox));

  const isPropBlocked = (pt: [number, number]): boolean => {
    const wx = pt[0] - sx;
    const wz = pt[1] - sz;
    const inBay = wx >= g.minX - 5 && wx <= g.maxX + 5 && wz >= g.minZ - 5 && wz <= g.maxZ + 5;
    const inDriveway = wx >= so.x - 16 && wx <= so.x + 16 && wz >= so.z - 16 && wz <= g.minZ + 6;
    return inBay || inDriveway;
  };
  map.trees = map.trees.filter((t) => !isPropBlocked(t));
  map.signals = map.signals.filter((s) => !isPropBlocked(s));
  map.lamps = map.lamps.filter((l) => !isPropBlocked(l));

  map.roads = map.roads.filter((r) => {
    if (!r?.p || r.p.length < 2) return false;
    let allInside = true;
    for (let i = 0; i < r.p.length; i++) {
      const wx = r.p[i][0] - sx;
      const wz = r.p[i][1] - sz;
      if (wx < g.minX + 3 || wx > g.maxX - 3 || wz < g.minZ + 3 || wz > g.maxZ - 3) {
        allInside = false;
        break;
      }
    }
    return !allInside;
  });

  let nearestPt: [number, number] | null = null;
  let bestDist = Infinity;
  for (const r of map.roads) {
    if (!r?.p || r.p.length < 2 || /^(footway|path|steps|cycleway)$/.test(r.c || '')) continue;
    for (const pt of r.p) {
      const wx = pt[0] - sx;
      const wz = pt[1] - sz;
      if (wx >= g.minX - 2 && wx <= g.maxX + 2 && wz >= g.minZ - 2 && wz <= g.maxZ + 2) continue;
      const d = Math.hypot(wx - so.x, wz - so.z);
      if (d > 8 && d < bestDist) {
        bestDist = d;
        nearestPt = pt;
      }
    }
  }
  if (nearestPt && bestDist < 220) {
    const startMap: [number, number] = [so.x + sx, so.z + sz];
    map.roads.push({
      p: [startMap, [nearestPt[0], nearestPt[1]]],
      c: 'secondary',
      l: 2,
      n: 'Garage Access Road',
      _district: 'nyc',
    });
  }
}

/**
 * Eliminates floating building segments caused by OSM min_height (mh > 0)
 * separating from podiums across tile boundaries, and drops thin floating roof slabs.
 */
function groundFloatingBuildingParts(map: {
  buildings: Array<{ p?: Array<[number, number]>; h?: number; mh?: number; t?: string }>;
}): void {
  if (!Array.isArray(map.buildings)) return;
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

function buildOceanDriveHotelColliders(odOffsetX: number): Array<{
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}> {
  const boxes: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [];
  try {
    const specs = streetPlan() as Array<{ fx?: number; z0?: number; z1?: number; depth?: number }>;
    for (const s of specs) {
      if (!s || typeof s.z0 !== 'number' || typeof s.z1 !== 'number') continue;
      const fx = typeof s.fx === 'number' ? s.fx : -11.6;
      const depth = typeof s.depth === 'number' ? s.depth : 22;
      boxes.push({
        minX: odOffsetX + fx - depth,
        maxX: odOffsetX + fx,
        minZ: Math.min(s.z0, s.z1),
        maxZ: Math.max(s.z0, s.z1),
      });
    }
  } catch {
    // Ignore optional hotel collider parse
  }
  return boxes;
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

function disposeTextureSafe(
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

function disposeMaterialTree(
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

function disposeDetachedGroup(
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

function disposeNestedTextures(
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

function pushCircleOutAabb(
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

export async function mountAllWorld(options: {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  camera: THREE.Camera;
  maxAnisotropy: number;
  isIOS: boolean;
  isMobile: boolean;
  isSoftwareGl: boolean;
  initialTimeOfDay: number;
  cityId?: CityId;
  onProgress?: (fraction: number, label?: string) => void;
}): Promise<AllWorldHandle> {
  const {
    scene,
    renderer,
    camera,
    maxAnisotropy,
    isIOS,
    isMobile,
    isSoftwareGl,
    initialTimeOfDay,
    cityId = 'garage',
    onProgress,
  } = options;
  const desk = !isMobile && !isIOS && !isSoftwareGl;

  // Preserve OpenWorldEngine's authoritative fog and environment
  const prevFog = scene.fog;
  const prevEnv = scene.environment;
  const prevEnvIntensity = scene.environmentIntensity;

  const worldContainer = new THREE.Group();
  worldContainer.name = `AllWorldContainer_${cityId}`;
  scene.add(worldContainer);

  // =========================================================================
  // 1. Standalone Ocean Drive (zero MapWorld, zero NYC/Miami)
  // =========================================================================
  if (cityId === 'ocean-drive') {
    const odOffsetX = 0;
    const carsPreload = desk
      ? Promise.race([
          preloadCars(),
          new Promise<unknown[]>((resolve) => setTimeout(() => resolve([]), 1800)),
        ])
      : Promise.resolve([]);

    const oceanDrive = await loadOceanDriveDistrict({
      scene,
      renderer,
      offsetX: odOffsetX,
      carsPreload,
      skipCars: !desk,
      onProgress: (f: number) => onProgress?.(0.05 + f * 0.9, 'Building Ocean Drive'),
    });

    scene.fog = prevFog;
    scene.environment = prevEnv;
    scene.environmentIntensity = prevEnvIntensity;

    if (oceanDrive.root) worldContainer.add(oceanDrive.root);
    worldContainer.visible = true;
    oceanDrive.update(0.016, 0, camera);
    onProgress?.(1, 'Ocean Drive ready');

    const odHotelBoxes = buildOceanDriveHotelColliders(odOffsetX);

    const groundAt = (x: number, z: number): number | null => {
      if (!isInsideAllWorldFootprint(x, z)) return null;
      const h = oceanDrive.getMinHeightAt(x, z);
      return Number.isFinite(h) && h > -50 ? h : 0;
    };

    const surfaceAt = (x: number, z: number): AllWorldSurfaceTag | null => {
      if (!isInsideAllWorldFootprint(x, z)) return null;
      const h = oceanDrive.getMinHeightAt(x, z);
      if (Number.isFinite(h) && h < -0.55) return 'water';
      const localX = x - odOffsetX;
      if (localX > 12) return 'gravel';
      if (localX >= -10 && localX <= 12) return 'grass';
      if ((localX >= -30 && localX < -24) || (localX > -14.5 && localX < -10)) return 'sidewalk';
      return 'road';
    };

    const resolveCircle = (x: number, z: number, r: number, carY?: number): [number, number] => {
      let cx = x;
      let cz = z;
      for (let iter = 0; iter < 2; iter++) {
        for (let i = 0; i < odHotelBoxes.length; i++) {
          const hb = odHotelBoxes[i] as {
            minX: number;
            maxX: number;
            minZ: number;
            maxZ: number;
            minY?: number;
            maxY?: number;
          };
          if (typeof carY === 'number' && Number.isFinite(carY)) {
            if (typeof hb.maxY === 'number' && carY > hb.maxY - 0.25) continue;
            if (typeof hb.minY === 'number' && carY + 1.6 < hb.minY) continue;
          }
          if (cx + r < hb.minX || cx - r > hb.maxX || cz + r < hb.minZ || cz - r > hb.maxZ) {
            continue;
          }
          [cx, cz] = pushCircleOutAabb(cx, cz, r, hb.minX, hb.maxX, hb.minZ, hb.maxZ);
        }
      }
      return [cx, cz];
    };

    return {
      cityId,
      getSpawnPoint: () => ({ x: -18, z: 24, yaw: 0 }),
      groundAt,
      surfaceAt,
      resolveCircle,
      describeLocation: () => 'Ocean Drive',
      syncTimeOfDay: () => {},
      setSize: () => {},
      setVisible: (visible: boolean) => {
        worldContainer.visible = visible;
      },
      update: (dt: number, elapsed: number, cam: THREE.Camera | null) => {
        oceanDrive.update(dt, elapsed, cam);
      },
      getMinimapSnapshot: () => ({
        cityId,
        roads: (oceanDrive.roads || []) as [number, number][][],
        roadClasses: oceanDrive.roadClasses || [],
        buildings: [],
        land: [],
        parks: [],
        bounds: { ...oceanDrive.bounds },
        landmarks: oceanDrive.landmarks || [],
        oceanDriveOffsetX: odOffsetX,
        miamiStartX: Infinity,
        districtVantages: STANDALONE_VANTAGES,
      }),
      dispose: () => {
        const disposedTex = new Set<THREE.Texture>();
        const disposedMat = new Set<THREE.Material>();
        const sharedEnv = scene.environment ?? prevEnv;
        disposeDetachedGroup(oceanDrive.root, worldContainer, sharedEnv, disposedTex, disposedMat);
        scene.remove(worldContainer);
      },
    };
  }

  // =========================================================================
  // 2. Standalone MapWorld city: NYC (+ Garage) OR Miami Beach
  // =========================================================================
  const hasGarage = cityId === 'garage' || cityId === 'nyc';
  const base = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/');
  TextureSets.configure({
    base: `${base}nyc/textures-512/`,
    manifestIds: true,
    basisPath: `${base}miami/basis/`,
    proceduralWorkers: false,
    ...(desk ? { maxAnisotropy: Math.min(8, maxAnisotropy) } : { maxAnisotropy: 1 }),
  });

  const cityEntry =
    cityId === 'miami'
      ? { id: 'miami', name: 'Miami Beach', url: `${base}miami/map/city.json`, prepare: prepareMiamiData }
      : { id: 'nyc', name: 'Midtown NYC', url: `${base}nyc/map/city.json` };

  const mergedRaw = await loadAndMergeCities([cityEntry], (f: number) =>
    onProgress?.(f * 0.22, `Loading ${cityEntry.name}`),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const map = mergedRaw.map as any;
  const districts = mergedRaw.districts;
  const landmarks = mergedRaw.landmarks;

  const activeDistrict = districts[0];
  const districtCenter = activeDistrict ? activeDistrict.center : { x: 0, z: 0 };

  if (hasGarage) {
    clearAndConnectGarageZone(map, districtCenter);
  }
  groundFloatingBuildingParts(map);

  const miamiRoads =
    cityId === 'miami'
      ? new Set<string>(
          (map.roads as Array<{ n?: string }>).filter((r) => r.n).map((r) => r.n as string),
        )
      : new Set<string>();

  const world = new MapWorld({
    scene,
    renderer,
    data: { map, farlandUrl: false },
    terrain: false,
    filler: false,
    skipAtmosphere: true,
    timeOfDay: initialTimeOfDay,
    atmosphere: { camera },
    spawn: { at: { x: districtCenter.x, z: districtCenter.z, heading: 0 } },
    buildings: {
      style: {
        oldProb: () => 0.35,
        victorianProb: () => 0.02,
        storeProb: { prewar: 0.9, other: 0.8, curtain: 0.75, anyType: true },
        storeDressing: false,
      },
    },
    props: {
      streets: {
        boulevard: () => true,
        lampStyle: (name: string) => (/^Ocean Drive$/.test(name) ? 'acorn' : null),
      },
    },
    vegetation: miamiRoads.size
      ? {
          rules: [
            {
              road: (name: string) => miamiRoads.has(name),
              species: 'palm',
              share: 0.86,
              other: 'round',
              radius: 40,
            },
          ],
        }
      : undefined,
    traffic: false,
    streaming: {
      radius: desk ? 600 : 340,
      spawnRadius: desk ? 240 : 150,
      fillerRadius: 0,
      keep: desk ? 200 : 120,
      maxReach: desk ? 280 : 140,
      openRadius: desk ? 240 : 120,
      altitudeScale: 3,
      detailMargin: desk ? 44 : 20,
      detailKeep: desk ? 32 : 16,
      budgetMs: 1.5,
      maxConcurrent: 1,
      uploadBytesPerFrame: 2.0e6,
    },
    lights: { clustered: false },
    physics: false,
    pbrSize: desk ? 256 : 128,
  });

  await world.load((f: number) => onProgress?.(0.22 + f * 0.72, `Building ${cityEntry.name}`));

  scene.fog = prevFog;
  scene.environment = prevEnv;
  scene.environmentIntensity = prevEnvIntensity;

  if (typeof world.trimMemory === 'function') {
    world.trimMemory(renderer);
  }

  const worldOffsetX = world.offset?.x ?? 0;
  const worldOffsetZ = world.offset?.z ?? 0;

  if (world.group) worldContainer.add(world.group);
  worldContainer.visible = true;

  const mapSpawn = typeof world.getSpawn === 'function' ? world.getSpawn() : null;
  const spawnPoint =
    cityId === 'garage'
      ? { x: SAVED_GARAGE_CONFIG.spawnOutside.x, z: SAVED_GARAGE_CONFIG.spawnOutside.z, yaw: 0 }
      : {
          x: mapSpawn?.position?.x ?? 0,
          z: mapSpawn?.position?.z ?? 0,
          yaw: mapSpawn && Number.isFinite(mapSpawn.headingRad) ? mapSpawn.headingRad : 0,
        };

  // Warm tick at the actual spawn point so nearby buildings/roads stream immediately
  world.update(0.016, new THREE.Vector3(spawnPoint.x, 12, spawnPoint.z));
  onProgress?.(1, `${cityEntry.name} ready`);

  const gBounds = SAVED_GARAGE_CONFIG.clearBounds;
  const isInsideCpmPad = (x: number, z: number, pad = 2) =>
    hasGarage &&
    x >= gBounds.minX - pad &&
    x <= gBounds.maxX + pad &&
    z >= gBounds.minZ - pad &&
    z <= gBounds.maxZ + pad;

  let lastSyncedTime = initialTimeOfDay;
  const scratchSurface = { tag: 'ground' };
  const colliderScratch: Array<{
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    minZ: number;
    maxZ: number;
    kind?: number;
  }> = [];

  const groundAt = (x: number, z: number, hintY?: number): number | null => {
    if (!isInsideAllWorldFootprint(x, z)) return null;
    if (hasGarage) {
      const garageY = getGaragePadFloorY(x, z, 2);
      if (garageY !== null) return garageY;
    }
    // Allow climbing bridge ramps & steps (1.25m step tolerance) while ignoring overhead decks well above
    const mwH = world.getGroundHeight(x, z, hintY, 1.25);
    return Number.isFinite(mwH) ? mwH : 0;
  };

  const surfaceAt = (x: number, z: number, hintY?: number): AllWorldSurfaceTag | null => {
    if (!isInsideAllWorldFootprint(x, z)) return null;
    if (isInsideCpmPad(x, z, 14)) return 'road';
    // When on an elevated bridge/overpass deck above water or park grass, tag surface as road asphalt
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

  const resolveCircle = (x: number, z: number, r: number, carY?: number): [number, number] => {
    if (!isInsideAllWorldFootprint(x, z) || !world.colliders) return [x, z];
    let cx = x;
    let cz = z;
    if (isInsideCpmPad(cx, cz, 4)) return [cx, cz];
    const hasCarY = typeof carY === 'number' && Number.isFinite(carY);

    for (let iter = 0; iter < 2; iter++) {
      colliderScratch.length = 0;
      const hits = world.colliders.query(cx, cz, r + 2.0, colliderScratch);
      for (let i = 0; i < hits.length; i++) {
        const b = hits[i];
        if (!b || b.maxY <= 0.4) continue;
        if (hasCarY) {
          // Skip colliders clearly below the car (driving on bridge or jumping over a wall) or overhead
          if ((carY as number) > b.maxY - 0.25) continue;
          if ((carY as number) + 1.6 < b.minY) continue;
        }
        if (
          hasGarage &&
          b.maxX >= gBounds.minX &&
          b.minX <= gBounds.maxX &&
          b.maxZ >= gBounds.minZ &&
          b.minZ <= gBounds.maxZ
        ) {
          continue;
        }
        [cx, cz] = pushCircleOutAabb(cx, cz, r, b.minX, b.maxX, b.minZ, b.maxZ);
      }
    }
    return [cx, cz];
  };

  const describeLocation = (x: number, z: number): string => {
    if (isInsideCpmPad(x, z, 10)) return 'Garage · Midtown NYC';
    if (cityId === 'miami') return 'Miami Beach';
    if (isInsideAllWorldFootprint(x, z)) return 'Midtown NYC';
    return 'Open Ocean';
  };

  const minimapRaw = world.getMinimapData();
  const worldLandmarks: AllWorldLandmark[] = landmarks.map(
    (lm: { name: string; x: number; z: number; h?: number; color: string; group: string; district: string }) => ({
      name: lm.name,
      x: lm.x - worldOffsetX,
      z: lm.z - worldOffsetZ,
      h: lm.h || 10,
      color: lm.color,
      group: lm.group,
      district: lm.district,
    }),
  );

  return {
    cityId,
    getSpawnPoint: () => ({ ...spawnPoint }),
    groundAt,
    surfaceAt,
    resolveCircle,
    describeLocation,
    syncTimeOfDay: (hours: number) => {
      const normalized = ((hours % 24) + 24) % 24;
      const diff = Math.abs(normalized - lastSyncedTime);
      if (diff < 0.25 || diff > 23.75) return;
      lastSyncedTime = normalized;
      world.setTimeOfDay(normalized);
    },
    setSize: (width: number, height: number, pixelRatio: number) => {
      world.setSize(width, height, pixelRatio);
    },
    setVisible: (visible: boolean) => {
      worldContainer.visible = visible;
    },
    update: (dt: number, _elapsed: number, cam: THREE.Camera | null) => {
      const camPos = cam ? cam.position : null;
      world.update(dt, camPos);
    },
    getMinimapSnapshot: () => ({
      cityId,
      roads: minimapRaw.roads || [],
      roadClasses: minimapRaw.roadClasses || [],
      buildings: minimapRaw.buildings || [],
      land: minimapRaw.land || [],
      parks: minimapRaw.parks || [],
      bounds: { ...minimapRaw.bounds },
      landmarks: worldLandmarks,
      oceanDriveOffsetX: NaN,
      miamiStartX: cityId === 'miami' ? -Infinity : Infinity,
      districtVantages: STANDALONE_VANTAGES,
    }),
    dispose: () => {
      const disposedTex = new Set<THREE.Texture>();
      const disposedMat = new Set<THREE.Material>();
      const sharedEnv = scene.environment ?? prevEnv;
      disposeDetachedGroup(world.group, worldContainer, sharedEnv, disposedTex, disposedMat);
      scene.remove(worldContainer);
      if (world.mat && typeof world.mat === 'object') {
        for (const m of Object.values(world.mat)) {
          disposeMaterialTree(m, disposedMat, disposedTex, sharedEnv);
        }
      }
      disposeNestedTextures(world.tex, disposedTex, sharedEnv, new Set());
      if (typeof world.dispose === 'function') {
        world.dispose();
      }
    },
  };
}
