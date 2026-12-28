import type { AllWorldLandmark, AllWorldMinimapSnapshot } from '../all_world/mountAllWorld';
import { CAR_WASH_SITES } from './carWashSites';
import { CITY_HIGHWAY_PORTALS } from './cityHighwayNetwork';
import {
  landmarkGroupToFilter,
  type MapFilterCategory,
} from './mapNavigation';
import { GAS_STATION_FOOTPRINTS, getGarageMapFootprint, type MapRect } from './mapShapes';
import type { StreamedOpenGeoWorldSector } from './openGeoWorldTiles';
import type { OpenWorldMapData } from './openWorldState';
import { WORLD_HALF_EXTENT, type WorldZoneId } from './worldLayout';

const CONNECTED_CITY_ZONES: ReadonlyArray<{
  id: string;
  label: string;
  x: number;
  z: number;
  w: number;
  d: number;
  accent: string;
}> = [
  { id: 'nyc', label: 'MIDTOWN NYC', x: 0, z: 0, w: 1480, d: 1480, accent: '#38bdf8' },
  { id: 'metropolis', label: 'METROPOLIS', x: 2060, z: 0, w: 2300, d: 2300, accent: '#0ea5e9' },
  { id: 'ocean-drive', label: 'OCEAN DRIVE', x: -1698, z: -260, w: 860, d: 1620, accent: '#f59e0b' },
  { id: 'portofino', label: 'PORTOFINO TOWER', x: 175, z: -1320, w: 680, d: 520, accent: '#a855f7' },
  { id: 'miami', label: 'MIAMI BEACH', x: 180, z: -2220, w: 2480, d: 1300, accent: '#10b981' },
  { id: 'rise-circuit', label: 'RISE CIRCUIT', x: 170, z: 1620, w: 1180, d: 980, accent: '#ef4444' },
];

export type MapPinCategory =
  | 'city'
  | 'fuel'
  | 'garage'
  | 'race'
  | 'hotel'
  | 'shop'
  | 'residential'
  | 'civic'
  | 'park'
  | 'football'
  | 'island'
  | 'village'
  | 'gaming'
  | 'tower'
  | 'district';

export interface WorldMapLocation {
  id: string;
  label: string;
  category: MapPinCategory;
  color: string;
  x: number;
  z: number;
  zoneId?: WorldZoneId;
  ogwSectorId?: string;
  targetZoom?: number;
}

export const MAP_CANVAS_SIZE = 1024;

export function worldToMapPx(worldCoord: number): number {
  return ((worldCoord + WORLD_HALF_EXTENT) / (WORLD_HALF_EXTENT * 2)) * MAP_CANVAS_SIZE;
}

export function worldDistToMapPx(meters: number): number {
  return (meters / (WORLD_HALF_EXTENT * 2)) * MAP_CANVAS_SIZE;
}

export function buildWorldMapLocations(
  _ogwSectors?: readonly StreamedOpenGeoWorldSector[] | null,
): WorldMapLocation[] {
  return [];
}

export function getAllWorldLandmarks(openWorldData?: OpenWorldMapData | null): AllWorldLandmark[] {
  return openWorldData?.allWorldMap?.landmarks ?? [];
}

export const WORLD_MAP_LOCATIONS: readonly WorldMapLocation[] = [];

export function ensureSfMapBaseLoaded(_onLoaded?: () => void): void {
  // Vector renderer draws directly on DPR-scaled canvas; no bitmap base needed.
}

let cachedVectorIndex: WorldMapVectorIndex | null = null;
let cachedSnapshotRef: AllWorldMinimapSnapshot | null | undefined = undefined;

export function clearWorldMapCache(): void {
  cachedVectorIndex = null;
  cachedSnapshotRef = undefined;
}

interface BBoxItem<T> {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  data: T;
}

export interface WorldMapVectorIndex {
  source: AllWorldMinimapSnapshot;
  land: Array<BBoxItem<ReadonlyArray<[number, number]>>>;
  water: Array<BBoxItem<ReadonlyArray<[number, number]>>>;
  parks: Array<BBoxItem<ReadonlyArray<[number, number]>>>;
  buildings: Array<BBoxItem<ReadonlyArray<[number, number]>>>;
  minorRoads: Array<BBoxItem<ReadonlyArray<[number, number]>>>;
  majorRoads: Array<BBoxItem<ReadonlyArray<[number, number]>>>;
  landmarks: Array<{
    lm: AllWorldLandmark;
    filter: MapFilterCategory;
    category: MapPinCategory;
    priority: number;
  }>;
}

function computeRingBBox(pts: ReadonlyArray<[number, number]>): BBoxItem<ReadonlyArray<[number, number]>> | null {
  if (!pts || pts.length < 2) return null;
  let minX = pts[0][0];
  let maxX = minX;
  let minZ = pts[0][1];
  let maxZ = minZ;
  for (let i = 1; i < pts.length; i++) {
    const x = pts[i][0];
    const z = pts[i][1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ, data: pts };
}

function landmarkGroupToPinCategory(group: string): MapPinCategory {
  switch (group) {
    case 'fuel':
      return 'fuel';
    case 'garage':
      return 'garage';
    case 'race':
      return 'race';
    case 'hotel':
      return 'hotel';
    case 'commercial':
    case 'shop':
      return 'shop';
    case 'residential':
    case 'village':
      return 'residential';
    case 'civic':
      return 'civic';
    case 'tower':
      return 'tower';
    case 'park':
    case 'island':
      return 'park';
    case 'district':
      return 'district';
    case 'city':
    default:
      return 'city';
  }
}

function landmarkPriority(group: string, h: number): number {
  switch (group) {
    case 'fuel':
      return 100;
    case 'garage':
      return 98;
    case 'city':
      return 95;
    case 'race':
      return 92;
    case 'park':
      return 62;
    case 'tower':
      return 58 + Math.min(20, h * 0.1);
    case 'civic':
      return 54;
    case 'hotel':
      return 50;
    case 'commercial':
    case 'shop':
      return 42;
    case 'residential':
      return 34;
    default:
      return 28;
  }
}

export function buildVectorMapIndex(snapshot: AllWorldMinimapSnapshot): WorldMapVectorIndex {
  if (cachedVectorIndex && cachedSnapshotRef === snapshot) {
    return cachedVectorIndex;
  }

  const land: Array<BBoxItem<ReadonlyArray<[number, number]>>> = [];
  for (let i = 0; i < (snapshot.land?.length ?? 0); i++) {
    const b = computeRingBBox(snapshot.land[i]);
    if (b && b.data.length >= 3) land.push(b);
  }

  const water: Array<BBoxItem<ReadonlyArray<[number, number]>>> = [];
  for (let i = 0; i < (snapshot.water?.length ?? 0); i++) {
    const b = computeRingBBox(snapshot.water![i]);
    if (b && b.data.length >= 3) water.push(b);
  }

  const parks: Array<BBoxItem<ReadonlyArray<[number, number]>>> = [];
  for (let i = 0; i < (snapshot.parks?.length ?? 0); i++) {
    const b = computeRingBBox(snapshot.parks[i]);
    if (b && b.data.length >= 3) parks.push(b);
  }

  const buildings: Array<BBoxItem<ReadonlyArray<[number, number]>>> = [];
  for (let i = 0; i < (snapshot.buildings?.length ?? 0); i++) {
    const b = computeRingBBox(snapshot.buildings[i]);
    if (b && b.data.length >= 3) buildings.push(b);
  }

  const minorRoads: Array<BBoxItem<ReadonlyArray<[number, number]>>> = [];
  const majorRoads: Array<BBoxItem<ReadonlyArray<[number, number]>>> = [];
  for (let i = 0; i < (snapshot.roads?.length ?? 0); i++) {
    const b = computeRingBBox(snapshot.roads[i]);
    if (!b) continue;
    const cls = snapshot.roadClasses?.[i] || '';
    if (/^(motorway|trunk|primary)/.test(cls)) {
      majorRoads.push(b);
    } else if (!/^(footway|path|steps|cycleway)$/.test(cls)) {
      minorRoads.push(b);
    }
  }

  const landmarks = (snapshot.landmarks ?? [])
    .map((lm) => {
      const filter = landmarkGroupToFilter(lm.group);
      const category = landmarkGroupToPinCategory(lm.group);
      return {
        lm,
        filter,
        category,
        priority: landmarkPriority(lm.group, lm.h || 10),
      };
    })
    .sort((a, b) => b.priority - a.priority);

  const built: WorldMapVectorIndex = {
    source: snapshot,
    land,
    water,
    parks,
    buildings,
    minorRoads,
    majorRoads,
    landmarks,
  };
  cachedVectorIndex = built;
  cachedSnapshotRef = snapshot;
  return built;
}

/** Kept for API compatibility with any callers expecting a canvas bake helper. */
export function bakeWorldMapCanvas(_openWorldData?: OpenWorldMapData | null): HTMLCanvasElement | null {
  return null;
}

function drawWorldRect(ctx: CanvasRenderingContext2D, r: MapRect, fill?: string, stroke?: string): void {
  const x0 = r.x - r.w * 0.5;
  const z0 = r.z - r.d * 0.5;
  ctx.fillStyle = fill ?? r.fill;
  ctx.fillRect(x0, z0, r.w, r.d);
  if (stroke || r.stroke) {
    ctx.strokeStyle = stroke ?? r.stroke!;
    ctx.strokeRect(x0, z0, r.w, r.d);
  }
}

export interface VectorMapRenderOptions {
  index: WorldMapVectorIndex | null;
  viewX: number;
  viewZ: number;
  pxPerMeter: number;
  rotRad: number;
  width: number;
  height: number;
  filters: Record<MapFilterCategory, boolean>;
  routePts?: ReadonlyArray<[number, number]> | null;
  destPin?: { x: number; z: number } | null;
  showLabels: boolean;
  isMini: boolean;
  zoom: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
}

export function renderVectorMapScene(
  ctx: CanvasRenderingContext2D,
  opts: VectorMapRenderOptions,
): void {
  const {
    index,
    viewX,
    viewZ,
    pxPerMeter,
    rotRad,
    width,
    height,
    filters,
    routePts,
    destPin,
    showLabels,
    isMini,
    zoom,
    playerX,
    playerZ,
    playerYaw,
  } = opts;

  const cx = width * 0.5;
  const cy = height * 0.5;
  const invScale = 1 / Math.max(pxPerMeter, 1e-4);

  // Compute safe world-space culling box accounting for radar rotation
  const cullRadiusM =
    rotRad === 0
      ? Math.max(width, height) * 0.56 * invScale + 120
      : Math.hypot(cx, cy) * invScale + 80;
  const minWX = viewX - cullRadiusM;
  const maxWX = viewX + cullRadiusM;
  const minWZ = viewZ - cullRadiusM;
  const maxWZ = viewZ + cullRadiusM;

  // 1. Backdrop tint (subtle translucent overlay in fullscreen so 3D game shows through like CPM)
  if (isMini) {
    ctx.fillStyle = 'rgba(24, 32, 42, 0.72)';
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.fillRect(0, 0, width, height);
  }

  ctx.save();
  ctx.translate(cx, cy);
  if (rotRad !== 0) ctx.rotate(rotRad);
  ctx.scale(pxPerMeter, pxPerMeter);
  ctx.translate(-viewX, -viewZ);

  // 1b. Always draw the connected multi-city world network (all 6 cities + interstate highways/bridges)
  // so every city is clearly visible and connected on the map CPM-style even when zoomed out.
  {
    for (let i = 0; i < CONNECTED_CITY_ZONES.length; i++) {
      const z = CONNECTED_CITY_ZONES[i];
      const x0 = z.x - z.w * 0.5;
      const z0 = z.z - z.d * 0.5;
      if (x0 + z.w < minWX || x0 > maxWX || z0 + z.d < minWZ || z0 > maxWZ) continue;
      ctx.fillStyle = isMini ? 'rgba(51, 65, 85, 0.22)' : 'rgba(15, 23, 42, 0.30)';
      ctx.fillRect(x0, z0, z.w, z.d);
      ctx.strokeStyle = isMini ? 'rgba(148, 163, 184, 0.32)' : `${z.accent}aa`;
      ctx.lineWidth = Math.max(isMini ? 2.5 * invScale : 1.6 * invScale, 8);
      ctx.setLineDash([Math.max(18, 14 * invScale), Math.max(12, 10 * invScale)]);
      ctx.strokeRect(x0, z0, z.w, z.d);
      ctx.setLineDash([]);
    }

    // Connected highway / bridge lines between every city
    ctx.lineCap = 'round';
    for (let i = 0; i < CITY_HIGHWAY_PORTALS.length; i++) {
      const p = CITY_HIGHWAY_PORTALS[i];
      const pMinX = Math.min(p.signX, p.destX);
      const pMaxX = Math.max(p.signX, p.destX);
      const pMinZ = Math.min(p.signZ, p.destZ);
      const pMaxZ = Math.max(p.signZ, p.destZ);
      if (pMaxX < minWX || pMinX > maxWX || pMaxZ < minWZ || pMinZ > maxWZ) continue;
      ctx.beginPath();
      ctx.moveTo(p.signX, p.signZ);
      ctx.lineTo(p.destX, p.destZ);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.lineWidth = Math.max(isMini ? 4.5 * invScale : 6.5 * invScale, 26);
      ctx.stroke();

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = Math.max(isMini ? 2 * invScale : 2.8 * invScale, 12);
      ctx.setLineDash([Math.max(20, 10 * invScale), Math.max(14, 8 * invScale)]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  if (index) {
    const aw = index.source;

    // 2. Subtle land polygons
    if (index.land.length > 0) {
      ctx.fillStyle = isMini ? 'rgba(100, 116, 139, 0.34)' : 'rgba(226, 232, 240, 0.14)';
      ctx.beginPath();
      for (let i = 0; i < index.land.length; i++) {
        const b = index.land[i];
        if (b.maxX < minWX || b.minX > maxWX || b.maxZ < minWZ || b.minZ > maxWZ) continue;
        const pts = b.data;
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
        ctx.closePath();
      }
      ctx.fill();
    }

    // Ocean Drive sandy beach strip
    if (Number.isFinite(aw.oceanDriveOffsetX)) {
      const bx = aw.oceanDriveOffsetX + 20;
      if (bx + 150 >= minWX && bx <= maxWX && 960 >= minWZ && -960 <= maxWZ) {
        ctx.fillStyle = isMini ? 'rgba(218, 198, 148, 0.38)' : 'rgba(232, 212, 162, 0.32)';
        ctx.fillRect(bx, -960, 140, 1920);
      }
    }

    // 3. Water cuts / harbors if present
    if (index.water.length > 0) {
      ctx.fillStyle = isMini ? 'rgba(12, 74, 110, 0.65)' : 'rgba(14, 116, 144, 0.34)';
      ctx.beginPath();
      for (let i = 0; i < index.water.length; i++) {
        const b = index.water[i];
        if (b.maxX < minWX || b.minX > maxWX || b.maxZ < minWZ || b.minZ > maxWZ) continue;
        const pts = b.data;
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
        ctx.closePath();
      }
      ctx.fill();
    }

    // 4. Urban parks & Lummus Park
    if (filters.park && index.parks.length > 0) {
      ctx.fillStyle = isMini ? 'rgba(34, 164, 98, 0.42)' : 'rgba(34, 197, 94, 0.28)';
      ctx.beginPath();
      for (let i = 0; i < index.parks.length; i++) {
        const b = index.parks[i];
        if (b.maxX < minWX || b.minX > maxWX || b.maxZ < minWZ || b.minZ > maxWZ) continue;
        const pts = b.data;
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
        ctx.closePath();
      }
      ctx.fill();
    }

    // 5. Crisp dark charcoal building silhouettes right beside road corners (CPM style!)
    if (filters.buildings && index.buildings.length > 0) {
      ctx.fillStyle = isMini ? 'rgba(54, 60, 68, 0.90)' : 'rgba(60, 64, 70, 0.88)';
      ctx.beginPath();
      const minSizeM = isMini ? 5 : 2.2 * invScale;
      for (let i = 0; i < index.buildings.length; i++) {
        const b = index.buildings[i];
        if (b.maxX < minWX || b.minX > maxWX || b.maxZ < minWZ || b.minZ > maxWZ) continue;
        if (b.maxX - b.minX < minSizeM && b.maxZ - b.minZ < minSizeM) continue;
        const pts = b.data;
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
        ctx.closePath();
      }
      ctx.fill();
    }

    // 6. Roads — two crisp passes (white local streets + white-cased dark-core highways)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const buildRoadPath = (list: Array<BBoxItem<ReadonlyArray<[number, number]>>>) => {
      ctx.beginPath();
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (b.maxX < minWX || b.minX > maxWX || b.maxZ < minWZ || b.minZ > maxWZ) continue;
        const pts = b.data;
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let j = 1; j < pts.length; j++) {
          ctx.lineTo(pts[j][0], pts[j][1]);
        }
      }
    };

    const minorW = Math.max(isMini ? 2.2 * invScale : 1.7 * invScale, 9.5);
    const minorCasingW = minorW + 1.5 * invScale;

    if (index.minorRoads.length > 0) {
      buildRoadPath(index.minorRoads);
      if (!isMini) {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
        ctx.lineWidth = minorCasingW;
        ctx.stroke();
      }
      ctx.strokeStyle = isMini ? 'rgba(241, 245, 249, 0.90)' : 'rgba(255, 255, 255, 0.96)';
      ctx.lineWidth = minorW;
      ctx.stroke();
    }

    const majorOuterW = Math.max(isMini ? 4.4 * invScale : 4.2 * invScale, 17);
    const majorInnerW = Math.max(isMini ? 1.8 * invScale : 1.8 * invScale, majorOuterW * 0.44);

    if (index.majorRoads.length > 0) {
      buildRoadPath(index.majorRoads);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = majorOuterW;
      ctx.stroke();
      ctx.strokeStyle = isMini ? 'rgba(71, 85, 105, 0.86)' : 'rgba(75, 85, 99, 0.90)';
      ctx.lineWidth = majorInnerW;
      ctx.stroke();
    }
  }

  // 7. Exact Garage footprint (apron, building shell, 3 orange bay strips)
  if (filters.garage) {
    const gf = getGarageMapFootprint();
    if (
      gf.lot.x + gf.lot.w >= minWX &&
      gf.lot.x - gf.lot.w <= maxWX &&
      gf.lot.z + gf.lot.d >= minWZ &&
      gf.lot.z - gf.lot.d <= maxWZ
    ) {
      ctx.lineWidth = Math.max(0.8 * invScale, 0.6);
      drawWorldRect(ctx, gf.lot);
      drawWorldRect(ctx, gf.apron);
      drawWorldRect(ctx, gf.building, '#334155', '#f8fafc');
      for (let i = 0; i < gf.bays.length; i++) {
        drawWorldRect(ctx, gf.bays[i]);
      }
    }
  }

  // 8. Exact 3 Gas Station footprints (pad, canopy, store, red bay slots, fuel tanks)
  if (filters.fuel) {
    ctx.lineWidth = Math.max(0.8 * invScale, 0.55);
    for (let i = 0; i < GAS_STATION_FOOTPRINTS.length; i++) {
      const gs = GAS_STATION_FOOTPRINTS[i];
      if (gs.x + 65 < minWX || gs.x - 65 > maxWX || gs.z + 65 < minWZ || gs.z - 65 > maxWZ) continue;
      drawWorldRect(ctx, gs.pad);
      if (gs.store) drawWorldRect(ctx, gs.store);
      drawWorldRect(ctx, gs.canopy);
      for (let b = 0; b < gs.bays.length; b++) {
        drawWorldRect(ctx, gs.bays[b]);
      }
      for (let t = 0; t < gs.tanks.length; t++) {
        const tank = gs.tanks[t];
        ctx.beginPath();
        ctx.arc(tank.x, tank.z, tank.r, 0, Math.PI * 2);
        ctx.fillStyle = tank.fill;
        ctx.fill();
        if (tank.stroke) {
          ctx.strokeStyle = tank.stroke;
          ctx.stroke();
        }
      }
    }
  }

  // 9. Active Blue GPS Route Line following roads (requested blue instead of CPM orange)
  if (routePts && routePts.length >= 2) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(routePts[0][0], routePts[0][1]);
    for (let i = 1; i < routePts.length; i++) {
      ctx.lineTo(routePts[i][0], routePts[i][1]);
    }
    const routeW = Math.max(isMini ? 4.6 * invScale : 5.4 * invScale, 9);
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.35)';
    ctx.lineWidth = routeW + 4 * invScale;
    ctx.stroke();

    ctx.strokeStyle = '#1d4ed8';
    ctx.lineWidth = routeW;
    ctx.stroke();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = Math.max(isMini ? 1.8 * invScale : 2.1 * invScale, routeW * 0.42);
    ctx.stroke();
  }

  ctx.restore();

  // --- Screen-space crisp pins, badges, labels, destination diamond, and player arrow ---
  const cosR = rotRad === 0 ? 1 : Math.cos(rotRad);
  const sinR = rotRad === 0 ? 0 : Math.sin(rotRad);
  const worldToScreen = (wx: number, wz: number): [number, number] => {
    const dx = wx - viewX;
    const dz = wz - viewZ;
    return [
      cx + (dx * cosR - dz * sinR) * pxPerMeter,
      cy + (dx * sinR + dz * cosR) * pxPerMeter,
    ];
  };

  if (index) {
    if (isMini) {
      // Compact vivid radar pips clamped inside circular edge for major landmarks
      const maxR = Math.min(cx, cy) - 4.5;
      for (let i = 0; i < index.landmarks.length; i++) {
        const entry = index.landmarks[i];
        if (!filters[entry.filter]) continue;
        // On small minimap keep pins clean: only gas stations, garage, cities, race, and close hotels
        if (entry.priority < 55) continue;
        const [sx, sy] = worldToScreen(entry.lm.x, entry.lm.z);
        const rx = sx - cx;
        const ry = sy - cy;
        const d = Math.hypot(rx, ry);
        const isFuel = entry.category === 'fuel';
        const isGarage = entry.category === 'garage';
        if (d > maxR && !isFuel && !isGarage) continue;
        const px = d > maxR ? cx + (rx / d) * maxR : sx;
        const py = d > maxR ? cy + (ry / d) * maxR : sy;
        const r = isFuel ? (d > maxR ? 3.2 : 4.2) : isGarage ? 3.5 : 2.6;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fillStyle = entry.lm.color || '#0ea5e9';
        ctx.fill();
        if (isFuel || isGarage) {
          ctx.lineWidth = 1;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        }
      }
    } else {
      // Fullscreen crisp CPM icon badges + collision-free labels
      const placedIcons: Array<{ x: number; y: number; r: number }> = [];
      const placedLabels: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
      const toDraw: Array<{
        entry: (typeof index.landmarks)[number];
        sx: number;
        sy: number;
        radius: number;
        isKey: boolean;
      }> = [];

      const iconOverlaps = (x: number, y: number, r: number, pad: number): boolean => {
        for (let i = 0; i < placedIcons.length; i++) {
          const p = placedIcons[i];
          if (Math.hypot(p.x - x, p.y - y) < p.r + r + pad) return true;
        }
        return false;
      };

      const labelOverlaps = (x0: number, y0: number, x1: number, y1: number): boolean => {
        for (let i = 0; i < placedLabels.length; i++) {
          const b = placedLabels[i];
          if (x0 < b.x1 && x1 > b.x0 && y0 < b.y1 && y1 > b.y0) return true;
        }
        for (let i = 0; i < placedIcons.length; i++) {
          const p = placedIcons[i];
          if (x0 < p.x + p.r + 2 && x1 > p.x - p.r - 2 && y0 < p.y + p.r + 1 && y1 > p.y - p.r - 1) {
            return true;
          }
        }
        return false;
      };

      // Pass 1: Place non-overlapping icons (key landmarks first)
      for (let i = 0; i < index.landmarks.length; i++) {
        const entry = index.landmarks[i];
        if (!filters[entry.filter]) continue;

        const isKey = entry.priority >= 90;
        if (!isKey) {
          // Keep overview clean & CPM-crisp; reveal detail buildings smoothly as user zooms in
          if (entry.priority >= 60 && zoom < 1.35) continue;
          if (entry.priority >= 52 && zoom < 2.25) continue;
          if (entry.priority >= 48 && zoom < 3.0) continue;
          if (entry.priority < 48 && zoom < 4.2) continue;
        }

        const [sx, sy] = worldToScreen(entry.lm.x, entry.lm.z);
        if (sx < -36 || sx > width + 36 || sy < -36 || sy > height + 36) continue;

        const radius =
          entry.category === 'fuel'
            ? zoom >= 1.2 ? 12 : 10
            : entry.category === 'garage'
              ? zoom >= 1.2 ? 11.5 : 9.5
              : entry.category === 'race'
                ? 10
                : entry.category === 'city'
                  ? 7.5
                  : zoom >= 3.2 ? 8.5 : 7;

        // Avoid cluttering icons over each other (key landmarks allow tight spacing only)
        if (iconOverlaps(sx, sy, radius, isKey ? 4 : zoom >= 3.2 ? 18 : 26)) continue;
        placedIcons.push({ x: sx, y: sy, r: radius });
        toDraw.push({ entry, sx, sy, radius, isKey });
      }

      // Draw icons
      for (let i = 0; i < toDraw.length; i++) {
        const { entry, sx, sy, radius } = toDraw[i];
        const isDest =
          Boolean(destPin) && Math.hypot(entry.lm.x - destPin!.x, entry.lm.z - destPin!.z) < 8;
        drawMapIconBadge(
          ctx,
          entry.category,
          sx,
          sy,
          radius,
          entry.lm.color || '#0ea5e9',
          isDest,
        );
      }

      // Pass 2: Draw collision-free labels avoiding both other labels AND icons
      if (showLabels) {
        for (let i = 0; i < toDraw.length; i++) {
          const { entry, sx, sy, radius, isKey } = toDraw[i];
          const canShowLabel =
            isKey
              ? zoom >= 0.3
              : entry.priority >= 60
                ? zoom >= 1.85
                : entry.priority >= 52
                  ? zoom >= 2.8
                  : zoom >= 4.0;
          if (!canShowLabel) continue;

          const font = isKey
            ? '800 11.5px system-ui, -apple-system, sans-serif'
            : '700 10px system-ui, -apple-system, sans-serif';
          ctx.font = font;
          const label = entry.lm.name;
          const tw = ctx.measureText(label).width;

          // Try right of icon first, then left, then below for clean non-overlapping placement
          const candidates = [
            { tx: sx + radius + 6, ty: sy + 4 },
            { tx: sx - radius - tw - 6, ty: sy + 4 },
            { tx: sx - tw * 0.5, ty: sy + radius + 13 },
            { tx: sx - tw * 0.5, ty: sy - radius - 6 },
          ];
          let chosen: { tx: number; ty: number; box: { x0: number; y0: number; x1: number; y1: number } } | null = null;
          for (let c = 0; c < candidates.length; c++) {
            const { tx, ty } = candidates[c];
            const box = { x0: tx - 3, y0: ty - 11, x1: tx + tw + 3, y1: ty + 4 };
            if (box.x0 < 10 || box.x1 > width - 10 || box.y0 < 10 || box.y1 > height - 10) continue;
            if (!labelOverlaps(box.x0, box.y0, box.x1, box.y1)) {
              chosen = { tx, ty, box };
              break;
            }
          }
          if (!chosen) continue;
          placedLabels.push(chosen.box);

          ctx.lineWidth = 3.5;
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.92)';
          ctx.strokeText(label, chosen.tx, chosen.ty);
          ctx.fillStyle =
            entry.category === 'fuel'
              ? '#7dd3fc'
              : entry.category === 'garage'
                ? '#fdba74'
                : entry.category === 'race'
                  ? '#fca5a5'
                  : '#f8fafc';
          ctx.fillText(label, chosen.tx, chosen.ty);
        }
      }
    }
  }

  // 10. Blue Destination Diamond Pin (CPM IMG_6650 style, blue per user request)
  if (destPin) {
    const [dx, dy] = worldToScreen(destPin.x, destPin.z);
    if (dx >= -20 && dx <= width + 20 && dy >= -20 && dy <= height + 20) {
      drawDestinationDiamond(ctx, dx, dy, isMini ? 5.2 : 8.5);
    }
  }

  // 10b. Connected Car Wash pins (all 6 cities) + Regional City Labels
  if (!isMini) {
    for (let i = 0; i < CAR_WASH_SITES.length; i++) {
      const cw = CAR_WASH_SITES[i];
      const [wx, wy] = worldToScreen(cw.x, cw.z);
      if (wx < -28 || wx > width + 28 || wy < -28 || wy > height + 28) continue;
      ctx.beginPath();
      ctx.arc(wx, wy, zoom >= 1.1 ? 9.5 : 7, 0, Math.PI * 2);
      ctx.fillStyle = '#06b6d4';
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fillStyle = '#04121d';
      ctx.font = `900 ${zoom >= 1.1 ? 8 : 6.5}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('W', wx, wy + 0.4);
    }

    // Regional city labels clearly visible whenever zoomed out or viewing nearby cities
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cityFontSize = zoom < 0.55 ? 12 : zoom < 1.2 ? 13 : 11;
    ctx.font = `900 ${cityFontSize}px sans-serif`;
    for (let i = 0; i < CONNECTED_CITY_ZONES.length; i++) {
      const z = CONNECTED_CITY_ZONES[i];
      const [lx, ly] = worldToScreen(z.x, z.z);
      if (lx < -80 || lx > width + 80 || ly < -40 || ly > height + 40) continue;
      // Show compact label pill so connected city names read cleanly over roads & buildings
      if (zoom <= 1.9 || Math.hypot(lx - width * 0.5, ly - height * 0.5) > 120) {
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(6, 10, 18, 0.92)';
        ctx.strokeText(z.label, lx, ly);
        ctx.fillStyle = z.accent;
        ctx.fillText(z.label, lx, ly);
      }
    }
  } else {
    // Subtle connected-city direction markers on the radar edge
    for (let i = 0; i < CAR_WASH_SITES.length; i++) {
      const cw = CAR_WASH_SITES[i];
      const [sx, sy] = worldToScreen(cw.x, cw.z);
      if (Math.hypot(sx - cx, sy - cy) > Math.min(cx, cy) - 5) continue;
      ctx.beginPath();
      ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#22d3ee';
      ctx.fill();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }
  }

  // 11. Player directional arrow
  const [px, py] = worldToScreen(playerX, playerZ);
  const arrowYaw = isMini ? 0 : playerYaw + rotRad;
  drawPlayerArrow(ctx, px, py, arrowYaw, isMini ? 6.2 : 10);
}

export function drawDestinationDiamond(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  // Subtle blue ring halo
  ctx.beginPath();
  ctx.arc(0, 0, size * 1.45, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(37, 99, 235, 0.28)';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.88, 0);
  ctx.lineTo(0, size);
  ctx.lineTo(-size * 0.88, 0);
  ctx.closePath();
  ctx.fillStyle = '#2563eb';
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, size * 0.22);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.restore();
}

export function drawMapIconBadge(
  ctx: CanvasRenderingContext2D,
  category: MapPinCategory,
  x: number,
  y: number,
  radius: number,
  color: string,
  highlighted = false,
): void {
  ctx.save();
  ctx.translate(x, y);

  if (highlighted) {
    ctx.beginPath();
    ctx.arc(0, 0, radius + 4, 0, Math.PI * 2);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }

  // Shadow ring for pop over white roads
  ctx.beginPath();
  ctx.arc(0, 0, radius + 0.8, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, radius * 0.14);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  const s = radius * 0.54;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (category === 'fuel') {
    // Crisp white fuel pump glyph
    ctx.fillRect(-s * 0.58, -s * 0.72, s * 0.88, s * 1.45);
    ctx.fillStyle = color;
    ctx.fillRect(-s * 0.36, -s * 0.48, s * 0.44, s * 0.42);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.1, radius * 0.14);
    ctx.beginPath();
    ctx.moveTo(s * 0.3, -s * 0.3);
    ctx.lineTo(s * 0.68, -s * 0.08);
    ctx.lineTo(s * 0.68, s * 0.52);
    ctx.stroke();
  } else if (category === 'garage') {
    // Archway garage glyph
    ctx.lineWidth = Math.max(1.2, radius * 0.15);
    ctx.beginPath();
    ctx.moveTo(-s * 0.72, -s * 0.1);
    ctx.lineTo(0, -s * 0.7);
    ctx.lineTo(s * 0.72, -s * 0.1);
    ctx.stroke();
    ctx.fillRect(-s * 0.52, -s * 0.05, s * 1.04, s * 0.78);
    ctx.fillStyle = color;
    ctx.fillRect(-s * 0.3, s * 0.15, s * 0.6, s * 0.58);
  } else if (category === 'race') {
    // Checkered flag glyph
    ctx.lineWidth = Math.max(1.1, radius * 0.13);
    ctx.beginPath();
    ctx.moveTo(-s * 0.48, -s * 0.65);
    ctx.lineTo(-s * 0.48, s * 0.7);
    ctx.stroke();
    ctx.fillRect(-s * 0.4, -s * 0.62, s * 0.96, s * 0.62);
    ctx.fillStyle = color;
    ctx.fillRect(-s * 0.08, -s * 0.62, s * 0.32, s * 0.31);
    ctx.fillRect(-s * 0.4, -s * 0.31, s * 0.32, s * 0.31);
    ctx.fillRect(s * 0.24, -s * 0.31, s * 0.32, s * 0.31);
  } else if (category === 'hotel') {
    // Clean "H" monogram
    ctx.fillRect(-s * 0.52, -s * 0.62, s * 0.26, s * 1.24);
    ctx.fillRect(s * 0.26, -s * 0.62, s * 0.26, s * 1.24);
    ctx.fillRect(-s * 0.34, -s * 0.12, s * 0.68, s * 0.24);
  } else if (category === 'shop') {
    // Shopping bag silhouette
    ctx.lineWidth = Math.max(1.0, radius * 0.12);
    ctx.beginPath();
    ctx.arc(0, -s * 0.32, s * 0.28, Math.PI, 0);
    ctx.stroke();
    ctx.fillRect(-s * 0.52, -s * 0.24, s * 1.04, s * 0.88);
  } else if (category === 'residential') {
    // House silhouette
    ctx.beginPath();
    ctx.moveTo(-s * 0.64, -s * 0.04);
    ctx.lineTo(0, -s * 0.68);
    ctx.lineTo(s * 0.64, -s * 0.04);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-s * 0.42, -s * 0.04, s * 0.84, s * 0.66);
  } else if (category === 'tower' || category === 'civic') {
    // High-rise / civic tower glyph
    ctx.fillRect(-s * 0.48, -s * 0.58, s * 0.52, s * 1.22);
    ctx.fillRect(s * 0.08, -s * 0.18, s * 0.4, s * 0.82);
  } else if (category === 'park') {
    // Tree glyph
    ctx.beginPath();
    ctx.arc(0, -s * 0.2, s * 0.46, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-s * 0.12, s * 0.22, s * 0.24, s * 0.46);
  } else if (category === 'city' || category === 'district') {
    // Compact skyline dot / pin diamond
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.38, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function drawPlayerArrow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angleRad: number,
  size: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angleRad);

  ctx.beginPath();
  ctx.moveTo(0, -size * 1.18);
  ctx.lineTo(size * 0.86, size * 0.88);
  ctx.lineTo(0, size * 0.42);
  ctx.lineTo(-size * 0.86, size * 0.88);
  ctx.closePath();

  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.lineWidth = Math.max(1.8, size * 0.2);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  ctx.restore();
}
