import {
  ALL_CURVED_ROADS,
  BLUE_ISLAND,
  CUSTOM_DISTRICTS,
  DESERT_STATE,
  GLACIER_STATE,
  HARBOR_STATE,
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
    x: -1680,
    z: 80,
    zoneId: 'vespucci',
    targetZoom: 1.75,
  },
  {
    id: 'vinewood',
    label: 'VINEWOOD HILLS',
    category: 'island',
    color: '#f59e0b',
    x: -420,
    z: -1450,
    zoneId: 'vinewood',
    targetZoom: 1.55,
  },
  {
    id: 'glacier_state',
    label: 'FROSTPEAK ICE STATE',
    category: 'island',
    color: '#38bdf8',
    x: GLACIER_STATE.centerX,
    z: GLACIER_STATE.centerZ,
    zoneId: 'glacier_state',
    targetZoom: 1.35,
  },
  {
    id: 'desert_state',
    label: 'BONE COUNTY SAND DESERT',
    category: 'village',
    color: '#eab308',
    x: DESERT_STATE.centerX,
    z: DESERT_STATE.centerZ,
    zoneId: 'desert_state',
    targetZoom: 1.35,
  },
  {
    id: 'harbor_state',
    label: 'EAST HARBOR BAY',
    category: 'island',
    color: '#06b6d4',
    x: HARBOR_STATE.islandCenterX,
    z: HARBOR_STATE.islandCenterZ,
    zoneId: 'harbor_state',
    targetZoom: 1.5,
  },
  {
    id: 'red_bridge',
    label: 'GLACIER SUSPENSION BRIDGE',
    category: 'tower',
    color: '#ef4444',
    x: (GLACIER_STATE.bridgeStartX + GLACIER_STATE.bridgeEndX) * 0.5,
    z: GLACIER_STATE.bridgeZ,
    zoneId: 'red_bridge',
    targetZoom: 1.75,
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
  ctx.fillStyle = 'rgba(12, 74, 110, 0.48)';
  ctx.fillRect(0, 0, MAP_CANVAS_SIZE, MAP_CANVAS_SIZE);

  // San Andreas 8.8km Island Landmass silhouette + sandy shoreline
  ctx.beginPath();
  const coastSteps = 200;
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
  ctx.fillStyle = 'rgba(38, 42, 46, 0.86)';
  ctx.fill();
  ctx.lineWidth = worldDistToMapPx(42);
  ctx.strokeStyle = 'rgba(214, 184, 128, 0.58)';
  ctx.stroke();

  // Clip biomes strictly inside island silhouette
  ctx.save();
  ctx.clip();

  // Bone County West / SW Dry Sand Desert State
  ctx.fillStyle = 'rgba(196, 158, 92, 0.62)';
  fillWorldRect(
    ctx,
    (DESERT_STATE.minX + DESERT_STATE.maxX) * 0.5,
    (DESERT_STATE.minZ + DESERT_STATE.maxZ) * 0.5,
    DESERT_STATE.maxX - DESERT_STATE.minX,
    DESERT_STATE.maxZ - DESERT_STATE.minZ,
  );

  // Frostpeak NE Glacier Ice & Snow State
  ctx.beginPath();
  ctx.arc(
    worldToMapPx(GLACIER_STATE.centerX),
    worldToMapPx(GLACIER_STATE.centerZ),
    worldDistToMapPx(GLACIER_STATE.radius),
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = 'rgba(219, 238, 250, 0.82)';
  ctx.fill();
  ctx.restore();

  // Glacial Bay Channel
  ctx.beginPath();
  ctx.arc(worldToMapPx(1395), worldToMapPx(-1780), worldDistToMapPx(310), 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(14, 116, 144, 0.55)';
  ctx.fill();

  // East Harbor Bay & Harbor Island
  const hbOceanX = worldToMapPx(HARBOR_STATE.oceanCenterX);
  const hbOceanY = worldToMapPx(HARBOR_STATE.oceanCenterZ);
  ctx.beginPath();
  ctx.arc(hbOceanX, hbOceanY, worldDistToMapPx(HARBOR_STATE.oceanRadius), 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(14, 116, 144, 0.48)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(
    worldToMapPx(HARBOR_STATE.islandCenterX),
    worldToMapPx(HARBOR_STATE.islandCenterZ),
    worldDistToMapPx(HARBOR_STATE.islandRadius),
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = 'rgba(42, 54, 48, 0.82)';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(220, 195, 142, 0.72)';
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
  ctx.fillStyle = 'rgba(14, 116, 144, 0.46)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(islandX, islandY, islandR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(42, 54, 48, 0.8)';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(220, 195, 142, 0.72)';
  ctx.stroke();

  // Real GLB District & Mountain/Forest Footprints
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
    const w = d.clearMaxX - d.clearMinX - 8;
    const h = d.clearMaxZ - d.clearMinZ - 8;
    if (TERRAIN_KEYS.has(d.dedupeKey)) {
      ctx.fillStyle = 'rgba(34, 62, 36, 0.58)';
      fillWorldRect(ctx, cx, cz, w, h);
    } else if (ROAD_KEYS.has(d.dedupeKey)) {
      ctx.fillStyle = 'rgba(51, 65, 85, 0.48)';
      fillWorldRect(ctx, cx, cz, w, h);
    } else {
      ctx.fillStyle = 'rgba(20, 28, 38, 0.76)';
      fillWorldRect(ctx, cx, cz, w, h);
    }
  });

  // Wide Cross-Map Expressways (5.7km x 5.7km)
  ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
  fillWorldRect(ctx, 0, 0, 5700, HIGHWAY_WIDTH);
  fillWorldRect(ctx, 0, 0, HIGHWAY_WIDTH, 5700);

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

  // Blue Island, East Harbor & Glacier Bridges
  ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
  fillWorldRect(ctx, 1165, BLUE_ISLAND.bridgeZ, 390, 26);
  fillWorldRect(ctx, (BLUE_ISLAND.bridgeStartX + BLUE_ISLAND.bridgeEndX) * 0.5, BLUE_ISLAND.bridgeZ, 400, 26);
  ctx.beginPath();
  ctx.arc(islandX, islandY, worldDistToMapPx(110), 0, Math.PI * 2);
  ctx.lineWidth = worldDistToMapPx(16);
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.95)';
  ctx.stroke();

  fillWorldRect(ctx, (HARBOR_STATE.bridgeStartX + HARBOR_STATE.bridgeEndX) * 0.5, HARBOR_STATE.bridgeZ, 380, 28);
  fillWorldRect(ctx, HARBOR_STATE.islandCenterX - 110, HARBOR_STATE.bridgeZ, 680, 28);

  fillWorldRect(ctx, (GLACIER_STATE.bridgeStartX + GLACIER_STATE.bridgeEndX) * 0.5, GLACIER_STATE.bridgeZ, 500, 28);
  fillWorldRect(ctx, 1940, GLACIER_STATE.bridgeZ, 660, STREET_WIDTH);
  fillWorldRect(ctx, GLACIER_STATE.centerX, -2100, STREET_WIDTH, 920);

  // Bone County Desert N-S Boulevard & Connecting Road Spurs
  fillWorldRect(ctx, -2200, 25, STREET_WIDTH, 2150);

  // NW Corridor
  fillWorldRect(ctx, -145, -170, STREET_WIDTH, 340);
  fillWorldRect(ctx, -277.5, -320, 265, STREET_WIDTH);
  fillWorldRect(ctx, -400, -650, STREET_WIDTH, 660);
  fillWorldRect(ctx, -312.5, -960, 195, STREET_WIDTH);
  fillWorldRect(ctx, -637.5, -1000, 845, STREET_WIDTH);
  fillWorldRect(ctx, -520, -1040, STREET_WIDTH, 80);
  fillWorldRect(ctx, -965, -1280, STREET_WIDTH, 560);
  fillWorldRect(ctx, -1410, -1090, STREET_WIDTH, 300);
  fillWorldRect(ctx, -1290, -30, STREET_WIDTH, 60);
  fillWorldRect(ctx, -975, -30, STREET_WIDTH, 60);
  fillWorldRect(ctx, -780, 4, STREET_WIDTH, 128);
  fillWorldRect(ctx, -600, -30, STREET_WIDTH, 60);
  fillWorldRect(ctx, -415, -27.5, STREET_WIDTH, 55);

  // SW Corridor
  fillWorldRect(ctx, -1450, 35, STREET_WIDTH, 70);
  fillWorldRect(ctx, -700, 250, STREET_WIDTH, 500);
  fillWorldRect(ctx, -740, 490, 760, STREET_WIDTH);
  fillWorldRect(ctx, -365, 732.5, STREET_WIDTH, 485);
  fillWorldRect(ctx, 122.5, 960, 995, STREET_WIDTH);
  fillWorldRect(ctx, -1090, 1180, STREET_WIDTH, 560);
  fillWorldRect(ctx, -532.5, 1460, 1115, STREET_WIDTH);

  // NE Corridor
  fillWorldRect(ctx, 245, -30, STREET_WIDTH, 60);
  fillWorldRect(ctx, 520, -32.5, STREET_WIDTH, 65);
  fillWorldRect(ctx, 695, -30, STREET_WIDTH, 60);
  fillWorldRect(ctx, 1180, -27.5, STREET_WIDTH, 55);
  fillWorldRect(ctx, 255, -660, STREET_WIDTH, 640);
  fillWorldRect(ctx, 255, -960, 90, STREET_WIDTH);
  fillWorldRect(ctx, 520, -380, 200, STREET_WIDTH);
  fillWorldRect(ctx, 615, -192.5, STREET_WIDTH, 385);
  fillWorldRect(ctx, 50, -1555, STREET_WIDTH, 410);
  fillWorldRect(ctx, 445, -1560, STREET_WIDTH, 400);
  fillWorldRect(ctx, 1050, -1260, STREET_WIDTH, 1040);
  fillWorldRect(ctx, 1090, -1780, 180, STREET_WIDTH);
  fillWorldRect(ctx, 1130, -740, 460, STREET_WIDTH);

  // SE Corridor
  fillWorldRect(ctx, 205, 42.5, STREET_WIDTH, 85);
  fillWorldRect(ctx, 500, 67.5, STREET_WIDTH, 135);
  fillWorldRect(ctx, 785, 42.5, STREET_WIDTH, 85);
  fillWorldRect(ctx, 1120, 37.5, STREET_WIDTH, 75);
  fillWorldRect(ctx, 1540, 37.5, STREET_WIDTH, 75);
  fillWorldRect(ctx, 1270, 380, STREET_WIDTH, 760);
  fillWorldRect(ctx, 565, 970, STREET_WIDTH, 380);
  fillWorldRect(ctx, 1610, 760, 680, STREET_WIDTH);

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
