import { CAR_WASH_SITES, getCarWashBayWorldCenter } from '../world/carWashSites.ts';
import { GAS_STATION_SITES } from '../world/gasStationSites.ts';
import {
  CUSTOM_DISTRICTS,
  DISTRICT_CONNECTING_ROADS,
  SAVED_GARAGE_CONFIG,
} from '../world/worldLayout.ts';

export interface WorldClearBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface RoadCapsule {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  halfWidth: number;
}

interface BuildingPoly {
  p?: Array<[number, number]>;
  h?: number;
  mh?: number;
  t?: string;
}

interface RoadPoly {
  p?: Array<[number, number]>;
  l?: number;
  c?: string;
  _district?: string;
}

export interface RawMapRegionData {
  buildings?: BuildingPoly[];
  roads?: RoadPoly[];
  parks?: Array<{ p?: Array<[number, number]> }>;
  water?: Array<{ p?: Array<[number, number]> }>;
  piers?: Array<{ p?: Array<[number, number]> }>;
  parking?: Array<{ p?: Array<[number, number]> }>;
  plazas?: Array<{ p?: Array<[number, number]> }>;
  trees?: Array<[number, number]>;
  signals?: Array<[number, number]>;
  lamps?: Array<[number, number]>;
}

const RISE_CIRCUIT_CLEAR_BOX: WorldClearBox = {
  minX: -650,
  maxX: 900,
  minZ: 1000,
  maxZ: 2260,
};

const BASE_ROAD_HALF_WIDTH_BY_CLASS: Record<string, number> = {
  motorway: 11.5,
  trunk: 10.0,
  primary: 8.5,
  secondary: 7.0,
  tertiary: 6.0,
  residential: 5.0,
  unclassified: 5.0,
  service: 4.5,
};

export function polyOverlapsWorldBox(
  pts: Array<[number, number]> | undefined,
  box: WorldClearBox,
): boolean {
  if (!pts || pts.length === 0) return false;
  let pMinX = Infinity;
  let pMaxX = -Infinity;
  let pMinZ = Infinity;
  let pMaxZ = -Infinity;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < pts.length; i++) {
    const wx = pts[i][0];
    const wz = pts[i][1];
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

function pointInsideBox(x: number, z: number, box: WorldClearBox): boolean {
  return x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ;
}

function pointToSegmentDistSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) {
    return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const qx = ax + dx * t;
  const qz = az + dz * t;
  return (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
}

function orient(ax: number, az: number, bx: number, bz: number, cx: number, cz: number): number {
  return (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
}

function segmentsIntersect(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number,
): boolean {
  const o1 = orient(ax, az, bx, bz, cx, cz);
  const o2 = orient(ax, az, bx, bz, dx, dz);
  const o3 = orient(cx, cz, dx, dz, ax, az);
  const o4 = orient(cx, cz, dx, dz, bx, bz);
  if ((o1 > 0 && o2 < 0 || o1 < 0 && o2 > 0) && (o3 > 0 && o4 < 0 || o3 < 0 && o4 > 0)) {
    return true;
  }
  return false;
}

function pointInPoly(px: number, pz: number, pts: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const zi = pts[i][1];
    const xj = pts[j][0];
    const zj = pts[j][1];
    const intersect = zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function polyHitsCapsule(
  pts: Array<[number, number]>,
  bMinX: number,
  bMaxX: number,
  bMinZ: number,
  bMaxZ: number,
  cap: RoadCapsule,
): boolean {
  const r = cap.halfWidth;
  const cMinX = Math.min(cap.ax, cap.bx) - r;
  const cMaxX = Math.max(cap.ax, cap.bx) + r;
  const cMinZ = Math.min(cap.az, cap.bz) - r;
  const cMaxZ = Math.max(cap.az, cap.bz) + r;
  if (bMaxX < cMinX || bMinX > cMaxX || bMaxZ < cMinZ || bMinZ > cMaxZ) {
    return false;
  }

  const rSq = r * r;
  // Check segment endpoints inside polygon
  if (pointInPoly(cap.ax, cap.az, pts) || pointInPoly(cap.bx, cap.bz, pts)) {
    return true;
  }
  // Check midpoint inside polygon for long bridges/roads crossing wide footprints
  const mx = (cap.ax + cap.bx) * 0.5;
  const mz = (cap.az + cap.bz) * 0.5;
  if (pointInPoly(mx, mz, pts)) {
    return true;
  }

  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    if (pointToSegmentDistSq(a[0], a[1], cap.ax, cap.az, cap.bx, cap.bz) <= rSq) {
      return true;
    }
    if (segmentsIntersect(a[0], a[1], b[0], b[1], cap.ax, cap.az, cap.bx, cap.bz)) {
      return true;
    }
    if (pointToSegmentDistSq(cap.ax, cap.az, a[0], a[1], b[0], b[1]) <= rSq) {
      return true;
    }
    if (pointToSegmentDistSq(cap.bx, cap.bz, a[0], a[1], b[0], b[1]) <= rSq) {
      return true;
    }
  }
  return false;
}

function buildStaticClearBoxes(): WorldClearBox[] {
  const boxes: WorldClearBox[] = [RISE_CIRCUIT_CLEAR_BOX];

  const metro = CUSTOM_DISTRICTS.find((d) => d.id === 'metropolis');
  if (metro) {
    boxes.push({
      minX: metro.clearMinX,
      maxX: metro.clearMaxX,
      minZ: metro.clearMinZ,
      maxZ: metro.clearMaxZ,
    });
  }

  // Garage footprint (+10m apron clearance) & spawnOutside pad
  const gb = SAVED_GARAGE_CONFIG.clearBounds;
  boxes.push({
    minX: gb.minX - 10,
    maxX: gb.maxX + 10,
    minZ: gb.minZ - 10,
    maxZ: gb.maxZ + 10,
  });
  const so = SAVED_GARAGE_CONFIG.spawnOutside;
  boxes.push({
    minX: so.x - 14,
    maxX: so.x + 14,
    minZ: so.z - 14,
    maxZ: so.z + 14,
  });

  // All 6 Car Wash pads
  for (const cw of CAR_WASH_SITES) {
    const bay = getCarWashBayWorldCenter(cw);
    const hw = cw.padWidth * 0.5 + 8;
    const hd = cw.padDepth * 0.5 + 8;
    boxes.push({
      minX: bay.x - hw,
      maxX: bay.x + hw,
      minZ: bay.z - hd,
      maxZ: bay.z + hd,
    });
  }

  // All 3 Gas Station forecourts
  for (const gs of GAS_STATION_SITES) {
    const hw = gs.groundWidth * 0.5 + 8;
    const hd = gs.groundDepth * 0.5 + 8;
    boxes.push({
      minX: gs.x - hw,
      maxX: gs.x + hw,
      minZ: gs.z - hd,
      maxZ: gs.z + hd,
    });
  }

  return boxes;
}

function buildStaticCorridorCapsules(): RoadCapsule[] {
  const capsules: RoadCapsule[] = [];

  // Garage driveway connecting spawnOutside to main NYC grid eastbound
  const so = SAVED_GARAGE_CONFIG.spawnOutside;
  capsules.push({ ax: so.x, az: SAVED_GARAGE_CONFIG.clearBounds.minZ - 10, bx: so.x, bz: so.z + 12, halfWidth: 14 });
  capsules.push({ ax: so.x, az: so.z, bx: so.x, bz: 0, halfWidth: 14 });
  capsules.push({ ax: so.x, az: 0, bx: 740, bz: 0, halfWidth: 14 });

  // Inter-district highways & expressway connectors
  for (const seg of DISTRICT_CONNECTING_ROADS) {
    const hw = seg.lanes >= 4 ? 14.5 : 11.0;
    for (let i = 0; i < seg.points.length - 1; i++) {
      const [ax, az] = seg.points[i];
      const [bx, bz] = seg.points[i + 1];
      if (Math.hypot(bx - ax, bz - az) < 0.5) continue;
      capsules.push({ ax, az, bx, bz, halfWidth: hw });
    }
  }

  // Car wash approach connector roads
  for (const cw of CAR_WASH_SITES) {
    capsules.push({
      ax: cw.roadStartX,
      az: cw.roadStartZ,
      bx: cw.roadEndX,
      bz: cw.roadEndZ,
      halfWidth: cw.roadWidth * 0.5 + 3.5,
    });
  }

  return capsules;
}

function buildLocalRoadCapsules(roads: RoadPoly[] | undefined): RoadCapsule[] {
  const caps: RoadCapsule[] = [];
  if (!Array.isArray(roads)) return caps;
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (!r?.p || r.p.length < 2) continue;
    const baseHw = BASE_ROAD_HALF_WIDTH_BY_CLASS[r.c ?? ''] ?? (r.l && r.l >= 4 ? 8.5 : 5.5);
    const laneHw = r.l && r.l > 0 ? Math.max(4.0, r.l * 1.9 + 0.8) : baseHw;
    // Keep slightly tighter than curb width so adjacent block-front buildings survive while lane-blockers are stripped
    const hw = Math.min(10.5, Math.max(3.6, Math.max(baseHw * 0.68, laneHw * 0.68)));
    for (let j = 0; j < r.p.length - 1; j++) {
      const [ax, az] = r.p[j];
      const [bx, bz] = r.p[j + 1];
      if (Math.hypot(bx - ax, bz - az) < 1.0) continue;
      caps.push({ ax, az, bx, bz, halfWidth: hw });
    }
  }
  return caps;
}

class SpatialCapsuleIndex {
  private readonly cellSize: number;
  private readonly cells = new Map<string, RoadCapsule[]>();

  constructor(capsules: RoadCapsule[], cellSize = 64) {
    this.cellSize = cellSize;
    for (let i = 0; i < capsules.length; i++) {
      const c = capsules[i];
      const minCx = Math.floor((Math.min(c.ax, c.bx) - c.halfWidth) / cellSize);
      const maxCx = Math.floor((Math.max(c.ax, c.bx) + c.halfWidth) / cellSize);
      const minCz = Math.floor((Math.min(c.az, c.bz) - c.halfWidth) / cellSize);
      const maxCz = Math.floor((Math.max(c.az, c.bz) + c.halfWidth) / cellSize);
      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cz = minCz; cz <= maxCz; cz++) {
          const key = `${cx},${cz}`;
          let arr = this.cells.get(key);
          if (!arr) {
            arr = [];
            this.cells.set(key, arr);
          }
          arr.push(c);
        }
      }
    }
  }

  public queryBox(minX: number, maxX: number, minZ: number, maxZ: number, out: Set<RoadCapsule>): void {
    out.clear();
    const minCx = Math.floor(minX / this.cellSize);
    const maxCx = Math.floor(maxX / this.cellSize);
    const minCz = Math.floor(minZ / this.cellSize);
    const maxCz = Math.floor(maxZ / this.cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const arr = this.cells.get(`${cx},${cz}`);
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) out.add(arr[i]);
      }
    }
  }

  public hitsPoint(x: number, z: number, pad = 0): boolean {
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    const arr = this.cells.get(`${cx},${cz}`);
    if (!arr) return false;
    for (let i = 0; i < arr.length; i++) {
      const cap = arr[i];
      const r = cap.halfWidth + pad;
      if (pointToSegmentDistSq(x, z, cap.ax, cap.az, cap.bx, cap.bz) <= r * r) {
        return true;
      }
    }
    return false;
  }
}

export function shouldStripFloatingRoof(b: BuildingPoly): boolean {
  const h = Number(b.h) || 0;
  const mh = Number(b.mh) || 0;
  if (mh > 0.25 && mh < 3.8) return true;
  if (b.t === 'roof' && mh > 0.25 && h - mh <= 3.0) return true;
  return false;
}

export function filterMapWorldRegionData(map: RawMapRegionData): {
  removedBuildings: number;
  removedProps: number;
} {
  const clearBoxes = buildStaticClearBoxes();
  const staticCorridors = buildStaticCorridorCapsules();
  const localRoadCaps = buildLocalRoadCapsules(map.roads);
  const allCapsIndex = new SpatialCapsuleIndex([...staticCorridors, ...localRoadCaps], 64);

  const isPointBlocked = (pt: [number, number] | undefined, pad = 0): boolean => {
    if (!pt) return true;
    const x = pt[0];
    const z = pt[1];
    // RISE GP north connector avenues & bypass aprons
    if (z >= 736 && z <= 820 && (Math.abs(x - 588.9) <= 22 || Math.abs(x - 245.2) <= 20)) {
      return true;
    }
    for (let i = 0; i < clearBoxes.length; i++) {
      if (pointInsideBox(x, z, clearBoxes[i])) return true;
    }
    return allCapsIndex.hitsPoint(x, z, pad);
  };

  let removedBuildings = 0;
  const hitCaps = new Set<RoadCapsule>();
  if (Array.isArray(map.buildings)) {
    const kept: BuildingPoly[] = [];
    for (let i = 0; i < map.buildings.length; i++) {
      const b = map.buildings[i];
      if (!b || !Array.isArray(b.p) || b.p.length < 3) {
        removedBuildings++;
        continue;
      }
      if (shouldStripFloatingRoof(b)) {
        removedBuildings++;
        continue;
      }
      // Genuine high skybridges (mh >= 3.8m) stay overhead and do NOT block ground traffic
      const isSkybridge = (Number(b.mh) || 0) >= 3.8;
      if (!isSkybridge) {
        let blocked = false;
        for (let k = 0; k < clearBoxes.length; k++) {
          if (polyOverlapsWorldBox(b.p, clearBoxes[k])) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          let bMinX = Infinity;
          let bMaxX = -Infinity;
          let bMinZ = Infinity;
          let bMaxZ = -Infinity;
          for (let j = 0; j < b.p.length; j++) {
            const px = b.p[j][0];
            const pz = b.p[j][1];
            if (px < bMinX) bMinX = px;
            if (px > bMaxX) bMaxX = px;
            if (pz < bMinZ) bMinZ = pz;
            if (pz > bMaxZ) bMaxZ = pz;
          }
          allCapsIndex.queryBox(bMinX, bMaxX, bMinZ, bMaxZ, hitCaps);
          for (const cap of hitCaps) {
            if (polyHitsCapsule(b.p, bMinX, bMaxX, bMinZ, bMaxZ, cap)) {
              blocked = true;
              break;
            }
          }
        }
        if (blocked) {
          removedBuildings++;
          continue;
        }
      }
      kept.push(b);
    }
    map.buildings = kept;
  }

  // Clear zone polygons from Metropolis / Garage / RISE Circuit / Car Wash / Gas Station boxes
  const metro = CUSTOM_DISTRICTS.find((d) => d.id === 'metropolis');
  const zoneBoxes: WorldClearBox[] = [RISE_CIRCUIT_CLEAR_BOX];
  if (metro) {
    zoneBoxes.push({
      minX: metro.clearMinX,
      maxX: metro.clearMaxX,
      minZ: metro.clearMinZ,
      maxZ: metro.clearMaxZ,
    });
  }
  const overlapsZone = (item: { p?: Array<[number, number]> } | undefined) =>
    zoneBoxes.some((box) => polyOverlapsWorldBox(item?.p, box));
  if (Array.isArray(map.parks)) map.parks = map.parks.filter((p) => !overlapsZone(p));
  if (Array.isArray(map.water)) map.water = map.water.filter((w) => !overlapsZone(w));
  if (Array.isArray(map.piers)) map.piers = map.piers.filter((p) => !overlapsZone(p));
  if (Array.isArray(map.parking)) map.parking = map.parking.filter((p) => !overlapsZone(p));
  if (Array.isArray(map.plazas)) map.plazas = map.plazas.filter((p) => !overlapsZone(p));

  let removedProps = 0;
  const filterProps = (arr: Array<[number, number]> | undefined, pad: number): Array<[number, number]> => {
    if (!Array.isArray(arr)) return [];
    const out: Array<[number, number]> = [];
    for (let i = 0; i < arr.length; i++) {
      if (isPointBlocked(arr[i], pad)) {
        removedProps++;
      } else {
        out.push(arr[i]);
      }
    }
    return out;
  };
  map.trees = filterProps(map.trees, 0.5);
  map.signals = filterProps(map.signals, 0);
  map.lamps = filterProps(map.lamps, 0);

  return { removedBuildings, removedProps };
}
