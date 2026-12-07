import {
  ALL_CURVED_ROADS,
  BLUE_ISLAND,
  CUSTOM_DISTRICTS,
  HIGHWAY_WIDTH,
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
    id: 'vespucci',
    label: 'VESPUCCI COAST',
    category: 'city',
    color: '#0ea5e9',
    x: -1410,
    z: 80,
    zoneId: 'vespucci',
    targetZoom: 1.75,
  },
  {
    id: 'vinewood',
    label: 'VINEWOOD HILLS',
    category: 'island',
    color: '#f59e0b',
    x: -340,
    z: -1160,
    zoneId: 'vinewood',
    targetZoom: 1.55,
  },
  {
    id: 'island',
    label: 'BLUE ISLAND',
    category: 'island',
    color: '#06b6d4',
    x: BLUE_ISLAND.islandCenterX,
    z: BLUE_ISLAND.islandCenterZ,
    zoneId: 'island',
    targetZoom: 1.5,
  },
  ...CUSTOM_DISTRICTS.map((d) => ({
    id: d.id,
    label: d.label.toUpperCase(),
    category: 'district' as const,
    color: d.pinColor,
    x: d.centerX,
    z: d.centerZ,
    zoneId: d.id,
    targetZoom: 1.95,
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

export function bakeWorldMapCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = MAP_CANVAS_SIZE;
  canvas.height = MAP_CANVAS_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // Surrounding Pacific Ocean backdrop
  ctx.fillStyle = 'rgba(12, 74, 110, 0.42)';
  ctx.fillRect(0, 0, MAP_CANVAS_SIZE, MAP_CANVAS_SIZE);

  // San Andreas Main Island Landmass silhouette + sandy shoreline
  ctx.beginPath();
  const coastSteps = 180;
  for (let i = 0; i <= coastSteps; i++) {
    const a = (i / coastSteps) * Math.PI * 2;
    const ux = Math.cos(a);
    const uz = Math.sin(a);
    const r = sanAndreasCoastRadius(ux * 1000, uz * 1000) - 45;
    const px = worldToMapPx(ux * r);
    const py = worldToMapPx(uz * r);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(38, 44, 40, 0.84)';
  ctx.fill();
  ctx.lineWidth = worldDistToMapPx(36);
  ctx.strokeStyle = 'rgba(214, 184, 128, 0.58)';
  ctx.stroke();

  // Blue Island Ocean Bay & Island Ground Tints
  const oceanX = worldToMapPx(BLUE_ISLAND.oceanCenterX);
  const oceanY = worldToMapPx(BLUE_ISLAND.oceanCenterZ);
  const oceanR = worldDistToMapPx(BLUE_ISLAND.oceanRadius);
  const islandX = worldToMapPx(BLUE_ISLAND.islandCenterX);
  const islandY = worldToMapPx(BLUE_ISLAND.islandCenterZ);
  const islandR = worldDistToMapPx(BLUE_ISLAND.islandRadius);

  ctx.beginPath();
  ctx.arc(oceanX, oceanY, oceanR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(14, 116, 144, 0.44)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(islandX, islandY, islandR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(42, 54, 48, 0.78)';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(220, 195, 142, 0.72)';
  ctx.stroke();

  // Real GLB District & Mountain/Forest Footprints
  const TERRAIN_KEYS = new Set(['terrain', 'forest_mountains']);
  const ROAD_KEYS = new Set(['american_road', 'american_intersection', 'road_hub', 'road_1', 'tunnel_road', 'forest_night_road']);

  CUSTOM_DISTRICTS.forEach((d) => {
    const cx = (d.clearMinX + d.clearMaxX) * 0.5;
    const cz = (d.clearMinZ + d.clearMaxZ) * 0.5;
    const w = d.clearMaxX - d.clearMinX - 8;
    const h = d.clearMaxZ - d.clearMinZ - 8;
    if (TERRAIN_KEYS.has(d.dedupeKey)) {
      ctx.fillStyle = 'rgba(34, 62, 36, 0.58)';
      fillWorldRect(ctx, cx, cz, w, h);
    } else if (ROAD_KEYS.has(d.dedupeKey)) {
      ctx.fillStyle = 'rgba(51, 65, 85, 0.48)';
      fillWorldRect(ctx, cx, cz, w, h);
    } else {
      ctx.fillStyle = 'rgba(20, 28, 38, 0.74)';
      fillWorldRect(ctx, cx, cz, w, h);
    }
  });

  // Trimmed Cross-Map Expressways
  ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
  fillWorldRect(ctx, 75, 0, 2150, HIGHWAY_WIDTH);
  fillWorldRect(ctx, 0, 10, HIGHWAY_WIDTH, 2060);

  // Curved San Andreas Boulevards & Freeway Loops
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const cr of ALL_CURVED_ROADS) {
    ctx.beginPath();
    cr.samples.forEach((pt, idx) => {
      const px = worldToMapPx(pt.x);
      const py = worldToMapPx(pt.z);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    if (cr.id === 'lapuerta') ctx.closePath();
    ctx.lineWidth = worldDistToMapPx(cr.width);
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.94)';
    ctx.stroke();
  }

  // Blue Island Bridge & Ring Road
  ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
  fillWorldRect(ctx, 735, BLUE_ISLAND.bridgeZ, 390, 18);
  fillWorldRect(ctx, 1030, BLUE_ISLAND.bridgeZ, 235, 18);

  ctx.beginPath();
  ctx.arc(islandX, islandY, worldDistToMapPx(110), 0, Math.PI * 2);
  ctx.lineWidth = worldDistToMapPx(15);
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.95)';
  ctx.stroke();

  // Connecting Tar Roads for all 46 Custom GLB Districts, Hubs & Tunnels
  ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
  fillWorldRect(ctx, -540, -330, STREET_WIDTH, 600);
  fillWorldRect(ctx, -355, -600, 390, STREET_WIDTH);
  fillWorldRect(ctx, -540, 290, STREET_WIDTH, 580);
  fillWorldRect(ctx, -370, 540, 340, STREET_WIDTH);
  fillWorldRect(ctx, -715, -90, 390, STREET_WIDTH);
  fillWorldRect(ctx, -885, -45, STREET_WIDTH, 90);
  fillWorldRect(ctx, -650, 210, STREET_WIDTH, 220);
  fillWorldRect(ctx, -650, 60, STREET_WIDTH, 120);

  fillWorldRect(ctx, 710, -70, 420, STREET_WIDTH);
  fillWorldRect(ctx, 675, -35, STREET_WIDTH, 70);
  fillWorldRect(ctx, 895, -40, STREET_WIDTH, 80);
  fillWorldRect(ctx, 540, -70, STREET_WIDTH, 140);
  fillWorldRect(ctx, 480, 108, STREET_WIDTH, 215);
  fillWorldRect(ctx, 785, 65, STREET_WIDTH, 130);
  fillWorldRect(ctx, 710, -230, STREET_WIDTH, 260);

  fillWorldRect(ctx, 200, -760, 180, STREET_WIDTH);
  fillWorldRect(ctx, -380, -700, STREET_WIDTH, 200);
  fillWorldRect(ctx, 380, -970, STREET_WIDTH, 220);
  fillWorldRect(ctx, 120, -980, STREET_WIDTH, 220);
  fillWorldRect(ctx, 0, -760, 280, STREET_WIDTH); // Central City Road Network spine

  fillWorldRect(ctx, -60, 480, 340, STREET_WIDTH); // La Puerta Tunnel Road
  fillWorldRect(ctx, 205, 480, 180, STREET_WIDTH); // Tunnel -> Proc City 3
  fillWorldRect(ctx, 55, 735, 130, STREET_WIDTH); // Grand Highway Boulevard -> N-S Highway
  fillWorldRect(ctx, -140, 715, 290, STREET_WIDTH); // Laundry Copy -> Grand Highway
  fillWorldRect(ctx, 140, 825, STREET_WIDTH, 190); // Grand Highway -> Tacos
  fillWorldRect(ctx, 355, 840, 240, STREET_WIDTH);
  fillWorldRect(ctx, 440, 670, STREET_WIDTH, 220);

  fillWorldRect(ctx, 1050, 260, 220, STREET_WIDTH);
  fillWorldRect(ctx, 1080, 130, STREET_WIDTH, 260);
  fillWorldRect(ctx, 1080, 410, STREET_WIDTH, 300);
  fillWorldRect(ctx, 1010, 640, 150, STREET_WIDTH);
  fillWorldRect(ctx, 1160, 580, 240, STREET_WIDTH);

  fillWorldRect(ctx, -940, 960, STREET_WIDTH, 320);
  fillWorldRect(ctx, -790, 1120, 560, STREET_WIDTH);
  fillWorldRect(ctx, -530, 1120, 220, STREET_WIDTH);
  fillWorldRect(ctx, -345, 1215, STREET_WIDTH, 170);
  fillWorldRect(ctx, -970, -765, STREET_WIDTH, 95);
  fillWorldRect(ctx, -1380, -1040, STREET_WIDTH, 220);
  fillWorldRect(ctx, -820, -1200, STREET_WIDTH, 160);
  fillWorldRect(ctx, 710, -465, STREET_WIDTH, 340, 0.35);
  fillWorldRect(ctx, 640, 430, STREET_WIDTH, 340, -2.4);
  fillWorldRect(ctx, 480, -1140, STREET_WIDTH, 150);
  fillWorldRect(ctx, 165, -1135, STREET_WIDTH, 90);
  fillWorldRect(ctx, -1352, 60, 195, STREET_WIDTH);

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
    case 'race': {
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
    case 'football': {
      ctx.lineWidth = Math.max(1.2, radius * 0.12);
      ctx.strokeRect(-r * 0.75, -r * 0.5, r * 1.5, r * 1.0);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.5);
      ctx.lineTo(0, r * 0.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.25, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'island': {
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
    case 'village': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.8, r * 0.05);
      ctx.lineTo(0, -r * 0.7);
      ctx.lineTo(r * 0.8, r * 0.05);
      ctx.lineTo(r * 0.55, r * 0.05);
      ctx.lineTo(r * 0.55, r * 0.75);
      ctx.lineTo(-r * 0.55, r * 0.75);
      ctx.lineTo(-r * 0.55, r * 0.05);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'gaming': {
      ctx.beginPath();
      ctx.roundRect(-r * 0.85, -r * 0.45, r * 1.7, r * 0.9, r * 0.38);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.fillRect(-r * 0.55, -r * 0.12, r * 0.35, r * 0.24);
      ctx.beginPath();
      ctx.arc(r * 0.44, 0, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'tower': {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.92);
      ctx.lineTo(r * 0.48, -r * 0.2);
      ctx.lineTo(r * 0.48, r * 0.8);
      ctx.lineTo(-r * 0.48, r * 0.8);
      ctx.lineTo(-r * 0.48, -r * 0.2);
      ctx.closePath();
      ctx.fill();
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
