import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  CUSTOM_DISTRICTS,
  describeCameraContext,
  DISTRICT_CONNECTING_ROADS,
  EXPANDED_WORLD_FOOTPRINT,
  OCEAN_DRIVE_WORLD_OFFSET,
  SAVED_GARAGE_CONFIG,
} from '../world/worldLayout';
import { GAS_STATION_SITES } from '../world/gasStationSites';
import {
  createGasStationManager,
  type GasStationFrameResult,
} from '../world/gasStationManager';
import {
  createCarWashManager,
  type CarWashFrameState,
} from '../world/carWashManager';
import {
  CAR_WASH_SITES,
  getCarWashBayWorldCenter,
} from '../world/carWashSites';
import { carAudioEngine } from '../world/carAudioEngine';
import {
  createKnockableRoadProps,
  generatePropsAlongRoadPolylines,
} from '../world/knockableRoadProps';
import {
  WORLD_VANTAGES,
  type CityId,
  type WorldVantageEntry,
} from '../world/spawnCatalog';
import { LIBRE_CORSA_TRACK_CENTER } from '../world/libreCorsaTrackMath';
import {
  cityIdToInitialStreamRegion,
  distToStreamRegionBounds,
  loadMapWorldRegion,
  loadOceanDriveRegion,
  loadRiseCircuitRegion,
  pushCircleOutAabb,
  type RegionLoadContext,
  type StreamedRegionHandle,
  type StreamRegionId,
} from './unifiedRegions';

export { WORLD_VANTAGES, type CityId, type WorldVantageEntry };

export interface AllWorldLandmark {
  name: string;
  x: number;
  z: number;
  h: number;
  color: string;
  group: string;
  district: string;
}

export interface AllWorldMinimapSnapshot {
  cityId: CityId;
  roads: Array<Array<[number, number]>>;
  roadClasses: string[];
  roadNames?: string[];
  buildings: Array<Array<[number, number]>>;
  land: Array<Array<[number, number]>>;
  parks: Array<Array<[number, number]>>;
  water?: Array<Array<[number, number]>>;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  landmarks: AllWorldLandmark[];
  oceanDriveOffsetX: number;
  miamiStartX: number;
  districtVantages: Array<{ id: string; label: string; x: number; z: number }>;
}

export type AllWorldSurfaceTag = 'road' | 'sidewalk' | 'grass' | 'gravel' | 'water';

export interface KnockedPropHit {
  type: string;
  kind: 'pole' | 'bollard' | 'hydrant' | 'cone' | 'barrier';
  hitX: number;
  hitY: number;
  hitZ: number;
  dragRatio: number;
  isMetallic?: boolean;
}

export interface AllWorldHandle {
  cityId: CityId;
  getSpawnPoint: () => { x: number; z: number; yaw: number };
  ensureRegionReady?: (
    targetCityId: CityId,
    onProgress?: (fraction: number, label?: string) => void,
  ) => Promise<void>;
  snapToRoad?: (
    x: number,
    z: number,
    preferredYaw?: number,
    maxRadius?: number,
  ) => { x: number; z: number; yaw: number } | null;
  warmAt?: (x: number, z: number, budgetMs?: number) => { pending: number; building: number };
  groundAt: (x: number, z: number, hintY?: number) => number | null;
  surfaceAt: (x: number, z: number, hintY?: number) => AllWorldSurfaceTag | null;
  resolveCircle: (x: number, z: number, r: number, carY?: number) => [number, number];
  tryKnockPropAt?: (
    x: number,
    z: number,
    r: number,
    velX: number,
    velZ: number,
    carY?: number,
  ) => KnockedPropHit | null;
  describeLocation: (x: number, z: number) => string;
  syncTimeOfDay: (hours: number) => void;
  setSize: (width: number, height: number, pixelRatio: number) => void;
  update: (dt: number, elapsed: number, camera: THREE.Camera | null) => void;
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
  getMinimapSnapshot: () => AllWorldMinimapSnapshot;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
}

// Bounding rectangle enclosing a single loaded standalone city world
export const ALL_WORLD_FOOTPRINT = EXPANDED_WORLD_FOOTPRINT;

export function isInsideAllWorldFootprint(x: number, z: number): boolean {
  return (
    x >= ALL_WORLD_FOOTPRINT.minX &&
    x <= ALL_WORLD_FOOTPRINT.maxX &&
    z >= ALL_WORLD_FOOTPRINT.minZ &&
    z <= ALL_WORLD_FOOTPRINT.maxZ
  );
}

/**
 * Exact analytic floor height of city_online_garage.glb transformed by SAVED_GARAGE_CONFIG
 * (center: (-180, 0.24, 144.0), rotY: 0, scale: 1.0):
 * - interior `City_checker` floor [-6..18, 45..69] and `City_pavers` courtyard [-34..36, -45..45] sit at local y = 0.03
 * - surrounding `City_asphalt` sits at local y = 0.012
 * Returns null outside the garage pad footprint.
 */
export function getGaragePadFloorY(x: number, z: number, pad = 0): number | null {
  const c = SAVED_GARAGE_CONFIG.center;
  const s = SAVED_GARAGE_CONFIG.scale;
  const lx = (x - c.x) / s;
  const lz = (z - c.z) / s;

  // Interior checkered floor: x in [-6.0, 18.0], z in [45.0, 69.0]
  if (lx >= -6.1 && lx <= 18.1 && lz >= 44.8 && lz <= 69.2) {
    return c.y + 0.03 * s;
  }
  // Exterior paver courtyard: x in [-34.0, 36.0], z in [-45.0, 45.0]
  if (lx >= -34.2 && lx <= 36.2 && lz >= -45.2 && lz <= 45.2) {
    return c.y + 0.03 * s;
  }
  const g = SAVED_GARAGE_CONFIG.clearBounds;
  if (x >= g.minX - pad && x <= g.maxX + pad && z >= g.minZ - pad && z <= g.maxZ + pad) {
    return c.y + 0.012 * s;
  }
  return null;
}

const STANDALONE_VANTAGES = WORLD_VANTAGES.map((v) => ({
  id: v.id,
  label: v.label,
  x: v.x,
  z: v.z,
}));

function buildCpmGarageWallColliders(): Array<{
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}> {
  const { center, scale } = SAVED_GARAGE_CONFIG;
  const toWorld = (lx0: number, lx1: number, lz0: number, lz1: number) => ({
    minX: center.x + scale * Math.min(lx0, lx1),
    maxX: center.x + scale * Math.max(lx0, lx1),
    minZ: center.z + scale * Math.min(lz0, lz1),
    maxZ: center.z + scale * Math.max(lz0, lz1),
    minY: -0.5,
    maxY: 10.5,
  });
  return [
    // Garage side & back walls
    toWorld(-6.6, -5.8, 44.5, 69.5),
    toWorld(17.8, 18.6, 44.5, 69.5),
    toWorld(-6.6, 18.6, 68.7, 69.6),
    // Front wings flanking GarageDoor (x in [-4.5, 8.5] at z = 44.88)
    toWorld(-6.6, -4.5, 44.5, 45.4),
    toWorld(8.5, 18.6, 44.5, 45.4),
    // Red two-post car lift columns
    toWorld(1.93, 2.54, 57.63, 58.38),
    toWorld(9.46, 10.07, 57.63, 58.38),
    // Interior carts, workbenches, tool chests & racks
    toWorld(-5.54, -4.46, 46.07, 47.13),
    toWorld(-5.0, -3.8, 48.1, 49.9),
    toWorld(-5.36, -4.64, 62.35, 64.35),
    toWorld(12.73, 16.17, 48.15, 49.15),
    toWorld(16.26, 17.34, 53.47, 55.93),
    toWorld(11.3, 12.7, 59.6, 60.4),
    toWorld(16.44, 17.16, 61.25, 63.35),
  ];
}

const STREAM_REGION_IDS: readonly StreamRegionId[] = [
  'nyc',
  'miami',
  'ocean-drive',
  'rise-circuit',
];

function defaultSpawnForCity(cityId: CityId): { x: number; z: number; yaw: number } {
  switch (cityId) {
    case 'garage':
      return {
        x: SAVED_GARAGE_CONFIG.spawnOutside.x,
        z: SAVED_GARAGE_CONFIG.spawnOutside.z,
        yaw: 0,
      };
    case 'metropolis':
      return { x: 2060, z: 0, yaw: 0 };
    case 'ocean-drive':
      return { x: OCEAN_DRIVE_WORLD_OFFSET.dx - 18, z: 24, yaw: 0 };
    case 'miami':
      return { x: 666.6, z: -2557.8, yaw: 2.948 };
    case 'rise-circuit':
      return { x: 169.1, z: 1620.0, yaw: 1.348 };
    case 'nyc':
    default:
      return { x: 6.3, z: 50.9, yaw: -2.072 };
  }
}

function pointNearSegmentSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) {
    return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const qx = ax + dx * t;
  const qz = az + dz * t;
  return (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
}

function isOnHighwayConnectorCorridor(x: number, z: number): boolean {
  for (let i = 0; i < DISTRICT_CONNECTING_ROADS.length; i++) {
    const seg = DISTRICT_CONNECTING_ROADS[i];
    const halfW = seg.lanes >= 4 ? 14 : 10.5;
    const maxDistSq = halfW * halfW;
    const pts = seg.points;
    for (let j = 0; j < pts.length - 1; j++) {
      if (
        pointNearSegmentSq(
          x,
          z,
          pts[j][0],
          pts[j][1],
          pts[j + 1][0],
          pts[j + 1][1],
        ) <= maxDistSq
      ) {
        return true;
      }
    }
  }
  // RISE GP north connector avenues & bypass aprons linking Midtown NYC south edge
  if (z >= 710 && z <= 1080 && (Math.abs(x - 588.9) <= 16 || Math.abs(x - 245.2) <= 16)) {
    return true;
  }
  // Ocean Drive exit ramp east of Lummus Park
  if (
    x >= OCEAN_DRIVE_WORLD_OFFSET.dx + 18 &&
    x <= OCEAN_DRIVE_WORLD_OFFSET.dx + 132 &&
    Math.abs(z - 24.4) <= 14
  ) {
    return true;
  }
  return false;
}

function buildConnectorRoadBridges(
  parent: THREE.Group,
  isSoftwareGl: boolean,
  isSmartTv: boolean,
): { dispose: () => void } {
  const bridgeGroup = new THREE.Group();
  bridgeGroup.name = 'UnifiedHighwayBridges';
  const bridgeDisposables: Array<{ dispose: () => void }> = [];
  const bridgeRoadMat = new THREE.MeshStandardMaterial({
    color: 0x333942,
    roughness: 0.9,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const bridgeEdgeMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const bridgeCenterMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
  bridgeDisposables.push(bridgeRoadMat, bridgeEdgeMat, bridgeCenterMat);

  const deckParts: THREE.BufferGeometry[] = [];
  const centerParts: THREE.BufferGeometry[] = [];
  const edgeParts: THREE.BufferGeometry[] = [];
  const _bMat = new THREE.Matrix4();
  const _bQuat = new THREE.Quaternion();
  const _bScale = new THREE.Vector3(1, 1, 1);
  const _bPos = new THREE.Vector3();
  const _bUp = new THREE.Vector3(0, 1, 0);

  for (const seg of DISTRICT_CONNECTING_ROADS) {
    const halfW = seg.lanes >= 4 ? 10.5 : 7.0;
    for (let i = 0; i < seg.points.length - 1; i++) {
      const [ax, az] = seg.points[i];
      const [bx, bz] = seg.points[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1) continue;
      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;
      const ang = Math.atan2(bx - ax, bz - az);
      _bQuat.setFromAxisAngle(_bUp, ang);

      const deckGeo = new THREE.PlaneGeometry(halfW * 2, len + 2);
      deckGeo.rotateX(-Math.PI / 2);
      _bMat.compose(_bPos.set(mx, 0.09, mz), _bQuat, _bScale);
      deckGeo.applyMatrix4(_bMat);
      deckParts.push(deckGeo);

      const stripeLen = Math.max(2, len - 2);
      const centerGeo = new THREE.PlaneGeometry(0.45, stripeLen);
      centerGeo.rotateX(-Math.PI / 2);
      _bMat.compose(_bPos.set(mx, 0.115, mz), _bQuat, _bScale);
      centerGeo.applyMatrix4(_bMat);
      centerParts.push(centerGeo);

      const edgeOffX = Math.cos(ang) * (halfW - 0.6);
      const edgeOffZ = -Math.sin(ang) * (halfW - 0.6);
      for (const s of [-1, 1]) {
        const edgeGeo = new THREE.PlaneGeometry(0.45, stripeLen);
        edgeGeo.rotateX(-Math.PI / 2);
        _bMat.compose(_bPos.set(mx + edgeOffX * s, 0.115, mz + edgeOffZ * s), _bQuat, _bScale);
        edgeGeo.applyMatrix4(_bMat);
        edgeParts.push(edgeGeo);
      }
    }
  }

  const mergedDeck = deckParts.length ? mergeGeometries(deckParts, false) : null;
  for (const g of deckParts) g.dispose();
  if (mergedDeck) {
    const deckMesh = new THREE.Mesh(mergedDeck, bridgeRoadMat);
    deckMesh.name = 'UnifiedHighwayDeck';
    deckMesh.receiveShadow = !isSoftwareGl && !isSmartTv;
    bridgeGroup.add(deckMesh);
    bridgeDisposables.push(mergedDeck);
  }
  const mergedCenter = centerParts.length ? mergeGeometries(centerParts, false) : null;
  for (const g of centerParts) g.dispose();
  if (mergedCenter) {
    const centerMesh = new THREE.Mesh(mergedCenter, bridgeCenterMat);
    centerMesh.name = 'UnifiedHighwayCenterStripes';
    bridgeGroup.add(centerMesh);
    bridgeDisposables.push(mergedCenter);
  }
  const mergedEdge = edgeParts.length ? mergeGeometries(edgeParts, false) : null;
  for (const g of edgeParts) g.dispose();
  if (mergedEdge) {
    const edgeMesh = new THREE.Mesh(mergedEdge, bridgeEdgeMat);
    edgeMesh.name = 'UnifiedHighwayEdgeStripes';
    bridgeGroup.add(edgeMesh);
    bridgeDisposables.push(mergedEdge);
  }
  parent.add(bridgeGroup);

  return {
    dispose: () => {
      parent.remove(bridgeGroup);
      for (const d of bridgeDisposables) d.dispose();
    },
  };
}

export async function mountAllWorld(options: {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  camera: THREE.Camera;
  maxAnisotropy: number;
  isIOS: boolean;
  isMobile: boolean;
  isSoftwareGl: boolean;
  isSmartTv?: boolean;
  initialTimeOfDay: number;
  cityId?: CityId;
  initialSpawn?: { x: number; z: number; yaw?: number };
  onProgress?: (fraction: number, label?: string) => void;
  onMapUpdated?: () => void;
}): Promise<AllWorldHandle> {
  const {
    scene,
    renderer,
    camera,
    maxAnisotropy,
    isIOS,
    isMobile,
    isSoftwareGl,
    isSmartTv = false,
    initialTimeOfDay,
    cityId = 'garage',
    initialSpawn,
    onProgress,
    onMapUpdated,
  } = options;
  const desk = !isMobile && !isIOS && !isSoftwareGl && !isSmartTv;

  const prevFog = scene.fog;
  const prevEnv = scene.environment;
  const prevEnvIntensity = scene.environmentIntensity;

  const worldContainer = new THREE.Group();
  worldContainer.name = `AllWorldContainer_${cityId}`;
  scene.add(worldContainer);

  // =========================================================================
  // 1. Standalone Showroom Garage (~0.3s boot)
  // =========================================================================
  if (cityId === 'garage') {
    onProgress?.(0.25, 'Loading Garage grounds');

    const fp = EXPANDED_WORLD_FOOTPRINT;
    const deckW = fp.maxX - fp.minX;
    const deckD = fp.maxZ - fp.minZ;
    const deckCenterX = (fp.minX + fp.maxX) * 0.5;
    const deckCenterZ = (fp.minZ + fp.maxZ) * 0.5;

    const deckGeo = new THREE.PlaneGeometry(deckW, deckD);
    deckGeo.rotateX(-Math.PI / 2);
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x2c323b,
      roughness: 0.94,
      metalness: 0.04,
      envMapIntensity: 0.25,
    });
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.position.set(deckCenterX, -0.06, deckCenterZ);
    deckMesh.receiveShadow = !isSoftwareGl;
    worldContainer.add(deckMesh);

    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x383e47,
      roughness: 0.88,
      metalness: 0.05,
      envMapIntensity: 0.3,
    });
    const roadGeos: THREE.BufferGeometry[] = [];
    const minimapRoads: Array<Array<[number, number]>> = [];
    const minimapClasses: string[] = [];

    const addRoadRibbon = (
      pts: ReadonlyArray<readonly [number, number]>,
      widthM: number,
      cls: string,
    ) => {
      minimapRoads.push(pts.map(([px, pz]) => [px, pz]));
      minimapClasses.push(cls);
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i];
        const [bx, bz] = pts[i + 1];
        const segLen = Math.hypot(bx - ax, bz - az);
        if (segLen < 0.5) continue;
        const g = new THREE.PlaneGeometry(widthM, segLen + widthM * 0.35);
        g.rotateX(-Math.PI / 2);
        const angle = Math.atan2(bx - ax, bz - az);
        g.rotateY(angle);
        g.translate((ax + bx) * 0.5, -0.02, (az + bz) * 0.5);
        roadGeos.push(g);
        const m = new THREE.Mesh(g, roadMat);
        m.receiveShadow = !isSoftwareGl;
        worldContainer.add(m);
      }
    };

    const garageDriveway: ReadonlyArray<readonly [number, number]> = [
      [SAVED_GARAGE_CONFIG.spawnOutside.x, SAVED_GARAGE_CONFIG.clearBounds.minZ],
      [SAVED_GARAGE_CONFIG.spawnOutside.x, SAVED_GARAGE_CONFIG.spawnOutside.z],
      [SAVED_GARAGE_CONFIG.spawnOutside.x, 0],
      [740, 0],
    ];
    addRoadRibbon(garageDriveway, 18, 'primary');
    for (const seg of DISTRICT_CONNECTING_ROADS) {
      addRoadRibbon(seg.points, seg.lanes >= 4 ? 22 : 16, seg.roadClass);
    }

    const metro = CUSTOM_DISTRICTS.find((d) => d.id === 'metropolis');
    if (metro) {
      for (let gx = metro.clearMinX + 240; gx < metro.clearMaxX; gx += 320) {
        minimapRoads.push([[gx, metro.clearMinZ], [gx, metro.clearMaxZ]]);
        minimapClasses.push('secondary');
      }
      for (let gz = metro.clearMinZ + 240; gz < metro.clearMaxZ; gz += 320) {
        minimapRoads.push([[metro.clearMinX, gz], [metro.clearMaxX, gz]]);
        minimapClasses.push('secondary');
      }
    }

    scene.fog = prevFog;
    scene.environment = prevEnv;
    scene.environmentIntensity = prevEnvIntensity;
    worldContainer.visible = true;

    const gBounds = SAVED_GARAGE_CONFIG.clearBounds;
    const cpmGarageWallBoxes = buildCpmGarageWallColliders();
    const spawnPt = {
      x: SAVED_GARAGE_CONFIG.spawnOutside.x,
      z: SAVED_GARAGE_CONFIG.spawnOutside.z,
      yaw: 0,
    };

    const standaloneGroundAt = (x: number, z: number): number | null => {
      if (!isInsideAllWorldFootprint(x, z)) return null;
      const gy = getGaragePadFloorY(x, z, 2);
      if (gy !== null) return gy;
      return 0;
    };

    const standalonePolylines: Array<{
      points: ReadonlyArray<readonly [number, number]>;
      halfWidth: number;
      isHighway?: boolean;
    }> = [
      { points: garageDriveway, halfWidth: 9.0, isHighway: false },
      ...DISTRICT_CONNECTING_ROADS.map((seg) => ({
        points: seg.points,
        halfWidth: seg.lanes >= 4 ? 11.0 : 8.0,
        isHighway: seg.lanes >= 4,
      })),
    ];
    if (metro) {
      standalonePolylines.push(
        {
          points: [[metro.clearMinX + 240, metro.clearMinZ], [metro.clearMinX + 240, metro.clearMaxZ]],
          halfWidth: 8.5,
          isHighway: true,
        },
        {
          points: [[metro.clearMinX, metro.clearMinZ + 240], [metro.clearMaxX, metro.clearMinZ + 240]],
          halfWidth: 8.5,
          isHighway: true,
        },
      );
    }
    const standaloneRawProps = generatePropsAlongRoadPolylines(standalonePolylines, 2027);
    const standaloneFilteredProps = standaloneRawProps.filter(
      (p) =>
        p.x < gBounds.minX - 6 ||
        p.x > gBounds.maxX + 6 ||
        p.z < gBounds.minZ - 6 ||
        p.z > gBounds.maxZ + 6,
    );
    const standaloneRoadProps = createKnockableRoadProps(
      standaloneFilteredProps,
      (x, z) => standaloneGroundAt(x, z) ?? 0,
      { castShadow: desk, maxVisible: isMobile ? 16 : 36 },
    );
    worldContainer.add(standaloneRoadProps.root);
    const standaloneFocus = new THREE.Vector3(spawnPt.x, 0, spawnPt.z);

    onProgress?.(1, 'Garage ready');

    return {
      cityId,
      getSpawnPoint: () => ({ ...spawnPt }),
      snapToRoad: (x: number, z: number, preferredYaw?: number) => ({
        x,
        z,
        yaw: typeof preferredYaw === 'number' && Number.isFinite(preferredYaw) ? preferredYaw : 0,
      }),
      warmAt: () => ({ pending: 0, building: 0 }),
      groundAt: standaloneGroundAt,
      surfaceAt: (x: number, z: number): AllWorldSurfaceTag | null => {
        if (!isInsideAllWorldFootprint(x, z)) return null;
        return 'road';
      },
      resolveCircle: (x: number, z: number, r: number, carY?: number): [number, number] => {
        if (cpmGarageWallBoxes.length === 0) return [x, z];
        const pad = 4;
        if (
          x < gBounds.minX - pad ||
          x > gBounds.maxX + pad ||
          z < gBounds.minZ - pad ||
          z > gBounds.maxZ + pad
        ) {
          return [x, z];
        }
        let cx = x;
        let cz = z;
        const hasCarY = typeof carY === 'number' && Number.isFinite(carY);
        for (let iter = 0; iter < 2; iter++) {
          for (let i = 0; i < cpmGarageWallBoxes.length; i++) {
            const gw = cpmGarageWallBoxes[i];
            if (hasCarY && ((carY as number) > gw.maxY - 0.25 || (carY as number) + 1.6 < gw.minY)) {
              continue;
            }
            if (cx + r < gw.minX || cx - r > gw.maxX || cz + r < gw.minZ || cz - r > gw.maxZ) {
              continue;
            }
            [cx, cz] = pushCircleOutAabb(cx, cz, r, gw.minX, gw.maxX, gw.minZ, gw.maxZ);
          }
        }
        return [cx, cz];
      },
      tryKnockPropAt: (x: number, z: number, r: number, velX: number, velZ: number, carY?: number) => {
        const hit = standaloneRoadProps.tryKnockAt(x, z, r, velX, velZ, carY);
        if (!hit) return null;
        return { type: hit.kind, ...hit };
      },
      describeLocation: (x: number, z: number) => {
        if (
          x >= gBounds.minX - 10 &&
          x <= gBounds.maxX + 10 &&
          z >= gBounds.minZ - 10 &&
          z <= gBounds.maxZ + 10
        ) {
          return 'Garage';
        }
        return describeCameraContext(x, z) || 'Garage';
      },
      syncTimeOfDay: () => {},
      setSize: () => {},
      setVisible: (visible: boolean) => {
        worldContainer.visible = visible;
      },
      update: (dt: number, _elapsed: number, cam: THREE.Camera | null) => {
        if (cam) standaloneFocus.copy(cam.position);
        standaloneRoadProps.update(
          dt,
          standaloneFocus.x,
          standaloneFocus.z,
          (px, pz, hy) => standaloneGroundAt(px, pz) ?? hy ?? 0,
          (kind, impSpd) => {
            carAudioEngine.triggerPropImpact(kind, Math.min(1, impSpd / 8.0), 1700);
          },
        );
      },
      getMinimapSnapshot: () => ({
        cityId,
        roads: minimapRoads,
        roadClasses: minimapClasses,
        buildings: [],
        land: [
          [
            [fp.minX, fp.minZ],
            [fp.maxX, fp.minZ],
            [fp.maxX, fp.maxZ],
            [fp.minX, fp.maxZ],
          ],
        ],
        parks: [],
        bounds: { ...fp },
        landmarks: CUSTOM_DISTRICTS.filter((d) => d.id !== 'cpm_garage').map((d) => ({
          name: d.label,
          x: d.centerX,
          z: d.centerZ,
          h: 35,
          color: d.pinColor,
          group: 'district',
          district: d.id,
        })),
        oceanDriveOffsetX: NaN,
        miamiStartX: Infinity,
        districtVantages: STANDALONE_VANTAGES,
      }),
      dispose: () => {
        standaloneRoadProps.dispose();
        scene.remove(worldContainer);
        deckGeo.dispose();
        deckMat.dispose();
        roadMat.dispose();
        for (const rg of roadGeos) rg.dispose();
      },
    };
  }

  // =========================================================================
  // 2. Unified Seamless 6-City Open World (Proximity Streaming)
  // =========================================================================
  let disposed = false;
  const regions = new Map<StreamRegionId, StreamedRegionHandle>();
  const regionLoadsInFlight = new Map<StreamRegionId, Promise<StreamedRegionHandle | null>>();
  let regionsRevision = 1;
  let cachedSnapshotRev = -1;
  let cachedSnapshot: AllWorldMinimapSnapshot | null = null;

  const sharedEnv = prevEnv ?? scene.environment;
  let lastSyncedTime = initialTimeOfDay;
  let lastViewportSize: { w: number; h: number; pr: number } | null = null;

  // Fallback Metropolis paved deck underneath Metropolis GLB + beltway seams
  const metro = CUSTOM_DISTRICTS.find((d) => d.id === 'metropolis');
  const metroDeckMinX = metro ? metro.clearMinX - 100 : 740;
  const metroDeckMaxX = metro ? metro.clearMaxX + 80 : 3360;
  const metroDeckMinZ = metro ? metro.clearMinZ - 80 : -1280;
  const metroDeckMaxZ = metro ? metro.clearMaxZ + 80 : 1280;
  const metroDeckGeo = new THREE.PlaneGeometry(
    metroDeckMaxX - metroDeckMinX,
    metroDeckMaxZ - metroDeckMinZ,
  );
  metroDeckGeo.rotateX(-Math.PI / 2);
  const metroDeckMat = new THREE.MeshStandardMaterial({
    color: 0x2c323b,
    roughness: 0.94,
    metalness: 0.04,
    envMapIntensity: 0.25,
  });
  const metroDeckMesh = new THREE.Mesh(metroDeckGeo, metroDeckMat);
  metroDeckMesh.name = 'UnifiedMetropolisGroundDeck';
  metroDeckMesh.position.set(
    (metroDeckMinX + metroDeckMaxX) * 0.5,
    -0.06,
    (metroDeckMinZ + metroDeckMaxZ) * 0.5,
  );
  metroDeckMesh.receiveShadow = !isSoftwareGl && !isSmartTv;
  worldContainer.add(metroDeckMesh);

  // Build all 13 connecting highways & expressway bridges across the 6-city network
  const connectorBridges = buildConnectorRoadBridges(worldContainer, isSoftwareGl, isSmartTv);

  // Minimap grid lines for Metropolis + connectors
  const metroRoads: Array<Array<[number, number]>> = [];
  const metroRoadClasses: string[] = [];
  if (metro) {
    for (let gx = metro.clearMinX + 240; gx < metro.clearMaxX; gx += 320) {
      metroRoads.push([[gx, metro.clearMinZ], [gx, metro.clearMaxZ]]);
      metroRoadClasses.push('secondary');
    }
    for (let gz = metro.clearMinZ + 240; gz < metro.clearMaxZ; gz += 320) {
      metroRoads.push([[metro.clearMinX, gz], [metro.clearMaxX, gz]]);
      metroRoadClasses.push('secondary');
    }
  }
  const connectorRoads: Array<Array<[number, number]>> = DISTRICT_CONNECTING_ROADS.map((seg) =>
    seg.points.map(([px, pz]) => [px, pz]),
  );
  const connectorClasses: string[] = DISTRICT_CONNECTING_ROADS.map((seg) => seg.roadClass);

  const syncSingleVisibleOcean = (fx: number, fz: number) => {
    const od = regions.get('ocean-drive');
    const nyc = regions.get('nyc');
    const miami = regions.get('miami');
    const nearOceanDrive = Boolean(od) && ((fx < -1180 && Math.abs(fz) < 1050) || (!nyc && !miami));
    if (od?.waterMesh) {
      od.waterMesh.visible = nearOceanDrive;
    }
    let activeMw: StreamRegionId | null = null;
    if (!nearOceanDrive) {
      const dNyc = nyc ? distToStreamRegionBounds('nyc', fx, fz) : Infinity;
      const dMiami = miami ? distToStreamRegionBounds('miami', fx, fz) : Infinity;
      if (dNyc <= dMiami && nyc) activeMw = 'nyc';
      else if (miami) activeMw = 'miami';
    }
    if (nyc?.waterMesh) nyc.waterMesh.visible = activeMw === 'nyc';
    if (miami?.waterMesh) miami.waterMesh.visible = activeMw === 'miami';
  };

  const regionOrderAt = (x: number, z: number): readonly StreamRegionId[] => {
    if (z >= 760 && x >= -1450 && x <= 900) {
      return ['rise-circuit', 'nyc', 'ocean-drive', 'miami'];
    }
    if (x <= -1380 && Math.abs(z) <= 1050) {
      return ['ocean-drive', 'miami', 'nyc', 'rise-circuit'];
    }
    if (z <= -880) {
      return ['miami', 'ocean-drive', 'nyc', 'rise-circuit'];
    }
    return ['nyc', 'rise-circuit', 'miami', 'ocean-drive'];
  };

  const terrainGroundAt = (x: number, z: number, hintY?: number): number | null => {
    if (!isInsideAllWorldFootprint(x, z)) return null;
    const order = regionOrderAt(x, z);
    for (let i = 0; i < order.length; i++) {
      const reg = regions.get(order[i]);
      if (!reg) continue;
      const h = reg.groundAt(x, z, hintY);
      if (h !== null) return h;
    }
    if (isOnHighwayConnectorCorridor(x, z)) {
      return 0;
    }
    if (
      x >= metroDeckMinX &&
      x <= metroDeckMaxX &&
      z >= metroDeckMinZ &&
      z <= metroDeckMaxZ
    ) {
      return 0;
    }
    return 0;
  };

  const spawnPoint = defaultSpawnForCity(cityId);
  const warmOrigin = initialSpawn ?? spawnPoint;
  let lastCamX = warmOrigin.x;
  let lastCamZ = warmOrigin.z;

  const startLoadRegion = (
    regionId: StreamRegionId,
    warmPos?: { x: number; z: number; yaw?: number },
    progressCb?: (fraction: number, label?: string) => void,
  ): Promise<StreamedRegionHandle | null> => {
    const existing = regions.get(regionId);
    if (existing) {
      progressCb?.(1, `${existing.id} ready`);
      return Promise.resolve(existing);
    }
    const inflight = regionLoadsInFlight.get(regionId);
    if (inflight) return inflight;

    const loadCtx: RegionLoadContext = {
      scene,
      renderer,
      camera,
      maxAnisotropy,
      isIOS,
      isMobile,
      isSoftwareGl,
      isSmartTv,
      desk,
      initialTimeOfDay: lastSyncedTime,
      warmOrigin: warmPos ?? { x: lastCamX, z: lastCamZ },
      sharedEnv,
      onProgress: progressCb,
    };

    const promise = (async (): Promise<StreamedRegionHandle | null> => {
      try {
        let handle: StreamedRegionHandle;
        if (regionId === 'nyc') {
          handle = await loadMapWorldRegion('nyc', loadCtx);
        } else if (regionId === 'miami') {
          handle = await loadMapWorldRegion('miami', loadCtx);
        } else if (regionId === 'ocean-drive') {
          handle = await loadOceanDriveRegion(loadCtx);
        } else {
          handle = await loadRiseCircuitRegion(loadCtx);
        }

        if (disposed) {
          handle.dispose();
          return null;
        }

        regions.set(regionId, handle);
        worldContainer.add(handle.group);
        if (lastViewportSize) {
          handle.setSize(lastViewportSize.w, lastViewportSize.h, lastViewportSize.pr);
        }
        handle.syncTimeOfDay(lastSyncedTime);
        handle.warmAt(loadCtx.warmOrigin?.x ?? lastCamX, loadCtx.warmOrigin?.z ?? lastCamZ);
        syncSingleVisibleOcean(lastCamX, lastCamZ);
        regionsRevision += 1;
        onMapUpdated?.();
        return handle;
      } catch (err) {
        console.warn(`[MountAllWorld] Failed to stream region ${regionId}:`, err);
        return null;
      } finally {
        regionLoadsInFlight.delete(regionId);
      }
    })();

    regionLoadsInFlight.set(regionId, promise);
    return promise;
  };

  // Mount only the initial city region at startup (fast boot!) unless starting directly in Metropolis
  const initialRegionId = cityIdToInitialStreamRegion(cityId);
  if (initialRegionId) {
    await startLoadRegion(initialRegionId, warmOrigin, onProgress);
  } else {
    onProgress?.(0.85, 'Preparing Metropolis');
  }

  scene.fog = prevFog;
  scene.environment = prevEnv;
  scene.environmentIntensity = prevEnvIntensity;
  worldContainer.visible = true;

  // Shared 3 Gas Stations & 6 Car Washes across all 6 connected cities
  const gasStations = createGasStationManager({
    parent: worldContainer,
    isMobile,
    isIOS,
    isSoftwareGl,
    isSmartTv,
    maxAnisotropy,
  });

  const carWashes = createCarWashManager({
    parent: worldContainer,
    isMobile,
    isIOS,
    isSoftwareGl,
    isSmartTv,
    maxAnisotropy,
    sampleGroundY: (gx, gz) => terrainGroundAt(gx, gz) ?? 0,
  });

  const connectorPolylines: Array<{
    points: ReadonlyArray<readonly [number, number]>;
    halfWidth: number;
    isHighway?: boolean;
  }> = DISTRICT_CONNECTING_ROADS.map((seg) => ({
    points: seg.points,
    halfWidth: seg.lanes >= 4 ? 10.5 : 7.5,
    isHighway: seg.lanes >= 4,
  }));
  const connectorRoadProps = createKnockableRoadProps(
    generatePropsAlongRoadPolylines(connectorPolylines, 5547),
    (x, z) => terrainGroundAt(x, z) ?? 0,
    { castShadow: desk, maxVisible: isMobile || isSmartTv ? 14 : 30 },
  );
  worldContainer.add(connectorRoadProps.root);

  gasStations.warmAt(warmOrigin.x, warmOrigin.z);
  carWashes.warmAt(warmOrigin.x, warmOrigin.z);
  for (const reg of regions.values()) {
    reg.warmAt(warmOrigin.x, warmOrigin.z);
  }
  onProgress?.(1, 'World ready');

  const maxLoadedRegions = isSmartTv ? 1 : isMobile || isIOS || isSoftwareGl ? 2 : 3;
  const streamMountRadius = isSmartTv ? 0 : isMobile || isIOS ? 680 : 1150;
  const streamEvictRadius = isSmartTv ? 0 : isMobile || isIOS ? 960 : 1550;
  let lastStreamCheckElapsed = -1;

  const evictFarthestIfNeeded = (fx: number, fz: number) => {
    while (regions.size > maxLoadedRegions || (isSmartTv && regions.size >= 1 && streamMountRadius === 0)) {
      if (regions.size <= maxLoadedRegions && !isSmartTv) break;
      if (regions.size <= (isSmartTv ? 0 : maxLoadedRegions)) break;
      let worstId: StreamRegionId | null = null;
      let worstDist = isSmartTv ? -1 : streamEvictRadius;
      for (const id of regions.keys()) {
        const d = distToStreamRegionBounds(id, fx, fz);
        if (d > worstDist) {
          worstDist = d;
          worstId = id;
        }
      }
      if (!worstId) break;
      const victim = regions.get(worstId);
      if (!victim) break;
      regions.delete(worstId);
      worldContainer.remove(victim.group);
      victim.dispose();
      regionsRevision += 1;
      onMapUpdated?.();
    }
  };

  const pumpBackgroundStreaming = (fx: number, fz: number) => {
    if (isSmartTv || streamMountRadius <= 0) return;
    if (regionLoadsInFlight.size > 0) return;
    evictFarthestIfNeeded(fx, fz);
    let bestId: StreamRegionId | null = null;
    let bestDist = streamMountRadius;
    for (let i = 0; i < STREAM_REGION_IDS.length; i++) {
      const id = STREAM_REGION_IDS[i];
      if (regions.has(id) || regionLoadsInFlight.has(id)) continue;
      const d = distToStreamRegionBounds(id, fx, fz);
      if (d <= bestDist) {
        bestDist = d;
        bestId = id;
      }
    }
    if (bestId) {
      void startLoadRegion(bestId, { x: fx, z: fz });
    }
  };

  const ensureRegionReady = async (
    targetCityId: CityId,
    progressCb?: (fraction: number, label?: string) => void,
  ): Promise<void> => {
    const regId = cityIdToInitialStreamRegion(targetCityId);
    const dest = defaultSpawnForCity(targetCityId);
    if (!regId) {
      if (isSmartTv) {
        evictFarthestIfNeeded(dest.x, dest.z);
      }
      progressCb?.(1, targetCityId === 'metropolis' ? 'Metropolis ready' : 'Ready');
      return;
    }
    if (isSmartTv && !regions.has(regId)) {
      // Evict the previous city completely before loading the new city so TV RAM never holds 2 cities
      for (const [existingId, victim] of Array.from(regions.entries())) {
        if (existingId === regId) continue;
        regions.delete(existingId);
        worldContainer.remove(victim.group);
        victim.dispose();
        regionsRevision += 1;
      }
    } else {
      evictFarthestIfNeeded(dest.x, dest.z);
    }
    await startLoadRegion(regId, dest, progressCb);
  };

  const groundAt = (x: number, z: number, hintY?: number): number | null => {
    const washGround = carWashes.groundAt(x, z);
    const gasGround = isInsideAllWorldFootprint(x, z) ? gasStations.groundAt(x, z) : null;
    const padGround = washGround !== null ? washGround : gasGround;
    if (padGround !== null) {
      const terrainH = terrainGroundAt(x, z, hintY);
      if (terrainH !== null) {
        if (terrainH > padGround + 1.2) return terrainH;
        if (
          typeof hintY === 'number' &&
          Number.isFinite(hintY) &&
          Math.abs(terrainH - hintY) + 0.5 < Math.abs(padGround - hintY)
        ) {
          return terrainH;
        }
      }
      return padGround;
    }
    if (!isInsideAllWorldFootprint(x, z)) return null;
    return terrainGroundAt(x, z, hintY);
  };

  const surfaceAt = (x: number, z: number, hintY?: number): AllWorldSurfaceTag | null => {
    if (carWashes.groundAt(x, z) !== null) return 'road';
    if (!isInsideAllWorldFootprint(x, z)) return null;
    if (gasStations.groundAt(x, z) !== null || isOnHighwayConnectorCorridor(x, z)) {
      return 'road';
    }
    const order = regionOrderAt(x, z);
    for (let i = 0; i < order.length; i++) {
      const reg = regions.get(order[i]);
      if (!reg) continue;
      const s = reg.surfaceAt(x, z, hintY);
      if (s !== null) return s;
    }
    if (
      x >= metroDeckMinX &&
      x <= metroDeckMaxX &&
      z >= metroDeckMinZ &&
      z <= metroDeckMaxZ
    ) {
      return 'road';
    }
    return 'gravel';
  };

  const resolveCircle = (x: number, z: number, r: number, carY?: number): [number, number] => {
    if (!isInsideAllWorldFootprint(x, z)) return [x, z];
    let cx = x;
    let cz = z;
    for (let iter = 0; iter < 2; iter++) {
      [cx, cz] = gasStations.resolveCircle(cx, cz, r, carY);
      for (const reg of regions.values()) {
        [cx, cz] = reg.resolveCircle(cx, cz, r, carY);
      }
    }
    return [cx, cz];
  };

  const snapToRoad = (
    x: number,
    z: number,
    preferredYaw?: number,
    maxRadius = 160,
  ): { x: number; z: number; yaw: number } | null => {
    let best: { x: number; z: number; yaw: number; d: number } | null = null;
    const order = regionOrderAt(x, z);
    for (let i = 0; i < order.length; i++) {
      const reg = regions.get(order[i]);
      if (!reg) continue;
      const hit = reg.snapToRoad(x, z, preferredYaw, maxRadius);
      if (!hit) continue;
      const d = Math.hypot(hit.x - x, hit.z - z);
      if (!best || d < best.d) {
        best = { ...hit, d };
      }
    }
    if (best) return { x: best.x, z: best.z, yaw: best.yaw };
    if (
      isOnHighwayConnectorCorridor(x, z) ||
      (x >= metroDeckMinX && x <= metroDeckMaxX && z >= metroDeckMinZ && z <= metroDeckMaxZ)
    ) {
      return {
        x,
        z,
        yaw: typeof preferredYaw === 'number' && Number.isFinite(preferredYaw) ? preferredYaw : 0,
      };
    }
    return null;
  };

  const warmAt = (x: number, z: number, budgetMs = desk ? 24 : 10) => {
    gasStations.warmAt(x, z);
    carWashes.warmAt(x, z);
    let pending = 0;
    let building = 0;
    for (const reg of regions.values()) {
      if (distToStreamRegionBounds(reg.id, x, z) <= 360) {
        const res = reg.warmAt(x, z, budgetMs);
        pending += res.pending;
        building += res.building;
      }
    }
    return { pending, building };
  };

  const describeLocation = (x: number, z: number): string => {
    for (const s of GAS_STATION_SITES) {
      if (Math.hypot(x - s.x, z - s.z) < 75) return s.label;
    }
    for (const cw of CAR_WASH_SITES) {
      const bay = getCarWashBayWorldCenter(cw);
      if (Math.hypot(x - bay.x, z - bay.z) < 55) return cw.label;
    }
    const order = regionOrderAt(x, z);
    for (let i = 0; i < order.length; i++) {
      const reg = regions.get(order[i]);
      if (!reg) continue;
      const desc = reg.describeLocation(x, z);
      if (desc) return desc;
    }
    const ctxLabel = describeCameraContext(x, z);
    if (ctxLabel) return ctxLabel;
    if (isInsideAllWorldFootprint(x, z)) return 'Coastal Expressway';
    return 'Open Ocean';
  };

  const tryKnockPropAt = (
    x: number,
    z: number,
    r: number,
    velX: number,
    velZ: number,
    carY?: number,
  ): KnockedPropHit | null => {
    const order = regionOrderAt(x, z);
    for (let i = 0; i < order.length; i++) {
      const reg = regions.get(order[i]);
      if (!reg) continue;
      const hit = reg.tryKnockPropAt(x, z, r, velX, velZ, carY);
      if (hit) return hit;
    }
    const highwayHit = connectorRoadProps.tryKnockAt(x, z, r, velX, velZ, carY);
    if (highwayHit) return { type: highwayHit.kind, ...highwayHit };
    return null;
  };

  let gasUpdatedThisFrame = false;
  let carWashUpdatedThisFrame = false;

  const getMinimapSnapshot = (): AllWorldMinimapSnapshot => {
    if (cachedSnapshot && cachedSnapshotRev === regionsRevision) {
      return cachedSnapshot;
    }
    const roads: Array<Array<[number, number]>> = [...connectorRoads, ...metroRoads];
    const roadClasses: string[] = [...connectorClasses, ...metroRoadClasses];
    const buildings: Array<Array<[number, number]>> = [];
    const land: Array<Array<[number, number]>> = [];
    const parks: Array<Array<[number, number]>> = [];
    const water: Array<Array<[number, number]>> = [];
    const landmarks: AllWorldLandmark[] = [
      {
        name: 'Garage',
        x: SAVED_GARAGE_CONFIG.center.x,
        z: SAVED_GARAGE_CONFIG.center.z,
        h: 12,
        color: '#f97316',
        group: 'garage',
        district: 'nyc',
      },
      { name: 'Midtown NYC', x: 6.3, z: 50.9, h: 90, color: '#3b82f6', group: 'city', district: 'nyc' },
      { name: 'Metropolis', x: 2060, z: 0, h: 80, color: '#0ea5e9', group: 'city', district: 'metropolis' },
      {
        name: 'Ocean Drive',
        x: OCEAN_DRIVE_WORLD_OFFSET.dx - 18,
        z: 24,
        h: 35,
        color: '#f59e0b',
        group: 'city',
        district: 'ocean-drive',
      },
      { name: 'Miami Beach', x: 666.6, z: -2557.8, h: 45, color: '#3b82f6', group: 'city', district: 'miami' },
      { name: 'Portofino Tower', x: 174.8, z: -1249.1, h: 110, color: '#0284c7', group: 'city', district: 'miami' },
      {
        name: 'RISE GP Circuit',
        x: LIBRE_CORSA_TRACK_CENTER.x,
        z: LIBRE_CORSA_TRACK_CENTER.z,
        h: 22,
        color: '#ef4444',
        group: 'race',
        district: 'rise_gp',
      },
    ];

    for (const s of GAS_STATION_SITES) {
      landmarks.push({
        name: s.shortLabel,
        x: s.x,
        z: s.z,
        h: 12,
        color: '#0ea5e9',
        group: 'fuel',
        district: 'fuel',
      });
    }
    for (const cw of CAR_WASH_SITES) {
      const bay = getCarWashBayWorldCenter(cw);
      landmarks.push({
        name: cw.shortLabel,
        x: bay.x,
        z: bay.z,
        h: 10,
        color: '#06b6d4',
        group: 'wash',
        district: 'wash',
      });
    }

    for (const reg of regions.values()) {
      roads.push(...reg.minimapRoads);
      roadClasses.push(...reg.minimapRoadClasses);
      buildings.push(...reg.minimapBuildings);
      land.push(...reg.minimapLand);
      parks.push(...reg.minimapParks);
      water.push(...reg.minimapWater);
      for (const lm of reg.landmarks) {
        if (lm.group === 'city' || lm.group === 'race') continue;
        landmarks.push(lm);
      }
    }

    cachedSnapshotRev = regionsRevision;
    cachedSnapshot = {
      cityId,
      roads,
      roadClasses,
      buildings,
      land,
      parks,
      water,
      bounds: { ...EXPANDED_WORLD_FOOTPRINT },
      landmarks,
      oceanDriveOffsetX: OCEAN_DRIVE_WORLD_OFFSET.dx,
      miamiStartX: -Infinity,
      districtVantages: STANDALONE_VANTAGES,
    };
    return cachedSnapshot;
  };

  return {
    cityId,
    getSpawnPoint: () => ({ ...spawnPoint }),
    ensureRegionReady,
    snapToRoad,
    warmAt,
    groundAt,
    surfaceAt,
    resolveCircle,
    tryKnockPropAt,
    describeLocation,
    syncTimeOfDay: (hours: number) => {
      const normalized = ((hours % 24) + 24) % 24;
      const diff = Math.abs(normalized - lastSyncedTime);
      if (diff < 0.25 || diff > 23.75) return;
      lastSyncedTime = normalized;
      for (const reg of regions.values()) {
        reg.syncTimeOfDay(normalized);
      }
    },
    setSize: (width: number, height: number, pixelRatio: number) => {
      lastViewportSize = { w: width, h: height, pr: pixelRatio };
      for (const reg of regions.values()) {
        reg.setSize(width, height, pixelRatio);
      }
    },
    setVisible: (visible: boolean) => {
      worldContainer.visible = visible;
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
      gasUpdatedThisFrame = true;
      return gasStations.update(
        dt,
        lastCamX,
        lastCamZ,
        carX,
        carZ,
        carSpeedKmh,
        fuelPortWorld,
        fuelPortNormal,
        isRefueling,
        carYaw,
        resolveFuelPortToward,
      );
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
      carWashUpdatedThisFrame = true;
      return carWashes.update(dt, elapsed, carX, carZ, carSpeedKmh, dirtLevelPct, muted);
    },
    startCarWash: (carX: number, carZ: number): boolean => carWashes.startWash(carX, carZ),
    update: (dt: number, elapsed: number, cam: THREE.Camera | null) => {
      const camPos = cam ? cam.position : null;
      if (camPos) {
        lastCamX = camPos.x;
        lastCamZ = camPos.z;
      }

      if (elapsed - lastStreamCheckElapsed >= 0.28) {
        lastStreamCheckElapsed = elapsed;
        pumpBackgroundStreaming(lastCamX, lastCamZ);
        syncSingleVisibleOcean(lastCamX, lastCamZ);
      }

      for (const reg of regions.values()) {
        reg.update(dt, elapsed, cam);
      }

      if (!gasUpdatedThisFrame) {
        gasStations.update(dt, lastCamX, lastCamZ, lastCamX, lastCamZ, 0, null, null, false);
      }
      gasUpdatedThisFrame = false;
      if (!carWashUpdatedThisFrame) {
        carWashes.update(dt, elapsed, lastCamX, lastCamZ, 0, 0, true);
      }
      carWashUpdatedThisFrame = false;

      if (camPos) {
        connectorRoadProps.update(
          dt,
          camPos.x,
          camPos.z,
          (px, pz, hy) => terrainGroundAt(px, pz, hy) ?? hy ?? 0,
          (kind, impSpd) => {
            carAudioEngine.triggerPropImpact(kind, Math.min(1, impSpd / 8.0), 1700);
          },
        );
      }
    },
    getMinimapSnapshot,
    dispose: () => {
      disposed = true;
      gasStations.dispose();
      carWashes.dispose();
      connectorRoadProps.dispose();
      connectorBridges.dispose();
      for (const reg of regions.values()) {
        worldContainer.remove(reg.group);
        reg.dispose();
      }
      regions.clear();
      scene.remove(worldContainer);
      metroDeckGeo.dispose();
      metroDeckMat.dispose();
    },
  };
}

