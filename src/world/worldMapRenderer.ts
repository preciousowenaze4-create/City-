import {
  buildGtaCityBlueprint,
  GTA_DISTRICT_ZONES,
} from './gtaCityLayout';
import {
  ADJACENT_OGW_SECTORS,
  type StreamedOpenGeoWorldSector,
} from './openGeoWorldTiles';
import type { OpenWorldMapData } from './openWorldState';
import {
  CUSTOM_DISTRICTS,
  eastBayCoastX,
  EMERALD_ISLAND_CENTER,
  emeraldIslandRadiusAt,
  METRO_GP_CIRCUIT,
  sanAndreasCoastRadius,
  SF_OFFSET_X,
  SF_OFFSET_Z,
  SF_WORLD_BOUNDS,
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
  ogwSectors?: readonly StreamedOpenGeoWorldSector[] | null,
): WorldMapLocation[] {
  const sectorMap = new Map<string, StreamedOpenGeoWorldSector>();
  if (ogwSectors) {
    for (const sec of ogwSectors) {
      sectorMap.set(sec.sectorId, sec);
    }
  }

  const adjacentCityPins: WorldMapLocation[] = ADJACENT_OGW_SECTORS.map((anchor) => {
    const streamed = sectorMap.get(anchor.sectorId);
    const label = streamed
      ? `${streamed.cityName.toUpperCase()}`
      : `${anchor.defaultCity.name.toUpperCase()}`;
    return {
      id: `ogw_pin_${anchor.sectorId}`,
      label,
      category: 'city',
      color: anchor.color,
      x: streamed ? streamed.spawnX : anchor.offsetX,
      z: streamed ? streamed.spawnZ : anchor.offsetZ,
      ogwSectorId: anchor.sectorId,
      targetZoom: 1.9,
    };
  });

  return [
    {
      id: 'sf_downtown',
      label: 'SAN FRANCISCO BAY',
      category: 'city',
      color: '#f97316',
      x: 1980 + SF_OFFSET_X,
      z: -1650 + SF_OFFSET_Z,
      zoneId: 'sf_downtown',
      targetZoom: 1.3,
    },
    {
      id: 'sf_golden_gate',
      label: 'GOLDEN GATE BRIDGE',
      category: 'tower',
      color: '#ea580c',
      x: -4742 + SF_OFFSET_X,
      z: -3520 + SF_OFFSET_Z,
      zoneId: 'sf_golden_gate',
      targetZoom: 1.5,
    },
    {
      id: 'sf_twin_peaks',
      label: 'TWIN PEAKS & SUTRO',
      category: 'island',
      color: '#14b8a6',
      x: -2947 + SF_OFFSET_X,
      z: 2182 + SF_OFFSET_Z,
      targetZoom: 1.5,
    },
    {
      id: 'pacific_bay_bridge',
      label: 'PACIFIC BAY BRIDGE',
      category: 'city',
      color: '#f59e0b',
      x: -7550,
      z: -40,
      targetZoom: 1.4,
    },
    {
      id: 'metro_gp_circuit',
      label: 'METRO GP SPEEDWAY',
      category: 'race',
      color: '#ef4444',
      x: METRO_GP_CIRCUIT.centerX,
      z: METRO_GP_CIRCUIT.centerZ,
      zoneId: 'metro_gp_circuit',
      targetZoom: 2.2,
    },
    {
      id: 'open_world_downtown',
      label: 'DAVIS CITY (OPEN WORLD)',
      category: 'city',
      color: '#0ea5e9',
      x: 374,
      z: 524,
      targetZoom: 2.0,
    },
    ...GTA_DISTRICT_ZONES.map((z) => ({
      id: z.id,
      label: z.label,
      category: z.category as MapPinCategory,
      color: z.pinColor,
      x: z.pinX,
      z: z.pinZ,
      zoneId: z.id as WorldZoneId,
      targetZoom: 1.9,
    })),
    ...adjacentCityPins,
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
}

export const WORLD_MAP_LOCATIONS: readonly WorldMapLocation[] = buildWorldMapLocations();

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

let sfMapImg: HTMLImageElement | null = null;
let sfMapImgLoaded = false;
let sfMapImgLoading = false;
const sfMapCallbacks = new Set<() => void>();

export function ensureSfMapBaseLoaded(onLoaded?: () => void): void {
  if (sfMapImgLoaded) {
    return;
  }
  if (onLoaded) {
    sfMapCallbacks.add(onLoaded);
  }
  if (sfMapImgLoading || typeof Image === 'undefined') return;
  sfMapImgLoading = true;
  const img = new Image();
  img.onload = () => {
    sfMapImg = img;
    sfMapImgLoaded = true;
    sfMapImgLoading = false;
    cachedBaseKey = '';
    sfMapCallbacks.forEach((cb) => cb());
    sfMapCallbacks.clear();
  };
  img.onerror = () => {
    sfMapImgLoading = false;
    sfMapCallbacks.clear();
  };
  img.src = '/sfmap/map_base.png';
}

let cachedBaseCanvas: HTMLCanvasElement | null = null;
let cachedBaseKey = '';
let cachedJoinedCanvas: HTMLCanvasElement | null = null;
let cachedJoinedBaseKey = '';
const stampedSectorCities = new Map<string, string>();

function buildStaticWorldBaseCanvas(openWorldData?: OpenWorldMapData | null): HTMLCanvasElement {
  const key = `${openWorldData ? `${openWorldData.tileSpan}_${openWorldData.buildings.length}_${openWorldData.roads.length}` : 'none'}_sf${sfMapImgLoaded ? 1 : 0}`;
  if (cachedBaseCanvas && cachedBaseKey === key) {
    return cachedBaseCanvas;
  }

  const canvas = cachedBaseCanvas || document.createElement('canvas');
  canvas.width = MAP_CANVAS_SIZE;
  canvas.height = MAP_CANVAS_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // Surrounding ocean backdrop
  ctx.fillStyle = '#0c4a6e';
  ctx.fillRect(0, 0, MAP_CANVAS_SIZE, MAP_CANVAS_SIZE);

  // Stamp full 1:1 San Francisco Peninsula cartography on the western ocean bay
  const sfX = worldToMapPx(SF_WORLD_BOUNDS.minX);
  const sfY = worldToMapPx(SF_WORLD_BOUNDS.minZ);
  const sfW = worldDistToMapPx(SF_WORLD_BOUNDS.maxX - SF_WORLD_BOUNDS.minX);
  const sfH = worldDistToMapPx(SF_WORLD_BOUNDS.maxZ - SF_WORLD_BOUNDS.minZ);
  if (sfMapImg && sfMapImgLoaded) {
    ctx.drawImage(sfMapImg, sfX, sfY, sfW, sfH);
  } else {
    ctx.fillStyle = 'rgba(77, 100, 66, 0.72)';
    ctx.fillRect(sfX, sfY, sfW, sfH);
  }

  // Sunlit green mainland landmass clipped cleanly west of Emerald Strait + sandy beach border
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
  ctx.lineWidth = Math.max(1.5, worldDistToMapPx(80));
  ctx.strokeStyle = 'rgba(214, 184, 128, 0.55)';
  ctx.stroke();

  // Emerald Palms Island (separated east of Emerald Strait)
  ctx.beginPath();
  const islandSteps = 120;
  for (let i = 0; i <= islandSteps; i++) {
    const a = (i / islandSteps) * Math.PI * 2;
    const ux = Math.cos(a);
    const uz = Math.sin(a);
    const r = emeraldIslandRadiusAt(ux * 1000, uz * 1000);
    const px = worldToMapPx(EMERALD_ISLAND_CENTER.x + ux * r);
    const py = worldToMapPx(EMERALD_ISLAND_CENTER.z + uz * r);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#536e45';
  ctx.fill();
  ctx.lineWidth = Math.max(1.8, worldDistToMapPx(75));
  ctx.strokeStyle = 'rgba(226, 198, 140, 0.72)';
  ctx.stroke();

  // Pacific Bay Expressway Bridge linking West Highway (-5150) across the Bay into SF (-9900)
  ctx.fillStyle = '#94a3b8';
  fillWorldRect(ctx, -7525, -40, 4760, 46);
  ctx.fillStyle = '#f59e0b';
  fillWorldRect(ctx, -7525, -40, 4750, 26);

  // Metro Grand Prix Speedway circuit oval & pit pad
  const gpX = worldToMapPx(METRO_GP_CIRCUIT.centerX);
  const gpY = worldToMapPx(METRO_GP_CIRCUIT.centerZ);
  const gpRx = worldDistToMapPx(260);
  const gpRy = worldDistToMapPx(235);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(gpX, gpY, gpRx, gpRy, 0, 0, Math.PI * 2);
  ctx.lineWidth = Math.max(2.5, worldDistToMapPx(36));
  ctx.strokeStyle = '#ef4444';
  ctx.stroke();
  ctx.lineWidth = Math.max(1.4, worldDistToMapPx(22));
  ctx.strokeStyle = '#1e293b';
  ctx.stroke();
  ctx.restore();

  // Highway corridors linking Davis Open-World, Supabase GLB districts, and OpenGeoWorld city sectors
  const roadCorridors: Array<[number, number, number, number]> = [
    [-2815, -40, 4270, STREET_WIDTH],
    [2885, -40, 2930, STREET_WIDTH],
    [275, -1850, 6150, STREET_WIDTH],
    [675, 2250, 6150, STREET_WIDTH],
    [-1250, 200, STREET_WIDTH, 4600],
    [-3650, -1025, STREET_WIDTH, 4850],
    [180, -2435, STREET_WIDTH, 3830],
    [180, 2935, STREET_WIDTH, 2830],
    [2250, 25, STREET_WIDTH, 4450],
    [3350, -350, STREET_WIDTH, 5200],
    [-2050, 3100, STREET_WIDTH, 1700],
    [2700, -1200, STREET_WIDTH, 1180],
  ];

  ctx.fillStyle = '#64748b';
  for (const [cx, cz, w, h] of roadCorridors) {
    fillWorldRect(ctx, cx, cz, w + 6, h + 6);
  }

  ctx.fillStyle = '#e2e8f0';
  for (const [cx, cz, w, h] of roadCorridors) {
    fillWorldRect(ctx, cx, cz, w, h);
  }

  // Full GTA Metropolis Water Basins, Multi-Lane Boulevards, Skyscrapers, Hotels & Modern Houses
  const gtaBp = buildGtaCityBlueprint();

  // 1. Harbor & Canal Water Basins
  for (const wb of gtaBp.waterBasins) {
    const w = wb.maxX - wb.minX;
    const d = wb.maxZ - wb.minZ;
    ctx.fillStyle = '#38bdf8';
    fillWorldRect(ctx, (wb.minX + wb.maxX) * 0.5, (wb.minZ + wb.maxZ) * 0.5, w, d);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = Math.max(1, worldDistToMapPx(8));
    ctx.strokeRect(worldToMapPx(wb.minX), worldToMapPx(wb.minZ), worldDistToMapPx(w), worldDistToMapPx(d));
  }

  // 2. GTA City Boulevard & Street Grid
  ctx.fillStyle = '#64748b';
  for (const r of gtaBp.roads) {
    const isEW = Math.abs(r.z1 - r.z2) < 0.5;
    const len = isEW ? Math.abs(r.x2 - r.x1) : Math.abs(r.z2 - r.z1);
    fillWorldRect(
      ctx,
      (r.x1 + r.x2) * 0.5,
      (r.z1 + r.z2) * 0.5,
      isEW ? len : r.width + 6,
      isEW ? r.width + 6 : len,
    );
  }
  ctx.fillStyle = '#f1f5f9';
  for (const r of gtaBp.roads) {
    const isEW = Math.abs(r.z1 - r.z2) < 0.5;
    const len = isEW ? Math.abs(r.x2 - r.x1) : Math.abs(r.z2 - r.z1);
    fillWorldRect(
      ctx,
      (r.x1 + r.x2) * 0.5,
      (r.z1 + r.z2) * 0.5,
      isEW ? len : r.width,
      isEW ? r.width : len,
    );
  }

  // 3. Elevated Harbor, Canal & Emerald Strait Suspension Bridges + Skyway Ramps
  ctx.fillStyle = '#cbd5e1';
  for (const br of gtaBp.bridges) {
    if (br.isSuspension) {
      ctx.fillStyle = '#e11d48';
      fillWorldRect(
        ctx,
        br.cx,
        br.cz,
        br.orientation === 'ew' ? br.length : br.width + 8,
        br.orientation === 'ew' ? br.width + 8 : br.length,
      );
    }
    ctx.fillStyle = '#f8fafc';
    fillWorldRect(
      ctx,
      br.cx,
      br.cz,
      br.orientation === 'ew' ? br.length : br.width,
      br.orientation === 'ew' ? br.width : br.length,
    );
  }
  ctx.fillStyle = '#fde68a';
  for (const rm of gtaBp.ramps) {
    const isEW = Math.abs(rm.z2 - rm.z1) < Math.abs(rm.x2 - rm.x1);
    fillWorldRect(
      ctx,
      (rm.x1 + rm.x2) * 0.5,
      (rm.z1 + rm.z2) * 0.5,
      isEW ? Math.abs(rm.x2 - rm.x1) : rm.width,
      isEW ? rm.width : Math.abs(rm.z2 - rm.z1),
    );
  }

  // 4. Modern Houses, Commercial Blocks, Skyscrapers & Luxury Hotels
  ctx.fillStyle = '#d4d0c5';
  for (const hs of gtaBp.houses) {
    fillWorldRect(ctx, hs.cx, hs.cz, hs.lotW * 0.65, hs.lotD * 0.55, hs.rotY);
  }
  ctx.fillStyle = '#cbd5e1';
  for (const cb of gtaBp.commercials) {
    fillWorldRect(ctx, cb.cx, cb.cz, cb.w, cb.d, cb.rotY);
  }
  ctx.fillStyle = '#94a3b8';
  for (const tw of gtaBp.skyscrapers) {
    fillWorldRect(ctx, tw.cx, tw.cz, tw.w, tw.d);
  }
  ctx.fillStyle = '#f59e0b';
  for (const ht of gtaBp.hotels) {
    fillWorldRect(ctx, ht.cx, ht.cz, 164, 80, ht.rotY);
  }

  // Render authentic OpenWorld existing city map (6288.json)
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

      tCtx.fillStyle = '#a3b88c';
      tCtx.fillRect(0, 0, tilePx, tilePx);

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
            ? '#74bce0'
            : a.k === 'parking'
              ? '#c5c9cf'
              : a.k === 'plaza'
                ? '#dbd8cf'
                : '#88c468';
        tCtx.fill();
      }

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
        tCtx.strokeStyle = '#64748b';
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

      // Render modern Davis building footprints cleanly on the tile
      tCtx.fillStyle = '#e5dfd2';
      tCtx.strokeStyle = '#94a3b8';
      tCtx.lineWidth = 0.8;
      for (const b of buildings) {
        if (b.outer.length < 3) continue;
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

  // Adjacent OGW sector placeholders (drawn cleanly underneath streamed overlays)
  for (const anchor of ADJACENT_OGW_SECTORS) {
    ctx.save();
    ctx.fillStyle = 'rgba(136, 196, 104, 0.25)';
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
    ctx.lineWidth = 1.2;
    const sx = worldToMapPx(anchor.offsetX - anchor.radiusM);
    const sz = worldToMapPx(anchor.offsetZ - anchor.radiusM);
    const sw = worldDistToMapPx(anchor.radiusM * 2);
    ctx.fillRect(sx, sz, sw, sw);
    ctx.strokeRect(sx, sz, sw, sw);
    ctx.restore();
  }

  // Real User GLB District Footprints (CPM Garage + All Houses + Cities) joined onto the same map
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
      ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
      fillWorldRect(ctx, cx, cz, w, h);
    } else {
      ctx.fillStyle = d.id === 'cpm_garage' ? 'rgba(239, 68, 68, 0.72)' : 'rgba(239, 231, 214, 0.9)';
      fillWorldRect(ctx, cx, cz, w, h);
    }
  });

  cachedBaseCanvas = canvas;
  cachedBaseKey = key;
  return canvas;
}

function stampOgwSector(ctx: CanvasRenderingContext2D, sec: StreamedOpenGeoWorldSector): void {
  const sx = worldToMapPx(sec.rect.minX);
  const sz = worldToMapPx(sec.rect.minZ);
  const sw = worldDistToMapPx(sec.rect.maxX - sec.rect.minX);
  const sh = worldDistToMapPx(sec.rect.maxZ - sec.rect.minZ);

  ctx.save();
  ctx.beginPath();
  ctx.rect(sx, sz, sw, sh);
  ctx.clip();

  ctx.fillStyle = '#a3b88c';
  ctx.fillRect(sx, sz, sw, sh);

  for (const a of sec.areas) {
    if (a.o.length < 3) continue;
    ctx.beginPath();
    a.o.forEach(([x, z], idx) => {
      const px = worldToMapPx(x);
      const pz = worldToMapPx(z);
      if (idx === 0) ctx.moveTo(px, pz);
      else ctx.lineTo(px, pz);
    });
    ctx.closePath();
    ctx.fillStyle =
      a.k === 'water'
        ? '#74bce0'
        : a.k === 'parking'
          ? '#c5c9cf'
          : a.k === 'plaza'
            ? '#dbd8cf'
            : '#88c468';
    ctx.fill();
  }

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const rd of sec.roads) {
    if (rd.kind === 'path' || rd.p.length < 2) continue;
    ctx.beginPath();
    rd.p.forEach(([x, z], idx) => {
      const px = worldToMapPx(x);
      const pz = worldToMapPx(z);
      if (idx === 0) ctx.moveTo(px, pz);
      else ctx.lineTo(px, pz);
    });
    ctx.lineWidth = Math.max(1.4, worldDistToMapPx(rd.hw * 2 + 2.2));
    ctx.strokeStyle = '#64748b';
    ctx.stroke();
  }

  for (const rd of sec.roads) {
    if (rd.kind === 'path' || rd.p.length < 2) continue;
    ctx.beginPath();
    rd.p.forEach(([x, z], idx) => {
      const px = worldToMapPx(x);
      const pz = worldToMapPx(z);
      if (idx === 0) ctx.moveTo(px, pz);
      else ctx.lineTo(px, pz);
    });
    ctx.lineWidth = Math.max(0.9, worldDistToMapPx(rd.hw * 2));
    ctx.strokeStyle =
      rd.t === 'primary' || rd.t === 'trunk' || rd.t === 'motorway'
        ? '#ffffff'
        : rd.kind === 'service'
          ? '#eceef1'
          : '#f8fafc';
    ctx.stroke();
  }

  // Building footprints omitted in OpenGeoWorld sector overlay

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(sx, sz, sw, sh);
  ctx.restore();
}

export function bakeWorldMapCanvas(openWorldData?: OpenWorldMapData | null): HTMLCanvasElement {
  const baseCanvas = buildStaticWorldBaseCanvas(openWorldData);

  if (!cachedJoinedCanvas) {
    cachedJoinedCanvas = document.createElement('canvas');
    cachedJoinedCanvas.width = MAP_CANVAS_SIZE;
    cachedJoinedCanvas.height = MAP_CANVAS_SIZE;
  }
  const ctx = cachedJoinedCanvas.getContext('2d');
  if (!ctx) return cachedJoinedCanvas;

  if (cachedJoinedBaseKey !== cachedBaseKey) {
    ctx.drawImage(baseCanvas, 0, 0);
    cachedJoinedBaseKey = cachedBaseKey;
    stampedSectorCities.clear();
  }

  const sectors = openWorldData?.ogwSectors;
  if (sectors) {
    for (let i = 0; i < sectors.length; i++) {
      const sec = sectors[i];
      if (stampedSectorCities.get(sec.sectorId) === sec.cityId) continue;
      stampOgwSector(ctx, sec);
      stampedSectorCities.set(sec.sectorId, sec.cityId);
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
