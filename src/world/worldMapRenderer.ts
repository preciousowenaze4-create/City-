import type { AllWorldLandmark, AllWorldMinimapSnapshot } from '../all_world/mountAllWorld';
import type { StreamedOpenGeoWorldSector } from './openGeoWorldTiles';
import type { OpenWorldMapData } from './openWorldState';
import {
  eastBayCoastX,
  sanAndreasCoastRadius,
  SAVED_GARAGE_CONFIG,
  WORLD_HALF_EXTENT,
  type WorldZoneId,
} from './worldLayout';

export type MapPinCategory =
  | 'city'
  | 'fuel'
  | 'garage'
  | 'race'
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

// 1024x1024 uses 4 MB RAM (down from 32 MB across two 2048x2048 canvases)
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
  // Clean round landmass + unified city vector geometry baked directly on canvas
}

let cachedJoinedCanvas: HTMLCanvasElement | null = null;
let cachedSnapshotRef: AllWorldMinimapSnapshot | null | undefined = undefined;

export function clearWorldMapCache(): void {
  if (cachedJoinedCanvas) {
    cachedJoinedCanvas.width = 0;
    cachedJoinedCanvas.height = 0;
    cachedJoinedCanvas = null;
  }
  cachedSnapshotRef = undefined;
}

function paintStaticWorldBase(ctx: CanvasRenderingContext2D): void {
  // Surrounding Atlantic / Bay ocean backdrop
  ctx.fillStyle = '#0c4a6e';
  ctx.fillRect(0, 0, MAP_CANVAS_SIZE, MAP_CANVAS_SIZE);

  // Round island landmass perimeter
  ctx.beginPath();
  const coastSteps = 180;
  for (let i = 0; i <= coastSteps; i++) {
    const a = (i / coastSteps) * Math.PI * 2;
    const ux = Math.cos(a);
    const uz = Math.sin(a);
    const r = sanAndreasCoastRadius(ux * 1000, uz * 1000) - 70;
    let wx = ux * r;
    const wz = uz * r;
    const eastShore = eastBayCoastX(wz);
    if (wx > eastShore) wx = eastShore;
    const px = worldToMapPx(wx);
    const py = worldToMapPx(wz);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#3b4e38';
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, worldDistToMapPx(65));
  ctx.strokeStyle = 'rgba(134, 173, 114, 0.72)';
  ctx.stroke();
}

function drawPolygonRing(
  ctx: CanvasRenderingContext2D,
  ring: ReadonlyArray<[number, number]>,
): void {
  if (ring.length < 3) return;
  ctx.moveTo(worldToMapPx(ring[0][0]), worldToMapPx(ring[0][1]));
  for (let i = 1; i < ring.length; i++) {
    ctx.lineTo(worldToMapPx(ring[i][0]), worldToMapPx(ring[i][1]));
  }
  ctx.closePath();
}

function drawAllWorldLayers(
  ctx: CanvasRenderingContext2D,
  aw: AllWorldMinimapSnapshot,
): void {
  const showGarage = aw.cityId !== 'ocean-drive' || Number.isFinite(aw.oceanDriveOffsetX);
  const showOceanDrive = aw.cityId === 'ocean-drive' || Number.isFinite(aw.oceanDriveOffsetX);

  // 1. Water channel across active city footprint
  const bayMinX = aw.bounds.minX - 240;
  const bayMaxX = aw.bounds.maxX + 320;
  const bayMinZ = aw.bounds.minZ - 240;
  const bayMaxZ = aw.bounds.maxZ + 240;
  const bx1 = worldToMapPx(bayMinX);
  const by1 = worldToMapPx(bayMinZ);
  const bx2 = worldToMapPx(bayMaxX);
  const by2 = worldToMapPx(bayMaxZ);
  ctx.fillStyle = '#0e4f73';
  ctx.fillRect(bx1, by1, bx2 - bx1, by2 - by1);

  // 2. City land blocks
  if (aw.land.length > 0) {
    ctx.fillStyle = '#252c37';
    ctx.beginPath();
    for (let i = 0; i < aw.land.length; i++) {
      drawPolygonRing(ctx, aw.land[i]);
    }
    ctx.fill();
  }

  // 3. Ocean Drive barrier strip + Atlantic sandy beach
  if (showOceanDrive && Number.isFinite(aw.oceanDriveOffsetX)) {
    const odRoadMinX = worldToMapPx(aw.oceanDriveOffsetX - 36);
    const odRoadW = Math.max(2, worldDistToMapPx(56));
    const odRoadTop = worldToMapPx(-440);
    const odRoadH = worldDistToMapPx(880);
    ctx.fillStyle = '#252c37';
    ctx.fillRect(odRoadMinX, odRoadTop, odRoadW, odRoadH);

    const odBeachX = worldToMapPx(aw.oceanDriveOffsetX + 20);
    const odBeachW = Math.max(2, worldDistToMapPx(140));
    ctx.fillStyle = '#d4c49e';
    ctx.fillRect(odBeachX, odRoadTop, odBeachW, odRoadH);
  }

  // 4. Garage pad highlight (only in NYC/Garage city)
  if (showGarage) {
    const gb = SAVED_GARAGE_CONFIG.clearBounds;
    ctx.fillStyle = '#334155';
    ctx.fillRect(
      worldToMapPx(gb.minX),
      worldToMapPx(gb.minZ),
      worldDistToMapPx(gb.maxX - gb.minX),
      worldDistToMapPx(gb.maxZ - gb.minZ),
    );
  }

  // 5. Urban parks
  if (aw.parks.length > 0) {
    ctx.fillStyle = '#1f5136';
    ctx.beginPath();
    for (let i = 0; i < aw.parks.length; i++) {
      drawPolygonRing(ctx, aw.parks[i]);
    }
    ctx.fill();
  }

  // 6. Building footprints
  if (aw.buildings.length > 0) {
    ctx.fillStyle = 'rgba(218, 228, 240, 0.34)';
    ctx.beginPath();
    for (let i = 0; i < aw.buildings.length; i++) {
      drawPolygonRing(ctx, aw.buildings[i]);
    }
    ctx.fill();
  }

  // 7. Street casing + bright arterial / local road strokes
  const strokeRoadSet = (majorOnly: boolean, widthM: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(majorOnly ? 1.0 : 0.5, worldDistToMapPx(widthM));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < aw.roads.length; i++) {
      const pts = aw.roads[i];
      if (!pts || pts.length < 2) continue;
      const cls = aw.roadClasses[i] || '';
      const isMajor = /^(motorway|trunk|primary|secondary)/.test(cls);
      if (majorOnly !== isMajor) continue;
      ctx.moveTo(worldToMapPx(pts[0][0]), worldToMapPx(pts[0][1]));
      for (let j = 1; j < pts.length; j++) {
        ctx.lineTo(worldToMapPx(pts[j][0]), worldToMapPx(pts[j][1]));
      }
    }
    ctx.stroke();
  };

  strokeRoadSet(false, 12, 'rgba(15, 23, 42, 0.65)');
  strokeRoadSet(false, 7, 'rgba(148, 163, 184, 0.72)');
  strokeRoadSet(true, 18, 'rgba(15, 23, 42, 0.78)');
  strokeRoadSet(true, 11, 'rgba(241, 245, 249, 0.92)');
}

export function bakeWorldMapCanvas(openWorldData?: OpenWorldMapData | null): HTMLCanvasElement {
  const nextSnapshot = openWorldData?.allWorldMap ?? null;

  if (cachedJoinedCanvas && cachedSnapshotRef === nextSnapshot) {
    return cachedJoinedCanvas;
  }

  if (!cachedJoinedCanvas) {
    cachedJoinedCanvas = document.createElement('canvas');
    cachedJoinedCanvas.width = MAP_CANVAS_SIZE;
    cachedJoinedCanvas.height = MAP_CANVAS_SIZE;
  }
  cachedSnapshotRef = nextSnapshot;

  const ctx = cachedJoinedCanvas.getContext('2d');
  if (ctx) {
    paintStaticWorldBase(ctx);
    if (nextSnapshot) {
      drawAllWorldLayers(ctx, nextSnapshot);
    }
  }

  return cachedJoinedCanvas;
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
    ctx.arc(0, 0, radius + 4.5, 0, Math.PI * 2);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  if (category === 'fuel') {
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    // Crisp white fuel nozzle glyph inside badge
    const s = radius * 0.52;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-s * 0.58, -s * 0.72, s * 0.88, s * 1.45);
    ctx.fillStyle = color;
    ctx.fillRect(-s * 0.36, -s * 0.48, s * 0.45, s * 0.42);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.1, radius * 0.16);
    ctx.beginPath();
    ctx.moveTo(s * 0.32, -s * 0.32);
    ctx.lineTo(s * 0.72, -s * 0.08);
    ctx.lineTo(s * 0.72, s * 0.52);
    ctx.stroke();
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
  ctx.moveTo(0, -size * 1.15);
  ctx.lineTo(size * 0.84, size * 0.88);
  ctx.lineTo(0, size * 0.45);
  ctx.lineTo(-size * 0.84, size * 0.88);
  ctx.closePath();

  ctx.fillStyle = '#2563eb';
  ctx.fill();
  ctx.lineWidth = Math.max(1.8, size * 0.18);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  ctx.restore();
}
