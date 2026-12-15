import { hash01 } from './openWorldGeo';
import { isOnEmeraldIsland, isInCustomDistrict, METRO_GP_CIRCUIT, SAVED_GARAGE_CONFIG } from './worldLayout';

export interface RoadSegmentSpec {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
  sidewalkWidth: number;
  sixLane: boolean;
  district: string;
}

export interface IntersectionBoxSpec {
  x: number;
  z: number;
  w: number;
  d: number;
  hasTrafficSignals: boolean;
}

export interface WaterBasinSpec {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number;
  hasSeawall: boolean;
  label: string;
}

export interface ArchedBridgeSpec {
  id: string;
  orientation: 'ns' | 'ew';
  cx: number;
  cz: number;
  length: number;
  width: number;
  peakY: number;
  baseY: number;
  pierCount: number;
  isSuspension?: boolean;
}

export interface MarinaPierSpec {
  cx: number;
  cz: number;
  length: number;
  width: number;
  axis: 'ns' | 'ew';
  hasYachts: boolean;
}

export interface ViaductSpanSpec {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  deckY: number;
  width: number;
  pillarSpacing: number;
}

export interface RampSpanSpec {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  startY: number;
  endY: number;
  width: number;
}

export interface SkyscraperSpec {
  id: string;
  cx: number;
  cz: number;
  w: number;
  d: number;
  height: number;
  podiumH: number;
  facadeIdx: number;
  stoneIdx: number;
  hasColonnade: boolean;
  hasHelipad: boolean;
  isLandmark?: boolean;
  accentColor: number;
}

export interface ModernHouseSpec {
  id: string;
  cx: number;
  cz: number;
  lotW: number;
  lotD: number;
  rotY: number; // facing street
  tier: 'villa' | 'modern' | 'townhouse';
  facadeIdx: number;
  stoneIdx: number;
  hasPool: boolean;
  stories: 2 | 3;
}

export interface HotelResortSpec {
  id: string;
  kind: 'grand_hotel' | 'casino_hotel';
  cx: number;
  cz: number;
  rotY: number;
}

export interface CommercialBlockSpec {
  id: string;
  cx: number;
  cz: number;
  w: number;
  d: number;
  height: number;
  rotY: number;
  shopIdx: number;
  upperIdx: number;
}

export interface GtaDistrictZone {
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  pinX: number;
  pinZ: number;
  pinColor: string;
  category: 'city' | 'district' | 'island';
}

export const GTA_DISTRICT_ZONES: readonly GtaDistrictZone[] = [
  {
    id: 'gta_downtown',
    label: 'DOWNTOWN FINANCIAL CORE',
    minX: -1240,
    maxX: 2220,
    minZ: -1840,
    maxZ: -460,
    pinX: 180,
    pinZ: -1040,
    pinColor: '#0ea5e9',
    category: 'city',
  },
  {
    id: 'gta_grand_hotel',
    label: 'GRAND METRO HOTEL & MARINA',
    minX: -3550,
    maxX: -1280,
    minZ: 20,
    maxZ: 2180,
    pinX: -2380,
    pinZ: 280,
    pinColor: '#f59e0b',
    category: 'city',
  },
  {
    id: 'gta_east_canal',
    label: 'EMERALD BAY HOTEL & CANAL',
    minX: 1400,
    maxX: 3240,
    minZ: 20,
    maxZ: 2180,
    pinX: 2350,
    pinZ: 280,
    pinColor: '#10b981',
    category: 'city',
  },
  {
    id: 'gta_vinewood_estates',
    label: 'VINEWOOD MODERN ESTATES',
    minX: -3550,
    maxX: -1280,
    minZ: -2980,
    maxZ: -580,
    pinX: -2380,
    pinZ: -1260,
    pinColor: '#8b5cf6',
    category: 'district',
  },
  {
    id: 'gta_north_hills',
    label: 'NORTH HILLS VILLAS',
    minX: -1220,
    maxX: 2220,
    minZ: -2980,
    maxZ: -1880,
    pinX: 180,
    pinZ: -2420,
    pinColor: '#06b6d4',
    category: 'district',
  },
  {
    id: 'gta_south_bay',
    label: 'SOUTH BAY PALMS & RESIDENCES',
    minX: -3200,
    maxX: 3180,
    minZ: 2280,
    maxZ: 3250,
    pinX: -640,
    pinZ: 2740,
    pinColor: '#ec4899',
    category: 'district',
  },
  {
    id: 'emerald_palms_island',
    label: 'EMERALD PALMS ISLAND',
    minX: 4650,
    maxX: 6650,
    minZ: -780,
    maxZ: 1220,
    pinX: 5650,
    pinZ: 240,
    pinColor: '#14b8a6',
    category: 'island',
  },
];

// Protected bounds (never spawn custom GTA buildings/water/pillars inside these)
function isProtectedZone(x: number, z: number, pad = 20): boolean {
  // 1. Curated GLB District footprints (CPM Garage, Gas Station, Parking Deck, Island Hub, etc.)
  if (isInCustomDistrict(x, z, pad + 12)) {
    return true;
  }
  const gb = SAVED_GARAGE_CONFIG.clearBounds;
  if (
    x >= gb.minX - pad - 30 &&
    x <= gb.maxX + pad + 30 &&
    z >= 10 - pad &&
    z <= gb.maxZ + pad + 20
  ) {
    return true;
  }
  // 2. Active Davis OSM southern district (south of z=420, inside x=-600..1340)
  if (x >= -600 - pad && x <= 1340 + pad && z >= 420 - pad && z <= 1480 + pad) {
    return true;
  }
  // 3. Metro GP Speedway + spur
  if (
    Math.abs(x - METRO_GP_CIRCUIT.centerX) <= METRO_GP_CIRCUIT.halfSpan + pad + 40 &&
    Math.abs(z - METRO_GP_CIRCUIT.centerZ) <= METRO_GP_CIRCUIT.halfSpan + pad + 40
  ) {
    return true;
  }
  if (x >= 2640 - pad && x <= 2760 + pad && z >= -1400 && z <= -540) {
    return true;
  }
  // 4. Island coastline safety margin (mainland outer shore OR Emerald Palms Island plateau)
  if (x > 3480 && !isOnEmeraldIsland(x, z, -170)) {
    return true;
  }
  if (!isOnEmeraldIsland(x, z, -170) && Math.hypot(x, z) > 5400) return true;
  return false;
}

export interface GtaCityBlueprint {
  roads: RoadSegmentSpec[];
  intersections: IntersectionBoxSpec[];
  waterBasins: WaterBasinSpec[];
  bridges: ArchedBridgeSpec[];
  piers: MarinaPierSpec[];
  viaducts: ViaductSpanSpec[];
  ramps: RampSpanSpec[];
  skyscrapers: SkyscraperSpec[];
  houses: ModernHouseSpec[];
  hotels: HotelResortSpec[];
  commercials: CommercialBlockSpec[];
}

export function buildGtaCityBlueprint(): GtaCityBlueprint {
  const roads: RoadSegmentSpec[] = [];
  const intersections: IntersectionBoxSpec[] = [];
  const seenInter = new Set<string>();

  const pushInter = (x: number, z: number, w: number, d: number, hasTrafficSignals: boolean) => {
    const key = `${Math.round(x)}:${Math.round(z)}`;
    if (seenInter.has(key)) return;
    seenInter.add(key);
    intersections.push({ x, z, w, d, hasTrafficSignals });
  };

  // ============================================================================
  // 1. WATER BASINS (WEST MARINA HARBOR & EAST GRAND CANAL)
  // ============================================================================
  const waterBasins: WaterBasinSpec[] = [
    {
      id: 'west_marina_basin',
      minX: -3320,
      maxX: -1420,
      minZ: 540,
      maxZ: 1960,
      y: 0.02,
      hasSeawall: true,
      label: 'Pacific Marina Harbor',
    },
    {
      id: 'east_canal_west_arm',
      minX: 1580,
      maxX: 2060,
      minZ: 560,
      maxZ: 1920,
      y: 0.02,
      hasSeawall: true,
      label: 'Emerald West Canal',
    },
    {
      id: 'east_canal_east_arm',
      minX: 2640,
      maxX: 3080,
      minZ: 560,
      maxZ: 1920,
      y: 0.02,
      hasSeawall: true,
      label: 'Emerald East Canal',
    },
    {
      id: 'east_canal_south_lagoon',
      minX: 1580,
      maxX: 3080,
      minZ: 1460,
      maxZ: 1920,
      y: 0.02,
      hasSeawall: true,
      label: 'Emerald Bay Lagoon',
    },
    {
      id: 'downtown_reflecting_pool',
      minX: 110,
      maxX: 250,
      minZ: -1110,
      maxZ: -970,
      y: 0.24,
      hasSeawall: true,
      label: 'Civic Plaza Reflecting Pool',
    },
  ];

  // ============================================================================
  // 2. ARCHED CONCRETE BRIDGES OVER HARBOR & CANAL WATER (DRIVABLE!)
  // ============================================================================
  const bridges: ArchedBridgeSpec[] = [
    {
      id: 'marina_bridge_west',
      orientation: 'ns',
      cx: -2950,
      cz: 1250,
      length: 1440,
      width: 24,
      baseY: 0.24,
      peakY: 6.2,
      pierCount: 16,
    },
    {
      id: 'marina_bridge_center',
      orientation: 'ns',
      cx: -2380,
      cz: 1250,
      length: 1440,
      width: 26,
      baseY: 0.24,
      peakY: 7.4,
      pierCount: 16,
    },
    {
      id: 'marina_bridge_east',
      orientation: 'ns',
      cx: -1800,
      cz: 1250,
      length: 1440,
      width: 24,
      baseY: 0.24,
      peakY: 6.2,
      pierCount: 16,
    },
    {
      id: 'marina_causeway_ew',
      orientation: 'ew',
      cx: -2370,
      cz: 1250,
      length: 1940,
      width: 24,
      baseY: 0.24,
      peakY: 6.8,
      pierCount: 20,
    },
    {
      id: 'east_canal_bridge_north',
      orientation: 'ew',
      cx: 2330,
      cz: 900,
      length: 1580,
      width: 24,
      baseY: 0.24,
      peakY: 5.8,
      pierCount: 14,
    },
    {
      id: 'east_canal_bridge_south',
      orientation: 'ew',
      cx: 2330,
      cz: 1320,
      length: 1580,
      width: 24,
      baseY: 0.24,
      peakY: 5.8,
      pierCount: 14,
    },
    // Long Pillar-Supported Suspension Bridges Crossing Ocean Strait to Emerald Palms Island
    {
      id: 'island_bridge_north',
      orientation: 'ew',
      cx: 4160,
      cz: -40,
      length: 1620,
      width: 26,
      baseY: 0.12,
      peakY: 18.0,
      pierCount: 16,
      isSuspension: true,
    },
    {
      id: 'island_bridge_south',
      orientation: 'ew',
      cx: 4160,
      cz: 720,
      length: 1620,
      width: 24,
      baseY: 0.12,
      peakY: 16.0,
      pierCount: 16,
      isSuspension: true,
    },
  ];

  // ============================================================================
  // 3. MARINA TIMBER PIERS & YACHT BERTHS
  // ============================================================================
  const piers: MarinaPierSpec[] = [
    { cx: -2720, cz: 625, length: 160, width: 8.5, axis: 'ns', hasYachts: true },
    { cx: -2560, cz: 625, length: 160, width: 8.5, axis: 'ns', hasYachts: true },
    { cx: -2200, cz: 625, length: 160, width: 8.5, axis: 'ns', hasYachts: true },
    { cx: -2040, cz: 625, length: 160, width: 8.5, axis: 'ns', hasYachts: true },
    { cx: -1620, cz: 625, length: 150, width: 8.5, axis: 'ns', hasYachts: true },
    { cx: -2720, cz: 1875, length: 160, width: 8.5, axis: 'ns', hasYachts: true },
    { cx: -2140, cz: 1875, length: 160, width: 8.5, axis: 'ns', hasYachts: true },
    { cx: -1620, cz: 1875, length: 150, width: 8.5, axis: 'ns', hasYachts: true },
    { cx: 1820, cz: 640, length: 140, width: 8.0, axis: 'ns', hasYachts: true },
    { cx: 2860, cz: 640, length: 140, width: 8.0, axis: 'ns', hasYachts: true },
  ];

  // ============================================================================
  // 4. WIDE TIRE-MARKED MULTI-LANE BOULEVARD & STREET GRID
  // ============================================================================
  const addGridSector = (
    name: string,
    xs: number[],
    zs: number[],
    ewWidth: number,
    nsWidth: number,
    sixLaneMain: boolean,
    skipFn?: (x1: number, z1: number, x2: number, z2: number) => boolean,
  ) => {
    for (const z of zs) {
      for (let i = 0; i < xs.length - 1; i++) {
        const x1 = xs[i];
        const x2 = xs[i + 1];
        if (skipFn && skipFn(x1, z, x2, z)) continue;
        roads.push({
          id: `${name}_ew_${z}_${i}`,
          x1,
          z1: z,
          x2,
          z2: z,
          width: ewWidth,
          sidewalkWidth: 4.5,
          sixLane: sixLaneMain,
          district: name,
        });
      }
    }
    for (const x of xs) {
      for (let j = 0; j < zs.length - 1; j++) {
        const z1 = zs[j];
        const z2 = zs[j + 1];
        if (skipFn && skipFn(x, z1, x, z2)) continue;
        roads.push({
          id: `${name}_ns_${x}_${j}`,
          x1: x,
          z1,
          x2: x,
          z2,
          width: nsWidth,
          sidewalkWidth: 4.5,
          sixLane: sixLaneMain,
          district: name,
        });
      }
    }
    for (const x of xs) {
      for (const z of zs) {
        if (skipFn && skipFn(x - 10, z - 10, x + 10, z + 10)) continue;
        pushInter(x, z, nsWidth + 10, ewWidth + 10, ewWidth >= 24 || nsWidth >= 24);
      }
    }
  };

  // Helper: check if segment overlaps water basin (for roads, bridges cover water instead!)
  const hitsWater = (x1: number, z1: number, x2: number, z2: number): boolean => {
    const minX = Math.min(x1, x2);
    const maxX = Math.max(x1, x2);
    const minZ = Math.min(z1, z2);
    const maxZ = Math.max(z1, z2);
    for (const wb of waterBasins) {
      if (maxX > wb.minX + 8 && minX < wb.maxX - 8 && maxZ > wb.minZ + 8 && minZ < wb.maxZ - 8) {
        return true;
      }
    }
    return false;
  };

  // A. Downtown Financial Core (north & west of Davis)
  const dtNorthXs = [-1250, -940, -640, -320, 180, 540, 920, 1380, 1820, 2250];
  const dtNorthZs = [-1850, -1520, -1200, -880, -520];
  addGridSector('downtown_north', dtNorthXs, dtNorthZs, 28, 28, true, (x1, z1, x2, z2) => {
    const mx = (x1 + x2) * 0.5;
    const mz = (z1 + z2) * 0.5;
    // Skip right inside Civic Plaza centerpiece & Metro GP
    if (Math.abs(mx - 180) < 35 && Math.abs(mz + 1040) < 110) return true;
    return false;
  });

  // A2. Clean CPM Garage Boulevard & Downtown South Approach (replaces cluttered Davis North strip)
  const garageXs = [-640, -320, -180, 180, 540, 920, 1380];
  const garageZs = [-520, -280, -40, 62, 420];
  addGridSector('garage_blvd', garageXs, garageZs, 28, 28, true, (x1, z1, x2, z2) => {
    const mx = (x1 + x2) * 0.5;
    const mz = (z1 + z2) * 0.5;
    if (isInCustomDistrict(mx, mz, 4)) return true;
    return false;
  });

  // Downtown West Corridor (between x=-1250 and x=-640 beside Davis)
  const dtWestXs = [-1250, -940, -640];
  const dtWestZs = [-520, -280, -40, 62, 420, 720, 1080, 1520];
  addGridSector('downtown_west', dtWestXs, dtWestZs, 26, 28, true);

  // Downtown South Connector Framing Davis South edge
  addGridSector('davis_south_ring', [-1250, -640, 180, 780, 1380], [1520, 1880, 2250], 24, 24, true, (x1, z1, x2, z2) => {
    const mx = (x1 + x2) * 0.5;
    const mz = (z1 + z2) * 0.5;
    return isProtectedZone(mx, mz, 5);
  });

  // B. West Marina & Grand Metro Hotel Road Loop
  addGridSector(
    'west_marina',
    [-3650, -3380, -2950, -2380, -1800, -1380, -1250],
    [-40, 120, 490, 2020, 2250],
    26,
    24,
    true,
    (x1, z1, x2, z2) => {
      if (hitsWater(x1, z1, x2, z2)) return true;
      // Leave clean plaza around Grand Metro Hotel at (-2380, 280)
      const mx = (x1 + x2) * 0.5;
      const mz = (z1 + z2) * 0.5;
      if (Math.abs(mx + 2380) < 220 && mz > 135 && mz < 475) return true;
      return false;
    },
  );

  // C. East Canal & Emerald Bay Casino Road Grid
  addGridSector(
    'east_canal',
    [1380, 1540, 2080, 2350, 2620, 3120, 3350],
    [-40, 120, 500, 720, 1980, 2250],
    24,
    24,
    true,
    (x1, z1, x2, z2) => {
      if (hitsWater(x1, z1, x2, z2)) return true;
      const mx = (x1 + x2) * 0.5;
      const mz = (z1 + z2) * 0.5;
      if (Math.abs(mx - 2350) < 220 && mz > 135 && mz < 485) return true;
      return false;
    },
  );

  // East Midtown Commercial strip (between Davis x=1380 and Metro GP / East Canal, z=-1520..-40)
  addGridSector('east_midtown', [1380, 1820, 2250], [-1520, -1160, -820, -520, -40], 24, 28, false);

  // D. Vinewood Modern Estates (NW Sector: x=-3650..-1250, z=-2800..-520)
  addGridSector(
    'vinewood_nw',
    [-3650, -3250, -2850, -2450, -2050, -1650, -1250],
    [-2650, -2250, -1850, -1450, -1050, -680, -40],
    20,
    20,
    false,
  );

  // E. North Hills Modern Suburbs (x=-1250..2250, z=-2950..-1850)
  addGridSector(
    'north_hills',
    [-1250, -820, -380, 180, 680, 1180, 1720, 2250],
    [-2950, -2580, -2220, -1850],
    20,
    20,
    false,
  );

  // F. South Bay Waterfront Villas & Modern Towns (z=2250..3250)
  addGridSector(
    'south_bay',
    [-3150, -2650, -2050, -1450, -900, -360, 180, 740, 1300, 1860, 2420, 3000],
    [2250, 2600, 2950, 3280],
    20,
    20,
    false,
  );

  // G. Emerald Palms Island Boulevards (across Emerald Strait Island Bridges, x=4970..6330, z=-400..720)
  const islandXs = [4970, 5310, 5650, 5990, 6330];
  const islandZs = [-400, -40, 340, 720];
  addGridSector('emerald_island', islandXs, islandZs, 26, 26, true, (x1, z1, x2, z2) => {
    const mx = (x1 + x2) * 0.5;
    const mz = (z1 + z2) * 0.5;
    if (isInCustomDistrict(mx, mz, 8)) return true;
    return !isOnEmeraldIsland(mx, mz, -180);
  });

  // ============================================================================
  // 5. ELEVATED CONCRETE VIADUCT SKYWAY & SMOOTH DRIVABLE "UPSTAIRS" RAMPS
  // ============================================================================
  const viaducts: ViaductSpanSpec[] = [
    // East-West Downtown Skyway along z=-520 median
    { x1: -3200, z1: -520, x2: 2250, z2: -520, deckY: 11.4, width: 14.0, pillarSpacing: 46 },
    // North-South West Boulevard Skyway along x=-1250 median
    { x1: -1250, z1: -2250, x2: -1250, z2: 2250, deckY: 11.4, width: 14.0, pillarSpacing: 46 },
    // North-South East Boulevard Skyway along x=1380 median
    { x1: 1380, z1: -1850, x2: 1380, z2: 2250, deckY: 11.4, width: 14.0, pillarSpacing: 46 },
  ];

  const ramps: RampSpanSpec[] = [
    // Garage-side Downtown Upstairs On-Ramp (right beside Garage Blvd going North!)
    { id: 'ramp_garage_ew_up', x1: -230, z1: -325, x2: -230, z2: -514, startY: 0.08, endY: 11.4, width: 12.5 },
    // East Downtown Off-Ramp descending back toward Davis / East Bay
    { id: 'ramp_east_ew_down', x1: 590, z1: -325, x2: 590, z2: -514, startY: 0.08, endY: 11.4, width: 12.5 },
    // End-of-Viaduct Direct Highway Ramps (0.08m <-> 11.4m)
    { id: 'ramp_ew_west_end', x1: -3370, z1: -520, x2: -3200, z2: -520, startY: 0.08, endY: 11.4, width: 14.0 },
    { id: 'ramp_ew_east_end', x1: 2420, z1: -520, x2: 2250, z2: -520, startY: 0.08, endY: 11.4, width: 14.0 },
    { id: 'ramp_west_ns_north', x1: -1250, z1: -2420, x2: -1250, z2: -2250, startY: 0.08, endY: 11.4, width: 14.0 },
    { id: 'ramp_west_ns_south', x1: -1250, z1: 2420, x2: -1250, z2: 2250, startY: 0.08, endY: 11.4, width: 14.0 },
    { id: 'ramp_east_ns_north', x1: 1380, z1: -2020, x2: 1380, z2: -1850, startY: 0.08, endY: 11.4, width: 14.0 },
    { id: 'ramp_east_ns_south', x1: 1380, z1: 2420, x2: 1380, z2: 2250, startY: 0.08, endY: 11.4, width: 14.0 },
  ];

  // ============================================================================
  // 6. GRAND LUXURY HOTELS
  // ============================================================================
  const hotels: HotelResortSpec[] = [
    { id: 'grand_metro_hotel', kind: 'grand_hotel', cx: -2380, cz: 300, rotY: 0 },
    { id: 'emerald_bay_casino', kind: 'casino_hotel', cx: 2350, cz: 300, rotY: 0 },
  ];

  // ============================================================================
  // 7. DOWNTOWN SKYSCRAPERS & HIGH-RISE TOWERS (105+ REALISTIC TOWERS!)
  // ============================================================================
  const skyscrapers: SkyscraperSpec[] = [];
  const accentColors = [0x38bdf8, 0xfbbf24, 0x34d399, 0xa855f7, 0xf43f5e, 0xe2e8f0];

  // Hero Downtown Skyline (visible directly from Garage spawn looking North!)
  const heroTowers: Array<Omit<SkyscraperSpec, 'id'>> = [
    { cx: -160, cz: -700, w: 68, d: 68, height: 215, podiumH: 14, facadeIdx: 0, stoneIdx: 0, hasColonnade: true, hasHelipad: true, isLandmark: true, accentColor: 0x38bdf8 },
    { cx: 50, cz: -700, w: 58, d: 54, height: 162, podiumH: 12, facadeIdx: 2, stoneIdx: 1, hasColonnade: true, hasHelipad: true, isLandmark: true, accentColor: 0xfbbf24 },
    { cx: 360, cz: -700, w: 62, d: 62, height: 184, podiumH: 12, facadeIdx: 3, stoneIdx: 2, hasColonnade: true, hasHelipad: true, isLandmark: true, accentColor: 0x38bdf8 },
    { cx: 730, cz: -700, w: 56, d: 56, height: 148, podiumH: 10, facadeIdx: 4, stoneIdx: 0, hasColonnade: true, hasHelipad: false, isLandmark: true, accentColor: 0xa855f7 },
    { cx: -480, cz: -700, w: 60, d: 54, height: 156, podiumH: 11, facadeIdx: 1, stoneIdx: 3, hasColonnade: true, hasHelipad: true, isLandmark: true, accentColor: 0x34d399 },
    { cx: -790, cz: -700, w: 58, d: 58, height: 142, podiumH: 10, facadeIdx: 0, stoneIdx: 4, hasColonnade: true, hasHelipad: false, accentColor: 0x38bdf8 },
    { cx: -160, cz: -1040, w: 64, d: 64, height: 175, podiumH: 12, facadeIdx: 4, stoneIdx: 1, hasColonnade: true, hasHelipad: true, accentColor: 0xfbbf24 },
    { cx: 360, cz: -1040, w: 60, d: 56, height: 168, podiumH: 12, facadeIdx: 1, stoneIdx: 2, hasColonnade: true, hasHelipad: true, accentColor: 0x38bdf8 },
  ];
  heroTowers.forEach((t, idx) => {
    skyscrapers.push({ id: `hero_tower_${idx}`, ...t });
  });

  // Populate Downtown North City Blocks cleanly
  let towerSeq = 0;
  for (let bx = 0; bx < dtNorthXs.length - 1; bx++) {
    for (let bz = 0; bz < dtNorthZs.length - 1; bz++) {
      const x0 = dtNorthXs[bx] + 30;
      const x1 = dtNorthXs[bx + 1] - 30;
      const z0 = dtNorthZs[bz] + 30;
      const z1 = dtNorthZs[bz + 1] - 30;
      const bcx = (x0 + x1) * 0.5;
      const bcz = (z0 + z1) * 0.5;
      if (isProtectedZone(bcx, bcz, 12)) continue;
      // Leave Civic Reflecting Pool block open for the plaza + fountains
      if (Math.abs(bcx - 360) < 200 && Math.abs(bcz + 1040) < 170) continue;
      if (Math.abs(bcx - 180) < 140 && Math.abs(bcz + 1040) < 150) continue;

      const bw = x1 - x0;
      const bd = z1 - z0;
      // Place 2-4 distinct skyscrapers inside each block
      const subCols = bw > 220 ? 2 : 2;
      const subRows = bd > 220 ? 2 : 2;
      for (let sx = 0; sx < subCols; sx++) {
        for (let sz = 0; sz < subRows; sz++) {
          const cx = x0 + ((sx + 0.5) / subCols) * bw;
          const cz = z0 + ((sz + 0.5) / subRows) * bd;
          // Skip if close to an already placed hero tower
          if (skyscrapers.some((h) => Math.hypot(h.cx - cx, h.cz - cz) < 88)) continue;
          const s = hash01(++towerSeq * 9173 + bx * 131 + bz * 53);
          const s2 = hash01(towerSeq * 4219);
          const distCenter = Math.hypot(cx - 180, cz + 950);
          const heightScale = Math.max(0.45, 1.15 - distCenter / 2200);
          const height = Math.round((42 + s * 112) * heightScale);
          const w = Math.round(38 + s2 * Math.min(34, bw * 0.35 - 12));
          const d = Math.round(36 + s * Math.min(32, bd * 0.35 - 12));
          skyscrapers.push({
            id: `dt_tower_${towerSeq}`,
            cx,
            cz,
            w,
            d,
            height,
            podiumH: 9 + Math.round(s2 * 6),
            facadeIdx: towerSeq % 5,
            stoneIdx: (towerSeq + 2) % 6,
            hasColonnade: height > 68,
            hasHelipad: height > 105 && s2 > 0.45,
            accentColor: accentColors[towerSeq % accentColors.length],
          });
        }
      }
    }
  }

  // West Downtown Strip (x=-1250..-640, z=-520..1520)
  for (let bx = 0; bx < dtWestXs.length - 1; bx++) {
    for (let bz = 0; bz < dtWestZs.length - 1; bz++) {
      const x0 = dtWestXs[bx] + 28;
      const x1 = dtWestXs[bx + 1] - 28;
      const z0 = dtWestZs[bz] + 28;
      const z1 = dtWestZs[bz + 1] - 28;
      const bw = x1 - x0;
      const bd = z1 - z0;
      for (let sx = 0; sx < 2; sx++) {
        for (let sz = 0; sz < 2; sz++) {
          const cx = x0 + ((sx + 0.5) / 2) * bw;
          const cz = z0 + ((sz + 0.5) / 2) * bd;
          if (isProtectedZone(cx, cz, 12)) continue;
          const s = hash01(++towerSeq * 6131);
          const s2 = hash01(towerSeq * 2719);
          const height = Math.round(34 + s * 78);
          skyscrapers.push({
            id: `dt_west_tower_${towerSeq}`,
            cx,
            cz,
            w: Math.round(36 + s2 * 22),
            d: Math.round(36 + s * 22),
            height,
            podiumH: 8 + Math.round(s * 5),
            facadeIdx: (towerSeq + 1) % 5,
            stoneIdx: towerSeq % 6,
            hasColonnade: s > 0.4,
            hasHelipad: height > 95,
            accentColor: accentColors[towerSeq % accentColors.length],
          });
        }
      }
    }
  }

  // East Midtown Towers around (1380..2250, -1520..-40) & Waterfront Highrises
  const eastTowerBlocks = [
    { x0: 1410, x1: 1790, z0: -1490, z1: -1190 },
    { x0: 1850, x1: 2220, z0: -1490, z1: -1190 },
    { x0: 1410, x1: 1790, z0: -1130, z1: -850 },
    { x0: 1850, x1: 2220, z0: -1130, z1: -850 },
    { x0: 1410, x1: 1790, z0: -790, z1: -510 },
    { x0: 1850, x1: 2220, z0: -790, z1: -510 },
    { x0: 1410, x1: 1790, z0: -450, z1: -70 },
    { x0: 1850, x1: 2220, z0: -450, z1: -70 },
  ];
  for (const blk of eastTowerBlocks) {
    for (let sx = 0; sx < 2; sx++) {
      for (let sz = 0; sz < 2; sz++) {
        const cx = blk.x0 + ((sx + 0.5) / 2) * (blk.x1 - blk.x0);
        const cz = blk.z0 + ((sz + 0.5) / 2) * (blk.z1 - blk.z0);
        const s = hash01(++towerSeq * 8117);
        skyscrapers.push({
          id: `east_tower_${towerSeq}`,
          cx,
          cz,
          w: 42 + Math.round(s * 24),
          d: 40 + Math.round(hash01(towerSeq * 331) * 20),
          height: 36 + Math.round(s * 74),
          podiumH: 9,
          facadeIdx: towerSeq % 5,
          stoneIdx: (towerSeq + 3) % 6,
          hasColonnade: true,
          hasHelipad: s > 0.72,
          accentColor: accentColors[towerSeq % accentColors.length],
        });
      }
    }
  }

  // ============================================================================
  // 8. COMMERCIAL SHOPPING PLAZAS & WATERFRONT BOARDWALK PAVILIONS
  // ============================================================================
  const commercials: CommercialBlockSpec[] = [];
  let commSeq = 0;
  // Waterfront luxury retail along West Marina Promenade & East Canal Promenade
  const marinaPromenadeXs = [-3220, -3060, -2780, -2640, -2090, -1950, -1660, -1520];
  for (const cx of marinaPromenadeXs) {
    const s = hash01(++commSeq * 4909);
    commercials.push({
      id: `marina_shop_${commSeq}`,
      cx,
      cz: 2070,
      w: 58,
      d: 42,
      height: 16 + Math.round(s * 14),
      rotY: Math.PI,
      shopIdx: commSeq % 4,
      upperIdx: (commSeq + 1) % 6,
    });
  }
  // West Marina north boulevard shops flanking Grand Metro Hotel
  for (const cx of [-3220, -3060, -2780, -1960, -1660, -1500]) {
    const s = hash01(++commSeq * 5107);
    commercials.push({
      id: `hotel_strip_${commSeq}`,
      cx,
      cz: 290,
      w: 62,
      d: 52,
      height: 22 + Math.round(s * 24),
      rotY: 0,
      shopIdx: commSeq % 4,
      upperIdx: (commSeq + 2) % 6,
    });
  }
  // East Canal island central boulevard commercial/resort blocks (between canal arms x=2080..2620)
  for (const cz of [680, 1080]) {
    const s = hash01(++commSeq * 6121);
    commercials.push({
      id: `canal_island_${commSeq}`,
      cx: 2350,
      cz,
      w: 84,
      d: 64,
      height: 28 + Math.round(s * 26),
      rotY: 0,
      shopIdx: commSeq % 4,
      upperIdx: (commSeq + 1) % 6,
    });
  }

  // ============================================================================
  // 9. MODERN REALISTIC GTA HOUSES & LUXURY VILLAS (300+ HOMES, ZERO OLD HUTS!)
  // ============================================================================
  const houses: ModernHouseSpec[] = [];
  let houseSeq = 0;

  const populateHouseSector = (
    xs: number[],
    zs: number[],
    tierBias: 'villa' | 'modern' | 'townhouse',
  ) => {
    for (let bx = 0; bx < xs.length - 1; bx++) {
      for (let bz = 0; bz < zs.length - 1; bz++) {
        const x0 = xs[bx] + 18;
        const x1 = xs[bx + 1] - 18;
        const z0 = zs[bz] + 18;
        const z1 = zs[bz + 1] - 18;
        const bw = x1 - x0;
        const bd = z1 - z0;
        if (bw < 65 || bd < 65) continue;

        // Place sleek modern homes cleanly facing North & South streets along each block
        const cols = Math.max(2, Math.floor(bw / 66));
        const rows = bd > 160 ? 2 : 1;
        const lotW = Math.min(54, (bw - 12) / cols);
        const lotD = rows === 2 ? Math.min(58, (bd - 24) * 0.48) : Math.min(56, bd - 16);

        for (let c = 0; c < cols; c++) {
          for (let r = 0; r < rows; r++) {
            const cx = x0 + ((c + 0.5) / cols) * bw;
            const cz =
              rows === 2
                ? r === 0
                  ? z0 + lotD * 0.52
                  : z1 - lotD * 0.52
                : (z0 + z1) * 0.5;

            if (isProtectedZone(cx, cz, 18)) continue;
            if (hitsWater(cx - 35, cz - 35, cx + 35, cz + 35)) continue;

            const h1 = hash01(++houseSeq * 7919 + bx * 97 + bz * 41);
            const h2 = hash01(houseSeq * 3571);
            const tier: 'villa' | 'modern' | 'townhouse' =
              tierBias === 'villa'
                ? h1 > 0.25
                  ? 'villa'
                  : 'modern'
                : tierBias === 'modern'
                  ? h1 > 0.65
                    ? 'villa'
                    : h1 > 0.2
                      ? 'modern'
                      : 'townhouse'
                  : h1 > 0.55
                    ? 'modern'
                    : 'townhouse';

            houses.push({
              id: `gta_house_${houseSeq}`,
              cx,
              cz,
              lotW,
              lotD,
              rotY: r === 0 ? Math.PI : 0, // face outward toward street
              tier,
              facadeIdx: houseSeq % 7,
              stoneIdx: (houseSeq + 2) % 6,
              hasPool: tier === 'villa' ? h2 > 0.2 : tier === 'modern' && h2 > 0.68,
              stories: tier === 'townhouse' || h2 > 0.6 ? 3 : 2,
            });
          }
        }
      }
    }
  };

  // Vinewood NW Modern Estates
  populateHouseSector(
    [-3650, -3250, -2850, -2450, -2050, -1650, -1250],
    [-2650, -2250, -1850, -1450, -1050, -680],
    'villa',
  );
  // North Hills Modern Residences
  populateHouseSector(
    [-1250, -820, -380, 180, 680, 1180, 1720, 2250],
    [-2950, -2580, -2220, -1850],
    'modern',
  );
  // South Bay Waterfront & Suburban Contemporary Homes
  populateHouseSector(
    [-3150, -2650, -2050, -1450, -900, -360, 180, 740, 1300, 1860, 2420, 3000],
    [2250, 2600, 2950, 3280],
    'modern',
  );
  // South Davis / Ring Blocks (x=-1250..1380, z=1520..2250, avoiding Davis core & garage)
  populateHouseSector([-1250, -640, 180, 780, 1380], [1520, 1880, 2250], 'townhouse');
  // Emerald Palms Island Luxury Coastal Villas & Resort Estates
  populateHouseSector([4970, 5310, 5650, 5990, 6330], [-400, -40, 340, 720], 'villa');

  return {
    roads,
    intersections,
    waterBasins,
    bridges,
    piers,
    viaducts,
    ramps,
    skyscrapers,
    houses,
    hotels,
    commercials,
  };
}
