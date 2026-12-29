export type CarWashVariant = 'big_city_zones' | 'hq_city_block';

export interface CarWashSiteSpec {
  id:
    | 'nyc_wash'
    | 'metropolis_wash'
    | 'ocean_wash'
    | 'miami_wash'
    | 'portofino_wash'
    | 'rise_wash';
  label: string;
  shortLabel: string;
  variant: CarWashVariant;
  remoteUrl: string;
  /** World X/Z placement for the GLB root (bay center sits at local x=0, z=-10.5). */
  x: number;
  z: number;
  rotY: number;
  /** Flat connector bridge/approach road linking the nearest city road to the wash bay. */
  roadStartX: number;
  roadStartZ: number;
  roadEndX: number;
  roadEndZ: number;
  roadWidth: number;
  /** Ground pad size underneath the wash site (drivable even before remote GLB finishes streaming). */
  padWidth: number;
  padDepth: number;
  /** Local tunnel center inside both uploaded GLBs (verified from `brush` mesh bounds). */
  bayLocalX: number;
  bayLocalZ: number;
  bayLocalY: number;
  /** True when the remote GLB carries the `zones` Buy/Sell/guide animation clip. */
  hasZonesAnimation: boolean;
}

export const BIG_CITY_ZONES_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/gas%20station/big_city_zones.glb';
export const HQ_CITY_BLOCK_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/gas%20station/hq_city_block.glb';

export const CAR_WASH_DURATION_SEC = 6.5;
export const CAR_WASH_BAY_HALF_WIDTH_M = 4.6;
export const CAR_WASH_BAY_HALF_LENGTH_M = 7.6;

/**
 * 6 Car Wash sites spread across all 6 playable cities (alternating both uploaded GLB variants)
 * with flat asphalt connector bridges/approach roads tying each bay into the city road network.
 */
export const CAR_WASH_SITES: readonly CarWashSiteSpec[] = [
  {
    id: 'nyc_wash',
    label: 'Midtown NYC · Auto Wash Plaza',
    shortLabel: 'Midtown Wash',
    variant: 'big_city_zones',
    remoteUrl: BIG_CITY_ZONES_URL,
    x: -140,
    z: -185,
    rotY: 0,
    roadStartX: 6,
    roadStartZ: 50,
    roadEndX: -140,
    roadEndZ: -174,
    roadWidth: 16,
    padWidth: 68,
    padDepth: 68,
    bayLocalX: 0,
    bayLocalZ: -10.5,
    bayLocalY: 0,
    hasZonesAnimation: true,
  },
  {
    id: 'metropolis_wash',
    label: 'Metropolis · HQ Wash Block',
    shortLabel: 'Metropolis Wash',
    variant: 'hq_city_block',
    remoteUrl: HQ_CITY_BLOCK_URL,
    x: 1960,
    z: 325,
    rotY: Math.PI,
    roadStartX: 1960,
    roadStartZ: 220,
    roadEndX: 1960,
    roadEndZ: 315,
    roadWidth: 16,
    padWidth: 62,
    padDepth: 62,
    bayLocalX: 0,
    bayLocalZ: -10.5,
    bayLocalY: 0,
    hasZonesAnimation: false,
  },
  {
    id: 'ocean_wash',
    label: 'Ocean Drive · Coastal Car Wash',
    shortLabel: 'Ocean Wash',
    variant: 'big_city_zones',
    remoteUrl: BIG_CITY_ZONES_URL,
    x: -1565,
    z: 24,
    rotY: Math.PI / 2,
    roadStartX: -1698,
    roadStartZ: 24,
    roadEndX: -1575,
    roadEndZ: 24,
    roadWidth: 16,
    padWidth: 68,
    padDepth: 68,
    bayLocalX: 0,
    bayLocalZ: -10.5,
    bayLocalY: 0,
    hasZonesAnimation: true,
  },
  {
    id: 'miami_wash',
    label: 'Miami Beach · Express Auto Spa',
    shortLabel: 'Miami Wash',
    variant: 'hq_city_block',
    remoteUrl: HQ_CITY_BLOCK_URL,
    x: 785,
    z: -2495,
    rotY: -Math.PI / 2,
    roadStartX: 667,
    roadStartZ: -2558,
    roadEndX: 775,
    roadEndZ: -2495,
    roadWidth: 16,
    padWidth: 62,
    padDepth: 62,
    bayLocalX: 0,
    bayLocalZ: -10.5,
    bayLocalY: 0,
    hasZonesAnimation: false,
  },
  {
    id: 'portofino_wash',
    label: 'Portofino · Waterfront Car Wash',
    shortLabel: 'Portofino Wash',
    variant: 'big_city_zones',
    remoteUrl: BIG_CITY_ZONES_URL,
    x: 315,
    z: -1195,
    rotY: 0,
    roadStartX: 175,
    roadStartZ: -1249,
    roadEndX: 315,
    roadEndZ: -1205,
    roadWidth: 16,
    padWidth: 68,
    padDepth: 68,
    bayLocalX: 0,
    bayLocalZ: -10.5,
    bayLocalY: 0,
    hasZonesAnimation: true,
  },
  {
    id: 'rise_wash',
    label: 'RISE GP · Pit Lane Wash Bay',
    shortLabel: 'RISE Wash',
    variant: 'hq_city_block',
    remoteUrl: HQ_CITY_BLOCK_URL,
    x: 708,
    z: 1130,
    rotY: -Math.PI / 2,
    roadStartX: 640,
    roadStartZ: 1130,
    roadEndX: 708,
    roadEndZ: 1130,
    roadWidth: 16,
    padWidth: 62,
    padDepth: 62,
    bayLocalX: 0,
    bayLocalZ: -10.5,
    bayLocalY: 0,
    hasZonesAnimation: false,
  },
] as const;

export function getCarWashBayWorldCenter(site: CarWashSiteSpec): { x: number; z: number } {
  const c = Math.cos(site.rotY);
  const s = Math.sin(site.rotY);
  return {
    x: site.x + site.bayLocalX * c + site.bayLocalZ * s,
    z: site.z - site.bayLocalX * s + site.bayLocalZ * c,
  };
}

export function findNearestCarWashSite(
  x: number,
  z: number,
): { site: CarWashSiteSpec; distanceM: number; bayX: number; bayZ: number } {
  let best = CAR_WASH_SITES[0];
  let bestDist = Infinity;
  let bestBayX = best.x;
  let bestBayZ = best.z;
  for (let i = 0; i < CAR_WASH_SITES.length; i++) {
    const s = CAR_WASH_SITES[i];
    const bay = getCarWashBayWorldCenter(s);
    const d = Math.hypot(x - bay.x, z - bay.z);
    if (d < bestDist) {
      bestDist = d;
      best = s;
      bestBayX = bay.x;
      bestBayZ = bay.z;
    }
  }
  return { site: best, distanceM: bestDist, bayX: bestBayX, bayZ: bestBayZ };
}

export interface CarWashBayCheck {
  insideBay: boolean;
  nearBay: boolean;
  canWash: boolean;
  distM: number;
}

export function evaluateCarWashBay(params: {
  carX: number;
  carZ: number;
  carSpeedKmh: number;
  site: CarWashSiteSpec;
}): CarWashBayCheck {
  const bay = getCarWashBayWorldCenter(params.site);
  const dx = params.carX - bay.x;
  const dz = params.carZ - bay.z;
  // Rotate world delta back into bay local space
  const c = Math.cos(-params.site.rotY);
  const s = Math.sin(-params.site.rotY);
  const lx = dx * c + dz * s;
  const lz = -dx * s + dz * c;
  const insideBay =
    Math.abs(lx) <= CAR_WASH_BAY_HALF_WIDTH_M &&
    Math.abs(lz) <= CAR_WASH_BAY_HALF_LENGTH_M;
  const nearBay =
    Math.abs(lx) <= CAR_WASH_BAY_HALF_WIDTH_M + 7.5 &&
    Math.abs(lz) <= CAR_WASH_BAY_HALF_LENGTH_M + 9.0;
  const stopped = Math.abs(params.carSpeedKmh) <= 10;
  return {
    insideBay,
    nearBay,
    canWash: nearBay && stopped,
    distM: Math.hypot(dx, dz),
  };
}
