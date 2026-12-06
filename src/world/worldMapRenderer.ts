import type { CircuitMapFeature } from './circuitsManager';
import {
  BLUE_ISLAND,
  EXPANSION_ZONE_BOUNDS,
  GARAGE_LOCATIONS,
  NURBURGRING_BOUNDS,
  SHANGHAI_BOUNDS,
  SPA_1992_BOUNDS,
  SPA_2022_BOUNDS,
  STATION2_BOUNDS,
  STATION_BOUNDS,
  SUZUKA_BOUNDS,
  TIE_ROAD_CORRIDORS,
  WORLD_HALF_EXTENT,
  type WorldZoneId,
} from './worldLayout';

export type MapPinCategory =
  | 'circuit'
  | 'expansion'
  | 'fuel'
  | 'garage'
  | 'island';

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
    id: 'spa2022',
    label: 'SPA-FRANCORCHAMPS (2022)',
    category: 'circuit',
    color: '#e11d48',
    x: SPA_2022_BOUNDS.centerX,
    z: SPA_2022_BOUNDS.centerZ,
    zoneId: 'spa2022',
    targetZoom: 1.35,
  },
  {
    id: 'spa1992',
    label: 'SPA-FRANCORCHAMPS (1992)',
    category: 'circuit',
    color: '#f43f5e',
    x: SPA_1992_BOUNDS.centerX,
    z: SPA_1992_BOUNDS.centerZ,
    zoneId: 'spa1992',
    targetZoom: 1.35,
  },
  {
    id: 'nurburgring',
    label: 'NÜRBURGRING GP (2016)',
    category: 'circuit',
    color: '#0284c7',
    x: NURBURGRING_BOUNDS.centerX,
    z: NURBURGRING_BOUNDS.centerZ,
    zoneId: 'nurburgring',
    targetZoom: 1.45,
  },
  {
    id: 'shanghai',
    label: 'SHANGHAI CIRCUIT (2018)',
    category: 'circuit',
    color: '#d97706',
    x: SHANGHAI_BOUNDS.centerX,
    z: SHANGHAI_BOUNDS.centerZ,
    zoneId: 'shanghai',
    targetZoom: 1.4,
  },
  {
    id: 'suzuka',
    label: 'SUZUKA CIRCUIT (2001)',
    category: 'circuit',
    color: '#10b981',
    x: SUZUKA_BOUNDS.centerX,
    z: SUZUKA_BOUNDS.centerZ,
    zoneId: 'suzuka',
    targetZoom: 1.4,
  },
  {
    id: 'expansion',
    label: 'EXPANSION ZONE (OPEN SPACE)',
    category: 'expansion',
    color: '#10b981',
    x: EXPANSION_ZONE_BOUNDS.centerX,
    z: EXPANSION_ZONE_BOUNDS.centerZ,
    zoneId: 'expansion',
    targetZoom: 1.45,
  },
  {
    id: 'station1',
    label: '24/7 FILLING STATION',
    category: 'fuel',
    color: '#0284c7',
    x: STATION_BOUNDS.centerX,
    z: STATION_BOUNDS.centerZ,
    zoneId: 'station',
    targetZoom: 2.35,
  },
  {
    id: 'station2',
    label: 'EAST FILLING STATION',
    category: 'fuel',
    color: '#0284c7',
    x: STATION2_BOUNDS.centerX,
    z: STATION2_BOUNDS.centerZ,
    targetZoom: 2.35,
  },
  {
    id: 'garage1',
    label: 'WEST REPAIR GARAGE',
    category: 'garage',
    color: '#d97706',
    x: GARAGE_LOCATIONS[0].x,
    z: GARAGE_LOCATIONS[0].z,
    zoneId: 'garage',
    targetZoom: 2.45,
  },
  {
    id: 'garage2',
    label: 'EAST REPAIR GARAGE',
    category: 'garage',
    color: '#d97706',
    x: GARAGE_LOCATIONS[1].x,
    z: GARAGE_LOCATIONS[1].z,
    targetZoom: 2.45,
  },
  {
    id: 'island',
    label: 'BLUE ISLAND',
    category: 'island',
    color: '#06b6d4',
    x: BLUE_ISLAND.islandCenterX,
    z: BLUE_ISLAND.islandCenterZ,
    zoneId: 'island',
    targetZoom: 1.45,
  },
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

/**
 * Bakes the 5.6km x 5.6km open-world expressways, tie-roads, Expansion Zone,
 * filling stations, repair garages, Blue Island, and 5 real-world circuit layouts
 * onto a crisp 2048x2048 offscreen canvas.
 */
export function bakeWorldMapCanvas(
  circuitData?: CircuitMapFeature[] | null,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = MAP_CANVAS_SIZE;
  canvas.height = MAP_CANVAS_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.clearRect(0, 0, MAP_CANVAS_SIZE, MAP_CANVAS_SIZE);

  // 1. Blue Island Ocean Bay & Island Coastline
  const oceanX = worldToMapPx(BLUE_ISLAND.oceanCenterX);
  const oceanY = worldToMapPx(BLUE_ISLAND.oceanCenterZ);
  const oceanR = worldDistToMapPx(BLUE_ISLAND.oceanRadius);
  const islandX = worldToMapPx(BLUE_ISLAND.islandCenterX);
  const islandY = worldToMapPx(BLUE_ISLAND.islandCenterZ);
  const islandR = worldDistToMapPx(BLUE_ISLAND.islandRadius);

  ctx.beginPath();
  ctx.arc(oceanX, oceanY, oceanR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(14, 116, 144, 0.36)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(islandX, islandY, islandR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(42, 54, 48, 0.68)';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(220, 195, 142, 0.72)';
  ctx.stroke();

  // 2. Render Big Open Expansion Zone (900m x 900m asphalt staging pad + grid lines)
  const expW = EXPANSION_ZONE_BOUNDS.maxX - EXPANSION_ZONE_BOUNDS.minX;
  const expD = EXPANSION_ZONE_BOUNDS.maxZ - EXPANSION_ZONE_BOUNDS.minZ;
  ctx.fillStyle = 'rgba(24, 30, 42, 0.95)';
  fillWorldRect(ctx, EXPANSION_ZONE_BOUNDS.centerX, EXPANSION_ZONE_BOUNDS.centerZ, expW, expD);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = worldDistToMapPx(4);
  for (let gx = EXPANSION_ZONE_BOUNDS.minX + 90; gx < EXPANSION_ZONE_BOUNDS.maxX; gx += 90) {
    const px = worldToMapPx(gx);
    ctx.beginPath();
    ctx.moveTo(px, worldToMapPx(EXPANSION_ZONE_BOUNDS.minZ + 20));
    ctx.lineTo(px, worldToMapPx(EXPANSION_ZONE_BOUNDS.maxZ - 20));
    ctx.stroke();
  }
  for (let gz = EXPANSION_ZONE_BOUNDS.minZ + 90; gz < EXPANSION_ZONE_BOUNDS.maxZ; gz += 90) {
    const pz = worldToMapPx(gz);
    ctx.beginPath();
    ctx.moveTo(worldToMapPx(EXPANSION_ZONE_BOUNDS.minX + 20), pz);
    ctx.lineTo(worldToMapPx(EXPANSION_ZONE_BOUNDS.maxX - 20), pz);
    ctx.stroke();
  }

  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = worldDistToMapPx(8);
  ctx.strokeRect(
    worldToMapPx(EXPANSION_ZONE_BOUNDS.minX + 10),
    worldToMapPx(EXPANSION_ZONE_BOUNDS.minZ + 10),
    worldDistToMapPx(expW - 20),
    worldDistToMapPx(expD - 20),
  );

  // 3. Render Garages & 24/7 Filling Stations
  GARAGE_LOCATIONS.forEach((g) => {
    ctx.fillStyle = 'rgba(30, 36, 44, 0.88)';
    fillWorldRect(ctx, g.x, g.z, 56, 48, -g.rotY);
    ctx.fillStyle = 'rgba(12, 16, 22, 0.95)';
    fillWorldRect(ctx, g.x, g.z - 8, 28, 16, -g.rotY);
  });

  [STATION_BOUNDS, STATION2_BOUNDS].forEach((st) => {
    ctx.fillStyle = 'rgba(30, 36, 44, 0.82)';
    fillWorldRect(ctx, st.centerX, st.centerZ, st.maxX - st.minX, st.maxZ - st.minZ);
    ctx.fillStyle = 'rgba(10, 15, 22, 0.95)';
    const dir = st.centerZ > 0 ? -1 : 1;
    fillWorldRect(ctx, st.centerX, st.centerZ + dir * 13, 38, 16);
    fillWorldRect(ctx, st.centerX, st.centerZ - dir * 16, 28, 14);
  });

  // 4. Render 5 Uploaded Real-World Circuit Layouts (3D vertices: stride 14 -> X=+0,+3,+6, Z=+2,+5,+8)
  const circuitList = Array.isArray(circuitData) ? circuitData : [];
  const loadedIds = new Set<string>();

  for (const feat of circuitList) {
    loadedIds.add(feat.id);
    const stride = feat.triStride || 14;
    const x1Off = stride >= 9 ? 3 : 2;
    const z1Off = stride >= 9 ? 5 : 3;
    const x2Off = stride >= 9 ? 6 : 4;
    const z2Off = stride >= 9 ? 8 : 5;
    const z0Off = stride >= 9 ? 2 : 1;

    if (feat.wallTriangles && feat.wallTriangles.length >= stride) {
      const triCount = Math.floor(feat.wallTriangles.length / stride);
      const step = Math.max(1, Math.floor(triCount / 9000)) * stride;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.beginPath();
      for (let o = 0; o + stride <= feat.wallTriangles.length; o += step) {
        ctx.moveTo(worldToMapPx(feat.wallTriangles[o]), worldToMapPx(feat.wallTriangles[o + z0Off]));
        ctx.lineTo(worldToMapPx(feat.wallTriangles[o + x1Off]), worldToMapPx(feat.wallTriangles[o + z1Off]));
        ctx.lineTo(worldToMapPx(feat.wallTriangles[o + x2Off]), worldToMapPx(feat.wallTriangles[o + z2Off]));
      }
      ctx.fill();
    }
    if (feat.roadTriangles && feat.roadTriangles.length >= stride) {
      const triCount = Math.floor(feat.roadTriangles.length / stride);
      const step = Math.max(1, Math.floor(triCount / 14000)) * stride;
      ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
      ctx.beginPath();
      for (let o = 0; o + stride <= feat.roadTriangles.length; o += step) {
        ctx.moveTo(worldToMapPx(feat.roadTriangles[o]), worldToMapPx(feat.roadTriangles[o + z0Off]));
        ctx.lineTo(worldToMapPx(feat.roadTriangles[o + x1Off]), worldToMapPx(feat.roadTriangles[o + z1Off]));
        ctx.lineTo(worldToMapPx(feat.roadTriangles[o + x2Off]), worldToMapPx(feat.roadTriangles[o + z2Off]));
      }
      ctx.fill();
    }
  }

  // Fallback sector frames for any circuit still streaming from Hugging Face
  const trackBounds = [
    { id: 'spa2022', b: SPA_2022_BOUNDS, color: '#e11d48' },
    { id: 'spa1992', b: SPA_1992_BOUNDS, color: '#f43f5e' },
    { id: 'nurburgring', b: NURBURGRING_BOUNDS, color: '#0284c7' },
    { id: 'shanghai', b: SHANGHAI_BOUNDS, color: '#d97706' },
    { id: 'suzuka', b: SUZUKA_BOUNDS, color: '#10b981' },
  ];
  for (const item of trackBounds) {
    if (loadedIds.has(item.id)) continue;
    ctx.fillStyle = 'rgba(30, 41, 59, 0.72)';
    fillWorldRect(ctx, item.b.centerX, item.b.centerZ, item.b.maxX - item.b.minX, item.b.maxZ - item.b.minZ);
    ctx.strokeStyle = item.color;
    ctx.lineWidth = worldDistToMapPx(10);
    ctx.strokeRect(
      worldToMapPx(item.b.minX),
      worldToMapPx(item.b.minZ),
      worldDistToMapPx(item.b.maxX - item.b.minX),
      worldDistToMapPx(item.b.maxZ - item.b.minZ),
    );
  }

  // 5. Crisp White Expressways, Tie-Roads, Driveways, and Blue Island Bridge/Ring Road
  ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';

  for (const c of TIE_ROAD_CORRIDORS) {
    if (c.cx === 1825 && c.cz === BLUE_ISLAND.bridgeZ) continue;
    fillWorldRect(ctx, c.cx, c.cz, c.w, c.d);
  }

  // Filling Station Driveways
  [STATION_BOUNDS, STATION2_BOUNDS].forEach((st) => {
    fillWorldRect(
      ctx,
      st.centerX,
      st.centerZ > 0 ? st.centerZ - 14 : st.centerZ + 14,
      st.maxX - st.minX - 10,
      16,
    );
  });

  // Blue Island Approach Highway, Causeway Bridge & Ring Road
  fillWorldRect(ctx, 1715, BLUE_ISLAND.bridgeZ, 175, 18);
  fillWorldRect(ctx, 1915, BLUE_ISLAND.bridgeZ, 235, 18);

  ctx.beginPath();
  ctx.arc(islandX, islandY, worldDistToMapPx(110), 0, Math.PI * 2);
  ctx.lineWidth = worldDistToMapPx(15);
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.95)';
  ctx.stroke();

  return canvas;
}

/**
 * Draws crisp vector icon badges on Canvas2D.
 */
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
    case 'circuit': {
      ctx.lineWidth = Math.max(1.4, radius * 0.14);
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, r * 0.8);
      ctx.lineTo(-r * 0.55, -r * 0.75);
      ctx.stroke();
      ctx.fillRect(-r * 0.48, -r * 0.75, r * 1.08, r * 0.68);
      ctx.fillStyle = color;
      ctx.fillRect(-r * 0.48, -r * 0.75, r * 0.54, r * 0.34);
      ctx.fillRect(r * 0.06, -r * 0.41, r * 0.54, r * 0.34);
      break;
    }
    case 'expansion': {
      ctx.lineWidth = Math.max(2.4, radius * 0.24);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.7);
      ctx.lineTo(0, r * 0.7);
      ctx.moveTo(-r * 0.7, 0);
      ctx.lineTo(r * 0.7, 0);
      ctx.stroke();
      break;
    }
    case 'island':
    default: {
      ctx.lineWidth = Math.max(1.4, radius * 0.14);
      ctx.beginPath();
      ctx.arc(0, r * 0.45, r * 0.75, Math.PI, 0);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-r * 0.8, r * 0.65);
      ctx.quadraticCurveTo(0, r * 0.35, r * 0.8, r * 0.65);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

/**
 * Draws the dark directional arrow chevron with crisp white border.
 */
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
  ctx.moveTo(0, -size * 1.12);
  ctx.lineTo(size * 0.82, size * 0.88);
  ctx.lineTo(0, size * 0.45);
  ctx.lineTo(-size * 0.82, size * 0.88);
  ctx.closePath();

  ctx.fillStyle = '#090d14';
  ctx.fill();
  ctx.lineWidth = Math.max(1.8, size * 0.18);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  ctx.restore();
}
