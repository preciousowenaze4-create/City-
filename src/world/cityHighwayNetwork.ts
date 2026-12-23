import * as THREE from 'three';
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
}

/**
 * Connected Car Parking Multiplayer-style highway network linking all 4 world maps
 * (Midtown NYC, Metropolis, Ocean Drive, Miami Beach + Portofino Tower).
 *
 * - Midtown NYC <-> Metropolis eastbound shares the same world space so Metropolis
 *   streams directly in on the horizon as you approach and unloads behind you.
 * - Outer city expressway exits carry green interstate gantry signs and hand you
 *   straight onto the matching incoming highway lane while unloading the old city behind
 *   you so mobile RAM stays cool and smooth.
 */
export const CITY_HIGHWAY_PORTALS: readonly CityHighwayPortalSpec[] = [
  // 1. Midtown NYC -> Metropolis (SEAMLESS same-world streaming — no reload!)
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
  // 2. Midtown NYC West -> Ocean Drive
  {
    id: 'nyc_to_ocean_drive',
    fromCityId: 'nyc',
    toCityId: 'ocean-drive',
    toLabel: 'Ocean Drive',
    routeBadge: 'A1A WEST',
    signX: -755,
    signZ: 24,
    dirX: -1,
    dirZ: 0,
    halfWidth: 90,
    triggerOffset: 55,
    destX: -18,
    destZ: -480,
    destYaw: Math.PI,
    minArrivalSpeedMs: 14,
  },
  // 3. Midtown NYC South -> Miami Beach
  {
    id: 'nyc_to_miami',
    fromCityId: 'nyc',
    toCityId: 'miami',
    toLabel: 'Miami Beach',
    routeBadge: 'I-95 SOUTH',
    signX: 72,
    signZ: 760,
    dirX: 0,
    dirZ: 1,
    halfWidth: 95,
    triggerOffset: 55,
    destX: -266,
    destZ: -1160,
    destYaw: Math.PI,
    minArrivalSpeedMs: 14,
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
    triggerOffset: 165,
    destX: 620,
    destZ: 0,
    destYaw: Math.PI * 0.5,
    minArrivalSpeedMs: 16,
  },
  // 5. Metropolis South -> Miami Beach
  {
    id: 'metropolis_to_miami',
    fromCityId: 'metropolis',
    toCityId: 'miami',
    toLabel: 'Miami Beach',
    routeBadge: 'I-95 SOUTH',
    signX: 2060,
    signZ: 1080,
    dirX: 0,
    dirZ: 1,
    halfWidth: 130,
    triggerOffset: 90,
    destX: -266,
    destZ: -1160,
    destYaw: Math.PI,
    minArrivalSpeedMs: 14,
  },
  // 6. Ocean Drive North -> Midtown NYC
  {
    id: 'ocean_drive_to_nyc',
    fromCityId: 'ocean-drive',
    toCityId: 'nyc',
    toLabel: 'Midtown NYC',
    routeBadge: 'I-95 NORTH',
    signX: -18,
    signZ: -525,
    dirX: 0,
    dirZ: -1,
    halfWidth: 90,
    triggerOffset: 38,
    destX: -670,
    destZ: 24,
    destYaw: -Math.PI * 0.5,
    minArrivalSpeedMs: 14,
  },
  // 7. Ocean Drive South -> Miami Beach (MacArthur Causeway)
  {
    id: 'ocean_drive_to_miami',
    fromCityId: 'ocean-drive',
    toCityId: 'miami',
    toLabel: 'Miami Beach',
    routeBadge: 'CAUSEWAY',
    signX: -18,
    signZ: 525,
    dirX: 0,
    dirZ: 1,
    halfWidth: 90,
    triggerOffset: 38,
    destX: -1010,
    destZ: 729,
    destYaw: -Math.PI * 0.5,
    minArrivalSpeedMs: 14,
  },
  // 8. Miami Beach West (MacArthur Causeway) -> Ocean Drive
  {
    id: 'miami_to_ocean_drive',
    fromCityId: 'miami',
    toCityId: 'ocean-drive',
    toLabel: 'Ocean Drive',
    routeBadge: 'CAUSEWAY',
    signX: -1101,
    signZ: 729,
    dirX: -1,
    dirZ: 0,
    halfWidth: 115,
    triggerOffset: 65,
    destX: -18,
    destZ: 480,
    destYaw: 0,
    minArrivalSpeedMs: 14,
  },
  // 9. Miami Beach North (Alton Rd corridor) -> Midtown NYC
  {
    id: 'miami_to_nyc',
    fromCityId: 'miami',
    toCityId: 'nyc',
    toLabel: 'Midtown NYC',
    routeBadge: 'I-95 NORTH',
    signX: -266,
    signZ: -1360,
    dirX: 0,
    dirZ: -1,
    halfWidth: 130,
    triggerOffset: 75,
    destX: 72,
    destZ: 660,
    destYaw: 0,
    minArrivalSpeedMs: 14,
  },
];

export function getPortalsForCity(cityId: CityId | null): CityHighwayPortalSpec[] {
  if (!cityId) return [];
  return CITY_HIGHWAY_PORTALS.filter((p) => p.fromCityId === cityId);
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
  cityId: CityId | null,
  x: number,
  z: number,
): { portal: CityHighwayPortalSpec; distanceM: number } | null {
  if (!cityId) return null;
  let best: { portal: CityHighwayPortalSpec; distanceM: number } | null = null;
  for (const portal of CITY_HIGHWAY_PORTALS) {
    if (portal.fromCityId !== cityId) continue;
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
export function buildHighwayPortalGantries(cityId: CityId): HighwayGantryGroupHandle {
  const group = new THREE.Group();
  group.name = `HighwayPortals_${cityId}`;

  const disposables: Array<{ dispose: () => void }> = [];
  const portals = getPortalsForCity(cityId);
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
  );

  for (const portal of portals) {
    const unit = new THREE.Group();
    unit.name = `portal_${portal.id}`;
    unit.position.set(portal.signX, 0, portal.signZ);
    unit.rotation.y = Math.atan2(-portal.dirX, -portal.dirZ);

    // Ocean Drive already has a continuous 2500m cambered avenue + curbs; omit extra slab there
    if (portal.fromCityId !== 'ocean-drive') {
      const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
      roadMesh.position.set(0, 0.06, -55);
      unit.add(roadMesh);

      for (const sx of [-11.3, 11.3]) {
        const edge = new THREE.Mesh(edgeLineGeo, shoulderMat);
        edge.position.set(sx, 0.085, -55);
        unit.add(edge);
      }

      for (let z = 42; z >= -150; z -= 14) {
        const dash = new THREE.Mesh(dashGeo, stripeMat);
        dash.position.set(0, 0.09, z);
        unit.add(dash);
      }
    }

    const postL = new THREE.Mesh(postGeo, steelMat);
    postL.position.set(-14, 4.4, 0);
    const postR = new THREE.Mesh(postGeo, steelMat);
    postR.position.set(14, 4.4, 0);
    const beam = new THREE.Mesh(beamGeo, steelMat);
    beam.position.set(0, 8.2, 0);
    unit.add(postL, postR, beam);

    const signTex = makeHighwaySignTexture(portal);
    const faceMat = new THREE.MeshBasicMaterial({ map: signTex });
    disposables.push(signTex, faceMat);

    const board = new THREE.Mesh(boardGeo, [
      steelMat,
      steelMat,
      steelMat,
      steelMat,
      faceMat,
      faceMat,
    ]);
    board.position.set(0, 8.35, 0.34);
    unit.add(board);

    const glowStrip = new THREE.Mesh(beaconGeo, beaconMat);
    glowStrip.position.set(0, 6.38, 0.34);
    unit.add(glowStrip);

    group.add(unit);
  }

  return {
    group,
    dispose: () => {
      group.clear();
      disposables.forEach((d) => d.dispose());
    },
  };
}
