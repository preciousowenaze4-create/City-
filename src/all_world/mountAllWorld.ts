import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TextureSets } from '@vibe/engine/render';
import { MapWorld } from '@vibe/engine/world';
import { prepareMiamiData } from './samples/miami-drive/world.js';
import { loadAndMergeCities } from './samples/city/merge.js';
import { loadOceanDriveDistrict } from './samples/city/ocean-drive.js';
import { streetPlan } from './samples/ocean-drive/world/hotels.js';
import { CROSS, CROSS_STREETS } from './samples/ocean-drive/world/layout.js';
import { mulberry32 } from './samples/ocean-drive/textures/noise.js';
import {
  CUSTOM_DISTRICTS,
  describeCameraContext,
  DISTRICT_CONNECTING_ROADS,
  EXPANDED_WORLD_FOOTPRINT,
  MIAMI_WORLD_OFFSET,
  OCEAN_DRIVE_WORLD_OFFSET,
  SAVED_GARAGE_CONFIG,
} from '../world/worldLayout';
import { GAS_STATION_SITES } from '../world/gasStationSites';
import {
  createGasStationManager,
  type GasStationFrameResult,
} from '../world/gasStationManager';
import { classifyBuildingPinCategory } from '../world/mapNavigation';
import { buildMetropolisMapGrid } from '../world/mapShapes';
import { carAudioEngine } from '../world/carAudioEngine';
import {
  createKnockableRoadProps,
  generatePropsAlongRoadPolylines,
} from '../world/knockableRoadProps';
import {
  WORLD_VANTAGES,
  type CityId,
  type WorldVantageEntry,
} from '../world/spawnCatalog';
import { makeFurnitureGeometry } from './engine/world/Furniture.js';
import { mountLibreCorsaTrack, type LibreCorsaTrackHandle } from '../world/libreCorsaTrack';
import { LIBRE_CORSA_TRACK_CENTER } from '../world/libreCorsaTrackMath';

export { WORLD_VANTAGES, type CityId, type WorldVantageEntry };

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
  roadNames?: string[];
  buildings: Array<Array<[number, number]>>;
  land: Array<Array<[number, number]>>;
  parks: Array<Array<[number, number]>>;
  water?: Array<Array<[number, number]>>;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  landmarks: AllWorldLandmark[];
  oceanDriveOffsetX: number;
  miamiStartX: number;
  districtVantages: Array<{ id: string; label: string; x: number; z: number }>;
}

export type AllWorldSurfaceTag = 'road' | 'sidewalk' | 'grass' | 'gravel' | 'water';

export interface KnockedPropHit {
  type: string;
  kind: 'pole' | 'bollard' | 'hydrant' | 'cone' | 'barrier';
  hitX: number;
  hitY: number;
  hitZ: number;
  dragRatio: number;
  isMetallic?: boolean;
}

export interface AllWorldHandle {
  cityId: CityId;
  getSpawnPoint: () => { x: number; z: number; yaw: number };
  snapToRoad?: (
    x: number,
    z: number,
    preferredYaw?: number,
    maxRadius?: number,
  ) => { x: number; z: number; yaw: number } | null;
  warmAt?: (x: number, z: number, budgetMs?: number) => { pending: number; building: number };
  groundAt: (x: number, z: number, hintY?: number) => number | null;
  surfaceAt: (x: number, z: number, hintY?: number) => AllWorldSurfaceTag | null;
  resolveCircle: (x: number, z: number, r: number, carY?: number) => [number, number];
  tryKnockPropAt?: (
    x: number,
    z: number,
    r: number,
    velX: number,
    velZ: number,
    carY?: number,
  ) => KnockedPropHit | null;
  describeLocation: (x: number, z: number) => string;
  syncTimeOfDay: (hours: number) => void;
  setSize: (width: number, height: number, pixelRatio: number) => void;
  update: (dt: number, elapsed: number, camera: THREE.Camera | null) => void;
  updateGasStations?: (
    dt: number,
    carX: number,
    carZ: number,
    carSpeedKmh: number,
    fuelPortWorld: THREE.Vector3 | null,
    fuelPortNormal: THREE.Vector3 | null,
    isRefueling: boolean,
    carYaw?: number,
    resolveFuelPortToward?: (
      pumpWorld: THREE.Vector3,
      outPos: THREE.Vector3,
      outNormal: THREE.Vector3,
    ) => boolean,
  ) => GasStationFrameResult;
  getMinimapSnapshot: () => AllWorldMinimapSnapshot;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
}

// Bounding rectangle enclosing a single loaded standalone city world
export const ALL_WORLD_FOOTPRINT = EXPANDED_WORLD_FOOTPRINT;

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

const STANDALONE_VANTAGES = WORLD_VANTAGES.map((v) => ({
  id: v.id,
  label: v.label,
  x: v.x,
  z: v.z,
}));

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

function clearAndConnectExpandedCity(
  map: {
    buildings: Array<{ p?: Array<[number, number]> }>;
    roads: Array<{ p?: Array<[number, number]>; c?: string; l?: number; n?: string; _district?: string }>;
    land?: Array<{ p?: Array<[number, number]> }>;
    outer?: number;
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

  const extraBoxes = CUSTOM_DISTRICTS.filter((d) => d.id !== 'cpm_garage').map((d) => ({
    minX: d.clearMinX,
    maxX: d.clearMaxX,
    minZ: d.clearMinZ,
    maxZ: d.clearMaxZ,
  }));

  const buildingClearBox = {
    minX: g.minX - 10,
    maxX: g.maxX + 8,
    minZ: Math.min(g.minZ, so.z - 16),
    maxZ: g.maxZ + 8,
  };
  const allBuildingClearBoxes = [buildingClearBox, ...extraBoxes];
  map.buildings = map.buildings.filter(
    (b) => !allBuildingClearBoxes.some((box) => polyOverlapsWorldBox(b?.p, sx, sz, box)),
  );

  const surfaceClearBox = {
    minX: g.minX - 4,
    maxX: g.maxX + 4,
    minZ: g.minZ - 4,
    maxZ: g.maxZ + 4,
  };
  const allSurfaceClearBoxes = [surfaceClearBox, ...extraBoxes];
  const overlapsAnySurface = (p: { p?: Array<[number, number]> } | undefined) =>
    allSurfaceClearBoxes.some((box) => polyOverlapsWorldBox(p?.p, sx, sz, box));
  map.parks = map.parks.filter((p) => !overlapsAnySurface(p));
  map.water = map.water.filter((w) => !overlapsAnySurface(w));
  map.piers = map.piers.filter((p) => !overlapsAnySurface(p));
  map.parking = map.parking.filter((p) => !overlapsAnySurface(p));
  map.plazas = map.plazas.filter((p) => !overlapsAnySurface(p));

  const isPropBlocked = (pt: [number, number]): boolean => {
    const wx = pt[0] - sx;
    const wz = pt[1] - sz;
    const inBay = wx >= g.minX - 5 && wx <= g.maxX + 5 && wz >= g.minZ - 5 && wz <= g.maxZ + 5;
    const inDriveway = wx >= so.x - 16 && wx <= so.x + 16 && wz >= so.z - 16 && wz <= g.minZ + 6;
    const inCircuitFootprint = wx >= -1300 && wx <= 760 && wz >= 1060 && wz <= 2170;
    const atSouthConnector =
      wz >= 736 &&
      wz <= 820 &&
      (Math.abs(wx - 588.9) <= 22 || Math.abs(wx - 245.2) <= 20);
    if (inBay || inDriveway || inCircuitFootprint || atSouthConnector) return true;
    for (let i = 0; i < extraBoxes.length; i++) {
      const b = extraBoxes[i];
      if (wx >= b.minX - 3 && wx <= b.maxX + 3 && wz >= b.minZ - 3 && wz <= b.maxZ + 3) {
        return true;
      }
    }
    return false;
  };
  map.trees = map.trees.filter((t) => !isPropBlocked(t));
  map.signals = map.signals.filter((s) => !isPropBlocked(s));
  map.lamps = map.lamps.filter((l) => !isPropBlocked(l));

  const roadClearBoxes = [g, ...extraBoxes];
  map.roads = map.roads.filter((r) => {
    if (!r?.p || r.p.length < 2) return false;
    for (let bIdx = 0; bIdx < roadClearBoxes.length; bIdx++) {
      const box = roadClearBoxes[bIdx];
      let allInside = true;
      for (let i = 0; i < r.p.length; i++) {
        const wx = r.p[i][0] - sx;
        const wz = r.p[i][1] - sz;
        if (wx < box.minX + 3 || wx > box.maxX - 3 || wz < box.minZ + 3 || wz > box.maxZ - 3) {
          allInside = false;
          break;
        }
      }
      if (allInside) return false;
    }
    return true;
  });

  // Preserve Miami's shifted coastal land polygons + keep Ocean Drive bay open water,
  // while adding NYC + Metropolis landmass, connecting causeway ribbons, and Gas Station islands
  const existingLand = Array.isArray(map.land) ? map.land.filter((l) => l && Array.isArray(l.p) && l.p.length >= 3) : [];
  map.land = [
    ...existingLand,
    {
      p: [
        [-860 + sx, -860 + sz],
        [3480 + sx, -860 + sz],
        [3480 + sx, 3600 + sz],
        [-860 + sx, 3600 + sz],
      ],
    },
    // I-95 North Bay Bridge causeway (NYC <-> Miami South Pointe) + I-95 Travel Plaza island
    {
      p: [
        [72 + sx, -1290 + sz],
        [112 + sx, -1290 + sz],
        [112 + sx, -740 + sz],
        [72 + sx, -740 + sz],
      ],
    },
    {
      p: [
        [88 + sx, -1068 + sz],
        [272 + sx, -1068 + sz],
        [272 + sx, -932 + sz],
        [88 + sx, -932 + sz],
      ],
    },
    // Ocean Causeway Bridge strip (NYC West 38th <-> Ocean Drive) + Ocean Causeway Station island
    {
      p: [
        [-1686 + sx, 2 + sz],
        [-740 + sx, 2 + sz],
        [-740 + sx, 46 + sz],
        [-1686 + sx, 46 + sz],
      ],
    },
    {
      p: [
        [-1295 + sx, -112 + sz],
        [-1145 + sx, -112 + sz],
        [-1145 + sx, 42 + sz],
        [-1295 + sx, 42 + sz],
      ],
    },
    // MacArthur Coastal Highway strip (Ocean Drive <-> Miami MacArthur Causeway)
    {
      p: [
        [-1720 + sx, -1696 + sz],
        [-1676 + sx, -1696 + sz],
        [-1676 + sx, -920 + sz],
        [-1720 + sx, -920 + sz],
      ],
    },
    {
      p: [
        [-1720 + sx, -1696 + sz],
        [-1260 + sx, -1696 + sz],
        [-1260 + sx, -1654 + sz],
        [-1720 + sx, -1654 + sz],
      ],
    },
    // Metropolis North – Miami Express Loop + Super-Tanker Hub island
    {
      p: [
        [818 + sx, -2485 + sz],
        [862 + sx, -2485 + sz],
        [862 + sx, -1180 + sz],
        [818 + sx, -1180 + sz],
      ],
    },
    {
      p: [
        [580 + sx, -2485 + sz],
        [862 + sx, -2485 + sz],
        [862 + sx, -2442 + sz],
        [580 + sx, -2442 + sz],
      ],
    },
    {
      p: [
        [850 + sx, -1458 + sz],
        [1068 + sx, -1458 + sz],
        [1068 + sx, -1302 + sz],
        [850 + sx, -1302 + sz],
      ],
    },
  ];
  map.outer = Math.max(Number(map.outer) || 9600, 10800);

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

  for (const seg of DISTRICT_CONNECTING_ROADS) {
    if (!seg.points || seg.points.length < 2) continue;
    map.roads.push({
      p: seg.points.map(([wx, wz]): [number, number] => [wx + sx, wz + sz]),
      c: seg.roadClass,
      l: seg.lanes,
      n: seg.name,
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

function buildOceanDriveColliders(
  odOffsetX: number,
  beachColliders?: Array<{ min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }>,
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

  // Background condo towers, back-row buildings, and cross-street pastel houses (matching placeholders.js)
  try {
    const rnd = mulberry32(1234);
    const bgSpecs: Array<{ x0: number; x1: number; z0: number; w: number; h: number; rot: number; kind: number }> = [];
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
      if (h > 26 && rnd() < 0.35) {
        // consume no extra rnd
      }
      const rooftopCount = h > 20 ? 1 + Math.floor(rnd() * 2) : 0;
      for (let k = 0; k < rooftopCount; k++) {
        rnd(); rnd(); rnd(); rnd(); rnd();
      }
    }
    for (let z = -1000; z < 1000;) {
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
        for (let x1 = -94 - r2() * 3; x1 > -300;) {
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

  // Beach seawall, ramp cheek walls, and lifeguard towers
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

function buildCpmGarageWallColliders(): Array<{
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}> {
  const { center, scale } = SAVED_GARAGE_CONFIG;
  // Garage rotates Math.PI around Y and translates to center: (wx, wz) = (center.x - scale * lx, center.z - scale * lz)
  const toWorld = (lx0: number, lx1: number, lz0: number, lz1: number) => ({
    minX: center.x - scale * Math.max(lx0, lx1),
    maxX: center.x - scale * Math.min(lx0, lx1),
    minZ: center.z - scale * Math.max(lz0, lz1),
    maxZ: center.z - scale * Math.min(lz0, lz1),
    minY: -0.5,
    maxY: 10.5,
  });
  return [
    // East, West, and Rear structural garage walls
    toWorld(-23.68, -23.09, -32.24, 0.05),
    toWorld(23.09, 23.68, -32.24, 0.05),
    toWorld(-23.68, 23.68, -32.24, -31.74),
    // Front structural piers framing the 3 open drive-in bay doors (Door1/Door2/Door3 stay clear)
    toWorld(-23.68, -14.94, -0.65, 0.05),
    toWorld(-6.06, -4.44, -0.65, 0.05),
    toWorld(4.44, 6.06, -0.65, 0.05),
    toWorld(14.94, 23.68, -0.65, 0.05),
  ];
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
  initialSpawn?: { x: number; z: number; yaw?: number };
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
    initialSpawn,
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
  // 1. Ocean Drive is mounted inside the unified 5-city Open World below
  // =========================================================================
  if (false as boolean) {
    const odOffsetX = 0;
    const carsPreload = Promise.resolve([]);

    const oceanDrive = await loadOceanDriveDistrict({
      scene,
      renderer,
      offsetX: odOffsetX,
      carsPreload,
      skipCars: true,
      onProgress: (f: number) => onProgress?.(0.05 + f * 0.9, 'Building Ocean Drive'),
    });

    scene.fog = prevFog;
    scene.environment = prevEnv;
    scene.environmentIntensity = prevEnvIntensity;

    if (oceanDrive.root) worldContainer.add(oceanDrive.root);
    worldContainer.visible = true;
    oceanDrive.update(0.016, 0, camera);
    onProgress?.(1, 'Ocean Drive ready');

    const odHotelBoxes = buildOceanDriveColliders(
      odOffsetX,
      (oceanDrive as { beachColliders?: Array<{ min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }> }).beachColliders,
    );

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

    const odPolylines: Array<{ points: ReadonlyArray<readonly [number, number]>; halfWidth: number; isHighway?: boolean }> = [];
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
    if (odPolylines.length === 0) {
      odPolylines.push({
        points: [
          [odOffsetX - 18, -420],
          [odOffsetX - 18, 420],
        ],
        halfWidth: 9.5,
        isHighway: true,
      });
    }
    const odRoadProps = createKnockableRoadProps(
      generatePropsAlongRoadPolylines(odPolylines, 4109),
      (x, z) => groundAt(x, z) ?? 0,
      { castShadow: desk, maxVisible: isMobile ? 16 : 36 },
    );
    worldContainer.add(odRoadProps.root);

    const odWarmCam = new THREE.PerspectiveCamera(60, 1, 0.5, 4000);
    const odFocus = new THREE.Vector3(-18, 0, 24);

    return {
      cityId,
      getSpawnPoint: () => ({ x: -18, z: 24, yaw: 0 }),
      snapToRoad: (_x: number, z: number, preferredYaw?: number) => {
        const clampedZ = Math.max(-820, Math.min(820, Number.isFinite(z) ? z : 24));
        const yaw =
          typeof preferredYaw === 'number' && Number.isFinite(preferredYaw) ? preferredYaw : 0;
        return { x: odOffsetX - 18, z: clampedZ, yaw };
      },
      warmAt: (x: number, z: number) => {
        odWarmCam.position.set(x, 10, z);
        odWarmCam.lookAt(x - 10, 6, z - 40);
        odWarmCam.updateMatrixWorld();
        oceanDrive.update(0.016, 0, odWarmCam);
        return { pending: 0, building: 0 };
      },
      groundAt,
      surfaceAt,
      resolveCircle,
      tryKnockPropAt: (x: number, z: number, r: number, velX: number, velZ: number, carY?: number) => {
        const hit = odRoadProps.tryKnockAt(x, z, r, velX, velZ, carY);
        if (!hit) return null;
        return { type: hit.kind, ...hit };
      },
      describeLocation: () => 'Ocean Drive',
      syncTimeOfDay: () => {},
      setSize: () => {},
      setVisible: (visible: boolean) => {
        worldContainer.visible = visible;
      },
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
        odRoadProps.dispose();
        const disposedTex = new Set<THREE.Texture>();
        const disposedMat = new Set<THREE.Material>();
        const sharedEnv = scene.environment ?? prevEnv;
        disposeDetachedGroup(oceanDrive.root, worldContainer, sharedEnv, disposedTex, disposedMat);
        scene.remove(worldContainer);
      },
    };
  }

  // =========================================================================
  // 1.5. Fast Standalone Garage (~1s boot); Metropolis joins unified 5-city world
  // =========================================================================
  if (cityId === 'garage') {
    onProgress?.(0.25, 'Loading Garage grounds');

    const fp = EXPANDED_WORLD_FOOTPRINT;
    const deckW = fp.maxX - fp.minX;
    const deckD = fp.maxZ - fp.minZ;
    const deckCenterX = (fp.minX + fp.maxX) * 0.5;
    const deckCenterZ = (fp.minZ + fp.maxZ) * 0.5;

    const deckGeo = new THREE.PlaneGeometry(deckW, deckD);
    deckGeo.rotateX(-Math.PI / 2);
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x2c323b,
      roughness: 0.94,
      metalness: 0.04,
      envMapIntensity: 0.25,
    });
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.position.set(deckCenterX, -0.06, deckCenterZ);
    deckMesh.receiveShadow = !isSoftwareGl;
    worldContainer.add(deckMesh);

    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x383e47,
      roughness: 0.88,
      metalness: 0.05,
      envMapIntensity: 0.3,
    });
    const roadGeos: THREE.BufferGeometry[] = [];
    const minimapRoads: Array<Array<[number, number]>> = [];
    const minimapClasses: string[] = [];

    const addRoadRibbon = (
      pts: ReadonlyArray<readonly [number, number]>,
      widthM: number,
      cls: string,
    ) => {
      minimapRoads.push(pts.map(([px, pz]) => [px, pz]));
      minimapClasses.push(cls);
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i];
        const [bx, bz] = pts[i + 1];
        const segLen = Math.hypot(bx - ax, bz - az);
        if (segLen < 0.5) continue;
        const g = new THREE.PlaneGeometry(widthM, segLen + widthM * 0.35);
        g.rotateX(-Math.PI / 2);
        const angle = Math.atan2(bx - ax, bz - az);
        g.rotateY(angle);
        g.translate((ax + bx) * 0.5, -0.02, (az + bz) * 0.5);
        roadGeos.push(g);
        const m = new THREE.Mesh(g, roadMat);
        m.receiveShadow = !isSoftwareGl;
        worldContainer.add(m);
      }
    };

    // Connecting expressways + Garage driveway avenue
    const garageDriveway: ReadonlyArray<readonly [number, number]> = [
      [SAVED_GARAGE_CONFIG.spawnOutside.x, SAVED_GARAGE_CONFIG.clearBounds.minZ],
      [SAVED_GARAGE_CONFIG.spawnOutside.x, SAVED_GARAGE_CONFIG.spawnOutside.z],
      [SAVED_GARAGE_CONFIG.spawnOutside.x, 0],
      [740, 0],
    ];
    addRoadRibbon(garageDriveway, 18, 'primary');
    for (const seg of DISTRICT_CONNECTING_ROADS) {
      addRoadRibbon(seg.points, seg.lanes >= 4 ? 22 : 16, seg.roadClass);
    }

    // Lightweight Metropolis minimap street crossbars
    const metro = CUSTOM_DISTRICTS.find((d) => d.id === 'metropolis');
    if (metro) {
      for (let gx = metro.clearMinX + 240; gx < metro.clearMaxX; gx += 320) {
        minimapRoads.push([[gx, metro.clearMinZ], [gx, metro.clearMaxZ]]);
        minimapClasses.push('secondary');
      }
      for (let gz = metro.clearMinZ + 240; gz < metro.clearMaxZ; gz += 320) {
        minimapRoads.push([[metro.clearMinX, gz], [metro.clearMaxX, gz]]);
        minimapClasses.push('secondary');
      }
    }

    scene.fog = prevFog;
    scene.environment = prevEnv;
    scene.environmentIntensity = prevEnvIntensity;
    worldContainer.visible = true;

    const hasStandaloneGarage = cityId === 'garage';
    const gBounds = SAVED_GARAGE_CONFIG.clearBounds;
    const cpmGarageWallBoxes = hasStandaloneGarage ? buildCpmGarageWallColliders() : [];
    const spawnPt = hasStandaloneGarage
      ? { x: SAVED_GARAGE_CONFIG.spawnOutside.x, z: SAVED_GARAGE_CONFIG.spawnOutside.z, yaw: 0 }
      : { x: 2060, z: 0, yaw: 0 };

    const standaloneGroundAt = (x: number, z: number): number | null => {
      if (!isInsideAllWorldFootprint(x, z)) return null;
      if (hasStandaloneGarage) {
        const gy = getGaragePadFloorY(x, z, 2);
        if (gy !== null) return gy;
      }
      return 0;
    };

    const standalonePolylines: Array<{
      points: ReadonlyArray<readonly [number, number]>;
      halfWidth: number;
      isHighway?: boolean;
    }> = [
      { points: garageDriveway, halfWidth: 9.0, isHighway: false },
      ...DISTRICT_CONNECTING_ROADS.map((seg) => ({
        points: seg.points,
        halfWidth: seg.lanes >= 4 ? 11.0 : 8.0,
        isHighway: seg.lanes >= 4,
      })),
    ];
    if (metro) {
      standalonePolylines.push(
        { points: [[metro.clearMinX + 240, metro.clearMinZ], [metro.clearMinX + 240, metro.clearMaxZ]], halfWidth: 8.5, isHighway: true },
        { points: [[metro.clearMinX, metro.clearMinZ + 240], [metro.clearMaxX, metro.clearMinZ + 240]], halfWidth: 8.5, isHighway: true },
      );
    }
    const standaloneRawProps = generatePropsAlongRoadPolylines(standalonePolylines, cityId === 'garage' ? 2027 : 7781);
    const standaloneFilteredProps = hasStandaloneGarage
      ? standaloneRawProps.filter(
          (p) =>
            p.x < gBounds.minX - 6 ||
            p.x > gBounds.maxX + 6 ||
            p.z < gBounds.minZ - 6 ||
            p.z > gBounds.maxZ + 6,
        )
      : standaloneRawProps;
    const standaloneRoadProps = createKnockableRoadProps(
      standaloneFilteredProps,
      (x, z) => standaloneGroundAt(x, z) ?? 0,
      { castShadow: desk, maxVisible: isMobile ? 16 : 36 },
    );
    worldContainer.add(standaloneRoadProps.root);
    const standaloneFocus = new THREE.Vector3(spawnPt.x, 0, spawnPt.z);

    onProgress?.(1, cityId === 'garage' ? 'Garage ready' : 'Metropolis ready');

    return {
      cityId,
      getSpawnPoint: () => ({ ...spawnPt }),
      snapToRoad: (x: number, z: number, preferredYaw?: number) => ({
        x,
        z,
        yaw: typeof preferredYaw === 'number' && Number.isFinite(preferredYaw) ? preferredYaw : 0,
      }),
      warmAt: () => ({ pending: 0, building: 0 }),
      groundAt: standaloneGroundAt,
      surfaceAt: (x: number, z: number): AllWorldSurfaceTag | null => {
        if (!isInsideAllWorldFootprint(x, z)) return null;
        return 'road';
      },
      resolveCircle: (x: number, z: number, r: number, carY?: number): [number, number] => {
        if (!hasStandaloneGarage || cpmGarageWallBoxes.length === 0) return [x, z];
        const pad = 4;
        if (
          x < gBounds.minX - pad ||
          x > gBounds.maxX + pad ||
          z < gBounds.minZ - pad ||
          z > gBounds.maxZ + pad
        ) {
          return [x, z];
        }
        let cx = x;
        let cz = z;
        const hasCarY = typeof carY === 'number' && Number.isFinite(carY);
        for (let iter = 0; iter < 2; iter++) {
          for (let i = 0; i < cpmGarageWallBoxes.length; i++) {
            const gw = cpmGarageWallBoxes[i];
            if (hasCarY && ((carY as number) > gw.maxY - 0.25 || (carY as number) + 1.6 < gw.minY)) {
              continue;
            }
            if (cx + r < gw.minX || cx - r > gw.maxX || cz + r < gw.minZ || cz - r > gw.maxZ) {
              continue;
            }
            [cx, cz] = pushCircleOutAabb(cx, cz, r, gw.minX, gw.maxX, gw.minZ, gw.maxZ);
          }
        }
        return [cx, cz];
      },
      tryKnockPropAt: (x: number, z: number, r: number, velX: number, velZ: number, carY?: number) => {
        const hit = standaloneRoadProps.tryKnockAt(x, z, r, velX, velZ, carY);
        if (!hit) return null;
        return { type: hit.kind, ...hit };
      },
      describeLocation: (x: number, z: number) => {
        if (
          hasStandaloneGarage &&
          x >= gBounds.minX - 10 &&
          x <= gBounds.maxX + 10 &&
          z >= gBounds.minZ - 10 &&
          z <= gBounds.maxZ + 10
        ) {
          return 'Garage';
        }
        return describeCameraContext(x, z) || 'Garage';
      },
      syncTimeOfDay: () => {},
      setSize: () => {},
      setVisible: (visible: boolean) => {
        worldContainer.visible = visible;
      },
      update: (dt: number, _elapsed: number, cam: THREE.Camera | null) => {
        if (cam) standaloneFocus.copy(cam.position);
        standaloneRoadProps.update(
          dt,
          standaloneFocus.x,
          standaloneFocus.z,
          (px, pz, hy) => standaloneGroundAt(px, pz) ?? hy ?? 0,
          (kind, impSpd) => {
            carAudioEngine.triggerPropImpact(kind, Math.min(1, impSpd / 8.0), 1700);
          },
        );
      },
      getMinimapSnapshot: () => ({
        cityId,
        roads: minimapRoads,
        roadClasses: minimapClasses,
        buildings: [],
        land: [
          [
            [fp.minX, fp.minZ],
            [fp.maxX, fp.minZ],
            [fp.maxX, fp.maxZ],
            [fp.minX, fp.maxZ],
          ],
        ],
        parks: [],
        bounds: { ...fp },
        landmarks: CUSTOM_DISTRICTS.filter((d) => d.id !== 'cpm_garage').map((d) => ({
          name: d.label,
          x: d.centerX,
          z: d.centerZ,
          h: 35,
          color: d.pinColor,
          group: 'district',
          district: d.id,
        })),
        oceanDriveOffsetX: NaN,
        miamiStartX: Infinity,
        districtVantages: STANDALONE_VANTAGES,
      }),
      dispose: () => {
        standaloneRoadProps.dispose();
        scene.remove(worldContainer);
        deckGeo.dispose();
        deckMat.dispose();
        roadMat.dispose();
        for (const rg of roadGeos) rg.dispose();
      },
    };
  }

  // =========================================================================
  // 2. Unified 5-City Continuous World:
  //    Midtown NYC + Metropolis + Ocean Drive + Miami Beach + Portofino Tower
  //    + 3 Connected Gas Station Plazas + RISE GP Circuit
  // =========================================================================
  const hasGarage = true;
  const base = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/');
  TextureSets.configure({
    base: `${base}nyc/textures-512/`,
    manifestIds: true,
    basisPath: `${base}miami/basis/`,
    proceduralWorkers: desk ? 2 : 1,
    maxAnisotropy: isSoftwareGl ? 1 : Math.min(8, maxAnisotropy),
  });

  onProgress?.(0.05, 'Loading 5-City Open World');
  const [nycRes, miamiRes] = await Promise.all([
    fetch(`${base}nyc/map/city.json`),
    fetch(`${base}miami/map/city.json`),
  ]);
  if (!nycRes.ok) throw new Error(`Failed to load nyc/map/city.json: HTTP ${nycRes.status}`);
  if (!miamiRes.ok) throw new Error(`Failed to load miami/map/city.json: HTTP ${miamiRes.status}`);
  const [nycData, miamiRaw] = await Promise.all([nycRes.json(), miamiRes.json()]);
  onProgress?.(0.16, 'Connecting 5 Cities');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const miamiPrepared = prepareMiamiData(miamiRaw) as any;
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
  const shiftPoly = (poly: { p?: Array<[number, number]>; hl?: Array<Array<[number, number]>> } | undefined, dx: number, dz: number) => {
    if (!poly) return;
    shiftRing(poly.p, dx, dz);
    if (Array.isArray(poly.hl)) {
      for (let i = 0; i < poly.hl.length; i++) shiftRing(poly.hl[i], dx, dz);
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const map = nycData as any;
  map.source = 'nyc+miami+ocean-drive+metropolis';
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

  for (const b of miamiPrepared.buildings || []) {
    if (!b?.p || b.p.length < 3) continue;
    shiftPoly(b, miamiDx, miamiDz);
    b._district = 'miami';
    map.buildings.push(b);
  }
  const miamiRoadSet = new Set<string>();
  for (const r of miamiPrepared.roads || []) {
    if (!r?.p) continue;
    shiftRing(r.p, miamiDx, miamiDz);
    r._district = 'miami';
    if (r.n) miamiRoadSet.add(r.n);
    map.roads.push(r);
  }
  for (const key of ['water', 'piers', 'parks', 'parking', 'plazas'] as const) {
    for (const poly of miamiPrepared[key] || []) {
      if (!poly) continue;
      shiftPoly(poly, miamiDx, miamiDz);
      map[key].push(poly);
    }
  }
  for (const L of miamiPrepared.land || []) {
    if (!L?.p || L.p.length < 3) continue;
    shiftPoly(L, miamiDx, miamiDz);
    map.land.push(L);
  }
  for (const rl of miamiPrepared.rail || []) {
    if (!rl?.p) continue;
    shiftRing(rl.p, miamiDx, miamiDz);
    map.rail.push(rl);
  }
  for (const key of ['trees', 'signals', 'lamps'] as const) {
    for (const pt of miamiPrepared[key] || []) {
      if (!pt) continue;
      shiftPt(pt, miamiDx, miamiDz);
      map[key].push(pt);
    }
  }
  map.bounds = {
    minX: EXPANDED_WORLD_FOOTPRINT.minX,
    maxX: EXPANDED_WORLD_FOOTPRINT.maxX,
    minZ: EXPANDED_WORLD_FOOTPRINT.minZ,
    maxZ: EXPANDED_WORLD_FOOTPRINT.maxZ,
  };

  const districtCenter = { x: 0, z: 0 };
  clearAndConnectExpandedCity(map, districtCenter);
  groundFloatingBuildingParts(map);

  // Extract real named buildings from NYC & Miami for rich CPM-style map labels & corner icons
  const extractedNamedBuildings: Array<{ name: string; x: number; z: number; h: number; color: string; group: string; district: string }> = [];
  const rawNamedCands: Array<{ name: string; x: number; z: number; h: number; color: string; group: string; district: string; score: number }> = [];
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
    const boost = cat.group === 'hotel' ? 50 : cat.group === 'civic' ? 44 : cat.group === 'tower' ? 38 : cat.group === 'commercial' ? 24 : 18;
    rawNamedCands.push({
      name: cleanName,
      x: cx,
      z: cz,
      h,
      color: cat.color,
      group: cat.group,
      district: b._district || 'nyc',
      score: h + boost,
    });
  }
  rawNamedCands.sort((a, b) => b.score - a.score);
  const minLabelSep = 72;
  for (let i = 0; i < rawNamedCands.length && extractedNamedBuildings.length < 135; i++) {
    const c = rawNamedCands[i];
    let tooClose = false;
    for (let j = 0; j < extractedNamedBuildings.length; j++) {
      const o = extractedNamedBuildings[j];
      if (Math.hypot(o.x - c.x, o.z - c.z) < minLabelSep) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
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

  const miamiRoads = miamiRoadSet;
  const landmarks: Array<{ name: string; x: number; z: number; h?: number; color: string; group: string; district: string }> = [
    { name: 'Midtown NYC', x: 6.3, z: 50.9, h: 90, color: '#3b82f6', group: 'city', district: 'nyc' },
    { name: 'Miami Beach', x: 666.6, z: -2557.8, h: 45, color: '#3b82f6', group: 'city', district: 'miami' },
    { name: 'Portofino Tower', x: 174.8, z: -1249.1, h: 110, color: '#0284c7', group: 'city', district: 'miami' },
    { name: 'Ocean Drive', x: -1698, z: 24, h: 30, color: '#3b82f6', group: 'city', district: 'ocean-drive' },
    ...extractedNamedBuildings,
  ];

  const isMetropolisSpawn =
    Boolean(initialSpawn && Math.hypot(initialSpawn.x - 2060, initialSpawn.z - 220) < 900);
  const isOceanDriveSpawn =
    cityId === 'ocean-drive' || Boolean(initialSpawn && initialSpawn.x < -1050);

  TextureSets.resetStats();
  const world = new MapWorld({
    scene,
    renderer,
    data: { map, farlandUrl: false },
    terrain: false,
    filler: false,
    skipAtmosphere: true,
    timeOfDay: initialTimeOfDay,
    atmosphere: { camera },
    spawn: { at: { x: 0, z: 0, heading: 0 } },
    buildings: {
      fastGlass: isSoftwareGl || !desk,
      castShadow: desk,
      lodDist: desk ? 240 : isIOS ? 120 : 140,
      detailFloors: desk ? 4 : 1,
      style: {
        oldProb: () => 0.35,
        victorianProb: () => 0.02,
        storeProb: { prewar: 0.9, other: 0.8, curtain: 0.75, anyType: true },
        storeDressing: false,
      },
    },
    shore: {
      dressing: desk,
    },
    chunk: desk
      ? undefined
      : {
          buildings: 640,
          structures: 900,
          ground: 1200,
        },
    props: {
      parkedCars: false,
      castShadow: desk,
      signAtlasSize: desk ? 2048 : isIOS ? 512 : 1024,
      streets: {
        boulevard: () => true,
        lampStyle: (name: string) => (/^Ocean Drive$/.test(name) ? 'acorn' : null),
      },
    },
    vegetation: {
      ...(miamiRoads.size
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
        : {}),
      impostors: desk,
      nearMax: desk ? 420 : isIOS ? 20 : 32,
      atlasSize: desk ? 2048 : isIOS ? 512 : 1024,
    },
    traffic: false,
    streaming: {
      radius: desk ? 520 : isIOS ? 175 : 210,
      spawnRadius: isOceanDriveSpawn || isMetropolisSpawn ? 55 : desk ? 190 : 90,
      fillerRadius: 0,
      keep: desk ? 200 : isIOS ? 40 : 60,
      maxReach: desk ? 260 : isIOS ? 95 : 115,
      openRadius: desk ? 220 : isIOS ? 95 : 110,
      altitudeScale: 3,
      detailMargin: desk ? 36 : 12,
      detailKeep: desk ? 24 : 6,
      budgetMs: desk ? 2.0 : 0.85,
      maxConcurrent: desk ? 2 : 1,
      uploadBytesPerFrame: desk ? 2.2e6 : 0.55e6,
      prewarmAt: initialSpawn ? { x: initialSpawn.x, z: initialSpawn.z } : undefined,
    },
    lights: { clustered: false },
    physics: false,
    texSize: isSoftwareGl ? 128 : !desk ? 256 : 512,
    pbrSize: isSoftwareGl ? 96 : !desk ? 128 : 256,
  });

  await world.load((f: number) =>
    onProgress?.(0.2 + f * (isOceanDriveSpawn ? 0.42 : 0.72), 'Building Unified Cities'),
  );
  const memoryTrimmer = !desk
    ? world.trimMemory(renderer, { interval: 3, minBytes: 512_000 })
    : null;

  // =========================================================================
  // Mount / On-Demand Stream Ocean Drive at x = -1680 inside the unified world
  // =========================================================================
  const odOffsetX = OCEAN_DRIVE_WORLD_OFFSET.dx;
  let oceanDriveHandle: Awaited<ReturnType<typeof loadOceanDriveDistrict>> | null = null;
  let oceanDriveBoxes: OdColliderBox[] = [];
  let oceanDrivePromise: Promise<void> | null = null;
  let disposedUnified = false;

  // Lightweight causeway bridge decks + subtle road markings connecting all 5 cities seamlessly
  const causewayRampGeo = new THREE.BoxGeometry(36, 0.76, 22);
  const causewayRampMat = new THREE.MeshStandardMaterial({
    color: 0x353b43,
    roughness: 0.9,
    metalness: 0.04,
  });
  const causewayRampMesh = new THREE.Mesh(causewayRampGeo, causewayRampMat);
  causewayRampMesh.position.set(odOffsetX + 12, 0.38, 24.4);
  causewayRampMesh.receiveShadow = !isSoftwareGl;
  worldContainer.add(causewayRampMesh);

  // Add merged asphalt road ribbons & center/edge stripes for all connecting highways (3 draw calls total instead of 108)
  const bridgeGroup = new THREE.Group();
  bridgeGroup.name = 'UnifiedHighwayBridges';
  const bridgeDisposables: Array<{ dispose: () => void }> = [];
  const bridgeRoadMat = new THREE.MeshStandardMaterial({
    color: 0x333942,
    roughness: 0.9,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const bridgeEdgeMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const bridgeCenterMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
  bridgeDisposables.push(bridgeRoadMat, bridgeEdgeMat, bridgeCenterMat);
  const deckParts: THREE.BufferGeometry[] = [];
  const centerParts: THREE.BufferGeometry[] = [];
  const edgeParts: THREE.BufferGeometry[] = [];
  const _bMat = new THREE.Matrix4();
  const _bQuat = new THREE.Quaternion();
  const _bScale = new THREE.Vector3(1, 1, 1);
  const _bPos = new THREE.Vector3();
  const _bUp = new THREE.Vector3(0, 1, 0);
  for (const seg of DISTRICT_CONNECTING_ROADS) {
    const halfW = seg.lanes >= 4 ? 10.5 : 7.0;
    for (let i = 0; i < seg.points.length - 1; i++) {
      const [ax, az] = seg.points[i];
      const [bx, bz] = seg.points[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1) continue;
      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;
      const ang = Math.atan2(bx - ax, bz - az);
      _bQuat.setFromAxisAngle(_bUp, ang);

      const deckGeo = new THREE.PlaneGeometry(halfW * 2, len + 2);
      deckGeo.rotateX(-Math.PI / 2);
      _bMat.compose(_bPos.set(mx, 0.09, mz), _bQuat, _bScale);
      deckGeo.applyMatrix4(_bMat);
      deckParts.push(deckGeo);

      const stripeLen = Math.max(2, len - 2);
      const centerGeo = new THREE.PlaneGeometry(0.45, stripeLen);
      centerGeo.rotateX(-Math.PI / 2);
      _bMat.compose(_bPos.set(mx, 0.115, mz), _bQuat, _bScale);
      centerGeo.applyMatrix4(_bMat);
      centerParts.push(centerGeo);

      const edgeOffX = Math.cos(ang) * (halfW - 0.6);
      const edgeOffZ = -Math.sin(ang) * (halfW - 0.6);
      for (const s of [-1, 1]) {
        const edgeGeo = new THREE.PlaneGeometry(0.45, stripeLen);
        edgeGeo.rotateX(-Math.PI / 2);
        _bMat.compose(_bPos.set(mx + edgeOffX * s, 0.115, mz + edgeOffZ * s), _bQuat, _bScale);
        edgeGeo.applyMatrix4(_bMat);
        edgeParts.push(edgeGeo);
      }
    }
  }
  const mergedDeck = deckParts.length ? mergeGeometries(deckParts, false) : null;
  for (const g of deckParts) g.dispose();
  if (mergedDeck) {
    const deckMesh = new THREE.Mesh(mergedDeck, bridgeRoadMat);
    deckMesh.name = 'UnifiedHighwayDeck';
    deckMesh.receiveShadow = !isSoftwareGl;
    bridgeGroup.add(deckMesh);
    bridgeDisposables.push(mergedDeck);
  }
  const mergedCenter = centerParts.length ? mergeGeometries(centerParts, false) : null;
  for (const g of centerParts) g.dispose();
  if (mergedCenter) {
    const centerMesh = new THREE.Mesh(mergedCenter, bridgeCenterMat);
    centerMesh.name = 'UnifiedHighwayCenterStripes';
    bridgeGroup.add(centerMesh);
    bridgeDisposables.push(mergedCenter);
  }
  const mergedEdge = edgeParts.length ? mergeGeometries(edgeParts, false) : null;
  for (const g of edgeParts) g.dispose();
  if (mergedEdge) {
    const edgeMesh = new THREE.Mesh(mergedEdge, bridgeEdgeMat);
    edgeMesh.name = 'UnifiedHighwayEdgeStripes';
    bridgeGroup.add(edgeMesh);
    bridgeDisposables.push(mergedEdge);
  }
  worldContainer.add(bridgeGroup);

  const ensureOceanDriveMounted = (): Promise<void> => {
    if (oceanDriveHandle) return Promise.resolve();
    if (oceanDrivePromise) return oceanDrivePromise;
    oceanDrivePromise = (async () => {
      try {
        const od = await loadOceanDriveDistrict({
          scene,
          renderer,
          offsetX: odOffsetX,
          carsPreload: Promise.resolve([]),
          skipCars: true,
          onProgress: isOceanDriveSpawn
            ? (f: number) => onProgress?.(0.62 + f * 0.32, 'Building Ocean Drive')
            : undefined,
        });
        if (disposedUnified) {
          const dTex = new Set<THREE.Texture>();
          const dMat = new Set<THREE.Material>();
          disposeDetachedGroup(od.root, worldContainer, prevEnv, dTex, dMat);
          return;
        }
        scene.fog = prevFog;
        scene.environment = prevEnv;
        scene.environmentIntensity = prevEnvIntensity;
        if (od.root) {
          worldContainer.add(od.root);
          od.root.visible = Boolean(camera && camera.position.x < -1050 && Math.abs(camera.position.z) < 1350);
        }
        const rawBoxes = buildOceanDriveColliders(
          odOffsetX,
          (od as { beachColliders?: Array<{ min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }> }).beachColliders,
        );
        // Keep the Ocean Causeway Bridge intersection at z=24.4 completely open across Ocean Drive seawall
        oceanDriveBoxes = rawBoxes.filter((b) => {
          const touchesBridgeCross = b.minZ <= 37 && b.maxZ >= 12 && b.maxX >= odOffsetX + 2 && b.minX <= odOffsetX + 24;
          return !touchesBridgeCross;
        });
        oceanDriveHandle = od;
        od.update(0.016, 0, camera);
      } catch (err) {
        console.warn('[mountAllWorld] Ocean Drive district load skipped:', err);
      }
    })();
    return oceanDrivePromise;
  };

  if (isOceanDriveSpawn) {
    await ensureOceanDriveMounted();
  }

  scene.fog = prevFog;
  scene.environment = prevEnv;
  scene.environmentIntensity = prevEnvIntensity;

  const worldOffsetX = world.offset?.x ?? 0;
  const worldOffsetZ = world.offset?.z ?? 0;

  if (world.group) worldContainer.add(world.group);
  worldContainer.visible = true;

  const mapSpawn = typeof world.getSpawn === 'function' ? world.getSpawn() : null;
  const spawnPoint = {
    x: mapSpawn?.position?.x ?? 0,
    z: mapSpawn?.position?.z ?? 0,
    yaw: mapSpawn && Number.isFinite(mapSpawn.headingRad) ? mapSpawn.headingRad : 0,
  };

  let libreCorsaTrack: LibreCorsaTrackHandle | null = null;
  if (hasGarage) {
    try {
      libreCorsaTrack = await mountLibreCorsaTrack({
        parent: worldContainer,
        maxAnisotropy,
        isMobile,
        isSoftwareGl,
      });
    } catch (err) {
      console.warn('[mountAllWorld] LibreCorsa track load skipped:', err);
    }
  }

  const gasStations = createGasStationManager({
    parent: worldContainer,
    isMobile,
    isIOS,
    isSoftwareGl,
    maxAnisotropy,
  });

  // Warm tick at the actual spawn point so nearby buildings/roads stream immediately
  const warmOrigin = initialSpawn ?? spawnPoint;
  world.update(0.016, new THREE.Vector3(warmOrigin.x, 12, warmOrigin.z));
  libreCorsaTrack?.update(warmOrigin.x, warmOrigin.z);
  gasStations.warmAt(warmOrigin.x, warmOrigin.z);
  onProgress?.(1, 'Unified 5 Cities + RISE Circuit ready');

  const gBounds = SAVED_GARAGE_CONFIG.clearBounds;
  const isInsideCpmPad = (x: number, z: number, pad = 2) =>
    hasGarage &&
    x >= gBounds.minX - pad &&
    x <= gBounds.maxX + pad &&
    z >= gBounds.minZ - pad &&
    z <= gBounds.maxZ + pad;

  const isInsideOceanDriveZone = (x: number, z: number) =>
    x >= odOffsetX - 420 && x <= odOffsetX + 260 && Math.abs(z) <= 1050;

  const isOnCausewayBridgeCorridor = (x: number, z: number): boolean => {
    // Ocean Causeway Bridge (z = 24.4, x in [-1705..-740]) & Station Spur (-1220, [-108..30])
    if (x >= -1705 && x <= -740 && Math.abs(z - 24.4) <= 16) return true;
    if (x >= -1295 && x <= -1145 && z >= -112 && z <= 42) return true;
    // I-95 North Bay Bridge (x = 90.5, z in [-1290..-740]) & Travel Plaza (x[88..272], z[-1068..-932])
    if (Math.abs(x - 90.5) <= 16 && z >= -1290 && z <= -740) return true;
    if (x >= 88 && x <= 272 && z >= -1068 && z <= -932) return true;
    // MacArthur Coastal Highway (x=-1698 z[-1686..-920], z=-1674.9 x[-1706..-1270])
    if (Math.abs(x - -1698) <= 16 && z >= -1686 && z <= -920) return true;
    if (Math.abs(z - -1674.9) <= 16 && x >= -1706 && x <= -1270) return true;
    // Metropolis North - Miami Express Loop & Super-Tanker Hub
    if (Math.abs(x - 840) <= 16 && z >= -2475 && z <= -1180) return true;
    if (Math.abs(z - -2463.5) <= 16 && x >= 590 && x <= 855) return true;
    if (x >= 850 && x <= 1068 && z >= -1458 && z <= -1302) return true;
    return false;
  };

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
      if (libreCorsaTrack) {
        const trackHit = libreCorsaTrack.sampleGround(x, z, hintY);
        if (trackHit) {
          if (z > 760) return trackHit.y;
          const mwBase = world.getGroundHeight(x, z, hintY, 1.25);
          return Math.max(Number.isFinite(mwBase) ? mwBase : 0, trackHit.y);
        }
      }
    }
    const gasGround = gasStations.groundAt(x, z);
    if (gasGround !== null) {
      return gasGround;
    }
    if (isOnCausewayBridgeCorridor(x, z)) {
      if (Math.abs(x - (odOffsetX + 12)) <= 18 && Math.abs(z - 24.4) <= 11) {
        return 0.76;
      }
      const mwBridgeH = world.getGroundHeight(x, z, hintY, 1.25);
      return Number.isFinite(mwBridgeH) && mwBridgeH > -0.1 ? mwBridgeH : 0;
    }
    if (isInsideOceanDriveZone(x, z)) {
      if (oceanDriveHandle) {
        const odH = oceanDriveHandle.getMinHeightAt(x, z);
        if (Number.isFinite(odH) && odH > -50) return odH;
      }
      return 0;
    }
    // Allow climbing bridge ramps & steps (1.25m step tolerance) while ignoring overhead decks well above
    const mwH = world.getGroundHeight(x, z, hintY, 1.25);
    return Number.isFinite(mwH) ? mwH : 0;
  };

  const surfaceAt = (x: number, z: number, hintY?: number): AllWorldSurfaceTag | null => {
    if (!isInsideAllWorldFootprint(x, z)) return null;
    if (
      isInsideCpmPad(x, z, 14) ||
      gasStations.groundAt(x, z) !== null ||
      isOnCausewayBridgeCorridor(x, z)
    ) {
      return 'road';
    }
    if (isInsideOceanDriveZone(x, z)) {
      if (oceanDriveHandle) {
        const h = oceanDriveHandle.getMinHeightAt(x, z);
        if (Number.isFinite(h) && h < -0.55) return 'water';
      }
      const localX = x - odOffsetX;
      if (localX > 12) return 'gravel';
      if (localX >= -10 && localX <= 12) return 'grass';
      if ((localX >= -30 && localX < -24) || (localX > -14.5 && localX < -10)) return 'sidewalk';
      return 'road';
    }
    if (hasGarage && libreCorsaTrack) {
      const trackHit = libreCorsaTrack.sampleGround(x, z, hintY);
      if (trackHit && (z > 756 || trackHit.surface === 'road')) {
        return trackHit.surface;
      }
    }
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

  const cpmGarageWallBoxes = hasGarage ? buildCpmGarageWallColliders() : [];

  const resolveCircle = (x: number, z: number, r: number, carY?: number): [number, number] => {
    if (!isInsideAllWorldFootprint(x, z)) return [x, z];
    let cx = x;
    let cz = z;
    const hasCarY = typeof carY === 'number' && Number.isFinite(carY);

    for (let iter = 0; iter < 2; iter++) {
      if (hasGarage && cpmGarageWallBoxes.length > 0 && isInsideCpmPad(cx, cz, 4)) {
        for (let i = 0; i < cpmGarageWallBoxes.length; i++) {
          const gw = cpmGarageWallBoxes[i];
          if (hasCarY && ((carY as number) > gw.maxY - 0.25 || (carY as number) + 1.6 < gw.minY)) {
            continue;
          }
          if (cx + r < gw.minX || cx - r > gw.maxX || cz + r < gw.minZ || cz - r > gw.maxZ) {
            continue;
          }
          [cx, cz] = pushCircleOutAabb(cx, cz, r, gw.minX, gw.maxX, gw.minZ, gw.maxZ);
        }
        continue;
      }

      if (oceanDriveBoxes.length > 0 && cx < odOffsetX + 260) {
        for (let i = 0; i < oceanDriveBoxes.length; i++) {
          const hb = oceanDriveBoxes[i];
          if (hasCarY) {
            if (typeof hb.maxY === 'number' && (carY as number) > hb.maxY - 0.25) continue;
            if (typeof hb.minY === 'number' && (carY as number) + 1.6 < hb.minY) continue;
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

      if (hasGarage && libreCorsaTrack) {
        [cx, cz] = libreCorsaTrack.resolveCircle(cx, cz, r, carY);
      }

      [cx, cz] = gasStations.resolveCircle(cx, cz, r, carY);

      if (!world.colliders) continue;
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
    for (const s of GAS_STATION_SITES) {
      if (Math.hypot(x - s.x, z - s.z) < 75) return s.label;
    }
    if (x <= -1150 && Math.abs(z) <= 1150) return 'Ocean Drive';
    if (z <= -980) return z > -1450 && x < 420 ? 'Portofino Tower · South Beach' : 'Miami Beach';
    if (hasGarage && libreCorsaTrack) {
      const tb = libreCorsaTrack.index.bounds;
      if (x >= tb.minX && x <= tb.maxX && z >= tb.minZ && z <= tb.maxZ) {
        const hit = libreCorsaTrack.sampleGround(x, z);
        if (hit) {
          return z < 1070 ? 'RISE Circuit Expressway' : 'RISE Motordrome GP';
        }
      }
    }
    const ctxLabel = describeCameraContext(x, z);
    if (ctxLabel) return ctxLabel;
    if (isInsideAllWorldFootprint(x, z)) return 'Midtown NYC';
    return 'Open Ocean';
  };

  const minimapRaw = world.getMinimapData();
  minimapRaw.roads = minimapRaw.roads ? [...minimapRaw.roads] : [];
  minimapRaw.roadClasses = minimapRaw.roadClasses ? [...minimapRaw.roadClasses] : [];
  minimapRaw.buildings = minimapRaw.buildings ? [...minimapRaw.buildings] : [];
  minimapRaw.parks = minimapRaw.parks ? [...minimapRaw.parks] : [];
  const minimapWater: Array<Array<[number, number]>> = ((minimapRaw as { water?: Array<Array<[number, number]>> }).water || []);

  // Append Ocean Drive boulevard + cross streets + Lummus Park + Art Deco hotel footprints
  minimapRaw.roads.push([[odOffsetX - 18, -960], [odOffsetX - 18, 960]]);
  minimapRaw.roadClasses.push('primary');
  minimapRaw.roads.push([[odOffsetX - 400, -960], [odOffsetX - 400, 960]]);
  minimapRaw.roadClasses.push('secondary');
  for (const cs of CROSS_STREETS as Array<{ z: number; far?: boolean }>) {
    minimapRaw.roads.push([[odOffsetX - 400, cs.z], [odOffsetX + 9.2, cs.z]]);
    minimapRaw.roadClasses.push(cs.far ? 'residential' : 'secondary');
  }
  minimapRaw.parks.push([
    [odOffsetX - 8, -940],
    [odOffsetX + 20, -940],
    [odOffsetX + 20, 940],
    [odOffsetX - 8, 940],
  ]);

  const odHotelSpecs = streetPlan() as Array<{
    name?: string;
    fx?: number;
    z0?: number;
    z1?: number;
    depth?: number;
    floors?: number;
  }>;
  const odHotelLandmarks: AllWorldLandmark[] = [];
  for (let i = 0; i < odHotelSpecs.length; i++) {
    const hs = odHotelSpecs[i];
    if (!hs || typeof hs.z0 !== 'number' || typeof hs.z1 !== 'number') continue;
    const fx = typeof hs.fx === 'number' ? hs.fx : -30;
    const depth = typeof hs.depth === 'number' ? hs.depth : 22;
    const x0 = odOffsetX + fx - depth;
    const x1 = odOffsetX + fx;
    minimapRaw.buildings.push([
      [x0, hs.z0],
      [x1, hs.z0],
      [x1, hs.z1],
      [x0, hs.z1],
    ]);
    if (hs.name && i % 2 === 0 && Math.abs((hs.z0 + hs.z1) * 0.5) < 760) {
      odHotelLandmarks.push({
        name: hs.name,
        x: (x0 + x1) * 0.5,
        z: (hs.z0 + hs.z1) * 0.5,
        h: Math.round((hs.floors || 3) * 3.5),
        color: '#6366f1',
        group: 'hotel',
        district: 'ocean-drive',
      });
    }
  }

  // Append Metropolis downtown street grid & crisp building block silhouettes
  const metroGrid = buildMetropolisMapGrid();
  for (let i = 0; i < metroGrid.roads.length; i++) {
    minimapRaw.roads.push(metroGrid.roads[i]);
    minimapRaw.roadClasses.push(metroGrid.roadClasses[i]);
  }
  for (let i = 0; i < metroGrid.buildings.length; i++) {
    minimapRaw.buildings.push(metroGrid.buildings[i]);
  }

  if (hasGarage && libreCorsaTrack) {
    for (const poly of libreCorsaTrack.index.minimapPolylines) {
      minimapRaw.roads.push(poly.points);
      minimapRaw.roadClasses.push(poly.roadClass);
    }
  }

  const worldLandmarks: AllWorldLandmark[] = landmarks.map(
    (lm: { name: string; x: number; z: number; h?: number; color: string; group: string; district: string }) => ({
      name: lm.name,
      x: lm.group === 'city' ? lm.x : lm.x - worldOffsetX,
      z: lm.group === 'city' ? lm.z : lm.z - worldOffsetZ,
      h: lm.h || 10,
      color: lm.color,
      group: lm.group,
      district: lm.district,
    }),
  );
  // Dedupe Ocean Drive named hotels slightly so map stays readable
  for (let i = 0; i < odHotelLandmarks.length; i++) {
    const h = odHotelLandmarks[i];
    if (!worldLandmarks.some((o) => o.district === 'ocean-drive' && Math.hypot(o.x - h.x, o.z - h.z) < 88)) {
      worldLandmarks.push(h);
    }
  }
  worldLandmarks.push({
    name: 'Lummus Park & Beach',
    x: odOffsetX + 42,
    z: 40,
    h: 0,
    color: '#14b8a6',
    group: 'park',
    district: 'ocean-drive',
  });

  if (hasGarage) {
    // Explicit Garage landmark so filter toggle works seamlessly
    worldLandmarks.push({
      name: 'Garage',
      x: SAVED_GARAGE_CONFIG.spawnOutside.x,
      z: SAVED_GARAGE_CONFIG.spawnOutside.z,
      h: 12,
      color: '#f97316',
      group: 'garage',
      district: 'nyc',
    });
    for (const d of CUSTOM_DISTRICTS) {
      if (d.id === 'cpm_garage') continue;
      worldLandmarks.push({
        name: d.label,
        x: d.centerX,
        z: d.centerZ,
        h: d.isCircuitOrHighway ? 20 : 35,
        color: '#3b82f6',
        group: 'city',
        district: d.id,
      });
    }
    if (libreCorsaTrack) {
      worldLandmarks.push({
        name: 'RISE GP Circuit',
        x: LIBRE_CORSA_TRACK_CENTER.x,
        z: LIBRE_CORSA_TRACK_CENTER.z,
        h: 22,
        color: '#ef4444',
        group: 'race',
        district: 'rise_gp',
      });
    }
    for (const s of GAS_STATION_SITES) {
      worldLandmarks.push({
        name: s.shortLabel,
        x: s.x,
        z: s.z,
        h: 12,
        color: '#0ea5e9',
        group: 'fuel',
        district: 'fuel',
      });
    }
  }

  // Breakable iron street poles, lamp posts, bollards, signs, and hydrants physics pool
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
    kind: 'pole' | 'bollard' | 'hydrant';
    centerHeight: number;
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
  ): KnockedPropHit | null => {
    const speed = Math.hypot(velX, velZ);
    if (speed < 2.2) return null;
    if (!isInsideAllWorldFootprint(x, z) || !world.colliders) return null;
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

      // Match collider box to nearest standing knockable BatchedMesh furniture instance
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

      // Disable the collider even if furniture instance is out-of-range/already hidden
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

      // Spawn a live tumbling 3D iron prop using the exact furniture geometry & material
      const geo = makeFurnitureGeometry(type);
      const mat = world.props?.furnMat || _ironMatFallback;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = desk;
      mesh.receiveShadow = !isSoftwareGl;
      mesh.position.set(px, py, pz);
      const baseQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      mesh.quaternion.copy(baseQuat);
      worldContainer.add(mesh);

      const dirX = velX / speed;
      const dirZ = velZ / speed;
      // Horizontal axis perpendicular to hit direction so the pole tips away from the bumper!
      const fallAxis = new THREE.Vector3(dirZ, 0, -dirX).normalize();
      const centerHeight = propKind === 'pole' ? 3.2 : 0.45;
      const groundH = groundAt(px, pz, py) ?? py;

      fallingProps.push({
        mesh,
        vx: dirX * (speed * (propKind === 'bollard' ? 0.85 : 0.52) + 1.8),
        vy: propKind === 'bollard' ? 3.8 + speed * 0.16 : 2.1 + speed * 0.10,
        vz: dirZ * (speed * (propKind === 'bollard' ? 0.85 : 0.52) + 1.8),
        fallAxis,
        fallAngle: 0,
        fallVel: propKind === 'bollard' ? 4.8 + speed * 0.24 : 2.8 + speed * 0.16,
        baseQuat,
        groundY: groundH + 0.14,
        bounces: 0,
        settled: false,
        kind: propKind,
        centerHeight,
      });

      while (fallingProps.length > 28) {
        const old = fallingProps.shift();
        if (old) worldContainer.remove(old.mesh);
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
    const highwayHit = cityRoadProps.tryKnockAt(x, z, r, velX, velZ, carY);
    if (highwayHit) {
      return { type: highwayHit.kind, ...highwayHit };
    }
    return null;
  };

  const stepFallingProps = (dt: number) => {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    for (let i = 0; i < fallingProps.length; i++) {
      const p = fallingProps[i];
      if (p.settled) continue;

      p.vy -= 19.6 * safeDt;
      p.mesh.position.x += p.vx * safeDt;
      p.mesh.position.y += p.vy * safeDt;
      p.mesh.position.z += p.vz * safeDt;

      // Tip rapidly to flat horizontal (~PI/2) along fall direction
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
  };

  const warmFocusVec = new THREE.Vector3();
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
    if (isInsideCpmPad(x, z, 3)) return true;
    if (!world.colliders) return false;
    snapScratch.length = 0;
    const hits = world.colliders.query(x, z, 2.7, snapScratch);
    for (let i = 0; i < hits.length; i++) {
      const b = hits[i];
      if (!b || b.maxY <= 0.45 || b.minY > 2.2) continue;
      if (
        hasGarage &&
        b.maxX >= gBounds.minX &&
        b.minX <= gBounds.maxX &&
        b.maxZ >= gBounds.minZ &&
        b.minZ <= gBounds.maxZ
      ) {
        continue;
      }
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
    if (isInsideOceanDriveZone(x, z)) {
      const yaw =
        typeof preferredYaw === 'number' && Number.isFinite(preferredYaw) ? preferredYaw : 0;
      const clampedZ = Math.max(-920, Math.min(920, Number.isFinite(z) ? z : 24));
      return { x: odOffsetX - 18, z: clampedZ, yaw };
    }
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
    if (hasGarage && libreCorsaTrack) {
      const tb = libreCorsaTrack.index.bounds;
      if (
        x >= tb.minX - 60 &&
        x <= tb.maxX + 60 &&
        z >= tb.minZ - 60 &&
        z <= tb.maxZ + 60
      ) {
        let bestTrackDistSq = best ? Math.hypot((best as { x: number }).x - x, (best as { z: number }).z - z) ** 2 : maxRadius * maxRadius;
        let trackSnap: { x: number; z: number; yaw: number } | null = null;
        for (const s of libreCorsaTrack.index.samples) {
          const dSq = (s.wx - x) * (s.wx - x) + (s.wz - z) * (s.wz - z);
          if (dSq < bestTrackDistSq) {
            bestTrackDistSq = dSq;
            trackSnap = { x: s.wx, z: s.wz, yaw: Math.atan2(-s.tx, -s.tz) };
          }
        }
        for (const poly of libreCorsaTrack.index.allConnectorPolylines) {
          for (const p of poly) {
            const dSq = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
            if (dSq < bestTrackDistSq) {
              bestTrackDistSq = dSq;
              trackSnap = { x: p.x, z: p.z, yaw: Math.atan2(-p.tx, -p.tz) };
            }
          }
        }
        if (trackSnap) return trackSnap;
      }
    }
    return best
      ? {
          x: (best as { x: number }).x,
          z: (best as { z: number }).z,
          yaw: (best as { yaw: number }).yaw,
        }
      : null;
  };

  const warmAt = (x: number, z: number, budgetMs = desk ? 28 : 10) => {
    if (x < -920 && !oceanDriveHandle && !oceanDrivePromise) {
      void ensureOceanDriveMounted();
    }
    gasStations.warmAt(x, z);
    libreCorsaTrack?.update(x, z);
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
  };

  const cityRoadPolylines: Array<{
    points: ReadonlyArray<readonly [number, number]>;
    halfWidth: number;
    isHighway?: boolean;
  }> = DISTRICT_CONNECTING_ROADS.map((seg) => ({
    points: seg.points,
    halfWidth: seg.lanes >= 4 ? 11.0 : 8.0,
    isHighway: seg.lanes >= 4,
  }));
  const rawCityRoads = (minimapRaw.roads || []) as Array<Array<[number, number]>>;
  const rawCityClasses = (minimapRaw.roadClasses || []) as string[];
  for (let i = 0; i < rawCityRoads.length && cityRoadPolylines.length < 48; i++) {
    const cls = rawCityClasses[i] || '';
    if (cls === 'motorway' || cls === 'trunk' || cls === 'primary') {
      const pts = rawCityRoads[i];
      if (pts && pts.length >= 2) {
        cityRoadPolylines.push({
          points: pts,
          halfWidth: cls === 'motorway' || cls === 'trunk' ? 10.5 : 7.5,
          isHighway: cls === 'motorway' || cls === 'trunk',
        });
      }
    }
  }
  const cityRoadProps = createKnockableRoadProps(
    generatePropsAlongRoadPolylines(cityRoadPolylines, 5547),
    (x, z) => groundAt(x, z) ?? 0,
    { castShadow: desk, maxVisible: isMobile ? 14 : 34 },
  );
  worldContainer.add(cityRoadProps.root);

  let lastCamX = warmOrigin.x;
  let lastCamZ = warmOrigin.z;
  let gasUpdatedThisFrame = false;

  return {
    cityId,
    getSpawnPoint: () => ({ ...spawnPoint }),
    snapToRoad,
    warmAt,
    groundAt,
    surfaceAt,
    resolveCircle,
    tryKnockPropAt,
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
    updateGasStations: (
      dt: number,
      carX: number,
      carZ: number,
      carSpeedKmh: number,
      fuelPortWorld: THREE.Vector3 | null,
      fuelPortNormal: THREE.Vector3 | null,
      isRefueling: boolean,
      carYaw?: number,
      resolveFuelPortToward?: (
        pumpWorld: THREE.Vector3,
        outPos: THREE.Vector3,
        outNormal: THREE.Vector3,
      ) => boolean,
    ): GasStationFrameResult => {
      gasUpdatedThisFrame = true;
      return gasStations.update(
        dt,
        lastCamX,
        lastCamZ,
        carX,
        carZ,
        carSpeedKmh,
        fuelPortWorld,
        fuelPortNormal,
        isRefueling,
        carYaw,
        resolveFuelPortToward,
      );
    },
    update: (dt: number, elapsed: number, cam: THREE.Camera | null) => {
      const camPos = cam ? cam.position : null;
      if (camPos) {
        lastCamX = camPos.x;
        lastCamZ = camPos.z;
      }
      world.update(dt, camPos);
      memoryTrimmer?.update(dt);
      if (camPos && camPos.x < -450 && !oceanDriveHandle && !oceanDrivePromise) {
        void ensureOceanDriveMounted();
      }
      if (oceanDriveHandle) {
        const nearOd = Boolean(
          camPos &&
            ((camPos.x < -300 && Math.abs(camPos.z) < 1750) ||
              (camPos.z < -850 && camPos.x < 100)),
        );
        oceanDriveHandle.root.visible = nearOd;
        if (nearOd) {
          oceanDriveHandle.update(dt, elapsed, cam);
        }
      }
      if (libreCorsaTrack && camPos) {
        libreCorsaTrack.update(camPos.x, camPos.z);
      }
      if (!gasUpdatedThisFrame) {
        gasStations.update(dt, lastCamX, lastCamZ, lastCamX, lastCamZ, 0, null, null, false);
      }
      gasUpdatedThisFrame = false;
      if (fallingProps.length > 0) {
        stepFallingProps(dt);
      }
      if (camPos) {
        cityRoadProps.update(
          dt,
          camPos.x,
          camPos.z,
          (px, pz, hy) => groundAt(px, pz, hy) ?? hy ?? 0,
          (kind, impSpd) => {
            carAudioEngine.triggerPropImpact(kind, Math.min(1, impSpd / 8.0), 1700);
          },
        );
      }
    },
    getMinimapSnapshot: () => ({
      cityId,
      roads: minimapRaw.roads || [],
      roadClasses: minimapRaw.roadClasses || [],
      buildings: minimapRaw.buildings || [],
      land: minimapRaw.land || [],
      parks: minimapRaw.parks || [],
      water: minimapWater,
      bounds: { ...EXPANDED_WORLD_FOOTPRINT },
      landmarks: worldLandmarks,
      oceanDriveOffsetX: odOffsetX,
      miamiStartX: Infinity,
      districtVantages: STANDALONE_VANTAGES,
    }),
    dispose: () => {
      disposedUnified = true;
      gasStations.dispose();
      libreCorsaTrack?.dispose();
      cityRoadProps.dispose();
      causewayRampGeo.dispose();
      causewayRampMat.dispose();
      for (const d of bridgeDisposables) d.dispose();
      const disposedTex = new Set<THREE.Texture>();
      const disposedMat = new Set<THREE.Material>();
      const sharedEnv = scene.environment ?? prevEnv;
      if (oceanDriveHandle) {
        disposeDetachedGroup(oceanDriveHandle.root, worldContainer, sharedEnv, disposedTex, disposedMat);
        oceanDriveHandle = null;
      }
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
      fallingProps.length = 0;
      _ironMatFallback.dispose();
      TextureSets.resetStats();
    },
  };
}
