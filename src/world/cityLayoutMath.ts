export const EMERALD_ISLAND_CENTER = { x: 5650, z: 240 } as const;
export const EMERALD_ISLAND_RADIUS = 1120;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function sanAndreasCoastRadius(x: number, z: number): number {
  const ang = Math.atan2(z, x);
  return (
    6350 +
    Math.sin(ang * 3 + 0.5) * 320 +
    Math.cos(ang * 5 - 1.1) * 210 +
    Math.sin(ang * 2 + 2.2) * 240
  );
}

export function eastBayCoastX(z: number): number {
  return 3680 + Math.sin(z * 0.0017) * 95 + Math.cos(z * 0.0033) * 55;
}

export function emeraldIslandRadiusAt(x: number, z: number): number {
  const dx = x - EMERALD_ISLAND_CENTER.x;
  const dz = z - EMERALD_ISLAND_CENTER.z;
  const ang = Math.atan2(dz, dx);
  return (
    EMERALD_ISLAND_RADIUS +
    Math.sin(ang * 3 + 0.4) * 75 +
    Math.cos(ang * 4 - 0.8) * 52
  );
}

export function isInsideSanFranciscoBoundsMath(
  x: number,
  z: number,
  sfBounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  pad = 0,
): boolean {
  return (
    x >= sfBounds.minX - pad &&
    x <= sfBounds.maxX + pad &&
    z >= sfBounds.minZ - pad &&
    z <= sfBounds.maxZ + pad
  );
}

export function isOnEmeraldIsland(x: number, z: number, margin = 0): boolean {
  const dist = Math.hypot(x - EMERALD_ISLAND_CENTER.x, z - EMERALD_ISLAND_CENTER.z);
  return dist <= emeraldIslandRadiusAt(x, z) + margin;
}

export function terrainHeightAtMath(
  x: number,
  z: number,
  sfBounds: { minX: number; maxX: number; minZ: number; maxZ: number },
): number {
  if (isInsideSanFranciscoBoundsMath(x, z, sfBounds, 220)) {
    return -35;
  }

  // 1. Emerald Palms Island (East Ocean Strait island landmass)
  const iDist = Math.hypot(x - EMERALD_ISLAND_CENTER.x, z - EMERALD_ISLAND_CENTER.z);
  const iR = emeraldIslandRadiusAt(x, z);
  if (iDist <= iR + 260) {
    if (iDist > iR - 140) {
      const d = clamp((iDist - (iR - 140)) / 360, 0, 1);
      return lerp(0, -15.0, d);
    }
    return 0;
  }

  // 2. Outer Pacific coast
  const radial = Math.hypot(x, z);
  const coastR = sanAndreasCoastRadius(x, z);
  const coastDepth =
    radial > coastR - 140 ? clamp((radial - (coastR - 140)) / 360, 0, 1) : 0;

  // 3. Carved Emerald Bay ocean strait on the east coast (x > ~3540)
  let eastDepth = 0;
  if (x > 3000 && Math.abs(z) < 4200) {
    const eastEdge = eastBayCoastX(z);
    const zFade = 1 - clamp((Math.abs(z) - 2900) / 1300, 0, 1);
    eastDepth = clamp((x - (eastEdge - 140)) / 360, 0, 1) * zFade;
  }

  const finalDepth = Math.max(coastDepth, eastDepth);
  return finalDepth > 0 ? lerp(0, -15.0, finalDepth) : 0;
}

export function sandMixAtMath(
  x: number,
  z: number,
  sfBounds: { minX: number; maxX: number; minZ: number; maxZ: number },
): number {
  if (isInsideSanFranciscoBoundsMath(x, z, sfBounds, 260)) {
    return 0;
  }

  // Island beach ring
  const iDist = Math.hypot(x - EMERALD_ISLAND_CENTER.x, z - EMERALD_ISLAND_CENTER.z);
  const iR = emeraldIslandRadiusAt(x, z);
  if (iDist <= iR + 260) {
    return iDist > iR - 200 ? clamp((iDist - (iR - 185)) / 95, 0, 1) : 0;
  }

  // Mainland outer beach
  const radial = Math.hypot(x, z);
  const coastR = sanAndreasCoastRadius(x, z);
  let sand = radial > coastR - 210 ? clamp((radial - (coastR - 180)) / 95, 0, 1) : 0;

  // Mainland east bay beach
  if (x > 3000 && Math.abs(z) < 4200) {
    const eastEdge = eastBayCoastX(z);
    const zFade = 1 - clamp((Math.abs(z) - 2900) / 1300, 0, 1);
    const eastSand = clamp((x - (eastEdge - 185)) / 95, 0, 1) * zFade;
    if (eastSand > sand) sand = eastSand;
  }

  return sand;
}

export interface BridgeSpanMath {
  orientation: 'ns' | 'ew';
  cx: number;
  cz: number;
  length: number;
  width: number;
  baseY: number;
  peakY: number;
}

export function bridgeElevationAt(b: BridgeSpanMath, x: number, z: number): number | null {
  const halfLen = b.length * 0.5;
  const halfW = b.width * 0.5 + 1.2;
  if (b.orientation === 'ns') {
    if (Math.abs(x - b.cx) > halfW || Math.abs(z - b.cz) > halfLen) return null;
    const t = clamp((z - b.cz) / halfLen, -1, 1);
    const arch = 0.5 * (1 + Math.cos(t * Math.PI));
    return b.baseY + arch * (b.peakY - b.baseY);
  }
  if (Math.abs(z - b.cz) > halfW || Math.abs(x - b.cx) > halfLen) return null;
  const t = clamp((x - b.cx) / halfLen, -1, 1);
  const arch = 0.5 * (1 + Math.cos(t * Math.PI));
  return b.baseY + arch * (b.peakY - b.baseY);
}

export interface RampSpanMath {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  startY: number;
  endY: number;
  width: number;
}

export function rampElevationAt(r: RampSpanMath, x: number, z: number): number | null {
  const dx = r.x2 - r.x1;
  const dz = r.z2 - r.z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-4) return null;
  const len = Math.sqrt(lenSq);
  const ux = dx / len;
  const uz = dz / len;
  const rx = x - r.x1;
  const rz = z - r.z1;
  const along = rx * ux + rz * uz;
  if (along < -2.0 || along > len + 2.0) return null;
  const lateral = Math.abs(-rx * uz + rz * ux);
  if (lateral > r.width * 0.5 + 0.9) return null;

  const u = clamp(along / len, 0, 1);
  // Smooth ease on top/bottom tips blended with linear grade so underside never catches
  const smooth = u * u * (3 - 2 * u);
  const t = lerp(u, smooth, 0.35);
  return lerp(r.startY, r.endY, t);
}

export interface LayerElevationInput {
  groundH: number;
  bridgeH: number | null;
  rampH: number | null;
  viaductH: number | null;
  hintY?: number;
}

export function resolveLayerElevation(input: LayerElevationInput): number {
  const { groundH, bridgeH, rampH, viaductH, hintY } = input;

  if (hintY === undefined) {
    if (rampH !== null && rampH <= 3.5) return Math.max(groundH, rampH);
    if (bridgeH !== null) return Math.max(groundH, bridgeH);
    return groundH;
  }

  let best = groundH;

  if (bridgeH !== null && (Math.abs(bridgeH - hintY) <= 4.6 || bridgeH > groundH + 0.2 && hintY <= bridgeH + 4.5 && bridgeH <= 4.0)) {
    if (bridgeH > best) best = bridgeH;
  }

  if (rampH !== null && Math.abs(rampH - hintY) <= 4.0) {
    if (rampH > best) best = rampH;
  }

  if (viaductH !== null && hintY >= 5.2) {
    if (viaductH > best) best = viaductH;
  }

  return best;
}

export function glideWallVelocity(
  velX: number,
  velZ: number,
  nx: number,
  nz: number,
  tangentialDamping = 0.992,
): [number, number] {
  const vn = velX * nx + velZ * nz;
  let vx = velX;
  let vz = velZ;
  if (vn < 0) {
    vx -= vn * nx;
    vz -= vn * nz;
  }
  const tx = -nz;
  const tz = nx;
  const vt = (vx * tx + vz * tz) * tangentialDamping;
  return [vt * tx, vt * tz];
}

export interface SolarState {
  hour: number;
  sunX: number;
  sunY: number;
  sunZ: number;
  daylight: number;
  twilight: number;
  nightFactor: number;
  azimuthRad: number;
  elevationDeg: number;
}

export function computeSolarState(rawHour: number): SolarState {
  const hour = ((rawHour % 24) + 24) % 24;
  // Sunrise ~6.0, Solar Noon ~12.5, Sunset ~19.0
  const sunAngle = ((hour - 6.0) / 13.0) * Math.PI;
  const sinElev = Math.sin(sunAngle);
  const aboveHorizon = hour >= 5.4 && hour <= 19.6 && sinElev > -0.14;

  // Sweep across sky East -> South -> West with strong diagonal shadow component
  let sunX: number;
  let sunY: number;
  let sunZ: number;
  let elevationDeg: number;

  if (aboveHorizon) {
    const clampedSin = clamp(sinElev, 0.06, 1.0);
    sunX = Math.cos(sunAngle) * 0.92;
    sunY = clamp(0.14 + clampedSin * 0.84, 0.14, 0.96);
    sunZ = 0.28 + Math.sin(sunAngle) * 0.18;
    elevationDeg = (Math.asin(clampedSin) * 180) / Math.PI;
  } else {
    // Cool moonlight high diagonal arc
    const nightPhase = hour > 19.6 ? (hour - 19.6) / 9.8 : (hour + 4.4) / 9.8;
    const moonArc = Math.sin(clamp(nightPhase, 0.05, 0.95) * Math.PI);
    sunX = -0.35 + (nightPhase - 0.5) * 0.6;
    sunY = clamp(0.28 + moonArc * 0.42, 0.28, 0.72);
    sunZ = -0.36;
    elevationDeg = 18 + moonArc * 28;
  }

  const len = Math.hypot(sunX, sunY, sunZ) || 1;
  sunX /= len;
  sunY /= len;
  sunZ /= len;

  const daylight = clamp((sinElev + 0.12) / 0.42, 0, 1);
  const twilightMorning = 1 - clamp(Math.abs(hour - 6.3) / 1.4, 0, 1);
  const twilightEvening = 1 - clamp(Math.abs(hour - 18.6) / 1.5, 0, 1);
  const twilight = Math.max(twilightMorning, twilightEvening);
  const nightFactor = 1 - daylight;
  const azimuthRad = Math.atan2(sunZ, sunX);

  return {
    hour,
    sunX,
    sunY,
    sunZ,
    daylight,
    twilight,
    nightFactor,
    azimuthRad,
    elevationDeg,
  };
}
