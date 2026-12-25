import {
  eastBayCoastX,
  EXPANDED_WORLD_FOOTPRINT,
  sanAndreasCoastRadius,
} from './worldLayout';

export interface RawLibreCorsaSample {
  s: number;
  p: [number, number, number];
  t: [number, number, number];
  yProf: number[];
  w: number;
  b?: number;
  zone?: string;
  kL?: number;
  kR?: number;
  rL?: number;
  rR?: number;
  gL?: number;
  gR?: number;
  wL?: number;
  wR?: number;
}

export interface RawLibreCorsaTrackData {
  metadata?: {
    trackName?: string;
    totalLengthM?: number;
    sampleCount?: number;
  };
  spawnGrid?: Array<{ p?: [number, number, number]; yaw?: number }>;
  samples: RawLibreCorsaSample[];
}

export interface TrackWorldSample {
  index: number;
  s: number;
  wx: number;
  wy: number;
  wz: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  halfWidth: number;
  banking: number;
  yProf: number[];
  kL: number;
  kR: number;
  rL: number;
  rR: number;
  gL: number;
  gR: number;
  wL: number;
  wR: number;
  zone: string;
}

export interface ConnectorPoint3D {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  halfWidth: number;
}

export interface LibreCorsaTrackIndex {
  samples: TrackWorldSample[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  entryGateCenter: { x: number; y: number; z: number };
  mainConnector: ConnectorPoint3D[];
  fifthAveSpur: ConnectorPoint3D[];
  metropolisSpur: ConnectorPoint3D[];
  oceanDriveSpur: ConnectorPoint3D[];
  allConnectorPolylines: ConnectorPoint3D[][];
  minimapPolylines: Array<{
    points: Array<[number, number]>;
    roadClass: 'primary' | 'secondary';
    name: string;
  }>;
  grid: Map<number, number[]>;
  connectorGrid: Map<number, Array<{ branch: number; idx: number }>>;
}

export const LIBRE_CORSA_TRACK_CENTER = {
  x: -320,
  z: 1620,
} as const;

export const LIBRE_CORSA_RAW_MIN_Y = 8.373;
export const LIBRE_CORSA_TRACK_BASE_Y = 0.08;
export const LIBRE_CORSA_TRACK_Y_SCALE = 0.22;

// Right-side (outer SE) Paddock / Circuit Entry Gate spans samples[1073..1085] (~60m wide opening)
export const ENTRY_GATE_SAMPLE_START = 1073;
export const ENTRY_GATE_SAMPLE_END = 1085;
export const ENTRY_GATE_ANCHOR_SAMPLE = 1079;

const Y_PROF_OFFSETS = [-12, -8, -5, -2.5, 0, 2.5, 5, 8, 12] as const;
const GRID_CELL_M = 40;

function cellKey(gx: number, gz: number): number {
  return (gx + 512) * 1024 + (gz + 512);
}

export function trackRawYToWorldY(rawY: number): number {
  return LIBRE_CORSA_TRACK_BASE_Y + (rawY - LIBRE_CORSA_RAW_MIN_Y) * LIBRE_CORSA_TRACK_Y_SCALE;
}

export function isEntryGateSample(sampleIdx: number): boolean {
  return sampleIdx >= ENTRY_GATE_SAMPLE_START && sampleIdx <= ENTRY_GATE_SAMPLE_END;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function interpolateYProf(yProf: readonly number[], lat: number): number {
  if (!yProf || yProf.length === 0) return 0;
  if (lat <= Y_PROF_OFFSETS[0]) return yProf[0];
  const last = Y_PROF_OFFSETS.length - 1;
  if (lat >= Y_PROF_OFFSETS[last]) return yProf[last];
  for (let i = 0; i < last; i++) {
    const a = Y_PROF_OFFSETS[i];
    const b = Y_PROF_OFFSETS[i + 1];
    if (lat >= a && lat <= b) {
      const f = (lat - a) / (b - a);
      return yProf[i] * (1 - f) + yProf[i + 1] * f;
    }
  }
  return yProf[4] ?? 0;
}

function catmullRomSpline(
  anchors: ReadonlyArray<readonly [number, number, number]>,
  halfWidth: number,
  samplesPerSegment = 14,
): ConnectorPoint3D[] {
  if (anchors.length < 2) return [];
  const rawPts: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i < anchors.length - 1; i++) {
    const p0 = anchors[Math.max(0, i - 1)];
    const p1 = anchors[i];
    const p2 = anchors[i + 1];
    const p3 = anchors[Math.min(anchors.length - 1, i + 2)];
    const steps = i === anchors.length - 2 ? samplesPerSegment + 1 : samplesPerSegment;
    for (let s = 0; s < steps; s++) {
      const t = s / samplesPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      const evalAxis = (idx: 0 | 1 | 2) =>
        0.5 *
        (2 * p1[idx] +
          (-p0[idx] + p2[idx]) * t +
          (2 * p0[idx] - 5 * p1[idx] + 4 * p2[idx] - p3[idx]) * t2 +
          (-p0[idx] + 3 * p1[idx] - 3 * p2[idx] + p3[idx]) * t3);
      rawPts.push({
        x: evalAxis(0),
        y: evalAxis(1),
        z: evalAxis(2),
      });
    }
  }

  const out: ConnectorPoint3D[] = [];
  for (let i = 0; i < rawPts.length; i++) {
    const prev = rawPts[Math.max(0, i - 1)];
    const next = rawPts[Math.min(rawPts.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    out.push({
      x: rawPts[i].x,
      y: rawPts[i].y,
      z: rawPts[i].z,
      tx,
      tz,
      rx: -tz,
      rz: tx,
      halfWidth,
    });
  }
  return out;
}

export function buildLibreCorsaTrackIndex(raw: RawLibreCorsaTrackData): LibreCorsaTrackIndex {
  const samples: TrackWorldSample[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < raw.samples.length; i++) {
    const s = raw.samples[i];
    const wx = s.p[0] + LIBRE_CORSA_TRACK_CENTER.x;
    const wy = trackRawYToWorldY(s.p[1]);
    const wz = s.p[2] + LIBRE_CORSA_TRACK_CENTER.z;
    const tLen = Math.hypot(s.t[0], s.t[2]) || 1;
    const tx = s.t[0] / tLen;
    const tz = s.t[2] / tLen;
    const rx = -tz;
    const rz = tx;
    const yProf = (s.yProf && s.yProf.length === 9 ? s.yProf : Array(9).fill(s.p[1])).map((v) =>
      trackRawYToWorldY(v),
    );
    const rL = s.rL ?? 4;
    const rR = s.rR ?? 4;
    const gL = s.gL ?? 0;
    const gR = s.gR ?? 0;
    const halfWidth = (s.w ?? 12) * 0.5;
    const wL = Math.max(s.wL ?? 14, halfWidth + rL + gL + 2);
    const wR = Math.max(s.wR ?? 14, halfWidth + rR + gR + 2);

    const pad = Math.max(wL, wR) + 18;
    if (wx - pad < minX) minX = wx - pad;
    if (wx + pad > maxX) maxX = wx + pad;
    if (wz - pad < minZ) minZ = wz - pad;
    if (wz + pad > maxZ) maxZ = wz + pad;

    samples.push({
      index: i,
      s: s.s,
      wx,
      wy,
      wz,
      tx,
      tz,
      rx,
      rz,
      halfWidth,
      banking: s.b ?? 0,
      yProf,
      kL: s.kL ?? 0,
      kR: s.kR ?? 0,
      rL,
      rR,
      gL,
      gR,
      wL,
      wR,
      zone: s.zone ?? 'track',
    });
  }

  // Entry gate anchor on the eastern outer loop (samples[1079])
  const gate = samples[Math.min(ENTRY_GATE_ANCHOR_SAMPLE, samples.length - 1)];
  const entryEdgeY = interpolateYProf(gate.yProf, gate.halfWidth + 8);
  const gateApronX = gate.wx + gate.rx * 10;
  const gateApronZ = gate.wz + gate.rz * 10;
  const gateThroatX = gate.wx + gate.rx * 48;
  const gateThroatZ = gate.wz + gate.rz * 48;

  // Smoothly curved Park Ave S -> Southeast Perimeter Expressway -> Paddock Entry Gate
  const mainAnchors: ReadonlyArray<readonly [number, number, number]> = [
    [588.9, 0, 742],
    [588.9, 0, 780],
    [598, 0, 930],
    [640, 0, 1130],
    [662, 0.14, 1360],
    [625, 0.62, 1595],
    [545, 1.18, 1795],
    [465, entryEdgeY, 1852],
    [gateThroatX, entryEdgeY, gateThroatZ],
    [gateApronX, entryEdgeY, gateApronZ],
    [gate.wx, gate.wy, gate.wz],
  ];
  const mainConnector = catmullRomSpline(mainAnchors, 10.5, 12);

  // Curved 5th Ave S -> Expressway merge spur (lets drivers enter seamlessly from central Midtown)
  const fifthAnchors: ReadonlyArray<readonly [number, number, number]> = [
    [245.2, 0, 742],
    [250, 0, 790],
    [282, 0, 945],
    [378, 0, 1070],
    [525, 0, 1135],
    [640, 0, 1130],
  ];
  const fifthAveSpur = catmullRomSpline(fifthAnchors, 9.0, 10);

  // Curved Metropolis SE -> Expressway merge spur (lets Metropolis drivers sweep straight south-west)
  const metroAnchors: ReadonlyArray<readonly [number, number, number]> = [
    [744, 0, 520],
    [732, 0, 575],
    [705, 0, 695],
    [650, 0, 825],
    [605, 0, 935],
    [640, 0, 1130],
  ];
  const metropolisSpur = catmullRomSpline(metroAnchors, 9.5, 10);

  // Curved Ocean Drive South -> West Bypass -> 5th Ave / RISE Circuit Expressway merge
  // Stays north of the circuit north edge (z >= 1035.7) and south of Midtown NYC (z <= 750)
  const oceanDriveAnchors: ReadonlyArray<readonly [number, number, number]> = [
    [-1698, 0, 960],
    [-1680, 0, 1010],
    [-1500, 0, 1005],
    [-1150, 0, 955],
    [-720, 0, 920],
    [-240, 0, 910],
    [120, 0, 915],
    [282, 0, 945],
  ];
  const oceanDriveSpur = catmullRomSpline(oceanDriveAnchors, 9.5, 10);

  const allConnectorPolylines = [mainConnector, fifthAveSpur, metropolisSpur, oceanDriveSpur];

  // Expand bounds to include connector roads
  for (const poly of allConnectorPolylines) {
    for (const pt of poly) {
      if (pt.x - 16 < minX) minX = pt.x - 16;
      if (pt.x + 16 > maxX) maxX = pt.x + 16;
      if (pt.z - 16 < minZ) minZ = pt.z - 16;
      if (pt.z + 16 > maxZ) maxZ = pt.z + 16;
    }
  }

  // Spatial hash for fast O(1) track segment queries
  const grid = new Map<number, number[]>();
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const r = Math.max(s.wL, s.wR) + 22;
    const gx0 = Math.floor((s.wx - r) / GRID_CELL_M);
    const gx1 = Math.floor((s.wx + r) / GRID_CELL_M);
    const gz0 = Math.floor((s.wz - r) / GRID_CELL_M);
    const gz1 = Math.floor((s.wz + r) / GRID_CELL_M);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const key = cellKey(gx, gz);
        let list = grid.get(key);
        if (!list) {
          list = [];
          grid.set(key, list);
        }
        list.push(i);
      }
    }
  }

  // Spatial hash for connector road segments
  const connectorGrid = new Map<number, Array<{ branch: number; idx: number }>>();
  allConnectorPolylines.forEach((poly, branch) => {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const r = p.halfWidth + 14;
      const gx0 = Math.floor((p.x - r) / GRID_CELL_M);
      const gx1 = Math.floor((p.x + r) / GRID_CELL_M);
      const gz0 = Math.floor((p.z - r) / GRID_CELL_M);
      const gz1 = Math.floor((p.z + r) / GRID_CELL_M);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const key = cellKey(gx, gz);
          let list = connectorGrid.get(key);
          if (!list) {
            list = [];
            connectorGrid.set(key, list);
          }
          list.push({ branch, idx: i });
        }
      }
    }
  });

  // Downsampled closed circuit polyline + curved connectors for minimap & fullscreen World Map
  const circuitMapPts: Array<[number, number]> = [];
  for (let i = 0; i < samples.length; i += 6) {
    circuitMapPts.push([samples[i].wx, samples[i].wz]);
  }
  if (samples.length > 0) {
    circuitMapPts.push([samples[0].wx, samples[0].wz]);
  }

  const toMinimapPts = (poly: ConnectorPoint3D[]): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    for (let i = 0; i < poly.length; i += 2) {
      out.push([poly[i].x, poly[i].z]);
    }
    const last = poly[poly.length - 1];
    if (last) out.push([last.x, last.z]);
    return out;
  };

  const minimapPolylines = [
    {
      points: circuitMapPts,
      roadClass: 'primary' as const,
      name: 'RISE GP Circuit',
    },
    {
      points: toMinimapPts(mainConnector),
      roadClass: 'primary' as const,
      name: 'RISE Circuit Expressway',
    },
    {
      points: toMinimapPts(fifthAveSpur),
      roadClass: 'secondary' as const,
      name: '5th Ave Circuit Link',
    },
    {
      points: toMinimapPts(metropolisSpur),
      roadClass: 'primary' as const,
      name: 'Metropolis Circuit Connector',
    },
    {
      points: toMinimapPts(oceanDriveSpur),
      roadClass: 'primary' as const,
      name: 'Ocean Drive Circuit Link',
    },
  ];

  return {
    samples,
    bounds: { minX, maxX, minZ, maxZ },
    entryGateCenter: { x: gateApronX, y: entryEdgeY, z: gateApronZ },
    mainConnector,
    fifthAveSpur,
    metropolisSpur,
    oceanDriveSpur,
    allConnectorPolylines,
    minimapPolylines,
    grid,
    connectorGrid,
  };
}

export interface TrackSurfaceQueryResult {
  y: number;
  surface: 'road' | 'sidewalk' | 'gravel' | 'grass';
  sampleIndex: number;
  lateralOffset: number;
}

function queryTrackRibbonAt(
  index: LibreCorsaTrackIndex,
  x: number,
  z: number,
  hintY?: number,
): TrackSurfaceQueryResult | null {
  const gx = Math.floor(x / GRID_CELL_M);
  const gz = Math.floor(z / GRID_CELL_M);
  const candidates = index.grid.get(cellKey(gx, gz));
  if (!candidates || candidates.length === 0) return null;

  const n = index.samples.length;
  // Support elevated bridges/crossovers cleanly when hintY is provided by finding best segment match
  let bestScore = Infinity;
  let bestSegIdx = -1;
  let bestT = 0;
  let bestLat = 0;
  let bestY = 0;
  let bestDistSq = Infinity;

  const seen = new Set<number>();
  for (let c = 0; c < candidates.length; c++) {
    const i0 = candidates[c];
    for (const segIdx of [i0, (i0 - 1 + n) % n]) {
      if (seen.has(segIdx)) continue;
      seen.add(segIdx);
      const a = index.samples[segIdx];
      const b = index.samples[(segIdx + 1) % n];
      const segDx = b.wx - a.wx;
      const segDz = b.wz - a.wz;
      const segLenSq = segDx * segDx + segDz * segDz;
      if (segLenSq < 1e-6) continue;

      const t = clamp(((x - a.wx) * segDx + (z - a.wz) * segDz) / segLenSq, 0, 1);
      const cx = a.wx + segDx * t;
      const cz = a.wz + segDz * t;
      const dx = x - cx;
      const dz = z - cz;
      const distSq = dx * dx + dz * dz;

      const maxReach = Math.max(a.wL, a.wR, b.wL, b.wR) + 18;
      if (distSq > maxReach * maxReach) continue;

      const rx = a.rx * (1 - t) + b.rx * t;
      const rz = a.rz * (1 - t) + b.rz * t;
      const rLen = Math.hypot(rx, rz) || 1;
      const lat = (dx * rx + dz * rz) / rLen;

      // Interpolate yProf across segment t, then across lateral offset
      const yA = interpolateYProf(a.yProf, lat);
      const yB = interpolateYProf(b.yProf, lat);
      let y = yA * (1 - t) + yB * t;

      // Smooth outer embankment skirt down to level ground (y = 0) beyond wall distance
      const wallLimit = lat < 0 ? a.wL * (1 - t) + b.wL * t : a.wR * (1 - t) + b.wR * t;
      const absLat = Math.abs(lat);
      if (absLat > wallLimit) {
        const skirtT = smoothstep(wallLimit, wallLimit + 18, absLat);
        // Keep gate throat level across connector junction
        if (!(lat > 0 && isEntryGateSample(segIdx))) {
          y = y * (1 - skirtT);
        }
      }

      let score = distSq;
      if (typeof hintY === 'number' && Number.isFinite(hintY)) {
        const dy = Math.abs(y - hintY);
        score += dy > 2.2 ? dy * dy * 30 : 0;
      }

      if (score < bestScore) {
        bestScore = score;
        bestDistSq = distSq;
        bestSegIdx = segIdx;
        bestT = t;
        bestLat = lat;
        bestY = y;
      }
    }
  }

  if (bestSegIdx < 0 || bestDistSq === Infinity) return null;
  const a = index.samples[bestSegIdx];
  const b = index.samples[(bestSegIdx + 1) % n];
  const hw = a.halfWidth * (1 - bestT) + b.halfWidth * bestT;
  const absLat = Math.abs(bestLat);

  let surface: TrackSurfaceQueryResult['surface'] = 'grass';
  const kSide = bestLat < 0 ? a.kL : a.kR;
  const rSide = bestLat < 0 ? a.rL * (1 - bestT) + b.rL * bestT : a.rR * (1 - bestT) + b.rR * bestT;
  const gSide = bestLat < 0 ? a.gL * (1 - bestT) + b.gL * bestT : a.gR * (1 - bestT) + b.gR * bestT;

  if (absLat <= hw + 0.35) {
    surface = 'road';
  } else if (kSide > 0 && absLat <= hw + 1.45) {
    surface = 'sidewalk';
  } else if (bestLat > 0 && isEntryGateSample(bestSegIdx) && absLat <= hw + 48) {
    // Paved paddock entry apron seamlessly connecting track and expressway
    surface = 'road';
  } else if (absLat <= hw + rSide) {
    surface = gSide > 0.5 && absLat > hw + rSide - gSide ? 'gravel' : 'road';
  } else if (gSide > 0.5 && absLat <= hw + rSide + gSide) {
    surface = 'gravel';
  } else {
    surface = 'grass';
  }

  return {
    y: bestY,
    surface,
    sampleIndex: bestSegIdx,
    lateralOffset: bestLat,
  };
}

function queryConnectorAt(
  index: LibreCorsaTrackIndex,
  x: number,
  z: number,
): { y: number; surface: 'road' | 'grass'; distSq: number } | null {
  const gx = Math.floor(x / GRID_CELL_M);
  const gz = Math.floor(z / GRID_CELL_M);
  const entries = index.connectorGrid.get(cellKey(gx, gz));
  if (!entries || entries.length === 0) return null;

  let bestDistSq = Infinity;
  let bestY = 0;
  let bestSurface: 'road' | 'grass' = 'grass';

  const seen = new Set<number>();
  for (let i = 0; i < entries.length; i++) {
    const { branch, idx } = entries[i];
    const poly = index.allConnectorPolylines[branch];
    for (const segIdx of [idx, idx - 1]) {
      if (segIdx < 0 || segIdx >= poly.length - 1) continue;
      const key = branch * 10000 + segIdx;
      if (seen.has(key)) continue;
      seen.add(key);

      const a = poly[segIdx];
      const b = poly[segIdx + 1];
      const sdx = b.x - a.x;
      const sdz = b.z - a.z;
      const lenSq = sdx * sdx + sdz * sdz;
      if (lenSq < 1e-6) continue;
      const t = clamp(((x - a.x) * sdx + (z - a.z) * sdz) / lenSq, 0, 1);
      const qx = a.x + sdx * t;
      const qz = a.z + sdz * t;
      const dSq = (x - qx) * (x - qx) + (z - qz) * (z - qz);
      const hw = a.halfWidth * (1 - t) + b.halfWidth * t;
      const reach = hw + 10;
      if (dSq > reach * reach) continue;

      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        const centerY = a.y * (1 - t) + b.y * t;
        const d = Math.sqrt(dSq);
        if (d <= hw + 0.5) {
          bestY = centerY;
          bestSurface = 'road';
        } else {
          const shoulderT = smoothstep(hw + 0.5, reach, d);
          bestY = centerY * (1 - shoulderT);
          bestSurface = 'grass';
        }
      }
    }
  }

  if (bestDistSq === Infinity) return null;
  return { y: bestY, surface: bestSurface, distSq: bestDistSq };
}

export function sampleLibreCorsaGround(
  index: LibreCorsaTrackIndex,
  x: number,
  z: number,
  hintY?: number,
): TrackSurfaceQueryResult | null {
  if (
    x < index.bounds.minX ||
    x > index.bounds.maxX ||
    z < index.bounds.minZ ||
    z > index.bounds.maxZ
  ) {
    return null;
  }

  const trackHit = queryTrackRibbonAt(index, x, z, hintY);
  const connHit = queryConnectorAt(index, x, z);

  if (trackHit && connHit) {
    if (trackHit.surface === 'road' || trackHit.surface === 'sidewalk') {
      return trackHit;
    }
    if (connHit.surface === 'road') {
      return {
        y: connHit.y,
        surface: 'road',
        sampleIndex: trackHit.sampleIndex,
        lateralOffset: trackHit.lateralOffset,
      };
    }
    return {
      ...trackHit,
      y: Math.max(trackHit.y, connHit.y),
    };
  }
  if (trackHit) return trackHit;
  if (connHit) {
    return {
      y: connHit.y,
      surface: connHit.surface,
      sampleIndex: -1,
      lateralOffset: Math.sqrt(connHit.distSq),
    };
  }
  return null;
}

export function resolveLibreCorsaBarriers(
  index: LibreCorsaTrackIndex,
  x: number,
  z: number,
  radius: number,
  carY?: number,
): [number, number] {
  if (
    x < index.bounds.minX ||
    x > index.bounds.maxX ||
    z < index.bounds.minZ ||
    z > index.bounds.maxZ
  ) {
    return [x, z];
  }

  const gx = Math.floor(x / GRID_CELL_M);
  const gz = Math.floor(z / GRID_CELL_M);
  const candidates = index.grid.get(cellKey(gx, gz));
  if (!candidates || candidates.length === 0) return [x, z];

  let cx = x;
  let cz = z;
  const n = index.samples.length;
  const seen = new Set<number>();

  for (let pass = 0; pass < 2; pass++) {
    for (let c = 0; c < candidates.length; c++) {
      const i0 = candidates[c];
      for (const segIdx of [i0, (i0 - 1 + n) % n]) {
        if (pass === 0 && seen.has(segIdx)) continue;
        if (pass === 0) seen.add(segIdx);

        const a = index.samples[segIdx];
        const b = index.samples[(segIdx + 1) % n];

        const segDx = b.wx - a.wx;
        const segDz = b.wz - a.wz;
        const segLenSq = segDx * segDx + segDz * segDz;
        if (segLenSq < 1e-6) continue;

        const t = clamp(((cx - a.wx) * segDx + (cz - a.wz) * segDz) / segLenSq, 0, 1);
        const px = a.wx + segDx * t;
        const pz = a.wz + segDz * t;
        const dx = cx - px;
        const dz = cz - pz;

        const rx = a.rx * (1 - t) + b.rx * t;
        const rz = a.rz * (1 - t) + b.rz * t;
        const rLen = Math.hypot(rx, rz) || 1;
        const nrx = rx / rLen;
        const nrz = rz / rLen;

        const lat = dx * nrx + dz * nrz;
        const absLat = Math.abs(lat);
        const wallDist = lat < 0 ? a.wL * (1 - t) + b.wL * t : a.wR * (1 - t) + b.wR * t;

        // Open Paddock Entry Gate along right side of samples[1073..1085]
        if (lat > 0 && isEntryGateSample(segIdx)) {
          continue;
        }

        // Only collide when near the barrier strip (don't pull outside cars inward across outer grass)
        const trackY = interpolateYProf(a.yProf, lat) * (1 - t) + interpolateYProf(b.yProf, lat) * t;
        if (typeof carY === 'number' && Number.isFinite(carY)) {
          if (carY > trackY + 1.55 || carY + 1.8 < trackY) continue;
        }

        const wallThickness = 1.0;
        const minAllow = wallDist - radius;
        const maxAllow = wallDist + wallThickness + radius;
        if (absLat > minAllow && absLat < maxAllow) {
          // Push car back toward whichever side of the barrier wall it approached from
          const sign = lat >= 0 ? 1 : -1;
          const mid = wallDist + wallThickness * 0.5;
          const targetLat = absLat <= mid ? sign * minAllow : sign * maxAllow;
          const delta = targetLat - lat;
          cx += nrx * delta;
          cz += nrz * delta;
        }
      }
    }
  }

  return [cx, cz];
}

export function verifyLibreCorsaFitsInsideContinent(index: LibreCorsaTrackIndex): boolean {
  const { bounds } = index;
  if (
    bounds.minX < EXPANDED_WORLD_FOOTPRINT.minX ||
    bounds.maxX > EXPANDED_WORLD_FOOTPRINT.maxX ||
    bounds.minZ < EXPANDED_WORLD_FOOTPRINT.minZ ||
    bounds.maxZ > EXPANDED_WORLD_FOOTPRINT.maxZ
  ) {
    return false;
  }
  const corners: Array<[number, number]> = [
    [bounds.minX, bounds.minZ],
    [bounds.maxX, bounds.minZ],
    [bounds.maxX, bounds.maxZ],
    [bounds.minX, bounds.maxZ],
  ];
  for (const [cx, cz] of corners) {
    if (cx >= eastBayCoastX(cz) - 20) return false;
    if (Math.hypot(cx, cz) >= sanAndreasCoastRadius(cx, cz) - 40) return false;
  }
  return true;
}
