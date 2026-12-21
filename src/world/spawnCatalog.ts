import type { CityId } from '../all_world/mountAllWorld';
import { SAVED_GARAGE_CONFIG, type WorldZoneId } from './worldLayout';

export type GameModeId = 'levels' | 'single' | 'online';

export type SpawnDestination =
  | { kind: 'zone'; zoneId: WorldZoneId; cityId?: CityId; areaLabel?: string }
  | {
      kind: 'coords';
      x: number;
      z: number;
      yaw?: number;
      areaLabel: string;
      cityId?: CityId;
    };

export interface SpawnLocationSpec {
  id: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  category: 'single' | 'levels' | 'both';
  /** Pre-captured real in-engine 3D screenshot of this exact spot/building. */
  previewImage: string;
  destination: SpawnDestination;
  previewCam: {
    x: number;
    y: number;
    z: number;
    tx: number;
    ty: number;
    tz: number;
    fov?: number;
    zoneId?: WorldZoneId;
  };
}

export interface ModeCardPreviewSpec {
  id: GameModeId;
  previewImage: string;
  cityId: CityId;
  previewCam: {
    x: number;
    y: number;
    z: number;
    tx: number;
    ty: number;
    tz: number;
    fov?: number;
  };
}

export interface LevelChallengeSpec {
  id: string;
  index: number;
  title: string;
  objective: string;
  spawnId: string;
  previewImage: string;
  destination: SpawnDestination;
}

/**
 * Real in-engine 3D shots of distinct iconic locations for the 3-card
 * SELECT GAME MODE screen (never reused reference screenshots or fake SVGs).
 */
export const MODE_CARD_PREVIEWS: Record<GameModeId, ModeCardPreviewSpec> = {
  levels: {
    id: 'levels',
    previewImage: '/assets/previews/mode_levels.jpg',
    cityId: 'garage',
    previewCam: {
      x: -162,
      y: 6.5,
      z: 92,
      tx: -182,
      ty: 4.5,
      tz: 178,
      fov: 50,
    },
  },
  single: {
    id: 'single',
    previewImage: '/assets/previews/mode_single.jpg',
    cityId: 'nyc',
    previewCam: {
      x: 478,
      y: 8.5,
      z: 315,
      tx: 693,
      ty: 135,
      tz: 370,
      fov: 54,
    },
  },
  online: {
    id: 'online',
    previewImage: '/assets/previews/mode_online.jpg',
    cityId: 'ocean-drive',
    previewCam: {
      x: 10,
      y: 8.5,
      z: 56,
      tx: -24,
      ty: 7.5,
      tz: -18,
      fov: 50,
    },
  },
};

export const SPAWN_LOCATIONS: readonly SpawnLocationSpec[] = [
  {
    id: 'nyc',
    title: 'Midtown NYC',
    shortTitle: 'CITY',
    subtitle: 'West 42nd St · Bank of America Tower',
    category: 'both',
    previewImage: '/assets/previews/spawn_nyc.jpg',
    destination: {
      kind: 'coords',
      x: 6.3,
      z: 50.9,
      yaw: -2.072,
      areaLabel: 'Midtown NYC',
      cityId: 'nyc',
    },
    previewCam: {
      x: 6.3,
      y: 12,
      z: 50.9,
      tx: 182,
      ty: 128,
      tz: 105,
      fov: 58,
    },
  },
  {
    id: 'garage',
    title: 'Garage',
    shortTitle: 'GARAGE',
    subtitle: 'Workshop & Driveway',
    category: 'both',
    previewImage: '/assets/previews/spawn_garage.jpg',
    destination: {
      kind: 'coords',
      x: SAVED_GARAGE_CONFIG.spawnOutside.x,
      z: SAVED_GARAGE_CONFIG.spawnOutside.z,
      yaw: 0,
      areaLabel: 'Garage',
      cityId: 'garage',
    },
    previewCam: {
      x: -172,
      y: 8.5,
      z: 96,
      tx: -181,
      ty: 4.5,
      tz: 178,
      fov: 52,
    },
  },
  {
    id: 'ocean-drive',
    title: 'Ocean Drive',
    shortTitle: 'OCEAN DR',
    subtitle: 'Art Deco Hotels & Promenade',
    category: 'both',
    previewImage: '/assets/previews/spawn_ocean-drive.jpg',
    destination: {
      kind: 'coords',
      x: -18,
      z: 24,
      yaw: 0,
      areaLabel: 'Ocean Drive',
      cityId: 'ocean-drive',
    },
    previewCam: {
      x: 6,
      y: 7.5,
      z: 48,
      tx: -26,
      ty: 7.5,
      tz: -22,
      fov: 54,
    },
  },
  {
    id: 'vanderbilt',
    title: 'One Vanderbilt',
    shortTitle: 'VANDERBILT',
    subtitle: 'East 42nd St · 400m Spire',
    category: 'both',
    previewImage: '/assets/previews/spawn_vanderbilt.jpg',
    destination: {
      kind: 'coords',
      x: 513.1,
      z: 332.2,
      yaw: -2.074,
      areaLabel: 'One Vanderbilt',
      cityId: 'nyc',
    },
    previewCam: {
      x: 513.1,
      y: 12,
      z: 332.2,
      tx: 693,
      ty: 148,
      tz: 370,
      fov: 58,
    },
  },
  {
    id: 'miami',
    title: 'Miami Beach',
    shortTitle: 'MIAMI',
    subtitle: 'Collins Ave & South Beach',
    category: 'both',
    previewImage: '/assets/previews/spawn_miami.jpg',
    destination: {
      kind: 'coords',
      x: 666.6,
      z: -157.8,
      yaw: 2.948,
      areaLabel: 'Miami Beach',
      cityId: 'miami',
    },
    previewCam: {
      x: 666.6,
      y: 11,
      z: -157.8,
      tx: 718,
      ty: 30,
      tz: -22,
      fov: 54,
    },
  },
  {
    id: 'rock-plaza',
    title: 'Rockefeller Plaza',
    shortTitle: 'ROCK PLAZA',
    subtitle: 'West 49th St · 30 Rock',
    category: 'both',
    previewImage: '/assets/previews/spawn_rock-plaza.jpg',
    destination: {
      kind: 'coords',
      x: 435.0,
      z: -355.3,
      yaw: -2.078,
      areaLabel: 'Rockefeller Plaza',
      cityId: 'nyc',
    },
    previewCam: {
      x: 435.0,
      y: 12,
      z: -355.3,
      tx: 620,
      ty: 108,
      tz: -297,
      fov: 56,
    },
  },
  {
    id: 'the-torch',
    title: 'The Torch',
    shortTitle: 'THE TORCH',
    subtitle: 'West 46th St · 325m Tower',
    category: 'both',
    previewImage: '/assets/previews/spawn_the-torch.jpg',
    destination: {
      kind: 'coords',
      x: -240.2,
      z: -457.8,
      yaw: -2.079,
      areaLabel: 'The Torch',
      cityId: 'nyc',
    },
    previewCam: {
      x: -240.2,
      y: 12,
      z: -457.8,
      tx: -102,
      ty: 118,
      tz: -329,
      fov: 56,
    },
  },
  {
    id: 'portofino',
    title: 'Portofino Tower',
    shortTitle: 'PORTOFINO',
    subtitle: 'South Pointe Waterfront',
    category: 'both',
    previewImage: '/assets/previews/spawn_portofino.jpg',
    destination: {
      kind: 'coords',
      x: 174.8,
      z: 1150.9,
      yaw: -1.795,
      areaLabel: 'Portofino Tower',
      cityId: 'miami',
    },
    previewCam: {
      x: 174.8,
      y: 12,
      z: 1150.9,
      tx: 353,
      ty: 68,
      tz: 1205,
      fov: 56,
    },
  },
  {
    id: 'penn-plaza',
    title: 'Penn Plaza',
    shortTitle: 'PENN PLAZA',
    subtitle: 'West 34th St · PENN 1',
    category: 'both',
    previewImage: '/assets/previews/spawn_penn-plaza.jpg',
    destination: {
      kind: 'coords',
      x: -601.5,
      z: 446.0,
      yaw: -2.066,
      areaLabel: 'Penn Plaza',
      cityId: 'nyc',
    },
    previewCam: {
      x: -601.5,
      y: 12,
      z: 446.0,
      tx: -496,
      ty: 96,
      tz: 557,
      fov: 56,
    },
  },
  {
    id: 'icon-bay',
    title: 'ICON Bay',
    shortTitle: 'ICON BAY',
    subtitle: '5th St · South Beach Towers',
    category: 'both',
    previewImage: '/assets/previews/spawn_icon-bay.jpg',
    destination: {
      kind: 'coords',
      x: -110.2,
      z: 475.5,
      yaw: 1.606,
      areaLabel: 'ICON Bay',
      cityId: 'miami',
    },
    previewCam: {
      x: -110.2,
      y: 12,
      z: 475.5,
      tx: -256,
      ty: 62,
      tz: 528,
      fov: 56,
    },
  },
  {
    id: 'arizona_driving',
    title: 'Arizona Driving Valley',
    shortTitle: 'ARIZONA',
    subtitle: 'Open Highway & Driving School Track',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'arizona_driving', cityId: 'nyc', areaLabel: 'Arizona Driving Valley' },
    previewCam: { x: -2920, y: 36, z: -200, tx: -2850, ty: 8, tz: -350, fov: 56, zoneId: 'arizona_driving' },
  },
  {
    id: 'bahrain_circuit',
    title: 'Bahrain GP Circuit',
    shortTitle: 'BAHRAIN GP',
    subtitle: 'International Racing Circuit',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'bahrain_circuit', cityId: 'nyc', areaLabel: 'Bahrain GP Circuit' },
    previewCam: { x: 2460, y: 34, z: 180, tx: 2580, ty: 8, tz: 0, fov: 56, zoneId: 'bahrain_circuit' },
  },
  {
    id: 'spa_circuit',
    title: 'Spa-Francorchamps GP',
    shortTitle: 'SPA GP',
    subtitle: '2022 Grand Prix Circuit',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'spa_circuit', cityId: 'nyc', areaLabel: 'Spa-Francorchamps GP' },
    previewCam: { x: 80, y: 38, z: 2660, tx: 200, ty: 8, tz: 2480, fov: 56, zoneId: 'spa_circuit' },
  },
  {
    id: 'nurburgring_gp',
    title: 'Nurburgring GP Circuit',
    shortTitle: 'NURBURGRING',
    subtitle: 'High-Speed German GP Circuit',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'nurburgring_gp', cityId: 'nyc', areaLabel: 'Nurburgring GP Circuit' },
    previewCam: { x: 1620, y: 36, z: -1920, tx: 1750, ty: 8, tz: -2080, fov: 56, zoneId: 'nurburgring_gp' },
  },
  {
    id: 'old_highway_cpm',
    title: 'Old Highway CPM',
    shortTitle: 'HIGHWAY CPM',
    subtitle: 'Classic Express Highway Strip',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'old_highway_cpm', cityId: 'nyc', areaLabel: 'Old Highway CPM' },
    previewCam: { x: -420, y: 24, z: -1580, tx: -350, ty: 6, tz: -1720, fov: 56, zoneId: 'old_highway_cpm' },
  },
  {
    id: 'old_parking_cpm',
    title: 'Classic Parking Plaza',
    shortTitle: 'PARKING CPM',
    subtitle: 'Multi-Bay Parking Compound',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'old_parking_cpm', cityId: 'nyc', areaLabel: 'Classic Parking Plaza' },
    previewCam: { x: 250, y: 20, z: 1180, tx: 320, ty: 6, tz: 1080, fov: 54, zoneId: 'old_parking_cpm' },
  },
  {
    id: 'miami_saints_city',
    title: 'Miami Saints District',
    shortTitle: 'MIAMI SAINTS',
    subtitle: 'South-East Downtown Grid',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'miami_saints_city', cityId: 'nyc', areaLabel: 'Miami Saints District' },
    previewCam: { x: 1380, y: 34, z: 1240, tx: 1480, ty: 10, tz: 1080, fov: 56, zoneId: 'miami_saints_city' },
  },
  {
    id: 'army_menu_map',
    title: 'Army Motor Compound',
    shortTitle: 'ARMY BASE',
    subtitle: 'Extreme Stunt & Driving Yard',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'army_menu_map', cityId: 'nyc', areaLabel: 'Army Motor Compound' },
    previewCam: { x: 750, y: 26, z: 1240, tx: 840, ty: 6, tz: 1120, fov: 54, zoneId: 'army_menu_map' },
  },
  {
    id: 'diner',
    title: 'Route 66 Diner',
    shortTitle: 'DINER',
    subtitle: 'North Boulevard Strip',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'diner', cityId: 'nyc', areaLabel: 'Route 66 Diner' },
    previewCam: { x: -290, y: 14, z: -910, tx: -240, ty: 5, tz: -980, fov: 52, zoneId: 'diner' },
  },
  {
    id: 'tacos',
    title: 'Taco Plaza',
    shortTitle: 'TACO PLAZA',
    subtitle: 'North Boulevard Commercial',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'tacos', cityId: 'nyc', areaLabel: 'Taco Plaza' },
    previewCam: { x: -20, y: 16, z: -890, tx: 40, ty: 5, tz: -980, fov: 52, zoneId: 'tacos' },
  },
  {
    id: 'laundry',
    title: 'Laundromat District',
    shortTitle: 'LAUNDRY',
    subtitle: 'North Boulevard Plaza',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'laundry', cityId: 'nyc', areaLabel: 'Laundromat District' },
    previewCam: { x: 310, y: 18, z: -860, tx: 400, ty: 6, tz: -980, fov: 54, zoneId: 'laundry' },
  },
  {
    id: 'burgerpiz',
    title: 'Burger & Pizza Strip',
    shortTitle: 'BURGER PIZ',
    subtitle: 'South Commercial Avenue',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'burgerpiz', cityId: 'nyc', areaLabel: 'Burger & Pizza Strip' },
    previewCam: { x: -580, y: 18, z: 1140, tx: -500, ty: 6, tz: 1040, fov: 54, zoneId: 'burgerpiz' },
  },
  {
    id: 'trailer_park',
    title: 'Trailer Park',
    shortTitle: 'TRAILER PARK',
    subtitle: 'South Neighborhood Lot',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'trailer_park', cityId: 'nyc', areaLabel: 'Trailer Park' },
    previewCam: { x: -140, y: 16, z: 1120, tx: -80, ty: 5, tz: 1040, fov: 54, zoneId: 'trailer_park' },
  },
  {
    id: 'gas_station_lowpoly',
    title: 'Highway Fuel Station',
    shortTitle: 'FUEL STATION',
    subtitle: 'North Row Service Stop',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'gas_station_lowpoly', cityId: 'nyc', areaLabel: 'Highway Fuel Station' },
    previewCam: { x: -500, y: 12, z: -920, tx: -460, ty: 4, tz: -980, fov: 52, zoneId: 'gas_station_lowpoly' },
  },
  {
    id: 'tower_building',
    title: 'North Brick Tower',
    shortTitle: 'BRICK TOWER',
    subtitle: 'North Boulevard High-Rise',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'tower_building', cityId: 'nyc', areaLabel: 'North Brick Tower' },
    previewCam: { x: -690, y: 20, z: -920, tx: -640, ty: 8, tz: -980, fov: 54, zoneId: 'tower_building' },
  },
  {
    id: 'basalt_house',
    title: 'Basalt Residence',
    shortTitle: 'BASALT HOUSE',
    subtitle: 'East Architectural Estates',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'basalt_house', cityId: 'nyc', areaLabel: 'Basalt Residence' },
    previewCam: { x: 960, y: 18, z: -460, tx: 1060, ty: 6, tz: -560, fov: 52, zoneId: 'basalt_house' },
  },
  {
    id: 'canopy_conservatory',
    title: 'Canopy Conservatory',
    shortTitle: 'CANOPY',
    subtitle: 'East Botanical Gallery',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'canopy_conservatory', cityId: 'nyc', areaLabel: 'Canopy Conservatory' },
    previewCam: { x: 1000, y: 16, z: -170, tx: 1060, ty: 5, tz: -240, fov: 52, zoneId: 'canopy_conservatory' },
  },
  {
    id: 'onyx_gallery',
    title: 'Onyx Gallery House',
    shortTitle: 'ONYX GALLERY',
    subtitle: 'East Modern Residence',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'onyx_gallery', cityId: 'nyc', areaLabel: 'Onyx Gallery House' },
    previewCam: { x: 995, y: 16, z: 25, tx: 1060, ty: 5, tz: -40, fov: 52, zoneId: 'onyx_gallery' },
  },
  {
    id: 'walnut_gallery',
    title: 'Walnut Gallery',
    shortTitle: 'WALNUT',
    subtitle: 'East Estates Boulevard',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'walnut_gallery', cityId: 'nyc', areaLabel: 'Walnut Gallery' },
    previewCam: { x: 995, y: 16, z: 230, tx: 1060, ty: 5, tz: 160, fov: 52, zoneId: 'walnut_gallery' },
  },
  {
    id: 'rawlings_conservatory',
    title: 'Rawlings Conservatory',
    shortTitle: 'RAWLINGS',
    subtitle: 'Historic Glass Pavilion',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'rawlings_conservatory', cityId: 'nyc', areaLabel: 'Rawlings Conservatory' },
    previewCam: { x: 995, y: 18, z: 455, tx: 1060, ty: 6, tz: 380, fov: 52, zoneId: 'rawlings_conservatory' },
  },
  {
    id: 'copperleaf_cottage',
    title: 'Copperleaf Cottage',
    shortTitle: 'COPPERLEAF',
    subtitle: 'East Outer Estates',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'copperleaf_cottage', cityId: 'nyc', areaLabel: 'Copperleaf Cottage' },
    previewCam: { x: 1380, y: 18, z: -420, tx: 1480, ty: 5, tz: -520, fov: 52, zoneId: 'copperleaf_cottage' },
  },
  {
    id: 'ribbon_valley',
    title: 'Ribbon Valley Pavilion',
    shortTitle: 'RIBBON VALLEY',
    subtitle: 'East Architectural Park',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'ribbon_valley', cityId: 'nyc', areaLabel: 'Ribbon Valley Pavilion' },
    previewCam: { x: 1360, y: 20, z: 40, tx: 1480, ty: 6, tz: -80, fov: 54, zoneId: 'ribbon_valley' },
  },
  {
    id: 'ronan_sketchup',
    title: 'Ronan Estates',
    shortTitle: 'RONAN',
    subtitle: 'East Grand Outer Ave',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'ronan_sketchup', cityId: 'nyc', areaLabel: 'Ronan Estates' },
    previewCam: { x: 1370, y: 20, z: 460, tx: 1480, ty: 7, tz: 360, fov: 54, zoneId: 'ronan_sketchup' },
  },
  {
    id: 'model_pack',
    title: 'Signal Crossing Strip',
    shortTitle: 'CROSSING',
    subtitle: 'East North Boulevard Link',
    category: 'both',
    previewImage: '',
    destination: { kind: 'zone', zoneId: 'model_pack', cityId: 'nyc', areaLabel: 'Signal Crossing Strip' },
    previewCam: { x: 840, y: 14, z: -920, tx: 900, ty: 4, tz: -980, fov: 52, zoneId: 'model_pack' },
  },
];

const byId = new Map<string, SpawnLocationSpec>(SPAWN_LOCATIONS.map((s) => [s.id, s]));

function makeLevel(
  index: number,
  id: string,
  title: string,
  objective: string,
  spawnId: string,
): LevelChallengeSpec {
  const loc = byId.get(spawnId) ?? SPAWN_LOCATIONS[0];
  return {
    id,
    index,
    title,
    objective,
    spawnId,
    previewImage: loc.previewImage,
    destination: {
      ...loc.destination,
      areaLabel: `${loc.title} · Lv.${index}`,
    },
  };
}

export const LEVEL_CHALLENGES: readonly LevelChallengeSpec[] = [
  makeLevel(1, 'lv_garage', 'Garage Rollout', 'Pull onto the avenue cleanly', 'garage'),
  makeLevel(2, 'lv_midtown', '42nd St Cruise', 'Run Midtown toward the tower', 'nyc'),
  makeLevel(3, 'lv_ocean', 'Deco Strip', 'Cruise past the Ocean Drive hotels', 'ocean-drive'),
  makeLevel(4, 'lv_vanderbilt', 'Vanderbilt Spire', 'Navigate the skyscraper canyon', 'vanderbilt'),
  makeLevel(5, 'lv_miami', 'Collins Avenue', 'Line up on South Beach palm lane', 'miami'),
  makeLevel(6, 'lv_rock', 'Rockefeller Run', 'Sweep through West 49th Street', 'rock-plaza'),
  makeLevel(7, 'lv_portofino', 'South Pointe', 'Reach the waterfront high-rises', 'portofino'),
  makeLevel(8, 'lv_icon', 'ICON Approach', 'Master the 5th Street boulevard', 'icon-bay'),
];

const COMPLETED_LEVELS_KEY = 'garage_drive_completed_levels_v1';

export function getCompletedLevelIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(COMPLETED_LEVELS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = new Set(LEVEL_CHALLENGES.map((l) => l.id));
    return parsed.filter((id): id is string => typeof id === 'string' && valid.has(id));
  } catch {
    return [];
  }
}

const completedLevelListeners = new Set<() => void>();

export function markLevelCompleted(levelId: string): string[] {
  const prev = getCompletedLevelIds();
  if (prev.includes(levelId)) return prev;
  const next = [...prev, levelId];
  try {
    window.localStorage.setItem(COMPLETED_LEVELS_KEY, JSON.stringify(next));
  } catch {
    // Ignore restricted storage
  }
  completedLevelListeners.forEach((cb) => cb());
  return next;
}

export function setCompletedLevelIds(ids: unknown): string[] {
  if (typeof window === 'undefined') return [];
  const valid = new Set(LEVEL_CHALLENGES.map((l) => l.id));
  const clean = Array.isArray(ids)
    ? Array.from(new Set(ids.filter((id): id is string => typeof id === 'string' && valid.has(id))))
    : [];
  try {
    window.localStorage.setItem(COMPLETED_LEVELS_KEY, JSON.stringify(clean));
  } catch {
    // Ignore restricted storage
  }
  completedLevelListeners.forEach((cb) => cb());
  return clean;
}

export function subscribeCompletedLevels(cb: () => void): () => void {
  completedLevelListeners.add(cb);
  return () => {
    completedLevelListeners.delete(cb);
  };
}

const PREVIEW_STORAGE_KEY = 'garage_drive_previews_v2';
const previewMap = new Map<string, string>();
const listeners = new Set<() => void>();
let hydrated = false;

function hydrateFromStorage(): void {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(PREVIEW_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, string>;
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.startsWith('data:image/')) {
        previewMap.set(k, v);
      }
    }
  } catch {
    // Ignore storage read errors in restricted WebViews
  }
}

function persistToStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const obj: Record<string, string> = {};
    previewMap.forEach((v, k) => {
      obj[k] = v;
    });
    window.localStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore quota limits cleanly
  }
}

export function getStoredStreetPreview(id: string): string | null {
  hydrateFromStorage();
  return previewMap.get(id) ?? byId.get(id)?.previewImage ?? null;
}

export function getAllStoredStreetPreviews(): Record<string, string> {
  hydrateFromStorage();
  const out: Record<string, string> = {};
  for (const loc of SPAWN_LOCATIONS) {
    out[loc.id] = loc.previewImage;
  }
  previewMap.forEach((v, k) => {
    out[k] = v;
  });
  return out;
}

export function setStoredStreetPreview(id: string, dataUrl: string): void {
  hydrateFromStorage();
  if (!dataUrl.startsWith('data:image/')) return;
  previewMap.set(id, dataUrl);
  persistToStorage();
  listeners.forEach((cb) => cb());
}

export function subscribeStreetPreviews(cb: () => void): () => void {
  hydrateFromStorage();
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
