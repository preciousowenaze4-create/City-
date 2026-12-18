import * as THREE from 'three';
import { TextureSets } from '@vibe/engine/render';
import { MapWorld } from '@vibe/engine/world';
import { prepareMiamiData } from './samples/miami-drive/world.js';
import { buildCrowns } from './samples/nyc-night/crowns.js';
import { buildRooftops } from './samples/nyc-night/rooftops.js';
import { loadAndMergeCities } from './samples/city/merge.js';
import { loadOceanDriveDistrict } from './samples/city/ocean-drive.js';
import { preloadCars } from './samples/ocean-drive/world/cars-glb.js';
import { streetPlan } from './samples/ocean-drive/world/hotels.js';
import { SAVED_GARAGE_CONFIG } from '../world/worldLayout';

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
  groundAt: (x: number, z: number, hintY?: number) => number | null;
  surfaceAt: (x: number, z: number, hintY?: number) => AllWorldSurfaceTag | null;
  resolveCircle: (x: number, z: number, r: number) => [number, number];
  describeLocation: (x: number, z: number) => string;
  syncTimeOfDay: (hours: number) => void;
  setSize: (width: number, height: number, pixelRatio: number) => void;
  update: (dt: number, elapsed: number, camera: THREE.Camera | null) => void;
  getMinimapSnapshot: () => AllWorldMinimapSnapshot;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
}

// Bounding rectangle enclosing the entire All-.git unified multi-city world
export const ALL_WORLD_FOOTPRINT = {
  minX: -1600,
  maxX: 6800,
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

function appendOceanDriveBridge(
  map: { roads: Array<{ p?: Array<[number, number]>; c?: string; l?: number; n?: string; _district?: string }> },
  nycCenter: { x: number; z: number },
  miamiDistrict: { id: string } | undefined,
  odOffsetX: number,
): void {
  if (!miamiDistrict) return;
  const odMapX = odOffsetX + nycCenter.x;
  const miamiRoadsList = map.roads.filter((r) => r._district === 'miami' && r.p && r.p.length >= 2);
  let miamiEastPt: [number, number] | null = null;
  let bestScore = Infinity;
  for (const r of miamiRoadsList) {
    if (/^(footway|path|steps|cycleway|service)$/.test(r.c || '')) continue;
    for (const p of r.p!) {
      const score = Math.abs(p[1] - nycCenter.z) - p[0] * 0.25;
      if (score < bestScore) {
        bestScore = score;
        miamiEastPt = p;
      }
    }
  }
  if (!miamiEastPt) return;
  const linkEnd: [number, number] = [odMapX - 395, nycCenter.z];
  map.roads.push({
    p: [
      [miamiEastPt[0], miamiEastPt[1]],
      [(miamiEastPt[0] + linkEnd[0]) * 0.5, (miamiEastPt[1] + linkEnd[1]) * 0.5],
      linkEnd,
    ],
    c: 'primary',
    l: 4,
    n: 'Miami Beach – Ocean Drive Bridge',
    _district: 'miami',
  });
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

  // Clear buildings across both the cpm_garage pad (including bay approach path) and spawnOutside driveway
  const buildingClearBox = {
    minX: g.minX - 10,
    maxX: g.maxX + 8,
    minZ: Math.min(g.minZ, so.z - 16),
    maxZ: g.maxZ + 8,
  };
  map.buildings = map.buildings.filter((b) => !polyOverlapsWorldBox(b?.p, sx, sz, buildingClearBox));

  // Keep green/water/piers off the garage interior & immediate driveway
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

  // Keep trees/poles/signals out of the garage building footprint and the car spawn driveway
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

  // Prevent street asphalt from clipping through the raised cpm_garage floor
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

  // Connect spawnOutside (-179, 62) to the nearest Midtown NYC avenue outside the garage pad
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

function disposeDetachedGroup(group: THREE.Object3D | null | undefined, scene: THREE.Scene): void {
  if (!group) return;
  scene.remove(group);
  const disposedGeo = new Set<THREE.BufferGeometry>();
  const disposedMat = new Set<THREE.Material>();
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !disposedGeo.has(mesh.geometry)) {
      disposedGeo.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = mesh.material
      ? Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material]
      : [];
    for (const m of mats) {
      if (m && !disposedMat.has(m)) {
        disposedMat.add(m);
        m.dispose();
      }
    }
  });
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
    onProgress,
  } = options;
  const desk = !isMobile && !isIOS && !isSoftwareGl;

  // Preserve OpenWorldEngine's authoritative fog, environment, and lights before MapWorld builds
  const prevFog = scene.fog;
  const prevEnv = scene.environment;
  const prevEnvIntensity = scene.environmentIntensity;

  const base = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/');
  TextureSets.configure({
    base: `${base}nyc/textures-512/`,
    manifestIds: true,
    basisPath: `${base}miami/basis/`,
    proceduralWorkers: false,
    ...(desk ? { maxAnisotropy: Math.min(8, maxAnisotropy) } : {}),
  });

  const carsPreload = Promise.race([
    preloadCars(),
    new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 3500)),
  ]);

  const mergedRaw = await loadAndMergeCities(
    [
      { id: 'nyc', name: 'Midtown NYC', url: `${base}nyc/map/city.json` },
      { id: 'miami', name: 'Miami Beach', url: `${base}miami/map/city.json`, prepare: prepareMiamiData },
    ],
    (f: number) => onProgress?.(f * 0.18, 'Loading city maps'),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const map = mergedRaw.map as any;
  const districts = mergedRaw.districts;
  const landmarks = mergedRaw.landmarks;

  const nycDistrict = districts.find((d: { id: string }) => d.id === 'nyc') || districts[0];
  const miamiDistrict = districts.find((d: { id: string }) => d.id === 'miami');
  const nycCenter = nycDistrict ? nycDistrict.center : { x: 0, z: 0 };
  const miamiWorldMaxX = miamiDistrict
    ? miamiDistrict.bounds.maxX - nycCenter.x
    : map.bounds.maxX - nycCenter.x;
  const odOffsetX = Math.round(miamiWorldMaxX + 460);

  clearAndConnectGarageZone(map, nycCenter);
  appendOceanDriveBridge(map, nycCenter, miamiDistrict, odOffsetX);

  const miamiRoads = new Set<string>(
    (map.roads as Array<{ _district?: string; n?: string }>)
      .filter((r) => r._district === 'miami' && r.n)
      .map((r) => r.n as string),
  );

  // Use single-cascade PCF in MapWorld's internal Atmosphere so OpenWorldEngine's shaders/cascades remain untouched,
  // and immediately detach MapWorld's own sky/sun/hemi after load.
  const world = new MapWorld({
    scene,
    renderer,
    data: { map, farlandUrl: false },
    terrain: false,
    filler: false,
    timeOfDay: initialTimeOfDay,
    atmosphere: {
      camera,
      shadows: { cascades: 1, kernel: 'pcf', singleMapSize: 512 },
      maxCasterHeight: 420,
      flare: false,
    },
    spawn: nycDistrict
      ? { at: { x: nycDistrict.center.x, z: nycDistrict.center.z, heading: 0 } }
      : undefined,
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
      radius: desk ? 620 : 380,
      spawnRadius: desk ? 260 : 160,
      fillerRadius: 0,
      keep: desk ? 220 : 140,
      maxReach: desk ? 300 : 160,
      openRadius: desk ? 260 : 140,
      altitudeScale: 3,
      detailMargin: desk ? 48 : 24,
      detailKeep: desk ? 36 : 20,
      budgetMs: 1.5,
      maxConcurrent: 1,
      uploadBytesPerFrame: 2.5e6,
    },
    lights: { clustered: false },
    physics: false,
    pbrSize: 256,
  });

  await world.load((f: number) => onProgress?.(0.18 + f * 0.48, 'Building Open World cities'));

  // Detach MapWorld's internal sky dome, lights, and PMREM so OpenWorldEngine remains sole atmosphere authority
  const stripMapWorldAtmosphere = () => {
    const atmo = world.atmo as {
      sky?: THREE.Object3D;
      hemi?: THREE.Object3D;
      sun?: THREE.Object3D & { target?: THREE.Object3D };
      cascadeLights?: Array<THREE.Object3D & { target?: THREE.Object3D }>;
      pmrem?: { dispose?: () => void } | null;
      envRT?: { dispose?: () => void } | null;
      skyCubeRT?: { dispose?: () => void } | null;
      cloudAtlas?: { texture?: THREE.Texture } | null;
      camera?: THREE.Camera | null;
    } | null;
    if (atmo) {
      if (atmo.sky) scene.remove(atmo.sky);
      if (atmo.hemi) scene.remove(atmo.hemi);
      if (atmo.sun) {
        scene.remove(atmo.sun);
        if (atmo.sun.target) scene.remove(atmo.sun.target);
      }
      if (Array.isArray(atmo.cascadeLights)) {
        for (const cl of atmo.cascadeLights) {
          scene.remove(cl);
          if (cl.target) scene.remove(cl.target);
        }
      }
      atmo.envRT?.dispose?.();
      atmo.envRT = null;
      atmo.skyCubeRT?.dispose?.();
      atmo.skyCubeRT = null;
      atmo.pmrem?.dispose?.();
      atmo.pmrem = null;
      atmo.camera = camera;
    }
    scene.fog = prevFog;
    scene.environment = prevEnv;
    scene.environmentIntensity = prevEnvIntensity;
  };
  stripMapWorldAtmosphere();

  if (typeof world.trimMemory === 'function') {
    world.trimMemory(renderer);
  }

  // Clip MapWorld bay water east of Biscayne Bay so Ocean Drive's Atlantic sea and white sand beach render cleanly
  if (world.mat?.water) {
    const prevCompile = world.mat.water.onBeforeCompile;
    const prevKey = world.mat.water.customProgramCacheKey;
    const uOdCutX = { value: odOffsetX - 404 };
    world.mat.water.onBeforeCompile = (sh: THREE.WebGLProgramParametersWithUniforms, r: THREE.WebGLRenderer) => {
      prevCompile?.(sh, r);
      sh.uniforms.uOdCutX = uOdCutX;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uOdCutX;')
        .replace(
          '#include <clipping_planes_fragment>',
          '#include <clipping_planes_fragment>\nif (vWPos.x > uOdCutX && abs(vWPos.z) < 2800.0) discard;',
        );
    };
    world.mat.water.customProgramCacheKey = () => `${prevKey ? prevKey() : 'bay'}-odcut`;
    world.mat.water.needsUpdate = true;
  }

  const oceanDrive = await loadOceanDriveDistrict({
    scene,
    renderer,
    offsetX: odOffsetX,
    carsPreload,
    onProgress: (f: number) => onProgress?.(0.66 + f * 0.28, 'Building Ocean Drive district'),
  });

  // Ensure scene fog & env remain clean after Ocean Drive build
  stripMapWorldAtmosphere();

  const worldOffsetX = world.offset?.x ?? 0;
  const worldOffsetZ = world.offset?.z ?? 0;

  let crownsGroup: THREE.Object3D | null = null;
  let rooftopsGroup: THREE.Object3D | null = null;
  try {
    const localNycCenter = {
      x: nycCenter.x - worldOffsetX,
      z: nycCenter.z - worldOffsetZ,
    };
    const crowns = buildCrowns({
      world,
      scene,
      center: localNycCenter,
      radius: desk ? 900 : 550,
      max: desk ? 110 : 50,
    });
    crownsGroup = crowns?.group ?? null;
    const rooftops = buildRooftops({
      world,
      scene,
      center: localNycCenter,
      skip: crowns?.crowned,
      radius: desk ? 650 : 400,
      max: desk ? 140 : 60,
      ac: 0,
    });
    rooftopsGroup = rooftops?.group ?? null;
  } catch {
    // Rooftop crowns optional on constrained GPUs
  }

  const worldContainer = new THREE.Group();
  worldContainer.name = 'AllWorldContainer';
  scene.add(worldContainer);

  if (world.group) worldContainer.add(world.group);
  if (oceanDrive.root) worldContainer.add(oceanDrive.root);
  if (crownsGroup) worldContainer.add(crownsGroup);
  if (rooftopsGroup) worldContainer.add(rooftopsGroup);

  // Fully visible environment and houses from All-.git
  worldContainer.visible = true;

  // Initial warm tick centered at garage/Midtown NYC
  world.update(0.016, new THREE.Vector3(-180, 12, 120));
  oceanDrive.update(0.016, 0, camera);
  onProgress?.(1, 'World ready');

  const odHotelBoxes = buildOceanDriveHotelColliders(odOffsetX);
  const miamiWorldMinX = miamiDistrict ? miamiDistrict.bounds.minX - worldOffsetX : 800;
  const odWorldMinX = odOffsetX - 420;
  const gBounds = SAVED_GARAGE_CONFIG.clearBounds;
  const isInsideCpmPad = (x: number, z: number, pad = 2) =>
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
    if (isInsideCpmPad(x, z, 2)) {
      return SAVED_GARAGE_CONFIG.center.y;
    }
    const odMinH = oceanDrive.getMinHeightAt(x, z);
    if (x >= odWorldMinX && Number.isFinite(odMinH) && odMinH > -50) {
      return odMinH;
    }
    const mwH = world.getGroundHeight(x, z, hintY);
    if (Number.isFinite(odMinH) && odMinH > mwH) {
      return odMinH;
    }
    return Number.isFinite(mwH) ? mwH : 0;
  };

  const surfaceAt = (x: number, z: number, hintY?: number): AllWorldSurfaceTag | null => {
    if (!isInsideAllWorldFootprint(x, z)) return null;
    if (isInsideCpmPad(x, z, 14)) return 'road';
    const odH = oceanDrive.getMinHeightAt(x, z);
    if (x >= odWorldMinX && Number.isFinite(odH) && odH > -50) {
      if (odH < -0.55) return 'water';
      if (x - odOffsetX > 12) return 'gravel';
      return 'road';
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

  const pushCircleOutAabb = (
    cx: number,
    cz: number,
    r: number,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
  ): [number, number] => {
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
    // Circle center sits inside the AABB: push toward closest edge
    const penL = cx - minX;
    const penR = maxX - cx;
    const penT = cz - minZ;
    const penB = maxZ - cz;
    const m = Math.min(penL, penR, penT, penB);
    if (m === penL) return [minX - r, cz];
    if (m === penR) return [maxX + r, cz];
    if (m === penT) return [cx, minZ - r];
    return [cx, maxZ + r];
  };

  const resolveCircle = (x: number, z: number, r: number): [number, number] => {
    if (!isInsideAllWorldFootprint(x, z)) return [x, z];
    let cx = x;
    let cz = z;
    if (isInsideCpmPad(cx, cz, 4)) return [cx, cz];

    for (let iter = 0; iter < 2; iter++) {
      colliderScratch.length = 0;
      const hits = world.colliders.query(cx, cz, r + 2.0, colliderScratch);
      for (let i = 0; i < hits.length; i++) {
        const b = hits[i];
        if (!b || b.maxY <= 0.4) continue;
        // Never collide with anything clipped inside the garage clear pad
        if (
          b.maxX >= gBounds.minX &&
          b.minX <= gBounds.maxX &&
          b.maxZ >= gBounds.minZ &&
          b.minZ <= gBounds.maxZ
        ) {
          continue;
        }
        [cx, cz] = pushCircleOutAabb(cx, cz, r, b.minX, b.maxX, b.minZ, b.maxZ);
      }
      if (cx >= odWorldMinX) {
        for (let i = 0; i < odHotelBoxes.length; i++) {
          const hb = odHotelBoxes[i];
          if (
            cx + r < hb.minX ||
            cx - r > hb.maxX ||
            cz + r < hb.minZ ||
            cz - r > hb.maxZ
          ) {
            continue;
          }
          [cx, cz] = pushCircleOutAabb(cx, cz, r, hb.minX, hb.maxX, hb.minZ, hb.maxZ);
        }
      }
    }
    return [cx, cz];
  };

  const describeLocation = (x: number, z: number): string => {
    if (isInsideCpmPad(x, z, 10)) return 'Garage · Midtown NYC';
    if (x >= odWorldMinX) return 'Ocean Drive';
    if (x >= miamiWorldMinX) return 'Miami Beach';
    if (isInsideAllWorldFootprint(x, z)) return 'Midtown NYC';
    return 'Open Ocean';
  };

  const minimapRaw = world.getMinimapData();
  const mergedRoads: Array<Array<[number, number]>> = [
    ...(minimapRaw.roads || []),
    ...(oceanDrive.roads || []),
  ];
  const mergedClasses: string[] = [
    ...(minimapRaw.roadClasses || []),
    ...(oceanDrive.roadClasses || []),
  ];
  const worldLandmarks: AllWorldLandmark[] = [
    ...landmarks.map((lm: { name: string; x: number; z: number; h?: number; color: string; group: string; district: string }) => ({
      name: lm.name,
      x: lm.x - worldOffsetX,
      z: lm.z - worldOffsetZ,
      h: lm.h || 10,
      color: lm.color,
      group: lm.group,
      district: lm.district,
    })),
    ...(oceanDrive.landmarks || []),
  ];

  const miamiCx = miamiDistrict ? miamiDistrict.center.x - worldOffsetX : 2050;
  const miamiCz = miamiDistrict ? miamiDistrict.center.z - worldOffsetZ : 0;
  const districtVantages = [
    { id: 'garage', label: 'Garage', x: SAVED_GARAGE_CONFIG.spawnOutside.x, z: SAVED_GARAGE_CONFIG.spawnOutside.z },
    { id: 'nyc', label: 'Midtown NYC', x: 0, z: 0 },
    { id: 'miami', label: 'Miami Beach', x: miamiCx, z: miamiCz },
    { id: 'ocean-drive', label: 'Ocean Drive', x: odOffsetX - 6, z: 24 },
  ];

  const combinedBounds = {
    minX: Math.min(minimapRaw.bounds.minX, oceanDrive.bounds.minX),
    maxX: Math.max(minimapRaw.bounds.maxX, oceanDrive.bounds.maxX),
    minZ: Math.min(minimapRaw.bounds.minZ, oceanDrive.bounds.minZ),
    maxZ: Math.max(minimapRaw.bounds.maxZ, oceanDrive.bounds.maxZ),
  };

  return {
    groundAt,
    surfaceAt,
    resolveCircle,
    describeLocation,
    syncTimeOfDay: (hours: number) => {
      const normalized = ((hours % 24) + 24) % 24;
      const diff = Math.abs(normalized - lastSyncedTime);
      if (diff < 0.25 || diff > 23.75) return;
      lastSyncedTime = normalized;
      const liveFog = scene.fog;
      const liveEnv = scene.environment;
      const liveEnvIntensity = scene.environmentIntensity;
      world.setTimeOfDay(normalized);
      scene.fog = liveFog;
      scene.environment = liveEnv;
      scene.environmentIntensity = liveEnvIntensity;
    },
    setSize: (width: number, height: number, pixelRatio: number) => {
      world.setSize(width, height, pixelRatio);
    },
    setVisible: (visible: boolean) => {
      worldContainer.visible = visible;
    },
    update: (dt: number, elapsed: number, cam: THREE.Camera | null) => {
      const camPos = cam ? cam.position : null;
      const liveFog = scene.fog;
      world.update(dt, camPos);
      if (camPos && camPos.x >= odOffsetX - 2000) {
        oceanDrive.update(dt, elapsed, cam);
      }
      scene.fog = liveFog;
    },
    getMinimapSnapshot: () => ({
      roads: mergedRoads,
      roadClasses: mergedClasses,
      buildings: minimapRaw.buildings || [],
      land: minimapRaw.land || [],
      parks: minimapRaw.parks || [],
      bounds: combinedBounds,
      landmarks: worldLandmarks,
      oceanDriveOffsetX: odOffsetX,
      miamiStartX: miamiWorldMinX,
      districtVantages,
    }),
    dispose: () => {
      scene.remove(worldContainer);
      disposeDetachedGroup(world.group, worldContainer as unknown as THREE.Scene);
      disposeDetachedGroup(oceanDrive.root, worldContainer as unknown as THREE.Scene);
      disposeDetachedGroup(crownsGroup, worldContainer as unknown as THREE.Scene);
      disposeDetachedGroup(rooftopsGroup, worldContainer as unknown as THREE.Scene);
      world.tex?.facade?.albedo?.dispose?.();
      world.tex?.facade?.data?.dispose?.();
    },
  };
}
