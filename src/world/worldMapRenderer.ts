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

export const MAP_CANVAS_SIZE = 2048;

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

let cachedBaseCanvas: HTMLCanvasElement | null = null;
let cachedJoinedCanvas: HTMLCanvasElement | null = null;
let cachedSnapshotRef: AllWorldMinimapSnapshot | null | undefined = undefined;

function buildStaticWorldBaseCanvas(): HTMLCanvasElement {
  if (cachedBaseCanvas) {
    return cachedBaseCanvas;
  }

  const canvas = document.createElement('canvas');
  canvas.width = MAP_CANVAS_SIZE;
  canvas.height = MAP_CANVAS_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // Surrounding Atlantic / Bay ocean backdrop
  ctx.fillStyle = '#0c4a6e';
  ctx.fillRect(0, 0, MAP_CANVAS_SIZE, MAP_CANVAS_SIZE);

  // Round island landmass perimeter
  ctx.beginPath();
  const coastSteps = 220;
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
  ctx.lineWidth = Math.max(1.5, worldDistToMapPx(65));
  ctx.strokeStyle = 'rgba(134, 173, 114, 0.72)';
  ctx.stroke();

  cachedBaseCanvas = canvas;
  return canvas;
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
  // 1. Carve Biscayne Bay + East River / Hudson water channel across city footprint
  const bayMinX = Math.min(-1400, aw.bounds.minX - 180);
  const bayMaxX = Math.max(4600, aw.bounds.maxX + 260);
  const bayMinZ = Math.min(-2400, aw.bounds.minZ - 180);
  const bayMaxZ = Math.max(2400, aw.bounds.maxZ + 180);
  const bx1 = worldToMapPx(bayMinX);
  const by1 = worldToMapPx(bayMinZ);
  const bx2 = worldToMapPx(bayMaxX);
  const by2 = worldToMapPx(bayMaxZ);
  ctx.fillStyle = '#0e4f73';
  ctx.fillRect(bx1, by1, bx2 - bx1, by2 - by1);

  // 2. City land blocks (Midtown NYC + Miami Beach islands)
  if (aw.land.length > 0) {
    ctx.fillStyle = '#252c37';
    ctx.beginPath();
    for (let i = 0; i < aw.land.length; i++) {
      drawPolygonRing(ctx, aw.land[i]);
    }
    ctx.fill();
  }

  // 3. Ocean Drive barrier strip + Atlantic sandy beach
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

  // 4. Garage pad highlight
  const gb = SAVED_GARAGE_CONFIG.clearBounds;
  ctx.fillStyle = '#334155';
  ctx.fillRect(
    worldToMapPx(gb.minX),
    worldToMapPx(gb.minZ),
    worldDistToMapPx(gb.maxX - gb.minX),
    worldDistToMapPx(gb.maxZ - gb.minZ),
  );

  // 5. Urban parks & Bryant Park green blocks
  if (aw.parks.length > 0) {
    ctx.fillStyle = '#1f5136';
    ctx.beginPath();
    for (let i = 0; i < aw.parks.length; i++) {
      drawPolygonRing(ctx, aw.parks[i]);
    }
    ctx.fill();
  }

  // 6. All building footprints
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
    ctx.lineWidth = Math.max(majorOnly ? 1.15 : 0.6, worldDistToMapPx(widthM));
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
  const baseCanvas = buildStaticWorldBaseCanvas();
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
    ctx.drawImage(baseCanvas, 0, 0);
    if (nextSnapshot) {
      drawAllWorldLayers(ctx, nextSnapshot);
    }
  }

  return cachedJoinedCanvas;
}

export function drawMapIconBadge(
  ctx: CanvasRenderingContext2D,
  _category: MapPinCategory,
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
