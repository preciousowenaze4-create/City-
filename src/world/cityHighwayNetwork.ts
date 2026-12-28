import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CityId } from './spawnCatalog';

export interface CityHighwayPortalSpec {
  id: string;
  fromCityId: CityId;
  toCityId: CityId;
  toLabel: string;
  routeBadge: string;
  /** Sign gantry world position */
  signX: number;
  signZ: number;
  /** World unit vector pointing FROM incoming car TOWARD the next city */
  dirX: number;
  dirZ: number;
  /** Trigger box half-width perpendicular to travel & distance past sign */
  halfWidth: number;
  triggerOffset: number;
  /** Arrival position inside destination city (snapped safely onto nearest real road) */
  destX: number;
  destZ: number;
  destYaw: number;
  /** True when the next city streams seamlessly inside the SAME world (no swap needed!) */
  isSeamlessSameWorld?: boolean;
  /** Minimum arrival speed (m/s) when emerging onto incoming highway */
  minArrivalSpeedMs?: number;
  /** Skip extra asphalt slab when gantry sits directly above an existing connector road */
  skipRoadSlab?: boolean;
}

/**
 * Connected Car Parking Multiplayer-style interstate portals linking all isolated cities
 * (Midtown NYC, Metropolis, Ocean Drive, Miami Beach + Portofino Tower, and RISE Circuit).
 */
export const CITY_HIGHWAY_PORTALS: readonly CityHighwayPortalSpec[] = [
  // 1. Midtown NYC -> Metropolis (East Expressway)
  {
    id: 'nyc_to_metropolis_sign',
    fromCityId: 'nyc',
    toCityId: 'metropolis',
    toLabel: 'Metropolis',
    routeBadge: 'I-95 EAST',
    signX: 810,
    signZ: 0,
    dirX: 1,
    dirZ: 0,
    halfWidth: 95,
    triggerOffset: 80,
    destX: 960,
    destZ: 0,
    destYaw: -Math.PI * 0.5,
    isSeamlessSameWorld: true,
  },
  // 2. Midtown NYC West -> Ocean Drive (Ocean Causeway Bridge)
  {
    id: 'nyc_to_ocean_drive',
    fromCityId: 'nyc',
    toCityId: 'ocean-drive',
    toLabel: 'Ocean Drive',
    routeBadge: 'A1A WEST',
    signX: -790,
    signZ: 24.4,
    dirX: -1,
    dirZ: 0,
    halfWidth: 90,
    triggerOffset: 55,
    destX: -1698,
    destZ: 24,
    destYaw: Math.PI * 0.5,
    isSeamlessSameWorld: true,
  },
  // 3. Midtown NYC North -> Miami Beach / Portofino (I-95 North Bay Bridge)
  {
    id: 'nyc_to_miami',
    fromCityId: 'nyc',
    toCityId: 'miami',
    toLabel: 'Miami Beach',
    routeBadge: 'I-95 NORTH',
    signX: 90.5,
    signZ: -790,
    dirX: 0,
    dirZ: -1,
    halfWidth: 95,
    triggerOffset: 55,
    destX: 90.5,
    destZ: -1256,
    destYaw: 0,
    isSeamlessSameWorld: true,
  },
  // 4. Metropolis West -> Midtown NYC
  {
    id: 'metropolis_to_nyc',
    fromCityId: 'metropolis',
    toCityId: 'nyc',
    toLabel: 'Midtown NYC',
    routeBadge: 'I-95 WEST',
    signX: 880,
    signZ: 0,
    dirX: -1,
    dirZ: 0,
    halfWidth: 120,
    triggerOffset: 80,
    destX: 620,
    destZ: 0,
    destYaw: Math.PI * 0.5,
    isSeamlessSameWorld: true,
  },
  // 5. Metropolis North -> Miami Beach (Northern Coastal Loop)
  {
    id: 'metropolis_to_miami',
    fromCityId: 'metropolis',
    toCityId: 'miami',
    toLabel: 'Miami Beach',
    routeBadge: 'I-95 NORTH',
    signX: 840,
    signZ: -1240,
    dirX: 0,
    dirZ: -1,
    halfWidth: 120,
    triggerOffset: 80,
    destX: 608,
    destZ: -2463,
    destYaw: Math.PI * 0.5,
    isSeamlessSameWorld: true,
  },
  // 6. Ocean Drive East -> Midtown NYC (Ocean Causeway Bridge)
  {
    id: 'ocean_drive_to_nyc',
    fromCityId: 'ocean-drive',
    toCityId: 'nyc',
    toLabel: 'Midtown NYC',
    routeBadge: 'I-95 EAST',
    signX: -1620,
    signZ: 24.4,
    dirX: 1,
    dirZ: 0,
    halfWidth: 90,
    triggerOffset: 45,
    destX: -670,
    destZ: 24,
    destYaw: -Math.PI * 0.5,
    isSeamlessSameWorld: true,
  },
  // 7. Ocean Drive North -> Miami Beach (MacArthur Coastal Highway)
  {
    id: 'ocean_drive_to_miami',
    fromCityId: 'ocean-drive',
    toCityId: 'miami',
    toLabel: 'Miami Beach',
    routeBadge: 'CAUSEWAY',
    signX: -1698,
    signZ: -985,
    dirX: 0,
    dirZ: -1,
    halfWidth: 90,
    triggerOffset: 45,
    destX: -1260,
    destZ: -1675,
    destYaw: -Math.PI * 0.5,
    isSeamlessSameWorld: true,
  },
  // 8. Miami Beach West (MacArthur Causeway) -> Ocean Drive
  {
    id: 'miami_to_ocean_drive',
    fromCityId: 'miami',
    toCityId: 'ocean-drive',
    toLabel: 'Ocean Drive',
    routeBadge: 'CAUSEWAY',
    signX: -1340,
    signZ: -1674.9,
    dirX: -1,
    dirZ: 0,
    halfWidth: 115,
    triggerOffset: 65,
    destX: -1698,
    destZ: -920,
    destYaw: Math.PI,
    isSeamlessSameWorld: true,
  },
  // 9. Miami Beach South (South Pointe) -> Midtown NYC
  {
    id: 'miami_to_nyc',
    fromCityId: 'miami',
    toCityId: 'nyc',
    toLabel: 'Midtown NYC',
    routeBadge: 'I-95 SOUTH',
    signX: 90.5,
    signZ: -1210,
    dirX: 0,
    dirZ: 1,
    halfWidth: 130,
    triggerOffset: 75,
    destX: 91,
    destZ: -710,
    destYaw: Math.PI,
    isSeamlessSameWorld: true,
  },
  // 10. Midtown Park Ave S -> RISE Circuit Expressway
  {
    id: 'nyc_park_to_rise_circuit',
    fromCityId: 'nyc',
    toCityId: 'rise-circuit',
    toLabel: 'RISE Circuit',
    routeBadge: 'GP SOUTH',
    signX: 588.9,
    signZ: 742,
    dirX: 0,
    dirZ: 1,
    halfWidth: 65,
    triggerOffset: 50,
    destX: 169.1,
    destZ: 1620.0,
    destYaw: 1.348,
    isSeamlessSameWorld: true,
    skipRoadSlab: false,
  },
  // 11. Midtown 5th Ave S -> RISE Circuit Expressway
  {
    id: 'nyc_fifth_to_rise_circuit',
    fromCityId: 'nyc',
    toCityId: 'rise-circuit',
    toLabel: 'RISE Circuit',
    routeBadge: 'GP LINK',
    signX: 245.2,
    signZ: 742,
    dirX: 0,
    dirZ: 1,
    halfWidth: 65,
    triggerOffset: 50,
    destX: 169.1,
    destZ: 1620.0,
    destYaw: 1.348,
    isSeamlessSameWorld: true,
    skipRoadSlab: false,
  },
  // 12. Metropolis SE -> RISE Circuit Expressway
  {
    id: 'metropolis_to_rise_circuit',
    fromCityId: 'metropolis',
    toCityId: 'rise-circuit',
    toLabel: 'RISE Circuit',
    routeBadge: 'GP SOUTH',
    signX: 732,
    signZ: 575,
    dirX: -0.25,
    dirZ: 0.968,
    halfWidth: 75,
    triggerOffset: 55,
    destX: 169.1,
    destZ: 1620.0,
    destYaw: 1.348,
    isSeamlessSameWorld: true,
    skipRoadSlab: false,
  },
  // 13. Ocean Drive S -> RISE Circuit West Bypass
  {
    id: 'ocean_drive_to_rise_circuit',
    fromCityId: 'ocean-drive',
    toCityId: 'rise-circuit',
    toLabel: 'RISE Circuit',
    routeBadge: 'GP EAST',
    signX: -1690,
    signZ: 968,
    dirX: 0.25,
    dirZ: 0.968,
    halfWidth: 65,
    triggerOffset: 50,
    destX: 169.1,
    destZ: 1620.0,
    destYaw: 1.348,
    isSeamlessSameWorld: true,
    skipRoadSlab: false,
  },
  // 14. RISE Circuit North Exit -> Midtown NYC
  {
    id: 'rise_circuit_to_nyc',
    fromCityId: 'rise-circuit',
    toCityId: 'nyc',
    toLabel: 'Midtown NYC',
    routeBadge: 'GP NORTH',
    signX: 588.9,
    signZ: 760,
    dirX: 0,
    dirZ: -1,
    halfWidth: 65,
    triggerOffset: 45,
    destX: 588.9,
    destZ: 680,
    destYaw: Math.PI,
    isSeamlessSameWorld: true,
    skipRoadSlab: true,
  },
  // 15. RISE Circuit 5th Ave North Exit -> Midtown NYC
  {
    id: 'rise_circuit_fifth_to_nyc',
    fromCityId: 'rise-circuit',
    toCityId: 'nyc',
    toLabel: 'Midtown NYC',
    routeBadge: '5TH AVE',
    signX: 245.2,
    signZ: 760,
    dirX: 0,
    dirZ: -1,
    halfWidth: 65,
    triggerOffset: 45,
    destX: 245.2,
    destZ: 680,
    destYaw: Math.PI,
    isSeamlessSameWorld: true,
    skipRoadSlab: true,
  },
];

export function getPortalsForCity(cityId: CityId | null): CityHighwayPortalSpec[] {
  if (!cityId) return [];
  return CITY_HIGHWAY_PORTALS.filter((p) => p.fromCityId === cityId);
}

export function detectCityIdAt(x: number, z: number): CityId {
  if (z >= 780 && x >= -1450 && x <= 900) return 'rise-circuit';
  if (x <= -1150 && Math.abs(z) <= 1150) return 'ocean-drive';
  if (z <= -980) return 'miami';
  if (x >= 800 && Math.abs(z) <= 1350) return 'metropolis';
  return 'nyc';
}

/**
 * Hysteresis rule controlling when Metropolis streams in/out while driving in Midtown NYC
 * so it appears ahead on the east horizon and unloads cleanly behind you when driving west.
 */
export function getMetropolisStreamingRadii(opts: {
  isIOS: boolean;
  isMobile: boolean;
}): { mountRadius: number; unloadRadius: number } {
  if (opts.isIOS) return { mountRadius: 820, unloadRadius: 1060 };
  if (opts.isMobile) return { mountRadius: 960, unloadRadius: 1260 };
  return { mountRadius: 1280, unloadRadius: 1620 };
}

export function distToMetropolisBounds(x: number, z: number): number {
  const dx = Math.max(840 - x, 0, x - 3280);
  const dz = Math.max(-1200 - z, 0, z - 1200);
  return Math.hypot(dx, dz);
}

export function shouldMountMetropolis(
  x: number,
  z: number,
  currentlyMounted: boolean,
  opts: { isIOS: boolean; isMobile: boolean },
): boolean {
  const { mountRadius, unloadRadius } = getMetropolisStreamingRadii(opts);
  const d = distToMetropolisBounds(x, z);
  return currentlyMounted ? d <= unloadRadius : d <= mountRadius;
}

/**
 * Returns the nearest approaching highway exit hint (for subtle HUD guidance) when
 * driving within 240m of a connected city highway gantry.
 */
export function findNearbyHighwaySign(
  cityId: CityId | 'all' | null,
  x: number,
  z: number,
): { portal: CityHighwayPortalSpec; distanceM: number } | null {
  if (!cityId) return null;
  let best: { portal: CityHighwayPortalSpec; distanceM: number } | null = null;
  for (const portal of CITY_HIGHWAY_PORTALS) {
    if (cityId !== 'all' && portal.fromCityId !== cityId) continue;
    const d = Math.hypot(x - portal.signX, z - portal.signZ);
    if (d <= 240 && (!best || d < best.distanceM)) {
      best = { portal, distanceM: d };
    }
  }
  return best;
}

/**
 * Detects when the player crosses a cross-city highway exit threshold (ignores seamless
 * same-world signs like NYC->Metropolis because Metropolis renders right there in-world).
 */
export function findTriggeredHighwayPortal(
  cityId: CityId | null,
  x: number,
  z: number,
): CityHighwayPortalSpec | null {
  if (!cityId) return null;
  for (const portal of CITY_HIGHWAY_PORTALS) {
    if (portal.fromCityId !== cityId || portal.isSeamlessSameWorld) continue;
    const relX = x - portal.signX;
    const relZ = z - portal.signZ;
    const along = relX * portal.dirX + relZ * portal.dirZ;
    const perp = Math.abs(-relX * portal.dirZ + relZ * portal.dirX);
    if (perp <= portal.halfWidth && along >= portal.triggerOffset && along <= portal.triggerOffset + 120) {
      return portal;
    }
  }
  return null;
}

export interface HighwayGantryGroupHandle {
  group: THREE.Group;
  dispose: () => void;
}

function makeHighwaySignTexture(portal: CityHighwayPortalSpec): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#06603b';
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 492, 172);

    ctx.fillStyle = '#facc15';
    ctx.fillRect(18, 18, 170, 40);
    ctx.fillStyle = '#111827';
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(portal.routeBadge, 103, 39);

    ctx.fillStyle = '#d1fae5';
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(portal.isSeamlessSameWorld ? 'NEXT DISTRICT' : 'HIGHWAY EXIT', 482, 39);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 52px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(portal.toLabel.toUpperCase(), 256, 108);

    ctx.fillStyle = '#fde047';
    ctx.font = '800 26px system-ui, sans-serif';
    ctx.fillText('▲   KEEP STRAIGHT   ▲', 256, 156);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

/**
 * Builds lightweight, grounded green overhead interstate highway gantries (and paved exit
 * ribbons only where an outer expressway spur needs asphalt, skipping Ocean Drive whose
 * 2500m cambered avenue and sidewalks already run cleanly underneath).
 */
export function buildHighwayPortalGantries(cityId: CityId | 'all'): HighwayGantryGroupHandle {
  const group = new THREE.Group();
  group.name = `HighwayPortals_${cityId}`;

  const disposables: Array<{ dispose: () => void }> = [];
  const portals = cityId === 'all' ? [...CITY_HIGHWAY_PORTALS] : getPortalsForCity(cityId);
  if (portals.length === 0) {
    return { group, dispose: () => {} };
  }

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    metalness: 0.65,
    roughness: 0.42,
  });
  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0x2f353d,
    roughness: 0.92,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const shoulderMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  const postGeo = new THREE.CylinderGeometry(0.28, 0.34, 8.8, 8);
  const beamGeo = new THREE.BoxGeometry(28.6, 0.45, 0.42);
  const boardGeo = new THREE.BoxGeometry(10.8, 3.8, 0.22);
  const roadGeo = new THREE.PlaneGeometry(24, 210, 1, 8);
  roadGeo.rotateX(-Math.PI / 2);
  const edgeLineGeo = new THREE.PlaneGeometry(0.32, 210, 1, 8);
  edgeLineGeo.rotateX(-Math.PI / 2);
  const dashGeo = new THREE.PlaneGeometry(0.45, 5.5);
  dashGeo.rotateX(-Math.PI / 2);
  const beaconGeo = new THREE.BoxGeometry(10.8, 0.16, 0.28);

  const signFaceGeo = new THREE.PlaneGeometry(10.8, 3.8);
  disposables.push(
    steelMat,
    asphaltMat,
    stripeMat,
    shoulderMat,
    beaconMat,
    postGeo,
    beamGeo,
    boardGeo,
    roadGeo,
    edgeLineGeo,
    dashGeo,
    beaconGeo,
    signFaceGeo,
  );

  const roadParts: THREE.BufferGeometry[] = [];
  const shoulderParts: THREE.BufferGeometry[] = [];
  const dashParts: THREE.BufferGeometry[] = [];
  const steelParts: THREE.BufferGeometry[] = [];
  const beaconParts: THREE.BufferGeometry[] = [];
  const _pMat = new THREE.Matrix4();
  const _lMat = new THREE.Matrix4();
  const _wMat = new THREE.Matrix4();
  const _quat = new THREE.Quaternion();
  const _up = new THREE.Vector3(0, 1, 0);
  const _pos = new THREE.Vector3();
  const _scale = new THREE.Vector3(1, 1, 1);
  const _idQ = new THREE.Quaternion();

  const pushPart = (list: THREE.BufferGeometry[], base: THREE.BufferGeometry, lx: number, ly: number, lz: number) => {
    const g = base.clone();
    _lMat.compose(_pos.set(lx, ly, lz), _idQ, _scale);
    _wMat.multiplyMatrices(_pMat, _lMat);
    g.applyMatrix4(_wMat);
    list.push(g);
  };

  for (const portal of portals) {
    const yaw = Math.atan2(-portal.dirX, -portal.dirZ);
    _quat.setFromAxisAngle(_up, yaw);
    _pMat.compose(_pos.set(portal.signX, 0, portal.signZ), _quat, _scale);

    // Ocean Drive & connector-mounted signs already have paved roads underneath
    if (portal.fromCityId !== 'ocean-drive' && !portal.skipRoadSlab) {
      pushPart(roadParts, roadGeo, 0, 0.06, -55);
      for (const sx of [-11.3, 11.3]) {
        pushPart(shoulderParts, edgeLineGeo, sx, 0.085, -55);
      }
      for (let z = 42; z >= -150; z -= 14) {
        pushPart(dashParts, dashGeo, 0, 0.09, z);
      }
    }

    pushPart(steelParts, postGeo, -14, 4.4, 0);
    pushPart(steelParts, postGeo, 14, 4.4, 0);
    pushPart(steelParts, beamGeo, 0, 8.2, 0);
    pushPart(steelParts, boardGeo, 0, 8.35, 0.34);
    pushPart(beaconParts, beaconGeo, 0, 6.38, 0.34);

    const signTex = makeHighwaySignTexture(portal);
    const faceMat = new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide });
    disposables.push(signTex, faceMat);

    const unit = new THREE.Group();
    unit.name = `portal_${portal.id}`;
    unit.position.set(portal.signX, 0, portal.signZ);
    unit.rotation.y = yaw;
    const faceF = new THREE.Mesh(signFaceGeo, faceMat);
    faceF.position.set(0, 8.35, 0.465);
    const faceB = new THREE.Mesh(signFaceGeo, faceMat);
    faceB.position.set(0, 8.35, 0.215);
    unit.add(faceF, faceB);
    group.add(unit);
  }

  const addMerged = (parts: THREE.BufferGeometry[], mat: THREE.Material, name: string) => {
    if (!parts.length) return;
    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    if (!merged) return;
    const m = new THREE.Mesh(merged, mat);
    m.name = name;
    group.add(m);
    disposables.push(merged);
  };

  addMerged(roadParts, asphaltMat, 'portal_roads_merged');
  addMerged(shoulderParts, shoulderMat, 'portal_shoulders_merged');
  addMerged(dashParts, stripeMat, 'portal_dashes_merged');
  addMerged(steelParts, steelMat, 'portal_steel_merged');
  addMerged(beaconParts, beaconMat, 'portal_beacons_merged');

  return {
    group,
    dispose: () => {
      group.clear();
      disposables.forEach((d) => d.dispose());
    },
  };
}
