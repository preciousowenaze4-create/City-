import type { OpenWorldMapData } from './openWorldState';
import {
  CUSTOM_DISTRICTS,
  sanAndreasCoastRadius,
  STREET_WIDTH,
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
  targetZoom?: number;
}

export const MAP_CANVAS_SIZE = 2048;

export function worldToMapPx(worldCoord: number): number {
  return ((worldCoord + WORLD_HALF_EXTENT) / (WORLD_HALF_EXTENT * 2)) * MAP_CANVAS_SIZE;
}

export function worldDistToMapPx(meters: number): number {
  return (meters / (WORLD_HALF_EXTENT * 2)) * MAP_CANVAS_SIZE;
}

export const WORLD_MAP_LOCATIONS: readonly WorldMapLocation[] = [
  {
    id: 'open_world_downtown',
    label: 'DAVIS CITY (OPEN WORLD)',
    category: 'city',
    color: '#0ea5e9',
    x: 374,
    z: 524,
    targetZoom: 2.0,
  },
  ...CUSTOM_DISTRICTS.map((d) => ({
    id: d.id,
    label: d.label.toUpperCase(),
    category: (d.id === 'cpm_garage' ? 'garage' : 'district') as MapPinCategory,
    color: d.pinColor,
    x: d.centerX,
    z: d.centerZ,
    zoneId: d.id,
    targetZoom: d.id === 'cpm_garage' ? 2.6 : 2.1,
  })),
];

function fillWorldRect(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cz: number,
  wMeters: number,
  dMeters: number,
  rotRad = 0,
): void {
  const px = worldToMapPx(cx);
  const py = worldToMapPx(cz);
  const pw = worldDistToMapPx(wMeters);
  const pd = worldDistToMapPx(dMeters);
  if (rotRad === 0) {
    ctx.fillRect(px - pw * 0.5, py - pd * 0.5, pw, pd);
  } else {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rotRad);
    ctx.fillRect(-pw * 0.5, -pd * 0.5, pw, pd);
    ctx.restore();
  }
}

export function bakeWorldMapCanvas(openWorldData?: OpenWorldMapData | null): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = MAP_CANVAS_SIZE;
  canvas.height = MAP_CANVAS_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // Surrounding ocean backdrop
  ctx.fillStyle = '#0c4a6e';
  ctx.fillRect(0, 0, MAP_CANVAS_SIZE, MAP_CANVAS_SIZE);

  // Urban continent landmass + sandy beach border enclosing Open-World + Supabase GLB districts
  ctx.beginPath();
  const coastSteps = 220;
  for (let i = 0; i <= coastSteps; i++) {
    const a = (i / coastSteps) * Math.PI * 2;
    const ux = Math.cos(a);
    const uz = Math.sin(a);
    const r = sanAndreasCoastRadius(ux * 1000, uz * 1000) - 70;
    const px = worldToMapPx(ux * r);
    const py = worldToMapPx(uz * r);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#2b313b';
  ctx.fill();
  ctx.lineWidth = worldDistToMapPx(80);
  ctx.strokeStyle = 'rgba(214, 184, 128, 0.55)';
  ctx.stroke();

  // Clean connector corridors linking user Supabase GLB districts directly into the Open-World city
  ctx.fillStyle = '#8b8f96';
  fillWorldRect(ctx, -3250, -180, 5300, STREET_WIDTH + 6);
  fillWorldRect(ctx, 2250, 380, 1850, STREET_WIDTH + 6);
  fillWorldRect(ctx, 180, -1950, STREET_WIDTH + 6, 3050);
  fillWorldRect(ctx, -320, 2180, STREET_WIDTH + 6, 1450);
  fillWorldRect(ctx, -4250, 780, STREET_WIDTH + 6, 3100);
  fillWorldRect(ctx, 2320, 1900, STREET_WIDTH + 6, 1100);

  ctx.fillStyle = '#cbd5e1';
  fillWorldRect(ctx, -3250, -180, 5300, STREET_WIDTH);
  fillWorldRect(ctx, 2250, 380, 1850, STREET_WIDTH);
  fillWorldRect(ctx, 180, -1950, STREET_WIDTH, 3050);
  fillWorldRect(ctx, -320, 2180, STREET_WIDTH, 1450);
  fillWorldRect(ctx, -4250, 780, STREET_WIDTH, 3100);
  fillWorldRect(ctx, 2320, 1900, STREET_WIDTH, 1100);

  // Render authentic OpenWorld existing city map (6288.json) in classic OpenWorld cartography
  if (openWorldData) {
    const { tileSpan, areas, roads, buildings, gridMinT, gridMaxT } = openWorldData;

    const tilePx = Math.max(512, Math.round(worldDistToMapPx(tileSpan) * 2));
    const tileCanvas = document.createElement('canvas');
    tileCanvas.width = tilePx;
    tileCanvas.height = tilePx;
    const tCtx = tileCanvas.getContext('2d');
    if (tCtx) {
      const r = openWorldData.tileRect;
      const toTX = (wx: number) => ((wx - r.minX) / tileSpan) * tilePx;
      const toTZ = (wz: number) => ((wz - r.minZ) / tileSpan) * tilePx;
      const toTPx = (m: number) => (m / tileSpan) * tilePx;

      // Ground tile backdrop matching OpenWorld minimap.js
      tCtx.fillStyle = '#d4d6d1';
      tCtx.fillRect(0, 0, tilePx, tilePx);

      // Areas (parks, grass, water, parking, plazas)
      for (const a of areas) {
        tCtx.beginPath();
        a.o.forEach(([x, z], idx) => {
          const px = toTX(x);
          const pz = toTZ(z);
          if (idx === 0) tCtx.moveTo(px, pz);
          else tCtx.lineTo(px, pz);
        });
        tCtx.closePath();
        tCtx.fillStyle =
          a.k === 'water'
            ? '#86c8e8'
            : a.k === 'parking'
              ? '#c9cbcf'
              : a.k === 'plaza'
                ? '#dad8d0'
                : '#9bd17d';
        tCtx.fill();
      }

      // Roads (casing + crisp white road fill matching OpenWorld minimap.js)
      tCtx.lineCap = 'round';
      tCtx.lineJoin = 'round';
      for (const rd of roads) {
        if (rd.kind === 'path' || rd.p.length < 2) continue;
        tCtx.beginPath();
        rd.p.forEach(([x, z], idx) => {
          const px = toTX(x);
          const pz = toTZ(z);
          if (idx === 0) tCtx.moveTo(px, pz);
          else tCtx.lineTo(px, pz);
        });
        tCtx.lineWidth = Math.max(1.8, toTPx(rd.hw * 2 + 2.2));
        tCtx.strokeStyle = '#8b8f96';
        tCtx.stroke();
      }

      for (const rd of roads) {
        if (rd.kind === 'path' || rd.p.length < 2) continue;
        tCtx.beginPath();
        rd.p.forEach(([x, z], idx) => {
          const px = toTX(x);
          const pz = toTZ(z);
          if (idx === 0) tCtx.moveTo(px, pz);
          else tCtx.lineTo(px, pz);
        });
        tCtx.lineWidth = Math.max(1.1, toTPx(rd.hw * 2));
        tCtx.strokeStyle =
          rd.t === 'primary' || rd.t === 'trunk' || rd.t === 'motorway'
            ? '#ffffff'
            : rd.kind === 'service'
              ? '#eceef1'
              : '#f8fafc';
        tCtx.stroke();
      }

      // Authentic OpenWorld Building Footprints (#e4dccd fill + #b6ab9a outline)
      tCtx.fillStyle = '#e4dccd';
      tCtx.strokeStyle = '#b6ab9a';
      tCtx.lineWidth = 0.8;
      for (const b of buildings) {
        tCtx.beginPath();
        b.outer.forEach(([x, z], idx) => {
          const px = toTX(x);
          const pz = toTZ(z);
          if (idx === 0) tCtx.moveTo(px, pz);
          else tCtx.lineTo(px, pz);
        });
        tCtx.closePath();
        tCtx.fill();
        tCtx.stroke();
      }

      const drawTileW = worldDistToMapPx(tileSpan);
      for (let tx = gridMinT; tx <= gridMaxT; tx++) {
        for (let tz = gridMinT; tz <= gridMaxT; tz++) {
          const destX = worldToMapPx(r.minX + tx * tileSpan);
          const destZ = worldToMapPx(r.minZ + tz * tileSpan);
          ctx.drawImage(tileCanvas, destX, destZ, drawTileW, drawTileW);
        }
      }
    }
  }

  // Real Supabase User GLB District Footprints (CPM Garage + All Houses + Cities) joined onto the same map
  const TERRAIN_KEYS = new Set(['terrain', 'forest_mountains']);
  const ROAD_KEYS = new Set([
    'american_road',
    'american_intersection',
    'road_hub',
    'road_1',
    'tunnel_road',
    'forest_night_road',
  ]);

  CUSTOM_DISTRICTS.forEach((d) => {
    const cx = (d.clearMinX + d.clearMaxX) * 0.5;
    const cz = (d.clearMinZ + d.clearMaxZ) * 0.5;
    const w = d.clearMaxX - d.clearMinX - 4;
    const h = d.clearMaxZ - d.clearMinZ - 4;
    if (TERRAIN_KEYS.has(d.dedupeKey)) {
      ctx.fillStyle = 'rgba(132, 184, 106, 0.72)';
      fillWorldRect(ctx, cx, cz, w, h);
    } else if (ROAD_KEYS.has(d.dedupeKey)) {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
      fillWorldRect(ctx, cx, cz, w, h);
    } else {
      ctx.fillStyle = d.id === 'cpm_garage' ? 'rgba(239, 68, 68, 0.62)' : 'rgba(228, 220, 205, 0.85)';
      fillWorldRect(ctx, cx, cz, w, h);
    }
  });

  return canvas;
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
  ctx.lineWidth = Math.max(1.4, radius * 0.14);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  const r = radius * 0.56;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (category) {
    case 'fuel': {
      ctx.fillRect(-r * 0.55, -r * 0.72, r * 0.82, r * 1.44);
      ctx.fillStyle = color;
      ctx.fillRect(-r * 0.36, -r * 0.52, r * 0.44, r * 0.38);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.3, radius * 0.13);
      ctx.beginPath();
      ctx.moveTo(r * 0.27, -r * 0.32);
      ctx.lineTo(r * 0.65, -r * 0.15);
      ctx.lineTo(r * 0.65, r * 0.55);
      ctx.stroke();
      break;
    }
    case 'garage': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.85, -r * 0.1);
      ctx.lineTo(0, -r * 0.82);
      ctx.lineTo(r * 0.85, -r * 0.1);
      ctx.lineTo(r * 0.65, -r * 0.1);
      ctx.lineTo(r * 0.65, r * 0.75);
      ctx.lineTo(-r * 0.65, r * 0.75);
      ctx.lineTo(-r * 0.65, -r * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = color;
      ctx.fillRect(-r * 0.35, r * 0.08, r * 0.7, r * 0.67);
      break;
    }
    case 'district': {
      ctx.fillRect(-r * 0.72, -r * 0.2, r * 1.44, r * 0.92);
      ctx.beginPath();
      ctx.moveTo(-r * 0.85, -r * 0.2);
      ctx.lineTo(-r * 0.55, -r * 0.68);
      ctx.lineTo(r * 0.55, -r * 0.68);
      ctx.lineTo(r * 0.85, -r * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = color;
      ctx.fillRect(-r * 0.25, r * 0.14, r * 0.5, r * 0.58);
      break;
    }
    case 'city':
    default: {
      ctx.fillRect(-r * 0.75, -r * 0.25, r * 0.44, r * 1.0);
      ctx.fillRect(-r * 0.22, -r * 0.78, r * 0.46, r * 1.53);
      ctx.fillRect(r * 0.32, -r * 0.05, r * 0.44, r * 0.8);
      break;
    }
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
