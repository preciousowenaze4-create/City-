import * as THREE from 'three';
import {
  getGaragePadFloorY,
  mountAllWorld,
  type AllWorldHandle,
  type AllWorldMinimapSnapshot,
  type CityId,
  type KnockedPropHit,
} from '../all_world/mountAllWorld';
import type { CarWashFrameState } from './carWashManager';
import {
  DAVIS_ORIGIN_LAT,
  DAVIS_ORIGIN_LON,
  DAVIS_TILE_X,
  DAVIS_TILE_Y,
  DATA_ZOOM,
  GeoFrame,
  type Rect2D,
  type Vec2Tuple,
} from './openWorldGeo';
import {
  type OpenGeoWorldCityEntry,
  type StreamedOpenGeoWorldSector,
} from './openGeoWorldTiles';
import {
  describeCameraContext,
  SAVED_GARAGE_CONFIG,
  terrainHeightAt,
} from './worldLayout';
import type { GasStationFrameResult } from './gasStationManager';
import { findNearestGasStationSite } from './gasStationSites';

export const SIDEWALK_Y = 0.14;
export const ROAD_DECK_Y = 0.03;
export type GroundSurface = 'road' | 'sidewalk' | 'grass' | 'gravel' | 'water';

export interface ProjectedBuilding {
  id: number;
  outer: Vec2Tuple[];
  holes: Vec2Tuple[][];
  bbox: Rect2D;
  cx: number;
  cz: number;
  area: number;
  type: string;
  name?: string;
  amenity?: string;
  colour?: string;
  tagLevels?: number;
  tagH?: number;
}

export interface ProjectedRoad {
  id: number;
  t: string;
  kind: 'car' | 'service' | 'path';
  p: Vec2Tuple[];
  bbox: Rect2D;
  hw: number;
  n?: string;
  ow: boolean;
  lanes: number;
  sw: string;
  swl?: string;
  swr?: string;
  swb?: string;
  sv?: string;
  br: boolean;
}

export interface ProjectedArea {
  k: string;
  o: Vec2Tuple[];
  i: Vec2Tuple[][];
  bbox: Rect2D;
  n?: string;
}

export interface ProjectedTree {
  x: number;
  z: number;
  conifer: boolean;
  scale: number;
}

export interface DynamicObstacleProvider {
  circles: () => Array<{ x: number; z: number; r: number }>;
}

export interface ExtraTerrainProvider {
  groundAt: (x: number, z: number, hintY?: number) => number | null;
  surfaceAt?: (x: number, z: number, hintY?: number) => GroundSurface | null;
  resolveCircle: (x: number, z: number, r: number, carY?: number) => [number, number];
}

export interface OpenWorldMapData {
  tileSpan: number;
  tileRect: Rect2D;
  areas: readonly ProjectedArea[];
  roads: readonly ProjectedRoad[];
  buildings: readonly ProjectedBuilding[];
  gridMinT: number;
  gridMaxT: number;
  ogwSectors: readonly StreamedOpenGeoWorldSector[];
  sfReady: boolean;
  allWorldMap?: AllWorldMinimapSnapshot | null;
}

export interface OpenWorldStateHandle {
  cityId: CityId;
  root: THREE.Group;
  tileSpan: number;
  baseRect: Rect2D;
  getSpawnPoint: () => { x: number; z: number; yaw: number };
  snapToRoad?: (
    x: number,
    z: number,
    preferredYaw?: number,
    maxRadius?: number,
  ) => { x: number; z: number; yaw: number } | null;
  warmAt?: (x: number, z: number, budgetMs?: number) => { pending: number; building: number };
  ensureRegionReady?: (
    targetCityId: CityId,
    onProgress?: (fraction: number, label?: string) => void,
  ) => Promise<void>;
  update: (
    dt: number,
    elapsed: number,
    focusX: number,
    focusZ: number,
    pauseBgStreaming?: boolean,
    renderDistance?: number,
    propsDistance?: number,
  ) => void;
  updateGasStations?: (
    dt: number,
    carX: number,
    carZ: number,
    carSpeedKmh: number,
    fuelPortWorld: THREE.Vector3 | null,
    fuelPortNormal: THREE.Vector3 | null,
    isRefueling: boolean,
    carYaw?: number,
    resolveFuelPortToward?: (
      pumpWorld: THREE.Vector3,
      outPos: THREE.Vector3,
      outNormal: THREE.Vector3,
    ) => boolean,
  ) => GasStationFrameResult;
  updateCarWashes?: (
    dt: number,
    elapsed: number,
    carX: number,
    carZ: number,
    carSpeedKmh: number,
    dirtLevelPct: number,
    muted?: boolean,
  ) => CarWashFrameState;
  startCarWash?: (carX: number, carZ: number) => boolean;
  groundAt: (x: number, z: number, hintY?: number) => number;
  surfaceAt: (x: number, z: number, hintY?: number) => GroundSurface;
  onRoad: (x: number, z: number, pad?: number) => boolean;
  onSidewalk: (x: number, z: number) => boolean;
  resolveCircle: (x: number, z: number, r: number, ignore?: DynamicObstacleProvider | null, carY?: number) => [number, number];
  tryKnockPropAt?: (
    x: number,
    z: number,
    r: number,
    velX: number,
    velZ: number,
    carY?: number,
  ) => KnockedPropHit | null;
  nearestRoad: (x: number, z: number, maxD?: number) => { road: ProjectedRoad; x: number; z: number; d: number } | null;
  describeLocation: (x: number, z: number) => string;
  getCarRoadsNear: (x: number, z: number, radius: number) => ProjectedRoad[];
  addObstacle: (obs: DynamicObstacleProvider) => void;
  removeObstacle: (obs: DynamicObstacleProvider) => void;
  loadOpenGeoWorldCity: (city: OpenGeoWorldCityEntry, sectorId?: string) => Promise<StreamedOpenGeoWorldSector>;
  setExtraTerrainProvider: (provider: ExtraTerrainProvider | null) => void;
  syncTimeOfDay?: (hours: number) => void;
  setSize?: (width: number, height: number, pixelRatio: number) => void;
  setVisible?: (visible: boolean) => void;
  getMapRenderData: () => OpenWorldMapData;
  dispose: () => void;
}

export async function createOpenWorldState(options: {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  camera: THREE.Camera;
  maxAnisotropy: number;
  isIOS: boolean;
  isMobile: boolean;
  isSoftwareGl: boolean;
  isSmartTv?: boolean;
  initialTimeOfDay?: number;
  cityId?: CityId;
  initialSpawn?: { x: number; z: number; yaw?: number };
  onProgress?: (fraction: number, label?: string) => void;
  onMapDataUpdated?: () => void;
}): Promise<OpenWorldStateHandle> {
  const root = new THREE.Group();
  root.name = 'AllWorldOpenStateRoot';
  const cityId: CityId = options.cityId ?? 'garage';
  const hasGarage = cityId === 'garage';

  const frame = new GeoFrame(DAVIS_ORIGIN_LAT, DAVIS_ORIGIN_LON);
  const baseRect = frame.tileRect(DATA_ZOOM, DAVIS_TILE_X, DAVIS_TILE_Y);
  const tileSpan = baseRect.maxX - baseRect.minX;

  let extraTerrain: ExtraTerrainProvider | null = null;
  const obstacles = new Set<DynamicObstacleProvider>();

  const allWorld: AllWorldHandle = await mountAllWorld({
    scene: options.scene,
    renderer: options.renderer,
    camera: options.camera,
    maxAnisotropy: options.maxAnisotropy,
    isIOS: options.isIOS,
    isMobile: options.isMobile,
    isSoftwareGl: options.isSoftwareGl,
    isSmartTv: options.isSmartTv,
    initialTimeOfDay: options.initialTimeOfDay ?? 12.5,
    cityId,
    initialSpawn: options.initialSpawn,
    onProgress: options.onProgress,
    onMapUpdated: options.onMapDataUpdated,
  });

  // All open world environment meshes and houses remain visible for the active city
  root.visible = true;
  allWorld.setVisible(true);

  options.onMapDataUpdated?.();

  const isInsideCpmGarageBay = (x: number, z: number, margin = 0): boolean => {
    if (!hasGarage) return false;
    const b = SAVED_GARAGE_CONFIG.clearBounds;
    return (
      x >= b.minX - margin &&
      x <= b.maxX + margin &&
      z >= b.minZ - margin &&
      z <= b.maxZ + margin
    );
  };

  const groundAt = (x: number, z: number, hintY?: number): number => {
    if (hasGarage) {
      const garageY = getGaragePadFloorY(x, z, 2);
      if (garageY !== null) {
        return garageY;
      }
    }
    const extraH = extraTerrain?.groundAt(x, z, hintY);
    if (extraH !== null && extraH !== undefined) {
      return extraH;
    }
    const worldH = allWorld.groundAt(x, z, hintY);
    if (worldH !== null && worldH !== undefined) {
      return worldH;
    }
    const th = terrainHeightAt(x, z);
    return th >= 0 ? 0 : th;
  };

  const surfaceAt = (x: number, z: number, hintY?: number): GroundSurface => {
    const extraSurface = extraTerrain?.surfaceAt?.(x, z, hintY);
    if (extraSurface) return extraSurface;
    const extraH = extraTerrain?.groundAt(x, z, hintY);
    if (extraH !== null && extraH !== undefined) return 'road';
    if (isInsideCpmGarageBay(x, z, 12)) return 'road';
    const worldSurface = allWorld.surfaceAt(x, z, hintY);
    if (worldSurface) return worldSurface;
    const th = terrainHeightAt(x, z);
    if (th < -0.55) return 'water';
    return 'grass';
  };

  const resolveCircle = (
    x: number,
    z: number,
    r: number,
    ignore: DynamicObstacleProvider | null = null,
    carY?: number,
  ): [number, number] => {
    let cx = x;
    let cz = z;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;

      for (const ob of obstacles) {
        if (ob === ignore) continue;
        const circles = ob.circles();
        for (let i = 0; i < circles.length; i++) {
          const c = circles[i];
          const dx = cx - c.x;
          const dz = cz - c.z;
          const d = Math.hypot(dx, dz);
          const minD = r + c.r;
          if (d < minD) {
            const inv = 1 / (d || 1e-5);
            cx = c.x + dx * inv * minD;
            cz = c.z + dz * inv * minD;
            moved = true;
          }
        }
      }

      const [ax, az] = allWorld.resolveCircle(cx, cz, r, carY);
      if (ax !== cx || az !== cz) {
        cx = ax;
        cz = az;
        moved = true;
      }

      if (extraTerrain) {
        const [ex, ez] = extraTerrain.resolveCircle(cx, cz, r, carY);
        if (ex !== cx || ez !== cz) {
          cx = ex;
          cz = ez;
          moved = true;
        }
      }

      if (!moved) break;
    }
    return [cx, cz];
  };

  return {
    cityId,
    root,
    tileSpan,
    baseRect,
    getSpawnPoint: () => allWorld.getSpawnPoint(),
    snapToRoad: (x: number, z: number, preferredYaw?: number, maxRadius?: number) =>
      allWorld.snapToRoad?.(x, z, preferredYaw, maxRadius) ?? null,
    warmAt: (x: number, z: number, budgetMs?: number) =>
      allWorld.warmAt?.(x, z, budgetMs) ?? { pending: 0, building: 0 },
    ensureRegionReady: (targetCityId: CityId, onProgress?: (fraction: number, label?: string) => void) =>
      allWorld.ensureRegionReady?.(targetCityId, onProgress) ?? Promise.resolve(),
    update: (
      dt: number,
      elapsed: number,
      _focusX: number,
      _focusZ: number,
      pauseBgStreaming = false,
    ) => {
      if (pauseBgStreaming) return;
      allWorld.update(dt, elapsed, options.camera);
    },
    updateGasStations: (
      dt: number,
      carX: number,
      carZ: number,
      carSpeedKmh: number,
      fuelPortWorld: THREE.Vector3 | null,
      fuelPortNormal: THREE.Vector3 | null,
      isRefueling: boolean,
      carYaw?: number,
      resolveFuelPortToward?: (
        pumpWorld: THREE.Vector3,
        outPos: THREE.Vector3,
        outNormal: THREE.Vector3,
      ) => boolean,
    ): GasStationFrameResult => {
      if (allWorld.updateGasStations) {
        return allWorld.updateGasStations(
          dt,
          carX,
          carZ,
          carSpeedKmh,
          fuelPortWorld,
          fuelPortNormal,
          isRefueling,
          carYaw,
          resolveFuelPortToward,
        );
      }
      const nearest = findNearestGasStationSite(carX, carZ);
      return {
        nearestStationName: nearest.site.shortLabel,
        nearestStationDistM: Math.round(nearest.distanceM),
        nearBay: null,
        parkHint: null,
      };
    },
    updateCarWashes: (
      dt: number,
      elapsed: number,
      carX: number,
      carZ: number,
      carSpeedKmh: number,
      dirtLevelPct: number,
      muted = false,
    ): CarWashFrameState => {
      if (allWorld.updateCarWashes) {
        return allWorld.updateCarWashes(dt, elapsed, carX, carZ, carSpeedKmh, dirtLevelPct, muted);
      }
      return {
        nearCarWash: false,
        insideCarWash: false,
        canWash: false,
        isWashing: false,
        washProgress01: 0,
        washLocked: false,
        nearestSiteId: 'nyc_wash',
        nearestSiteLabel: 'Car Wash',
        nearestSiteDistM: 9999,
        washCompletedJustNow: false,
      };
    },
    startCarWash: (carX: number, carZ: number): boolean =>
      allWorld.startCarWash ? allWorld.startCarWash(carX, carZ) : false,
    groundAt,
    surfaceAt,
    onRoad: (x: number, z: number, pad = 0) => {
      if (isInsideCpmGarageBay(x, z, 12 + pad)) return true;
      return surfaceAt(x, z) === 'road';
    },
    onSidewalk: (x: number, z: number) => surfaceAt(x, z) === 'sidewalk',
    resolveCircle,
    tryKnockPropAt: (x, z, r, velX, velZ, carY) =>
      allWorld.tryKnockPropAt?.(x, z, r, velX, velZ, carY) ?? null,
    nearestRoad: () => null,
    describeLocation: (x: number, z: number) => {
      if (isInsideCpmGarageBay(x, z, 12)) return 'Garage';
      return allWorld.describeLocation(x, z) || describeCameraContext(x, z);
    },
    getCarRoadsNear: () => [],
    addObstacle: (obs: DynamicObstacleProvider) => {
      obstacles.add(obs);
    },
    removeObstacle: (obs: DynamicObstacleProvider) => {
      obstacles.delete(obs);
    },
    loadOpenGeoWorldCity: async (city: OpenGeoWorldCityEntry, sectorId = 'allworld') => ({
      sectorId,
      cityId: city.id,
      cityName: city.name,
      country: city.country,
      lat: city.lat,
      lon: city.lon,
      offsetX: 0,
      offsetZ: 0,
      radiusM: 0,
      rect: { ...baseRect },
      spawnX: SAVED_GARAGE_CONFIG.spawnOutside.x,
      spawnZ: SAVED_GARAGE_CONFIG.spawnOutside.z,
      spawnYaw: 0,
      areas: [],
      roads: [],
      buildings: [],
      trees: [],
    }),
    setExtraTerrainProvider: (provider: ExtraTerrainProvider | null) => {
      extraTerrain = provider;
    },
    syncTimeOfDay: (hours: number) => {
      allWorld.syncTimeOfDay(hours);
    },
    setSize: (width: number, height: number, pixelRatio: number) => {
      allWorld.setSize(width, height, pixelRatio);
    },
    setVisible: (visible: boolean) => {
      root.visible = visible;
      allWorld.setVisible(visible);
    },
    getMapRenderData: () => ({
      tileSpan,
      tileRect: baseRect,
      areas: [],
      roads: [],
      buildings: [],
      gridMinT: 0,
      gridMaxT: 0,
      ogwSectors: [],
      sfReady: true,
      allWorldMap: allWorld.getMinimapSnapshot(),
    }),
    dispose: () => {
      allWorld.dispose();
    },
  };
}
