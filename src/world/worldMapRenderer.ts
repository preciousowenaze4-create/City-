import type { AllWorldLandmark, AllWorldMinimapSnapshot } from '../all_world/mountAllWorld';
import {
  landmarkGroupToFilter,
  type MapFilterCategory,
} from './mapNavigation';
import {
  buildMetropolisMapGrid,
  CAR_WASH_FOOTPRINTS,
  GAS_STATION_FOOTPRINTS,
  getGarageMapFootprint,
  type MapRect,
} from './mapShapes';
import type { StreamedOpenGeoWorldSector } from './openGeoWorldTiles';
import type { OpenWorldMapData } from './openWorldState';
import { DISTRICT_CONNECTING_ROADS, WORLD_HALF_EXTENT, type WorldZoneId } from './worldLayout';

const METROPOLIS_MAP_GRID = buildMetropolisMapGrid();

/**
 * Minimap rotation angle (canvas clockwise rad) that keeps the camera's forward
 * direction (-sin(yaw), -cos(yaw)) pointing straight UP on screen.
 */
export function computeMinimapRotationRad(cameraYaw: number): number {
  return cameraYaw;
}

/**
 * Screen angle (rad from +X toward +Y) for the rotating 'N' compass pip on the
 * circular minimap rim, matching the rotated world north vector (0, -1).
 */
export function computeMinimapNorthAngleRad(cameraYaw: number): number {
  return cameraYaw - Math.PI * 0.5;
}

/**
 * Player arrow screen rotation (canvas clockwise rad) so the arrow points along
 * the vehicle's true forward heading (-sin(playerYaw), -cos(playerYaw)) on both
 * North-up fullscreen maps (rotRad=0) and heading-up minimaps (rotRad=cameraYaw).
 */
export function computeMapArrowAngleRad(rotRad: number, playerYaw: number): number {
  return rotRad - playerYaw;
}

const DISTRICT_LABELS: ReadonlyArray<{
  id: string;
  label: string;
  x: number;
  z: number;
  accent: string;
}> = [
  { id: 'nyc', label: 'MIDTOWN NYC', x: 0, z: 0, accent: '#e2e8f0' },
  { id: 'metropolis', label: 'METROPOLIS', x: 2060, z: 0, accent: '#7dd3fc' },
  { id: 'ocean-drive', label: 'OCEAN DRIVE', x: -1698, z: -260, accent: '#fde68a' },
  { id: 'portofino', label: 'PORTOFINO TOWER', x: 175, z: -1320, accent: '#e9d5ff' },
  { id: 'miami', label: 'MIAMI BEACH', x: 180, z: -2220, accent: '#a7f3d0' },
  { id: 'rise-circuit', label: 'RISE CIRCUIT', x: 170, z: 1620, accent: '#fecaca' },
];

export type MapPinCategory =
  | 'city'
  | 'fuel'
  | 'wash'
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
  span: number;
  data: T;
}

export interface WorldMapAtlasData {
  v: number;
  oceanDriveX: number;
  land: ReadonlyArray<ReadonlyArray<[number, number]>>;
  water: ReadonlyArray<ReadonlyArray<[number, number]>>;
  parks: ReadonlyArray<ReadonlyArray<[number, number]>>;
  buildings: ReadonlyArray<ReadonlyArray<[number, number]>>;
  majorRoads: ReadonlyArray<ReadonlyArray<[number, number]>>;
  minorRoads: ReadonlyArray<ReadonlyArray<[number, number]>>;
  trackLines: ReadonlyArray<ReadonlyArray<[number, number]>>;
  pitLines: ReadonlyArray<ReadonlyArray<[number, number]>>;
  landmarks?: ReadonlyArray<AllWorldLandmark>;
}

export interface WorldMapVectorIndex {
  source: AllWorldMinimapSnapshot | null;
  isUnifiedAtlas?: boolean;
  oceanDriveX?: number;
  land: Array<BBoxItem<ReadonlyArray<[number, number]>>>;
  water: Array<BBoxItem<ReadonlyArray<[number, number]>>>;
  parks: Array<BBoxItem<ReadonlyArray<[number, number]>>>;
  buildings: Array<BBoxItem<ReadonlyArray<[number, number]>>>;
  minorRoads: Array<BBoxItem<ReadonlyArray<[number, number]>>>;
  majorRoads: Array<BBoxItem<ReadonlyArray<[number, number]>>>;
  trackLines?: Array<BBoxItem<ReadonlyArray<[number, number]>>>;
  pitLines?: Array<BBoxItem<ReadonlyArray<[number, number]>>>;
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
  const span = Math.max(maxX - minX, maxZ - minZ);
  return { minX, maxX, minZ, maxZ, span, data: pts };
}

function landmarkGroupToPinCategory(group: string): MapPinCategory {
  switch (group) {
    case 'fuel':
      return 'fuel';
    case 'wash':
      return 'wash';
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

function indexLandmarks(
  raw?: ReadonlyArray<AllWorldLandmark> | null,
): WorldMapVectorIndex['landmarks'] {
  if (!raw || raw.length === 0) return [];
  return raw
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
}

function indexPolygonList(
  list?: ReadonlyArray<ReadonlyArray<[number, number]>> | null,
  minVerts = 3,
): Array<BBoxItem<ReadonlyArray<[number, number]>>> {
  const out: Array<BBoxItem<ReadonlyArray<[number, number]>>> = [];
  if (!list) return out;
  for (let i = 0; i < list.length; i++) {
    const b = computeRingBBox(list[i]);
    if (b && b.data.length >= minVerts) out.push(b);
  }
  return out;
}

function mergeAtlasLandmarks(
  atlasLandmarks?: ReadonlyArray<AllWorldLandmark> | null,
  rawLandmarks?: ReadonlyArray<AllWorldLandmark> | null,
): AllWorldLandmark[] {
  const merged: AllWorldLandmark[] = [];
  const pushUnique = (lm: AllWorldLandmark) => {
    const clean = lm.name.trim().toLowerCase();
    for (let i = 0; i < merged.length; i++) {
      const m = merged[i];
      if (
        Math.hypot(m.x - lm.x, m.z - lm.z) < 42 &&
        (m.name.trim().toLowerCase() === clean || m.group === lm.group)
      ) {
        return;
      }
    }
    merged.push(lm);
  };
  if (atlasLandmarks) {
    for (let i = 0; i < atlasLandmarks.length; i++) pushUnique(atlasLandmarks[i]);
  }
  if (rawLandmarks) {
    for (let i = 0; i < rawLandmarks.length; i++) pushUnique(rawLandmarks[i]);
  }
  return merged;
}

export function buildAtlasVectorIndex(
  atlas: WorldMapAtlasData,
  rawLandmarks?: ReadonlyArray<AllWorldLandmark> | null,
  reuseBase?: WorldMapVectorIndex | null,
): WorldMapVectorIndex {
  const landmarks = indexLandmarks(mergeAtlasLandmarks(atlas.landmarks, rawLandmarks));
  if (reuseBase && reuseBase.isUnifiedAtlas) {
    return {
      ...reuseBase,
      landmarks,
    };
  }
  return {
    source: null,
    isUnifiedAtlas: true,
    oceanDriveX: Number.isFinite(atlas.oceanDriveX) ? atlas.oceanDriveX : -1680,
    land: indexPolygonList(atlas.land, 3),
    water: indexPolygonList(atlas.water, 3),
    parks: indexPolygonList(atlas.parks, 3),
    buildings: indexPolygonList(atlas.buildings, 3),
    minorRoads: indexPolygonList(atlas.minorRoads, 2),
    majorRoads: indexPolygonList(atlas.majorRoads, 2),
    trackLines: indexPolygonList(atlas.trackLines, 2),
    pitLines: indexPolygonList(atlas.pitLines, 2),
    landmarks,
  };
}

export function buildVectorMapIndex(snapshot: AllWorldMinimapSnapshot): WorldMapVectorIndex {
  if (cachedVectorIndex && cachedSnapshotRef === snapshot) {
    return cachedVectorIndex;
  }

  const land = indexPolygonList(snapshot.land, 3);
  const water = indexPolygonList(snapshot.water, 3);
  const parks = indexPolygonList(snapshot.parks, 3);
  const buildings = indexPolygonList(snapshot.buildings, 3);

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

  const built: WorldMapVectorIndex = {
    source: snapshot,
    isUnifiedAtlas: false,
    oceanDriveX: snapshot.oceanDriveOffsetX,
    land,
    water,
    parks,
    buildings,
    minorRoads,
    majorRoads,
    landmarks: indexLandmarks(snapshot.landmarks),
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

  const minorW = Math.max(isMini ? 2.2 * invScale : 1.7 * invScale, 9.5);
  const minorCasingW = minorW + 1.5 * invScale;
  const majorOuterW = Math.max(isMini ? 4.4 * invScale : 4.2 * invScale, 17);
  const majorInnerW = Math.max(isMini ? 1.8 * invScale : 1.8 * invScale, majorOuterW * 0.44);

  if (index) {
    const isUnifiedAtlas = Boolean(index.isUnifiedAtlas);
    const oceanDriveX = Number.isFinite(index.oceanDriveX)
      ? index.oceanDriveX!
      : index.source?.oceanDriveOffsetX;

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
    if (typeof oceanDriveX === 'number' && Number.isFinite(oceanDriveX)) {
      const bx = oceanDriveX + 20;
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

    // 5. Crisp dark charcoal building silhouettes with zoom LOD (60 FPS even across 5,460 buildings)
    if (filters.buildings && index.buildings.length > 0) {
      ctx.fillStyle = isMini ? 'rgba(54, 60, 68, 0.90)' : 'rgba(52, 58, 66, 0.90)';
      ctx.beginPath();
      const minSizeM = isMini
        ? 18
        : pxPerMeter < 0.14
          ? 22
          : pxPerMeter < 0.25
            ? 10
            : 1.6 * invScale;
      for (let i = 0; i < index.buildings.length; i++) {
        const b = index.buildings[i];
        if (b.span < minSizeM) continue;
        if (b.maxX < minWX || b.minX > maxWX || b.maxZ < minWZ || b.minZ > maxWZ) continue;
        const pts = b.data;
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
        ctx.closePath();
      }
      ctx.fill();
      if (!isMini && pxPerMeter >= 0.4) {
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.30)';
        ctx.lineWidth = Math.max(0.55 * invScale, 0.4);
        ctx.stroke();
      }
    }

    // 5b. Fallback Metropolis downtown buildings only when atlas is not loaded yet
    const metroInView = !isUnifiedAtlas && 3280 >= minWX && 840 <= maxWX && 1200 >= minWZ && -1200 <= maxWZ;
    if (filters.buildings && metroInView) {
      ctx.fillStyle = isMini ? 'rgba(54, 60, 68, 0.80)' : 'rgba(52, 58, 66, 0.84)';
      ctx.beginPath();
      for (let i = 0; i < METROPOLIS_MAP_GRID.buildings.length; i++) {
        const pts = METROPOLIS_MAP_GRID.buildings[i];
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
        ctx.closePath();
      }
      ctx.fill();
      if (!isMini) {
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.28)';
        ctx.lineWidth = Math.max(0.6 * invScale, 0.8);
        ctx.stroke();
      }
    }

    // 6. Roads — all 6 cities unified roads + connecting highways + Metropolis grid
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (!isUnifiedAtlas) {
      // Fallback connecting roads & Metropolis grid before atlas.json finishes loading
      ctx.beginPath();
      for (let i = 0; i < DISTRICT_CONNECTING_ROADS.length; i++) {
        const seg = DISTRICT_CONNECTING_ROADS[i];
        if (seg.roadClass !== 'secondary') continue;
        const pts = seg.points;
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
      }
      ctx.strokeStyle = isMini ? 'rgba(241, 245, 249, 0.85)' : 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = minorW;
      ctx.stroke();

      ctx.beginPath();
      for (let i = 0; i < DISTRICT_CONNECTING_ROADS.length; i++) {
        const seg = DISTRICT_CONNECTING_ROADS[i];
        if (seg.roadClass !== 'primary') continue;
        const pts = seg.points;
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
      }
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = majorOuterW;
      ctx.stroke();
      ctx.strokeStyle = isMini ? 'rgba(71, 85, 105, 0.86)' : 'rgba(75, 85, 99, 0.90)';
      ctx.lineWidth = majorInnerW;
      ctx.stroke();

      if (metroInView) {
        ctx.beginPath();
        for (let i = 0; i < METROPOLIS_MAP_GRID.roads.length; i++) {
          if (METROPOLIS_MAP_GRID.roadClasses[i] === 'primary') continue;
          const pts = METROPOLIS_MAP_GRID.roads[i];
          ctx.moveTo(pts[0][0], pts[0][1]);
          for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
        }
        ctx.strokeStyle = isMini ? 'rgba(241, 245, 249, 0.86)' : 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = minorW;
        ctx.stroke();

        ctx.beginPath();
        for (let i = 0; i < METROPOLIS_MAP_GRID.roads.length; i++) {
          if (METROPOLIS_MAP_GRID.roadClasses[i] !== 'primary') continue;
          const pts = METROPOLIS_MAP_GRID.roads[i];
          ctx.moveTo(pts[0][0], pts[0][1]);
          for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
        }
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = majorOuterW;
        ctx.stroke();
        ctx.strokeStyle = isMini ? 'rgba(71, 85, 105, 0.86)' : 'rgba(75, 85, 99, 0.90)';
        ctx.lineWidth = majorInnerW;
        ctx.stroke();
      }
    }

    const buildRoadPath = (
      list: Array<BBoxItem<ReadonlyArray<[number, number]>>>,
      minSpanM = 0,
    ) => {
      ctx.beginPath();
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (minSpanM > 0 && b.span < minSpanM) continue;
        if (b.maxX < minWX || b.minX > maxWX || b.maxZ < minWZ || b.minZ > maxWZ) continue;
        const pts = b.data;
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let j = 1; j < pts.length; j++) {
          ctx.lineTo(pts[j][0], pts[j][1]);
        }
      }
    };

    if (index.minorRoads.length > 0) {
      const minMinorSpan = !isMini && pxPerMeter < 0.08 ? 45 : 0;
      buildRoadPath(index.minorRoads, minMinorSpan);
      if (!isMini && pxPerMeter >= 0.14) {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
        ctx.lineWidth = minorCasingW;
        ctx.stroke();
      }
      ctx.strokeStyle = isMini ? 'rgba(241, 245, 249, 0.90)' : 'rgba(255, 255, 255, 0.96)';
      ctx.lineWidth = minorW;
      ctx.stroke();
    }

    if (index.majorRoads.length > 0) {
      buildRoadPath(index.majorRoads);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = majorOuterW;
      ctx.stroke();
      ctx.strokeStyle = isMini ? 'rgba(71, 85, 105, 0.86)' : 'rgba(75, 85, 99, 0.90)';
      ctx.lineWidth = majorInnerW;
      ctx.stroke();
    }

    // 6c. RISE GP Circuit race track loop + pit lane (motorsport asphalt & red curb accent)
    if (index.trackLines && index.trackLines.length > 0) {
      buildRoadPath(index.trackLines);
      const trackOuterW = Math.max(majorOuterW * 1.38, 22);
      const trackInnerW = Math.max(majorOuterW * 0.92, 14);
      const trackStripeW = Math.max(isMini ? 1.1 * invScale : 1.1 * invScale, 2.2);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = trackOuterW;
      ctx.stroke();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = trackOuterW * 0.86;
      ctx.stroke();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = trackInnerW;
      ctx.stroke();
      if (!isMini && pxPerMeter >= 0.08) {
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
        ctx.lineWidth = trackStripeW;
        ctx.stroke();
      }
    }

    if (index.pitLines && index.pitLines.length > 0) {
      buildRoadPath(index.pitLines);
      const pitOuterW = Math.max(minorW * 1.1, 10);
      const pitInnerW = Math.max(pitOuterW * 0.58, 5.5);
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.90)';
      ctx.lineWidth = pitOuterW;
      ctx.stroke();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = pitInnerW;
      ctx.stroke();
    }
  } else {
    // Even before OSM index finishes loading, draw real connecting highways & Metropolis silhouettes
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < DISTRICT_CONNECTING_ROADS.length; i++) {
      const pts = DISTRICT_CONNECTING_ROADS[i].points;
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
    }
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = majorOuterW;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(75, 85, 99, 0.90)';
    ctx.lineWidth = majorInnerW;
    ctx.stroke();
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

  // 8b. Exact 6 Car Wash footprints (paved connector approach road, rotated lot pad,
  // compound side buildings, wash tunnel roof, roll-up doors, and cyan spinning brushes)
  {
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(0.8 * invScale, 0.55);
    for (let i = 0; i < CAR_WASH_FOOTPRINTS.length; i++) {
      const cw = CAR_WASH_FOOTPRINTS[i];
      const padReach = Math.max(cw.pad.w, cw.pad.d) * 0.65;
      const cMinX = Math.min(cw.bayX - padReach, cw.roadStartX, cw.roadEndX);
      const cMaxX = Math.max(cw.bayX + padReach, cw.roadStartX, cw.roadEndX);
      const cMinZ = Math.min(cw.bayZ - padReach, cw.roadStartZ, cw.roadEndZ);
      const cMaxZ = Math.max(cw.bayZ + padReach, cw.roadStartZ, cw.roadEndZ);
      if (cMaxX < minWX || cMinX > maxWX || cMaxZ < minWZ || cMinZ > maxWZ) continue;

      // Paved connector approach road linking city street into the wash bay
      const roadLen = Math.hypot(cw.roadEndX - cw.roadStartX, cw.roadEndZ - cw.roadStartZ);
      if (roadLen > 2) {
        ctx.beginPath();
        ctx.moveTo(cw.roadStartX, cw.roadStartZ);
        ctx.lineTo(cw.roadEndX, cw.roadEndZ);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = Math.max(cw.roadWidth + 2, minorW);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(71, 85, 105, 0.90)';
        ctx.lineWidth = Math.max(cw.roadWidth - 2, minorW * 0.58);
        ctx.stroke();
      }

      // Rotated real Car Wash compound footprint aligned to the 3D GLB orientation (-rotY)
      ctx.save();
      ctx.translate(cw.bayX, cw.bayZ);
      ctx.rotate(-cw.rotY);
      ctx.lineWidth = Math.max(0.8 * invScale, 0.6);

      drawWorldRect(ctx, cw.pad);
      for (let b = 0; b < cw.sideBuildings.length; b++) {
        drawWorldRect(ctx, cw.sideBuildings[b]);
      }
      drawWorldRect(ctx, cw.tunnel);
      for (let d = 0; d < cw.doors.length; d++) {
        drawWorldRect(ctx, cw.doors[d]);
      }
      for (let br = 0; br < cw.brushes.length; br++) {
        const brush = cw.brushes[br];
        ctx.beginPath();
        ctx.arc(brush.x, brush.z, brush.r, 0, Math.PI * 2);
        ctx.fillStyle = brush.fill;
        ctx.fill();
        if (brush.stroke) {
          ctx.strokeStyle = brush.stroke;
          ctx.stroke();
        }
      }

      ctx.restore();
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

  // --- Always-visible labeled Gas Station & Car Wash pins + crisp landmark badges ---
  if (isMini) {
    const maxR = Math.min(cx, cy) - 4.5;
    if (index) {
      // Compact vivid radar pips clamped inside circular edge for major landmarks
      for (let i = 0; i < index.landmarks.length; i++) {
        const entry = index.landmarks[i];
        if (!filters[entry.filter]) continue;
        if (entry.priority < 55) continue;
        const isFuel = entry.category === 'fuel';
        if (isFuel && GAS_STATION_FOOTPRINTS.some((g) => Math.hypot(g.x - entry.lm.x, g.z - entry.lm.z) < 35)) {
          continue;
        }
        const [sx, sy] = worldToScreen(entry.lm.x, entry.lm.z);
        const rx = sx - cx;
        const ry = sy - cy;
        const d = Math.hypot(rx, ry);
        const isGarage = entry.category === 'garage';
        if (d > maxR && !isGarage) continue;
        const px = d > maxR ? cx + (rx / d) * maxR : sx;
        const py = d > maxR ? cy + (ry / d) * maxR : sy;
        const r = isGarage ? 3.5 : 2.6;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fillStyle = entry.lm.color || '#0ea5e9';
        ctx.fill();
        if (isGarage) {
          ctx.lineWidth = 1;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        }
      }
    }

    // All 3 Gas Stations (rim-clamped so fuel is always easy to locate)
    if (filters.fuel) {
      for (let i = 0; i < GAS_STATION_FOOTPRINTS.length; i++) {
        const gs = GAS_STATION_FOOTPRINTS[i];
        const [sx, sy] = worldToScreen(gs.x, gs.z);
        const rx = sx - cx;
        const ry = sy - cy;
        const d = Math.hypot(rx, ry);
        const px = d > maxR ? cx + (rx / d) * maxR : sx;
        const py = d > maxR ? cy + (ry / d) * maxR : sy;
        ctx.beginPath();
        ctx.arc(px, py, d > maxR ? 3.2 : 4.2, 0, Math.PI * 2);
        ctx.fillStyle = '#0ea5e9';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }
    }

    // All 6 Car Washes on minimap
    for (let i = 0; i < CAR_WASH_FOOTPRINTS.length; i++) {
      const cw = CAR_WASH_FOOTPRINTS[i];
      const [sx, sy] = worldToScreen(cw.bayX, cw.bayZ);
      if (Math.hypot(sx - cx, sy - cy) > maxR) continue;
      ctx.beginPath();
      ctx.arc(sx, sy, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = '#06b6d4';
      ctx.fill();
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }
  } else {
    // Fullscreen crisp icon badges + collision-free labels
    const placedIcons: Array<{ x: number; y: number; r: number }> = [];
    const placedLabels: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];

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

    const drawPinLabel = (
      sx: number,
      sy: number,
      radius: number,
      label: string,
      color: string,
      font: string,
      force = false,
    ): void => {
      ctx.font = font;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      const tw = ctx.measureText(label).width;
      const candidates = [
        { tx: sx + radius + 6, ty: sy + 4 },
        { tx: sx - radius - tw - 6, ty: sy + 4 },
        { tx: sx - tw * 0.5, ty: sy + radius + 13 },
        { tx: sx - tw * 0.5, ty: sy - radius - 6 },
        { tx: sx + radius + 4, ty: sy - radius - 4 },
        { tx: sx - radius - tw - 4, ty: sy - radius - 4 },
        { tx: sx + radius + 4, ty: sy + radius + 12 },
        { tx: sx - radius - tw - 4, ty: sy + radius + 12 },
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
      if (!chosen && force) {
        const tx = Math.max(12, Math.min(width - tw - 12, sx + radius + 6));
        const ty = Math.max(20, Math.min(height - 14, sy + 4));
        chosen = { tx, ty, box: { x0: tx - 3, y0: ty - 11, x1: tx + tw + 3, y1: ty + 4 } };
      }
      if (!chosen) return;
      placedLabels.push(chosen.box);

      ctx.lineWidth = 3.8;
      ctx.strokeStyle = 'rgba(10, 15, 28, 0.94)';
      ctx.strokeText(label, chosen.tx, chosen.ty);
      ctx.fillStyle = color;
      ctx.fillText(label, chosen.tx, chosen.ty);
    };

    // Priority A: Always draw ALL 3 Gas Stations with fuel badge + readable name
    const priorityPins: Array<{
      sx: number;
      sy: number;
      radius: number;
      label: string;
      textColor: string;
      category: 'fuel' | 'wash';
    }> = [];

    if (filters.fuel) {
      for (let i = 0; i < GAS_STATION_FOOTPRINTS.length; i++) {
        const gs = GAS_STATION_FOOTPRINTS[i];
        const [sx, sy] = worldToScreen(gs.x, gs.z);
        if (sx < -40 || sx > width + 40 || sy < -40 || sy > height + 40) continue;
        const radius = zoom >= 1.1 ? 12 : 9.5;
        const isDest = Boolean(destPin) && Math.hypot(gs.x - destPin!.x, gs.z - destPin!.z) < 12;
        drawMapIconBadge(ctx, 'fuel', sx, sy, radius, '#0ea5e9', isDest);
        placedIcons.push({ x: sx, y: sy, r: radius });
        priorityPins.push({
          sx,
          sy,
          radius,
          label: gs.shortLabel,
          textColor: '#7dd3fc',
          category: 'fuel',
        });
      }
    }

    // Priority B: Always draw ALL 6 Car Washes with wash droplet badge + readable name
    for (let i = 0; i < CAR_WASH_FOOTPRINTS.length; i++) {
      const cw = CAR_WASH_FOOTPRINTS[i];
      const [sx, sy] = worldToScreen(cw.bayX, cw.bayZ);
      if (sx < -40 || sx > width + 40 || sy < -40 || sy > height + 40) continue;
      const radius = zoom >= 1.1 ? 11.5 : 9;
      const isDest = Boolean(destPin) && Math.hypot(cw.bayX - destPin!.x, cw.bayZ - destPin!.z) < 14;
      drawMapIconBadge(ctx, 'wash', sx, sy, radius, '#06b6d4', isDest);
      placedIcons.push({ x: sx, y: sy, r: radius });
      priorityPins.push({
        sx,
        sy,
        radius,
        label: cw.shortLabel,
        textColor: '#67e8f9',
        category: 'wash',
      });
    }

    // Draw Gas Station & Car Wash labels first so they are ALWAYS readable
    if (showLabels) {
      for (let i = 0; i < priorityPins.length; i++) {
        const pin = priorityPins[i];
        drawPinLabel(
          pin.sx,
          pin.sy,
          pin.radius,
          pin.label,
          pin.textColor,
          '800 11.5px system-ui, -apple-system, sans-serif',
          false,
        );
      }
    }

    // Priority C: Real OSM / city landmarks (skip duplicate fuel pins near GAS_STATION_FOOTPRINTS)
    if (index) {
      const toDraw: Array<{
        entry: (typeof index.landmarks)[number];
        sx: number;
        sy: number;
        radius: number;
        isKey: boolean;
      }> = [];

      for (let i = 0; i < index.landmarks.length; i++) {
        const entry = index.landmarks[i];
        if (!filters[entry.filter]) continue;
        if (
          entry.category === 'fuel' &&
          GAS_STATION_FOOTPRINTS.some((g) => Math.hypot(g.x - entry.lm.x, g.z - entry.lm.z) < 35)
        ) {
          continue;
        }
        if (
          entry.category === 'wash' &&
          CAR_WASH_FOOTPRINTS.some((cw) => Math.hypot(cw.bayX - entry.lm.x, cw.bayZ - entry.lm.z) < 35)
        ) {
          continue;
        }

        const isKey = entry.priority >= 90;
        if (!isKey) {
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

        if (iconOverlaps(sx, sy, radius, isKey ? 4 : zoom >= 3.2 ? 18 : 26)) continue;
        placedIcons.push({ x: sx, y: sy, r: radius });
        toDraw.push({ entry, sx, sy, radius, isKey });
      }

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
          const color =
            entry.category === 'fuel'
              ? '#7dd3fc'
              : entry.category === 'garage'
                ? '#fdba74'
                : entry.category === 'race'
                  ? '#fca5a5'
                  : '#f8fafc';
          drawPinLabel(sx, sy, radius, entry.lm.name, color, font, false);
        }
      }
    }

    // Subtle district names (NO dashed rectangles around them)
    if (showLabels && zoom <= 2.4) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const cityFontSize = zoom < 0.55 ? 11.5 : 12.5;
      ctx.font = `900 ${cityFontSize}px system-ui, -apple-system, sans-serif`;
      for (let i = 0; i < DISTRICT_LABELS.length; i++) {
        const z = DISTRICT_LABELS[i];
        const [lx, ly] = worldToScreen(z.x, z.z);
        if (lx < -80 || lx > width + 80 || ly < -40 || ly > height + 40) continue;
        if (zoom > 1.35 && Math.hypot(lx - width * 0.5, ly - height * 0.5) < 150) continue;
        const tw = ctx.measureText(z.label).width;
        const box = {
          x0: lx - tw * 0.5 - 4,
          y0: ly - cityFontSize * 0.6 - 2,
          x1: lx + tw * 0.5 + 4,
          y1: ly + cityFontSize * 0.6 + 2,
        };
        if (labelOverlaps(box.x0, box.y0, box.x1, box.y1)) continue;
        placedLabels.push(box);
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(6, 10, 18, 0.90)';
        ctx.strokeText(z.label, lx, ly);
        ctx.fillStyle = z.accent;
        ctx.fillText(z.label, lx, ly);
      }
    }
  }

  // 10. Blue Destination Diamond Pin
  if (destPin) {
    const [dx, dy] = worldToScreen(destPin.x, destPin.z);
    if (dx >= -20 && dx <= width + 20 && dy >= -20 && dy <= height + 20) {
      drawDestinationDiamond(ctx, dx, dy, isMini ? 5.2 : 8.5);
    }
  }

  // 11. Player directional arrow
  const [px, py] = worldToScreen(playerX, playerZ);
  const arrowYaw = computeMapArrowAngleRad(rotRad, playerYaw);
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
  } else if (category === 'wash') {
    // Crisp water droplet glyph for Car Wash bays
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.78);
    ctx.bezierCurveTo(s * 0.62, -s * 0.05, s * 0.68, s * 0.72, 0, s * 0.72);
    ctx.bezierCurveTo(-s * 0.68, s * 0.72, -s * 0.62, -s * 0.05, 0, -s * 0.78);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.0, radius * 0.12);
    ctx.beginPath();
    ctx.arc(-s * 0.18, s * 0.18, s * 0.16, Math.PI * 0.5, Math.PI * 1.15);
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
