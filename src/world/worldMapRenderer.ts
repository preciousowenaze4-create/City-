import type { CircuitMapFeature } from './circuitsManager';
import {
  BLUE_ISLAND,
  CITY1_X_ROADS,
  CITY1_Z_ROADS,
  CITY2_X_ROADS,
  CITY2_Z_ROADS,
  CITY3_X_ROADS,
  CITY3_Z_ROADS,
  EXPANSION_ZONE_BOUNDS,
  FOOTBALL_STADIUM_BOUNDS,
  GARAGE_LOCATIONS,
  HIGHWAY_WIDTH,
  isInClearedCity1Section,
  isInClearedCity2Section,
  isLondonSkyscraperBlock,
  LONDON_SKYSCRAPER_LOCATIONS,
  NURBURGRING_BOUNDS,
  PLAYSTATION_BOUNDS,
  RACE_ARENA_BOUNDS,
  RAINY_VILLAGE,
  SEATTLE_CIRCUIT_BOUNDS,
  SHANGHAI_BOUNDS,
  SPA_1992_BOUNDS,
  SPA_2022_BOUNDS,
  STATE4_X_ROADS,
  STATE4_Z_ROADS,
  STATION2_BOUNDS,
  STATION_BOUNDS,
  STREET_WIDTH,
  SUZUKA_BOUNDS,
  TIE_ROAD_CORRIDORS,
  WORLD_HALF_EXTENT,
  type WorldZoneId,
} from './worldLayout';

export type MapPinCategory =
  | 'city'
  | 'tower'
  | 'circuit'
  | 'expansion'
  | 'fuel'
  | 'garage'
  | 'race'
  | 'football'
  | 'gaming'
  | 'island'
  | 'village';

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
    id: 'city1',
    label: 'CITY 1',
    category: 'city',
    color: '#e11d48',
    x: -640,
    z: 0,
    zoneId: 'city1',
    targetZoom: 1.75,
  },
  {
    id: 'city2',
    label: 'CITY 2',
    category: 'city',
    color: '#0284c7',
    x: 640,
    z: -120,
    zoneId: 'city2',
    targetZoom: 1.75,
  },
  {
    id: 'city3',
    label: 'CITY 3',
    category: 'city',
    color: '#0d9488',
    x: 0,
    z: -780,
    zoneId: 'city3',
    targetZoom: 1.75,
  },
  {
    id: 'state4',
    label: 'STATE 4',
    category: 'city',
    color: '#7c3aed',
    x: 0,
    z: 780,
    zoneId: 'state4',
    targetZoom: 1.75,
  },
  {
    id: 'spa1992',
    label: 'SPA (1992)',
    category: 'circuit',
    color: '#f43f5e',
    x: SPA_1992_BOUNDS.centerX,
    z: SPA_1992_BOUNDS.centerZ,
    zoneId: 'spa1992',
    targetZoom: 1.45,
  },
  {
    id: 'suzuka',
    label: 'SUZUKA (2001)',
    category: 'circuit',
    color: '#10b981',
    x: SUZUKA_BOUNDS.centerX,
    z: SUZUKA_BOUNDS.centerZ,
    zoneId: 'suzuka',
    targetZoom: 1.45,
  },
  {
    id: 'nurburgring',
    label: 'NÜRBURGRING (2016)',
    category: 'circuit',
    color: '#0284c7',
    x: NURBURGRING_BOUNDS.centerX,
    z: NURBURGRING_BOUNDS.centerZ,
    zoneId: 'nurburgring',
    targetZoom: 1.45,
  },
  {
    id: 'shanghai',
    label: 'SHANGHAI (2018)',
    category: 'circuit',
    color: '#d97706',
    x: SHANGHAI_BOUNDS.centerX,
    z: SHANGHAI_BOUNDS.centerZ,
    zoneId: 'shanghai',
    targetZoom: 1.45,
  },
  {
    id: 'spa2022',
    label: 'SPA (2022)',
    category: 'circuit',
    color: '#e11d48',
    x: SPA_2022_BOUNDS.centerX,
    z: SPA_2022_BOUNDS.centerZ,
    zoneId: 'spa2022',
    targetZoom: 1.45,
  },
  {
    id: 'seattle',
    label: 'SEATTLE CIRCUIT',
    category: 'circuit',
    color: '#f97316',
    x: SEATTLE_CIRCUIT_BOUNDS.centerX,
    z: SEATTLE_CIRCUIT_BOUNDS.centerZ,
    zoneId: 'seattle',
    targetZoom: 1.95,
  },
  {
    id: 'expansion',
    label: 'EXPANSION ZONE',
    category: 'expansion',
    color: '#10b981',
    x: EXPANSION_ZONE_BOUNDS.centerX,
    z: EXPANSION_ZONE_BOUNDS.centerZ,
    zoneId: 'expansion',
    targetZoom: 1.35,
  },
  {
    id: 'london1',
    label: 'LONDON TOWERS',
    category: 'tower',
    color: '#475569',
    x: LONDON_SKYSCRAPER_LOCATIONS[0].x,
    z: LONDON_SKYSCRAPER_LOCATIONS[0].z,
    zoneId: 'skyscrapers',
    targetZoom: 2.3,
  },
  {
    id: 'station1',
    label: 'FILLING STATION',
    category: 'fuel',
    color: '#0284c7',
    x: STATION_BOUNDS.centerX,
    z: STATION_BOUNDS.centerZ,
    zoneId: 'station',
    targetZoom: 2.4,
  },
  {
    id: 'station2',
    label: 'EAST STATION',
    category: 'fuel',
    color: '#0284c7',
    x: STATION2_BOUNDS.centerX,
    z: STATION2_BOUNDS.centerZ,
    targetZoom: 2.4,
  },
  {
    id: 'garage1',
    label: 'CITY 1 GARAGE',
    category: 'garage',
    color: '#d97706',
    x: GARAGE_LOCATIONS[0].x,
    z: GARAGE_LOCATIONS[0].z,
    zoneId: 'garage',
    targetZoom: 2.4,
  },
  {
    id: 'garage2',
    label: 'CITY 2 GARAGE',
    category: 'garage',
    color: '#d97706',
    x: GARAGE_LOCATIONS[1].x,
    z: GARAGE_LOCATIONS[1].z,
    targetZoom: 2.4,
  },
  {
    id: 'garage3',
    label: 'CITY 3 GARAGE',
    category: 'garage',
    color: '#d97706',
    x: GARAGE_LOCATIONS[2].x,
    z: GARAGE_LOCATIONS[2].z,
    targetZoom: 2.4,
  },
  {
    id: 'garage4',
    label: 'STATE 4 GARAGE',
    category: 'garage',
    color: '#d97706',
    x: GARAGE_LOCATIONS[3].x,
    z: GARAGE_LOCATIONS[3].z,
    targetZoom: 2.4,
  },
  {
    id: 'race',
    label: 'RACE ARENA',
    category: 'race',
    color: '#f97316',
    x: RACE_ARENA_BOUNDS.centerX,
    z: RACE_ARENA_BOUNDS.centerZ,
    zoneId: 'race',
    targetZoom: 1.9,
  },
  {
    id: 'football',
    label: 'FOOTBALL FIELD',
    category: 'football',
    color: '#16a34a',
    x: FOOTBALL_STADIUM_BOUNDS.centerX,
    z: FOOTBALL_STADIUM_BOUNDS.centerZ,
    zoneId: 'football',
    targetZoom: 2.1,
  },
  {
    id: 'playstation',
    label: 'PLAYSTATION HUB',
    category: 'gaming',
    color: '#2563eb',
    x: PLAYSTATION_BOUNDS.centerX,
    z: PLAYSTATION_BOUNDS.centerZ,
    targetZoom: 2.4,
  },
  {
    id: 'island',
    label: 'BLUE ISLAND',
    category: 'island',
    color: '#06b6d4',
    x: BLUE_ISLAND.islandCenterX,
    z: BLUE_ISLAND.islandCenterZ,
    zoneId: 'island',
    targetZoom: 1.65,
  },
  {
    id: 'village',
    label: 'RAINY VILLAGE',
    category: 'village',
    color: '#6366f1',
    x: RAINY_VILLAGE.centerX,
    z: RAINY_VILLAGE.centerZ,
    zoneId: 'village',
    targetZoom: 2.0,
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
 * Bakes the entire 6.0km x 6.0km open world—4 cities, houses, towers, London Skyscrapers,
 * Seattle Circuit, 5 uploaded F1/GT circuits, Expansion Zone, Football Stadium, Race Arena,
 * PlayStation Lounge, Garages, Filling Stations, Rainy Village, and Blue Island—onto a
 * crisp 2048x2048 offscreen canvas.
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

  // 2. Rainy Village Wet Plaza
  ctx.beginPath();
  ctx.arc(
    worldToMapPx(RAINY_VILLAGE.centerX),
    worldToMapPx(RAINY_VILLAGE.centerZ),
    worldDistToMapPx(RAINY_VILLAGE.radius),
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = 'rgba(30, 41, 59, 0.52)';
  ctx.fill();

  // 3. Big Open Expansion Zone (1100m x 1100m asphalt staging pad + grid)
  const expW = EXPANSION_ZONE_BOUNDS.maxX - EXPANSION_ZONE_BOUNDS.minX;
  const expD = EXPANSION_ZONE_BOUNDS.maxZ - EXPANSION_ZONE_BOUNDS.minZ;
  ctx.fillStyle = 'rgba(24, 30, 42, 0.94)';
  fillWorldRect(ctx, EXPANSION_ZONE_BOUNDS.centerX, EXPANSION_ZONE_BOUNDS.centerZ, expW, expD);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = worldDistToMapPx(4);
  for (let gx = EXPANSION_ZONE_BOUNDS.minX + 110; gx < EXPANSION_ZONE_BOUNDS.maxX; gx += 110) {
    const px = worldToMapPx(gx);
    ctx.beginPath();
    ctx.moveTo(px, worldToMapPx(EXPANSION_ZONE_BOUNDS.minZ + 20));
    ctx.lineTo(px, worldToMapPx(EXPANSION_ZONE_BOUNDS.maxZ - 20));
    ctx.stroke();
  }
  for (let gz = EXPANSION_ZONE_BOUNDS.minZ + 110; gz < EXPANSION_ZONE_BOUNDS.maxZ; gz += 110) {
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

  // 4. City Sidewalk Pads & Building / House Footprints (matching buildCitiesAndStation.ts)
  const drawCityBlocks = (
    xRoads: readonly number[],
    zRoads: readonly number[],
    cityIndex: number,
  ) => {
    const minX = xRoads[0] - STREET_WIDTH * 0.5;
    const maxX = xRoads[xRoads.length - 1] + STREET_WIDTH * 0.5;
    const minZ = zRoads[0] - STREET_WIDTH * 0.5;
    const maxZ = zRoads[zRoads.length - 1] + STREET_WIDTH * 0.5;

    ctx.fillStyle = 'rgba(20, 25, 34, 0.45)';
    fillWorldRect(ctx, (minX + maxX) * 0.5, (minZ + maxZ) * 0.5, maxX - minX, maxZ - minZ);

    for (let xi = 0; xi < xRoads.length - 1; xi++) {
      for (let zi = 0; zi < zRoads.length - 1; zi++) {
        const bx = (xRoads[xi] + xRoads[xi + 1]) * 0.5;
        const bz = (zRoads[zi] + zRoads[zi + 1]) * 0.5;

        if (cityIndex === 1 && isInClearedCity1Section(bx, bz, 10)) continue;
        if (cityIndex === 2 && isInClearedCity2Section(bx, bz, 10)) continue;
        if (isLondonSkyscraperBlock(bx, bz, 26)) continue;
        if (Math.abs(bx - PLAYSTATION_BOUNDS.centerX) < 35 && Math.abs(bz - PLAYSTATION_BOUNDS.centerZ) < 35) {
          continue;
        }

        const seed = Math.abs(Math.sin(bx * 0.13 + bz * 0.29 + cityIndex * 11) * 43758.5) % 1;
        const coreCenter =
          cityIndex === 1
            ? Math.hypot(bx + 620, bz) < 160
            : cityIndex === 2
              ? Math.hypot(bx - 620, bz) < 160
              : Math.hypot(bx, bz - (cityIndex === 3 ? -780 : 780)) < 160;

        if (coreCenter && seed > 0.35) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
          fillWorldRect(ctx, bx, bz, 28, 28);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
          fillWorldRect(ctx, bx - 28, bz, 18, 22);
        } else {
          ctx.fillStyle = 'rgba(15, 20, 28, 0.78)';
          [
            [-22, -22],
            [22, -22],
            [-22, 22],
            [22, 22],
          ].forEach(([ox, oz]) => {
            fillWorldRect(ctx, bx + ox, bz + oz, 20, 18);
          });
        }
      }
    }
  };

  drawCityBlocks(CITY1_X_ROADS, CITY1_Z_ROADS, 1);
  drawCityBlocks(CITY2_X_ROADS, CITY2_Z_ROADS, 2);
  drawCityBlocks(CITY3_X_ROADS, CITY3_Z_ROADS, 3);
  drawCityBlocks(STATE4_X_ROADS, STATE4_Z_ROADS, 4);

  // London Skyscrapers & PlayStation Hub
  LONDON_SKYSCRAPER_LOCATIONS.forEach((loc) => {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
    fillWorldRect(ctx, loc.x, loc.z, 34, 34, -loc.rotY);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
    fillWorldRect(ctx, loc.x, loc.z, 22, 22, -loc.rotY);
  });

  ctx.fillStyle = 'rgba(37, 99, 235, 0.88)';
  fillWorldRect(ctx, PLAYSTATION_BOUNDS.centerX, PLAYSTATION_BOUNDS.centerZ, 30, 24);

  // 5. Football Stadium, Race Arena, Garages & Filling Stations
  ctx.fillStyle = 'rgba(22, 163, 74, 0.8)';
  fillWorldRect(ctx, FOOTBALL_STADIUM_BOUNDS.centerX, FOOTBALL_STADIUM_BOUNDS.centerZ, 120, 78);
  ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
  fillWorldRect(ctx, FOOTBALL_STADIUM_BOUNDS.centerX, FOOTBALL_STADIUM_BOUNDS.centerZ - 52, 128, 18);
  fillWorldRect(ctx, FOOTBALL_STADIUM_BOUNDS.centerX, FOOTBALL_STADIUM_BOUNDS.centerZ + 52, 128, 18);

  ctx.beginPath();
  ctx.ellipse(
    worldToMapPx(RACE_ARENA_BOUNDS.centerX),
    worldToMapPx(RACE_ARENA_BOUNDS.centerZ),
    worldDistToMapPx(90),
    worldDistToMapPx(102),
    0,
    0,
    Math.PI * 2,
  );
  ctx.lineWidth = worldDistToMapPx(24);
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.stroke();

  GARAGE_LOCATIONS.forEach((g) => {
    ctx.fillStyle = 'rgba(30, 36, 44, 0.88)';
    fillWorldRect(ctx, g.x, g.z, 56, 48, -g.rotY);
  });

  [STATION_BOUNDS, STATION2_BOUNDS].forEach((st) => {
    ctx.fillStyle = 'rgba(30, 36, 44, 0.82)';
    fillWorldRect(ctx, st.centerX, st.centerZ, st.maxX - st.minX, st.maxZ - st.minZ);
  });

  // 6. Streamed Real-World Circuits (Seattle + 5 Uploaded Circuits)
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

  // Fallback sector frames while a circuit is streaming
  const trackBounds = [
    { id: 'seattle', b: SEATTLE_CIRCUIT_BOUNDS, color: '#f97316' },
    { id: 'spa2022', b: SPA_2022_BOUNDS, color: '#e11d48' },
    { id: 'spa1992', b: SPA_1992_BOUNDS, color: '#f43f5e' },
    { id: 'nurburgring', b: NURBURGRING_BOUNDS, color: '#0284c7' },
    { id: 'shanghai', b: SHANGHAI_BOUNDS, color: '#d97706' },
    { id: 'suzuka', b: SUZUKA_BOUNDS, color: '#10b981' },
  ];
  for (const item of trackBounds) {
    if (loadedIds.has(item.id)) continue;
    ctx.fillStyle = 'rgba(30, 41, 59, 0.65)';
    fillWorldRect(ctx, item.b.centerX, item.b.centerZ, item.b.maxX - item.b.minX, item.b.maxZ - item.b.minZ);
    ctx.strokeStyle = item.color;
    ctx.lineWidth = worldDistToMapPx(8);
    ctx.strokeRect(
      worldToMapPx(item.b.minX),
      worldToMapPx(item.b.minZ),
      worldDistToMapPx(item.b.maxX - item.b.minX),
      worldDistToMapPx(item.b.maxZ - item.b.minZ),
    );
  }

  // 7. Crisp White City Streets, Expressways, Tie-Roads, Stadium/Arena Links & Blue Island Bridge
  ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';

  const drawCityGridRoads = (
    xRoads: readonly number[],
    zRoads: readonly number[],
    skipMode: 'city1' | 'city2' | 'none',
  ) => {
    const minX = xRoads[0] - STREET_WIDTH * 0.5;
    const maxX = xRoads[xRoads.length - 1] + STREET_WIDTH * 0.5;
    const minZ = zRoads[0] - STREET_WIDTH * 0.5;
    const maxZ = zRoads[zRoads.length - 1] + STREET_WIDTH * 0.5;
    const midX = (minX + maxX) * 0.5;
    const midZ = (minZ + maxZ) * 0.5;
    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;

    for (const rz of zRoads) {
      if (rz === 0) continue;
      if (skipMode === 'city2' && rz > 16) {
        const subLen = 540 - minX;
        fillWorldRect(ctx, minX + subLen * 0.5, rz, subLen, STREET_WIDTH);
        continue;
      }
      if (skipMode === 'city1' && rz < 45) {
        const subLen = maxX - -765;
        fillWorldRect(ctx, -765 + subLen * 0.5, rz, subLen, STREET_WIDTH);
        continue;
      }
      fillWorldRect(ctx, midX, rz, spanX, STREET_WIDTH);
    }

    for (const rx of xRoads) {
      if (rx === 0) continue;
      if (skipMode === 'city2' && rx >= 540) {
        const subLen = 20 - minZ;
        fillWorldRect(ctx, rx, minZ + subLen * 0.5, STREET_WIDTH, subLen);
        continue;
      }
      if (skipMode === 'city1' && rx < -765) {
        const subLen = maxZ - 45;
        fillWorldRect(ctx, rx, 45 + subLen * 0.5, STREET_WIDTH, subLen);
        continue;
      }
      fillWorldRect(ctx, rx, midZ, STREET_WIDTH, spanZ);
    }
  };

  drawCityGridRoads(CITY1_X_ROADS, CITY1_Z_ROADS, 'city1');
  drawCityGridRoads(CITY2_X_ROADS, CITY2_Z_ROADS, 'city2');
  drawCityGridRoads(CITY3_X_ROADS, CITY3_Z_ROADS, 'none');
  drawCityGridRoads(STATE4_X_ROADS, STATE4_Z_ROADS, 'none');

  for (const c of TIE_ROAD_CORRIDORS) {
    fillWorldRect(ctx, c.cx, c.cz, c.w, c.d);
  }

  // Overpass highlight
  fillWorldRect(ctx, 0, 0, 220, HIGHWAY_WIDTH);

  // Links to Stadium, Race Arena, and Rainy Village
  fillWorldRect(ctx, FOOTBALL_STADIUM_BOUNDS.centerX - 100, FOOTBALL_STADIUM_BOUNDS.centerZ, 110, 16);
  fillWorldRect(ctx, RACE_ARENA_BOUNDS.centerX - 105, RACE_ARENA_BOUNDS.centerZ, 110, 16);
  fillWorldRect(ctx, -1010, RAINY_VILLAGE.centerZ, 340, 14);

  // Filling Station Driveways
  [STATION_BOUNDS, STATION2_BOUNDS].forEach((st) => {
    fillWorldRect(
      ctx,
      st.centerX,
      st.centerZ > 0 ? st.centerZ - 14 : st.centerZ + 14,
      st.maxX - st.minX - 10,
      18,
    );
  });

  // Blue Island Approach, Causeway Bridge & Ring Road
  fillWorldRect(ctx, 1030, BLUE_ISLAND.bridgeZ, 320, 18);
  fillWorldRect(ctx, 1255, BLUE_ISLAND.bridgeZ, 215, 18);

  ctx.beginPath();
  ctx.arc(islandX, islandY, worldDistToMapPx(107), 0, Math.PI * 2);
  ctx.lineWidth = worldDistToMapPx(16);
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
    case 'city':
    case 'tower': {
      ctx.fillRect(-r * 0.68, -r * 0.45, r * 0.42, r * 1.15);
      ctx.fillRect(-r * 0.18, -r * 0.82, r * 0.48, r * 1.52);
      ctx.fillRect(r * 0.36, -r * 0.25, r * 0.35, r * 0.95);
      break;
    }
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
    case 'race':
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
    case 'football': {
      ctx.lineWidth = Math.max(1.3, radius * 0.14);
      ctx.beginPath();
      ctx.moveTo(-r * 0.35, -r * 0.65);
      ctx.lineTo(r * 0.35, -r * 0.65);
      ctx.lineTo(r * 0.22, r * 0.12);
      ctx.lineTo(-r * 0.22, r * 0.12);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(-r * 0.12, r * 0.12, r * 0.24, r * 0.45);
      ctx.fillRect(-r * 0.42, r * 0.55, r * 0.84, r * 0.22);
      break;
    }
    case 'gaming': {
      ctx.fillRect(-r * 0.78, -r * 0.35, r * 1.56, r * 0.7);
      ctx.fillStyle = color;
      ctx.fillRect(-r * 0.55, -r * 0.08, r * 0.34, r * 0.16);
      ctx.fillRect(-r * 0.46, -r * 0.17, r * 0.16, r * 0.34);
      ctx.fillRect(r * 0.3, -r * 0.12, r * 0.22, r * 0.22);
      break;
    }
    case 'village': {
      ctx.beginPath();
      ctx.arc(0, -r * 0.05, r * 0.62, Math.PI, 0);
      ctx.fill();
      ctx.lineWidth = Math.max(1.3, radius * 0.13);
      ctx.beginPath();
      ctx.moveTo(-r * 0.45, r * 0.35);
      ctx.lineTo(-r * 0.55, r * 0.72);
      ctx.moveTo(0, r * 0.35);
      ctx.lineTo(-r * 0.1, r * 0.72);
      ctx.moveTo(r * 0.45, r * 0.35);
      ctx.lineTo(r * 0.35, r * 0.72);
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
