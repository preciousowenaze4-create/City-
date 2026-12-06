import {
  ALL_CURVED_ROADS,
  BLUE_ISLAND,
  CITY1_X_ROADS,
  CITY1_Z_ROADS,
  CITY2_X_ROADS,
  CITY2_Z_ROADS,
  CITY3_X_ROADS,
  CITY3_Z_ROADS,
  CUSTOM_DISTRICTS,
  FOOTBALL_STADIUM_BOUNDS,
  GARAGE_LOCATIONS,
  HIGHWAY_WIDTH,
  isInClearedCity2Section,
  isInClearedHouseZone,
  isInCustomDistrict,
  isLondonSkyscraperBlock,
  LONDON_SKYSCRAPER_SITES,
  PLAYSTATION_BOUNDS,
  RACE_ARENA_BOUNDS,
  RAINY_VILLAGE,
  RESERVED_OPEN_LOTS,
  sanAndreasCoastRadius,
  SEATTLE_CIRCUIT_BOUNDS,
  STATE4_X_ROADS,
  STATE4_Z_ROADS,
  STATION2_BOUNDS,
  STATION_BOUNDS,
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
    id: 'city1',
    label: 'CITY 1',
    category: 'city',
    color: '#2563eb',
    x: -700,
    z: 0,
    zoneId: 'city1',
    targetZoom: 1.6,
  },
  {
    id: 'city2',
    label: 'CITY 2',
    category: 'city',
    color: '#2563eb',
    x: 700,
    z: -100,
    zoneId: 'city2',
    targetZoom: 1.6,
  },
  {
    id: 'city3',
    label: 'CITY 3',
    category: 'city',
    color: '#2563eb',
    x: 0,
    z: -760,
    zoneId: 'city3',
    targetZoom: 1.6,
  },
  {
    id: 'state4',
    label: 'STATE 4',
    category: 'city',
    color: '#2563eb',
    x: 0,
    z: 780,
    zoneId: 'state4',
    targetZoom: 1.6,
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
    id: 'station1',
    label: 'FILLING STATION',
    category: 'fuel',
    color: '#0284c7',
    x: STATION_BOUNDS.centerX,
    z: STATION_BOUNDS.centerZ,
    zoneId: 'station',
    targetZoom: 2.35,
  },
  {
    id: 'station2',
    label: 'EAST STATION',
    category: 'fuel',
    color: '#0284c7',
    x: STATION2_BOUNDS.centerX,
    z: STATION2_BOUNDS.centerZ,
    targetZoom: 2.35,
  },
  {
    id: 'seattle',
    label: 'SEATTLE CIRCUIT',
    category: 'race',
    color: '#dc2626',
    x: SEATTLE_CIRCUIT_BOUNDS.centerX,
    z: SEATTLE_CIRCUIT_BOUNDS.centerZ,
    zoneId: 'seattle',
    targetZoom: 1.4,
  },
  {
    id: 'race',
    label: 'RACE ARENA',
    category: 'race',
    color: '#ef4444',
    x: RACE_ARENA_BOUNDS.centerX,
    z: RACE_ARENA_BOUNDS.centerZ,
    zoneId: 'race',
    targetZoom: 2.0,
  },
  {
    id: 'football',
    label: 'FOOTBALL FIELD',
    category: 'football',
    color: '#16a34a',
    x: FOOTBALL_STADIUM_BOUNDS.centerX,
    z: FOOTBALL_STADIUM_BOUNDS.centerZ,
    zoneId: 'football',
    targetZoom: 2.15,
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
  {
    id: 'village',
    label: 'RAINY VILLAGE',
    category: 'village',
    color: '#10b981',
    x: RAINY_VILLAGE.centerX,
    z: RAINY_VILLAGE.centerZ,
    zoneId: 'village',
    targetZoom: 1.8,
  },
  {
    id: 'playstation',
    label: 'PLAYSTATION HUB',
    category: 'gaming',
    color: '#6366f1',
    x: PLAYSTATION_BOUNDS.centerX,
    z: PLAYSTATION_BOUNDS.centerZ,
    zoneId: 'playstation',
    targetZoom: 2.5,
  },
  {
    id: 'garage1',
    label: 'CITY 1 GARAGE',
    category: 'garage',
    color: '#d97706',
    x: GARAGE_LOCATIONS[0].x,
    z: GARAGE_LOCATIONS[0].z,
    targetZoom: 2.45,
  },
  {
    id: 'garage2',
    label: 'CITY 2 GARAGE',
    category: 'garage',
    color: '#d97706',
    x: GARAGE_LOCATIONS[1].x,
    z: GARAGE_LOCATIONS[1].z,
    targetZoom: 2.45,
  },
  {
    id: 'garage3',
    label: 'CITY 3 GARAGE',
    category: 'garage',
    color: '#d97706',
    x: GARAGE_LOCATIONS[2].x,
    z: GARAGE_LOCATIONS[2].z,
    targetZoom: 2.45,
  },
  {
    id: 'garage4',
    label: 'STATE 4 GARAGE',
    category: 'garage',
    color: '#d97706',
    x: GARAGE_LOCATIONS[3].x,
    z: GARAGE_LOCATIONS[3].z,
    targetZoom: 2.45,
  },
  {
    id: 'tower1',
    label: 'CITY 1 TOWER',
    category: 'tower',
    color: '#64748b',
    x: LONDON_SKYSCRAPER_SITES[0].cx,
    z: LONDON_SKYSCRAPER_SITES[0].cz,
    targetZoom: 2.4,
  },
  {
    id: 'tower2',
    label: 'CITY 2 TOWER',
    category: 'tower',
    color: '#64748b',
    x: LONDON_SKYSCRAPER_SITES[1].cx,
    z: LONDON_SKYSCRAPER_SITES[1].cz,
    targetZoom: 2.4,
  },
  {
    id: 'tower3',
    label: 'CITY 3 TOWER',
    category: 'tower',
    color: '#64748b',
    x: LONDON_SKYSCRAPER_SITES[2].cx,
    z: LONDON_SKYSCRAPER_SITES[2].cz,
    targetZoom: 2.4,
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

export function bakeWorldMapCanvas(
  circuitData: {
    roadTris: Float32Array;
    wallTris: Float32Array;
    triStride: number;
  } | null,
): HTMLCanvasElement {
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

  // 1. Blue Island Ocean Bay & Island Ground Tints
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

  // Rainy Village perimeter tint
  ctx.beginPath();
  ctx.arc(
    worldToMapPx(RAINY_VILLAGE.centerX),
    worldToMapPx(RAINY_VILLAGE.centerZ),
    worldDistToMapPx(RAINY_VILLAGE.radius),
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = 'rgba(26, 40, 32, 0.42)';
  ctx.fill();

  // Football Stadium Pitch & Stands Footprint
  ctx.fillStyle = 'rgba(22, 27, 34, 0.72)';
  fillWorldRect(
    ctx,
    FOOTBALL_STADIUM_BOUNDS.centerX,
    FOOTBALL_STADIUM_BOUNDS.centerZ,
    176,
    186,
  );
  ctx.fillStyle = 'rgba(22, 163, 74, 0.65)';
  fillWorldRect(
    ctx,
    FOOTBALL_STADIUM_BOUNDS.centerX,
    FOOTBALL_STADIUM_BOUNDS.centerZ,
    118,
    76,
  );
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(
    worldToMapPx(FOOTBALL_STADIUM_BOUNDS.centerX - 59),
    worldToMapPx(FOOTBALL_STADIUM_BOUNDS.centerZ - 38),
    worldDistToMapPx(118),
    worldDistToMapPx(76),
  );

  // Race Arena Apron
  ctx.fillStyle = 'rgba(28, 36, 30, 0.56)';
  fillWorldRect(
    ctx,
    RACE_ARENA_BOUNDS.centerX,
    RACE_ARENA_BOUNDS.centerZ,
    RACE_ARENA_BOUNDS.maxX - RACE_ARENA_BOUNDS.minX,
    RACE_ARENA_BOUNDS.maxZ - RACE_ARENA_BOUNDS.minZ,
  );

  // 2. Dark City Block Pads & Individual Houses / Skyscrapers
  const drawCityBlocksAndHouses = (
    xRoads: readonly number[],
    zRoads: readonly number[],
    coreCenterX: number,
    coreCenterZ: number,
    seedOffset: number,
  ) => {
    for (let xi = 0; xi < xRoads.length - 1; xi++) {
      for (let zi = 0; zi < zRoads.length - 1; zi++) {
        const bx1 = xRoads[xi] + STREET_WIDTH * 0.5 + 4;
        const bx2 = xRoads[xi + 1] - STREET_WIDTH * 0.5 - 4;
        const bz1 = zRoads[zi] + STREET_WIDTH * 0.5 + 4;
        const bz2 = zRoads[zi + 1] - STREET_WIDTH * 0.5 - 4;
        const cx = (bx1 + bx2) * 0.5;
        const cz = (bz1 + bz2) * 0.5;

        if (isInClearedCity2Section(cx, cz)) continue;
        if (isInCustomDistrict(cx, cz)) continue;

        if (isInClearedHouseZone(cx, cz)) {
          ctx.fillStyle = 'rgba(46, 68, 42, 0.44)';
          fillWorldRect(ctx, cx, cz, bx2 - bx1, bz2 - bz1);
          continue;
        }

        ctx.fillStyle = 'rgba(22, 26, 32, 0.42)';
        fillWorldRect(ctx, cx, cz, bx2 - bx1, bz2 - bz1);

        if (isLondonSkyscraperBlock(cx, cz)) continue;
        if (GARAGE_LOCATIONS.some((g) => Math.hypot(cx - g.x, cz - g.z) < 28)) continue;
        if (Math.hypot(cx - PLAYSTATION_BOUNDS.centerX, cz - PLAYSTATION_BOUNDS.centerZ) < 28) {
          continue;
        }
        if (Math.hypot(cx + 700, cz) < 24) continue;

        const blockHash =
          Math.abs(Math.sin((xi + seedOffset) * 31.7 + zi * 73.1) * 9137.4) % 1;
        const distCore = Math.hypot(cx - coreCenterX, cz - coreCenterZ);
        const isCore = distCore < 165;

        if (isCore && blockHash > 0.34) {
          ctx.fillStyle = 'rgba(10, 14, 20, 0.85)';
          fillWorldRect(ctx, cx - 10, cz - 9, 16, 16);
          fillWorldRect(ctx, cx + 10, cz + 9, 15, 15);
        } else if (isCore || blockHash > 0.48) {
          ctx.fillStyle = 'rgba(15, 20, 27, 0.82)';
          fillWorldRect(ctx, cx - 11, cz, 14, 20);
          fillWorldRect(ctx, cx + 11, cz, 14, 20);
        } else {
          ctx.fillStyle = 'rgba(18, 24, 32, 0.84)';
          fillWorldRect(ctx, cx - 14, cz - 14, 14, 14);
          fillWorldRect(ctx, cx + 14, cz - 14, 14, 14);
          fillWorldRect(ctx, cx - 14, cz + 14, 14, 14);
          fillWorldRect(ctx, cx + 14, cz + 14, 14, 14);
        }
      }
    }
  };

  drawCityBlocksAndHouses(CITY1_X_ROADS, CITY1_Z_ROADS, -700, 0, 1);
  drawCityBlocksAndHouses(CITY2_X_ROADS, CITY2_Z_ROADS, 700, 0, 17);
  drawCityBlocksAndHouses(CITY3_X_ROADS, CITY3_Z_ROADS, 0, -760, 31);
  drawCityBlocksAndHouses(STATE4_X_ROADS, STATE4_Z_ROADS, 0, 780, 53);

  ctx.fillStyle = 'rgba(10, 14, 20, 0.86)';
  LONDON_SKYSCRAPER_SITES.forEach((site) => {
    fillWorldRect(ctx, site.cx, site.cz, 50, 50, -site.rotY);
  });

  GARAGE_LOCATIONS.forEach((g) => {
    ctx.fillStyle = 'rgba(30, 36, 44, 0.78)';
    fillWorldRect(ctx, g.x, g.z, 50, 44, -g.rotY);
    ctx.fillStyle = 'rgba(12, 16, 22, 0.9)';
    fillWorldRect(ctx, g.x, g.z - 8, 28, 16, -g.rotY);
  });

  [STATION_BOUNDS, STATION2_BOUNDS].forEach((st) => {
    ctx.fillStyle = 'rgba(30, 36, 44, 0.72)';
    fillWorldRect(ctx, st.centerX, st.centerZ, st.maxX - st.minX, st.maxZ - st.minZ);
    ctx.fillStyle = 'rgba(10, 15, 22, 0.9)';
    const dir = st.centerZ > 0 ? -1 : 1;
    fillWorldRect(ctx, st.centerX, st.centerZ + dir * 13, 38, 16);
    fillWorldRect(ctx, st.centerX, st.centerZ - dir * 16, 28, 14);
  });

  ctx.fillStyle = 'rgba(12, 18, 30, 0.88)';
  fillWorldRect(ctx, PLAYSTATION_BOUNDS.centerX, PLAYSTATION_BOUNDS.centerZ, 30, 24);

  // Blue Island Villas
  ctx.fillStyle = 'rgba(15, 22, 30, 0.84)';
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2;
    fillWorldRect(
      ctx,
      BLUE_ISLAND.islandCenterX + Math.cos(ang) * 65,
      BLUE_ISLAND.islandCenterZ + Math.sin(ang) * 65,
      10,
      10,
    );
  }

  // Rainy Village Cottages
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2;
    const rad = 52 + (i % 3) * 48;
    const vx = RAINY_VILLAGE.centerX + Math.cos(ang) * rad;
    const vz = RAINY_VILLAGE.centerZ + Math.sin(ang) * rad;
    if (Math.abs(vz - RAINY_VILLAGE.centerZ) <= 18 || Math.abs(vx - RAINY_VILLAGE.centerX) <= 18) {
      continue;
    }
    fillWorldRect(ctx, vx, vz, 10, 10, ang);
  }

  // 3. Streamed Seattle Circuit Buildings & Roads
  if (circuitData) {
    const { wallTris, roadTris, triStride } = circuitData;
    ctx.fillStyle = 'rgba(12, 16, 22, 0.85)';
    ctx.beginPath();
    for (let o = 0; o < wallTris.length; o += triStride) {
      if (wallTris[o + 13] < 3.0) continue;
      ctx.moveTo(worldToMapPx(wallTris[o]), worldToMapPx(wallTris[o + 2]));
      ctx.lineTo(worldToMapPx(wallTris[o + 3]), worldToMapPx(wallTris[o + 5]));
      ctx.lineTo(worldToMapPx(wallTris[o + 6]), worldToMapPx(wallTris[o + 8]));
      ctx.closePath();
    }
    ctx.fill();

    ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
    ctx.beginPath();
    for (let o = 0; o < roadTris.length; o += triStride) {
      ctx.moveTo(worldToMapPx(roadTris[o]), worldToMapPx(roadTris[o + 2]));
      ctx.lineTo(worldToMapPx(roadTris[o + 3]), worldToMapPx(roadTris[o + 5]));
      ctx.lineTo(worldToMapPx(roadTris[o + 6]), worldToMapPx(roadTris[o + 8]));
      ctx.closePath();
    }
    ctx.fill();
  } else {
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
    ctx.lineWidth = worldDistToMapPx(14);
    ctx.strokeRect(
      worldToMapPx(SEATTLE_CIRCUIT_BOUNDS.minX + 40),
      worldToMapPx(SEATTLE_CIRCUIT_BOUNDS.minZ + 40),
      worldDistToMapPx(SEATTLE_CIRCUIT_BOUNDS.maxX - SEATTLE_CIRCUIT_BOUNDS.minX - 80),
      worldDistToMapPx(SEATTLE_CIRCUIT_BOUNDS.maxZ - SEATTLE_CIRCUIT_BOUNDS.minZ - 80),
    );
  }

  // 4. Crisp White Roads, Curved Boulevards, Highways, Bridges, Race Oval & Connectors
  ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
  fillWorldRect(ctx, 0, 0, 3300, HIGHWAY_WIDTH);
  fillWorldRect(ctx, 0, 0, HIGHWAY_WIDTH, 3100);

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

  const drawCityGridRoads = (xRoads: readonly number[], zRoads: readonly number[]) => {
    const isCity2 = xRoads === CITY2_X_ROADS;

    for (const rz of zRoads) {
      if (rz === 0) continue;
      for (let xi = 0; xi < xRoads.length - 1; xi++) {
        const x1 = xRoads[xi];
        const x2 = xRoads[xi + 1];
        const mx = (x1 + x2) * 0.5;
        if (isCity2 && rz > 16 && mx > 568) continue;
        if (isInClearedCity2Section(mx, rz, -4)) continue;
        if (isInCustomDistrict(mx, rz, -12)) continue;
        fillWorldRect(ctx, mx, rz, x2 - x1 + STREET_WIDTH, STREET_WIDTH);
      }
    }

    for (const rx of xRoads) {
      if (rx === 0) continue;
      for (let zi = 0; zi < zRoads.length - 1; zi++) {
        const z1 = zRoads[zi];
        const z2 = zRoads[zi + 1];
        const mz = (z1 + z2) * 0.5;
        if (isCity2 && rx > 548 && mz > 0) continue;
        if (isInClearedCity2Section(rx, mz, -4)) continue;
        if (isInCustomDistrict(rx, mz, -12)) continue;
        fillWorldRect(ctx, rx, mz, STREET_WIDTH, z2 - z1 + STREET_WIDTH);
      }
    }
  };

  // Custom Uploaded District Pads & Open Reserved Lots
  CUSTOM_DISTRICTS.forEach((d) => {
    ctx.fillStyle = 'rgba(30, 41, 59, 0.52)';
    fillWorldRect(
      ctx,
      (d.clearMinX + d.clearMaxX) * 0.5,
      (d.clearMinZ + d.clearMaxZ) * 0.5,
      d.clearMaxX - d.clearMinX - 8,
      d.clearMaxZ - d.clearMinZ - 8,
    );
  });
  RESERVED_OPEN_LOTS.forEach((lot) => {
    ctx.strokeStyle = 'rgba(134, 239, 172, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(
      worldToMapPx(lot.minX + 10),
      worldToMapPx(lot.minZ + 10),
      worldDistToMapPx(lot.maxX - lot.minX - 20),
      worldDistToMapPx(lot.maxZ - lot.minZ - 20),
    );
  });

  drawCityGridRoads(CITY1_X_ROADS, CITY1_Z_ROADS);
  drawCityGridRoads(CITY2_X_ROADS, CITY2_Z_ROADS);
  drawCityGridRoads(CITY3_X_ROADS, CITY3_Z_ROADS);
  drawCityGridRoads(STATE4_X_ROADS, STATE4_Z_ROADS);

  // Connecting Tar Roads for all 7 Custom GLB Districts
  ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
  fillWorldRect(ctx, -540, -430, 16, 380); // Burger & Pizza south into City 1
  fillWorldRect(ctx, -400, -600, 320, 16); // Burger & Pizza east into City 3
  fillWorldRect(ctx, -860, -134, 160, 16); // Route 66 Diner widened front boulevard
  fillWorldRect(ctx, -860, -107, 16, 56); // Route 66 Diner south spur
  fillWorldRect(ctx, -370, 540, 260, 16); // Trailer Park east into State 4
  fillWorldRect(ctx, -540, 400, 16, 320); // Trailer Park north into City 1
  fillWorldRect(ctx, -48, 679, 112, 16); // State 4 Laundromat road bridge into X=0
  fillWorldRect(ctx, 732, -130, 72, 16); // City 2 Laundromat entrance into X=700
  fillWorldRect(ctx, 18, 895, 46, 16); // Taco Crossroads west into X=0
  fillWorldRect(ctx, 148, 795, 16, 40); // Taco Crossroads north into Z=780

  [STATION_BOUNDS, STATION2_BOUNDS].forEach((st) => {
    fillWorldRect(
      ctx,
      st.centerX,
      st.centerZ > 0 ? st.centerZ - 14 : st.centerZ + 14,
      st.maxX - st.minX - 10,
      16,
    );
  });
  [740, 1140].forEach((lx) => fillWorldRect(ctx, lx, 28, 22, 48));
  [80, 160, 240, 480].forEach((lz) => fillWorldRect(ctx, 548, lz, 42, STREET_WIDTH));
  fillWorldRect(ctx, 270, FOOTBALL_STADIUM_BOUNDS.centerZ, 66, 16);

  fillWorldRect(ctx, 535, BLUE_ISLAND.bridgeZ, 590, 18);
  fillWorldRect(ctx, 930, BLUE_ISLAND.bridgeZ, 235, 18);

  ctx.beginPath();
  ctx.arc(islandX, islandY, worldDistToMapPx(110), 0, Math.PI * 2);
  ctx.lineWidth = worldDistToMapPx(15);
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.95)';
  ctx.stroke();

  fillWorldRect(ctx, -940, 580, 14, 680);
  fillWorldRect(ctx, -940, 740, 460, 14);

  fillWorldRect(ctx, 245, 540, 46, 18);
  fillWorldRect(ctx, RACE_ARENA_BOUNDS.centerX, RACE_ARENA_BOUNDS.centerZ - 42, 132, 18);

  ctx.beginPath();
  ctx.ellipse(
    worldToMapPx(RACE_ARENA_BOUNDS.centerX),
    worldToMapPx(RACE_ARENA_BOUNDS.centerZ),
    worldDistToMapPx(95),
    worldDistToMapPx(107),
    0,
    0,
    Math.PI * 2,
  );
  ctx.lineWidth = worldDistToMapPx(24);
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.95)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(
    worldToMapPx(RACE_ARENA_BOUNDS.centerX),
    worldToMapPx(RACE_ARENA_BOUNDS.centerZ + 32),
    worldDistToMapPx(28),
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
  ctx.fill();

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
