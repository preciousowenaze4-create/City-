import type { StreamedOpenGeoWorldSector } from './openGeoWorldTiles';
import type { OpenWorldMapData } from './openWorldState';
import {
  eastBayCoastX,
  sanAndreasCoastRadius,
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

export const WORLD_MAP_LOCATIONS: readonly WorldMapLocation[] = [];

export function ensureSfMapBaseLoaded(_onLoaded?: () => void): void {
  // Clean round map shape only — no external map image overlays
}

let cachedBaseCanvas: HTMLCanvasElement | null = null;
let cachedJoinedCanvas: HTMLCanvasElement | null = null;

function buildStaticWorldBaseCanvas(): HTMLCanvasElement {
  if (cachedBaseCanvas) {
    return cachedBaseCanvas;
  }

  const canvas = document.createElement('canvas');
  canvas.width = MAP_CANVAS_SIZE;
  canvas.height = MAP_CANVAS_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // Surrounding ocean backdrop
  ctx.fillStyle = '#0c4a6e';
  ctx.fillRect(0, 0, MAP_CANVAS_SIZE, MAP_CANVAS_SIZE);

  // Clean round landmass shape only (no houses, roads, buildings, islands, or map labels)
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
  ctx.fillStyle = '#4d6442';
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, worldDistToMapPx(65));
  ctx.strokeStyle = 'rgba(134, 173, 114, 0.72)';
  ctx.stroke();

  cachedBaseCanvas = canvas;
  return canvas;
}

export function bakeWorldMapCanvas(_openWorldData?: OpenWorldMapData | null): HTMLCanvasElement {
  const baseCanvas = buildStaticWorldBaseCanvas();

  if (!cachedJoinedCanvas) {
    cachedJoinedCanvas = document.createElement('canvas');
    cachedJoinedCanvas.width = MAP_CANVAS_SIZE;
    cachedJoinedCanvas.height = MAP_CANVAS_SIZE;
    const ctx = cachedJoinedCanvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(baseCanvas, 0, 0);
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
