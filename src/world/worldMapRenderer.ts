import {
  ALL_CURVED_ROADS,
  BLUE_ISLAND,
  CUSTOM_DISTRICTS,
  DEEP_FOREST_STATE,
  DESERT_STATE,
  GLACIER_STATE,
  HARBOR_STATE,
  HIGHWAY_WIDTH,
  OIL_REFINERY_STATE,
  RIVER_CURVE_SAMPLES,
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
    x: -2620,
    z: 0,
    zoneId: 'vespucci',
    targetZoom: 1.85,
  },
  {
    id: 'vinewood',
    label: 'VINEWOOD HILLS',
    category: 'island',
    color: '#f59e0b',
    x: -620,
    z: -2200,
    zoneId: 'vinewood',
    targetZoom: 1.7,
  },
  {
    id: 'oil_refinery',
    label: 'SAN ANDREAS OIL REFINERY',
    category: 'fuel',
    color: '#f97316',
    x: OIL_REFINERY_STATE.centerX,
    z: OIL_REFINERY_STATE.centerZ,
    zoneId: 'oil_refinery',
    targetZoom: 1.55,
  },
  {
    id: 'deep_forest',
    label: 'REDWOOD DEEP FOREST',
    category: 'village',
    color: '#16a34a',
    x: DEEP_FOREST_STATE.centerX,
    z: DEEP_FOREST_STATE.centerZ,
    zoneId: 'deep_forest',
    targetZoom: 1.45,
  },
  {
    id: 'river_valley',
    label: 'SAN ANDREAS RIVER BRIDGE',
    category: 'island',
    color: '#0ea5e9',
    x: 2840,
    z: 0,
    zoneId: 'river_valley',
    targetZoom: 1.8,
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
    targetZoom: 1.6,
  },
  {
    id: 'north_metro',
    label: 'NORTH FIERRO METRO',
    category: 'city',
    color: '#3b82f6',
    x: -2550,
    z: -6950,
    zoneId: 'north_metro',
    targetZoom: 1.4,
  },
  {
    id: 'east_metro',
    label: 'EAST LIBERTY METRO',
    category: 'city',
    color: '#8b5cf6',
    x: 7250,
    z: -1750,
    zoneId: 'east_metro',
    targetZoom: 1.4,
  },
  {
    id: 'south_metro',
    label: 'SOUTH VENTURA METRO',
    category: 'city',
    color: '#10b981',
    x: 1950,
    z: 6950,
    zoneId: 'south_metro',
    targetZoom: 1.4,
  },
  {
    id: 'west_metro',
    label: 'SOUTH CANYON METRO',
    category: 'city',
    color: '#f59e0b',
    x: -2150,
    z: 6950,
    zoneId: 'west_metro',
    targetZoom: 1.4,
  },
  ...CUSTOM_DISTRICTS.map((d) => ({
    id: d.id,
    label: d.label.toUpperCase(),
    category: (d.id === 'cpm_garage' ? 'garage' : 'district') as MapPinCategory,
    color: d.pinColor,
    x: d.centerX,
    z: d.centerZ,
    zoneId: d.id,
    targetZoom: d.id === 'cpm_garage' ? 2.4 : 2.1,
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
  ctx.fillStyle = 'rgba(12, 74, 110, 0.52)';
  ctx.fillRect(0, 0, MAP_CANVAS_SIZE, MAP_CANVAS_SIZE);

  // San Andreas 26.4km Continent Landmass silhouette + sandy shoreline
  ctx.beginPath();
  const coastSteps = 260;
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
  ctx.fillStyle = 'rgba(38, 42, 46, 0.88)';
  ctx.fill();
  ctx.lineWidth = worldDistToMapPx(80);
  ctx.strokeStyle = 'rgba(214, 184, 128, 0.6)';
  ctx.stroke();

  // Clip biomes strictly inside continent silhouette
  ctx.save();
  ctx.clip();

  // Bone County West Dry Sand Desert State
  ctx.fillStyle = 'rgba(196, 158, 92, 0.65)';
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

  // Redwood Deep Walkable Forest State
  ctx.beginPath();
  ctx.arc(
    worldToMapPx(DEEP_FOREST_STATE.centerX),
    worldToMapPx(DEEP_FOREST_STATE.centerZ),
    worldDistToMapPx(DEEP_FOREST_STATE.radius),
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = 'rgba(22, 101, 52, 0.72)';
  ctx.fill();

  // San Andreas Oil Refinery Industrial Complex Pad
  ctx.fillStyle = 'rgba(71, 85, 105, 0.78)';
  fillWorldRect(
    ctx,
    OIL_REFINERY_STATE.centerX,
    OIL_REFINERY_STATE.centerZ,
    OIL_REFINERY_STATE.maxX - OIL_REFINERY_STATE.minX,
    OIL_REFINERY_STATE.maxZ - OIL_REFINERY_STATE.minZ,
  );
  ctx.restore();

  // Glacial Bay Channel
  ctx.beginPath();
  ctx.arc(
    worldToMapPx(GLACIER_STATE.channelCenterX),
    worldToMapPx(GLACIER_STATE.channelCenterZ),
    worldDistToMapPx(640),
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = 'rgba(14, 116, 144, 0.58)';
  ctx.fill();

  // East Harbor Bay & Harbor Island
  const hbOceanX = worldToMapPx(HARBOR_STATE.oceanCenterX);
  const hbOceanY = worldToMapPx(HARBOR_STATE.oceanCenterZ);
  ctx.beginPath();
  ctx.arc(hbOceanX, hbOceanY, worldDistToMapPx(HARBOR_STATE.oceanRadius), 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(14, 116, 144, 0.5)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(
    worldToMapPx(HARBOR_STATE.islandCenterX),
    worldToMapPx(HARBOR_STATE.islandCenterZ),
    worldDistToMapPx(HARBOR_STATE.islandRadius),
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = 'rgba(42, 54, 48, 0.85)';
  ctx.fill();
  ctx.lineWidth = 2;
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
  ctx.fillStyle = 'rgba(14, 116, 144, 0.48)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.52)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(islandX, islandY, islandR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(42, 54, 48, 0.84)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(220, 195, 142, 0.72)';
  ctx.stroke();

  // Flowing San Andreas Winding River
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  RIVER_CURVE_SAMPLES.forEach((pt, idx) => {
    const px = worldToMapPx(pt.x);
    const py = worldToMapPx(pt.z);
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.lineWidth = worldDistToMapPx(192);
  ctx.strokeStyle = 'rgba(14, 165, 233, 0.78)';
  ctx.stroke();

  // Real GLB District & Mountain/Forest Footprints (Primary + Satellite)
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
      ctx.fillStyle = 'rgba(20, 28, 38, 0.78)';
      fillWorldRect(ctx, cx, cz, w, h);
    }
  });

  // 20 km Cross-Continent Expressways & 4 Regional Ring Highways
  ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
  fillWorldRect(ctx, 0, 0, 20000, HIGHWAY_WIDTH);
  fillWorldRect(ctx, 0, 0, HIGHWAY_WIDTH, 20000);
  [-5200, 5200].forEach((coord) => {
    fillWorldRect(ctx, 0, coord, 15600, HIGHWAY_WIDTH);
    fillWorldRect(ctx, coord, 0, HIGHWAY_WIDTH, 15600);
  });

  // Curved San Andreas Boulevards & Freeway Loops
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

  // Blue Island, East Harbor, Glacier & San Andreas River Bridges
  ctx.fillStyle = 'rgba(248, 250, 252, 0.96)';
  fillWorldRect(ctx, 2450, BLUE_ISLAND.bridgeZ, 1480, STREET_WIDTH);
  fillWorldRect(
    ctx,
    (BLUE_ISLAND.bridgeStartX + BLUE_ISLAND.bridgeEndX) * 0.5,
    BLUE_ISLAND.bridgeZ,
    BLUE_ISLAND.bridgeEndX - BLUE_ISLAND.bridgeStartX,
    34,
  );
  ctx.beginPath();
  ctx.arc(islandX, islandY, worldDistToMapPx(220), 0, Math.PI * 2);
  ctx.lineWidth = worldDistToMapPx(32);
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.95)';
  ctx.stroke();

  fillWorldRect(ctx, 5690, HARBOR_STATE.bridgeZ, 1020, STREET_WIDTH);
  fillWorldRect(
    ctx,
    (HARBOR_STATE.bridgeStartX + HARBOR_STATE.bridgeEndX) * 0.5,
    HARBOR_STATE.bridgeZ,
    HARBOR_STATE.bridgeEndX - HARBOR_STATE.bridgeStartX,
    36,
  );
  fillWorldRect(ctx, HARBOR_STATE.islandCenterX - 180, HARBOR_STATE.bridgeZ, 1760, STREET_WIDTH);

  fillWorldRect(
    ctx,
    (GLACIER_STATE.bridgeStartX + GLACIER_STATE.bridgeEndX) * 0.5,
    GLACIER_STATE.bridgeZ,
    GLACIER_STATE.bridgeEndX - GLACIER_STATE.bridgeStartX,
    40,
  );
  fillWorldRect(ctx, GLACIER_STATE.centerX, -6300, STREET_WIDTH, 3000);

  // Two Grand River Highway Bridges
  fillWorldRect(ctx, 2840, 0, 460, 56);
  fillWorldRect(ctx, 4780, 5200, 460, 56);

  // Bone County Desert N-S Boulevard
  fillWorldRect(ctx, -6800, 600, STREET_WIDTH, 6000);

  // Oil Refinery Heavy Industrial Streets
  fillWorldRect(ctx, OIL_REFINERY_STATE.centerX, OIL_REFINERY_STATE.centerZ, 2550, STREET_WIDTH);
  fillWorldRect(ctx, OIL_REFINERY_STATE.centerX, OIL_REFINERY_STATE.centerZ, STREET_WIDTH, 2300);

  // Deep Forest Walkable Earthen Trails
  ctx.fillStyle = 'rgba(180, 130, 86, 0.85)';
  fillWorldRect(ctx, DEEP_FOREST_STATE.centerX, DEEP_FOREST_STATE.centerZ, 28, 3300);
  fillWorldRect(ctx, DEEP_FOREST_STATE.centerX, DEEP_FOREST_STATE.centerZ, 3000, 28);

  // Satellite City Boulevard Grids
  ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
  fillWorldRect(ctx, -2550, -6800, STREET_WIDTH, 3200);
  fillWorldRect(ctx, -2550, -6950, 3900, STREET_WIDTH);
  fillWorldRect(ctx, 7250, -1750, 3800, STREET_WIDTH);
  fillWorldRect(ctx, 7250, -1750, STREET_WIDTH, 3500);
  fillWorldRect(ctx, 1950, 6850, STREET_WIDTH, 3300);
  fillWorldRect(ctx, -100, 6950, 7400, STREET_WIDTH);
  fillWorldRect(ctx, -2150, 6850, STREET_WIDTH, 3300);

  // Scaled Central Primary District Tar Spurs (K = 1.48)
  const K = 1.48;
  const fillSpur = (cx: number, cz: number, w: number, h: number) =>
    fillWorldRect(ctx, cx * K, cz * K, w === STREET_WIDTH ? STREET_WIDTH : w * K, h === STREET_WIDTH ? STREET_WIDTH : h * K);

  // NW Corridor
  fillSpur(-145, -170, STREET_WIDTH, 340);
  fillSpur(-277.5, -320, 265, STREET_WIDTH);
  fillSpur(-400, -650, STREET_WIDTH, 660);
  fillSpur(-312.5, -960, 195, STREET_WIDTH);
  fillSpur(-637.5, -1000, 845, STREET_WIDTH);
  fillSpur(-520, -1040, STREET_WIDTH, 80);
  fillSpur(-965, -1280, STREET_WIDTH, 560);
  fillSpur(-1410, -1090, STREET_WIDTH, 300);
  fillSpur(-1290, -30, STREET_WIDTH, 60);
  fillSpur(-975, -30, STREET_WIDTH, 60);
  fillSpur(-780, 4, STREET_WIDTH, 128);
  fillSpur(-600, -30, STREET_WIDTH, 60);
  fillSpur(-415, -27.5, STREET_WIDTH, 55);

  // SW Corridor
  fillSpur(-1450, 35, STREET_WIDTH, 70);
  fillSpur(-700, 250, STREET_WIDTH, 500);
  fillSpur(-740, 490, 760, STREET_WIDTH);
  fillSpur(-365, 732.5, STREET_WIDTH, 485);
  fillSpur(122.5, 960, 995, STREET_WIDTH);
  fillSpur(-1090, 1180, STREET_WIDTH, 560);
  fillSpur(-532.5, 1460, 1115, STREET_WIDTH);

  // NE Corridor
  fillSpur(245, -30, STREET_WIDTH, 60);
  fillSpur(520, -32.5, STREET_WIDTH, 65);
  fillSpur(695, -30, STREET_WIDTH, 60);
  fillSpur(1180, -27.5, STREET_WIDTH, 55);
  fillSpur(255, -660, STREET_WIDTH, 640);
  fillSpur(255, -960, 90, STREET_WIDTH);
  fillSpur(520, -380, 200, STREET_WIDTH);
  fillSpur(615, -192.5, STREET_WIDTH, 385);
  fillSpur(50, -1555, STREET_WIDTH, 410);
  fillSpur(445, -1560, STREET_WIDTH, 400);
  fillSpur(1050, -1260, STREET_WIDTH, 1040);
  fillSpur(1090, -1780, 180, STREET_WIDTH);
  fillSpur(1130, -740, 460, STREET_WIDTH);

  // SE Corridor
  fillSpur(205, 42.5, STREET_WIDTH, 85);
  fillSpur(500, 67.5, STREET_WIDTH, 135);
  fillSpur(785, 42.5, STREET_WIDTH, 85);
  fillSpur(1120, 37.5, STREET_WIDTH, 75);
  fillSpur(1540, 37.5, STREET_WIDTH, 75);
  fillSpur(1270, 380, STREET_WIDTH, 760);
  fillSpur(565, 970, STREET_WIDTH, 380);
  fillSpur(1610, 760, 680, STREET_WIDTH);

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
