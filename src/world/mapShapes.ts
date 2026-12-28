import {
  CAR_WASH_BAY_HALF_LENGTH_M,
  CAR_WASH_BAY_HALF_WIDTH_M,
  CAR_WASH_SITES,
  getCarWashBayWorldCenter,
  type CarWashSiteSpec,
} from './carWashSites';
import { GAS_STATION_SITES, type GasStationSiteSpec } from './gasStationSites';
import { SAVED_GARAGE_CONFIG } from './worldLayout';

export interface MapRect {
  x: number;
  z: number;
  w: number;
  d: number;
  fill: string;
  stroke?: string;
}

export interface MapCircle {
  x: number;
  z: number;
  r: number;
  fill: string;
  stroke?: string;
}

export interface GasStationMapFootprint {
  id: GasStationSiteSpec['id'];
  name: string;
  shortLabel: string;
  x: number;
  z: number;
  pad: MapRect;
  canopy: MapRect;
  store?: MapRect;
  bays: MapRect[];
  tanks: MapCircle[];
}

export function buildGasStationMapFootprints(): GasStationMapFootprint[] {
  return GAS_STATION_SITES.map((s) => {
    const cx = s.x;
    const cz = s.z;
    if (s.id === 'hwy95_plaza') {
      // gas_station.glb: 6 red bays flanking central pump island + canopy + convenience store
      return {
        id: s.id,
        name: s.label,
        shortLabel: s.shortLabel,
        x: cx,
        z: cz,
        pad: { x: cx, z: cz, w: 72, d: 52, fill: 'rgba(148, 163, 184, 0.34)', stroke: 'rgba(255,255,255,0.45)' },
        canopy: { x: cx - 0.5, z: cz - 0.4, w: 22, d: 10.5, fill: '#334155', stroke: '#e2e8f0' },
        store: { x: cx - 1, z: cz + 14.5, w: 24, d: 11, fill: '#1e293b', stroke: '#94a3b8' },
        bays: [
          { x: cx - 6.4, z: cz - 2.2, w: 3.4, d: 2.6, fill: 'rgba(239, 68, 68, 0.78)' },
          { x: cx - 1.1, z: cz - 2.2, w: 3.4, d: 2.6, fill: 'rgba(239, 68, 68, 0.78)' },
          { x: cx + 4.6, z: cz - 2.2, w: 3.4, d: 2.6, fill: 'rgba(239, 68, 68, 0.78)' },
          { x: cx - 6.4, z: cz + 1.3, w: 3.4, d: 2.6, fill: 'rgba(239, 68, 68, 0.78)' },
          { x: cx - 1.1, z: cz + 1.3, w: 3.4, d: 2.6, fill: 'rgba(239, 68, 68, 0.78)' },
          { x: cx + 4.6, z: cz + 1.3, w: 3.4, d: 2.6, fill: 'rgba(239, 68, 68, 0.78)' },
        ],
        tanks: [],
      };
    }
    if (s.id === 'ocean_causeway') {
      // gas_station2.glb: 4 bays at z ~ -18.7, canopy roof, coastal corner store
      return {
        id: s.id,
        name: s.label,
        shortLabel: s.shortLabel,
        x: cx,
        z: cz,
        pad: { x: cx, z: cz - 8, w: 60, d: 62, fill: 'rgba(148, 163, 184, 0.34)', stroke: 'rgba(255,255,255,0.45)' },
        canopy: { x: cx + 1.1, z: cz - 18.7, w: 19, d: 11, fill: '#334155', stroke: '#e2e8f0' },
        store: { x: cx + 1.1, z: cz + 4.5, w: 22, d: 12, fill: '#1e293b', stroke: '#94a3b8' },
        bays: [
          { x: cx - 2.9, z: cz - 17.1, w: 3.6, d: 2.5, fill: 'rgba(239, 68, 68, 0.78)' },
          { x: cx + 5.2, z: cz - 17.1, w: 3.6, d: 2.5, fill: 'rgba(239, 68, 68, 0.78)' },
          { x: cx - 2.9, z: cz - 20.4, w: 3.6, d: 2.5, fill: 'rgba(239, 68, 68, 0.78)' },
          { x: cx + 5.2, z: cz - 20.4, w: 3.6, d: 2.5, fill: 'rgba(239, 68, 68, 0.78)' },
        ],
        tanks: [],
      };
    }
    // gas_tanks.glb (Metropolis Super Hub): 8 bays, dual canopy, shop block, 4 industrial storage tanks
    return {
      id: s.id,
      name: s.label,
      shortLabel: s.shortLabel,
      x: cx,
      z: cz,
      pad: { x: cx, z: cz, w: 88, d: 72, fill: 'rgba(148, 163, 184, 0.34)', stroke: 'rgba(255,255,255,0.45)' },
      canopy: { x: cx - 6, z: cz - 2, w: 30, d: 14, fill: '#334155', stroke: '#e2e8f0' },
      store: { x: cx - 6, z: cz + 18, w: 28, d: 13, fill: '#1e293b', stroke: '#94a3b8' },
      bays: [
        { x: cx - 16, z: cz - 4.5, w: 3.4, d: 2.4, fill: 'rgba(239, 68, 68, 0.78)' },
        { x: cx - 9, z: cz - 4.5, w: 3.4, d: 2.4, fill: 'rgba(239, 68, 68, 0.78)' },
        { x: cx - 2, z: cz - 4.5, w: 3.4, d: 2.4, fill: 'rgba(239, 68, 68, 0.78)' },
        { x: cx + 5, z: cz - 4.5, w: 3.4, d: 2.4, fill: 'rgba(239, 68, 68, 0.78)' },
        { x: cx - 16, z: cz + 0.5, w: 3.4, d: 2.4, fill: 'rgba(239, 68, 68, 0.78)' },
        { x: cx - 9, z: cz + 0.5, w: 3.4, d: 2.4, fill: 'rgba(239, 68, 68, 0.78)' },
        { x: cx - 2, z: cz + 0.5, w: 3.4, d: 2.4, fill: 'rgba(239, 68, 68, 0.78)' },
        { x: cx + 5, z: cz + 0.5, w: 3.4, d: 2.4, fill: 'rgba(239, 68, 68, 0.78)' },
      ],
      tanks: [
        { x: cx + 24, z: cz - 14, r: 5.5, fill: '#94a3b8', stroke: '#e2e8f0' },
        { x: cx + 24, z: cz - 1, r: 5.5, fill: '#94a3b8', stroke: '#e2e8f0' },
        { x: cx + 24, z: cz + 12, r: 5.5, fill: '#94a3b8', stroke: '#e2e8f0' },
        { x: cx + 12, z: cz + 19, r: 4.0, fill: '#cbd5e1', stroke: '#f8fafc' },
      ],
    };
  });
}

export const GAS_STATION_FOOTPRINTS: readonly GasStationMapFootprint[] =
  buildGasStationMapFootprints();

export function getGarageMapFootprint(): {
  lot: MapRect;
  apron: MapRect;
  building: MapRect;
  bays: MapRect[];
} {
  const c = SAVED_GARAGE_CONFIG.center;
  const s = SAVED_GARAGE_CONFIG.scale;
  // cpm_garage_v2.glb rotated PI around Y: interior at lz[-31.7..-0.5], lx[-23.1..23.1]
  return {
    lot: { x: c.x, z: c.z - 33 * s, w: 116 * s, d: 66 * s, fill: 'rgba(148,163,184,0.28)' },
    apron: { x: c.x, z: c.z - 9 * s, w: 77 * s, d: 19 * s, fill: 'rgba(203,213,225,0.42)' },
    building: { x: c.x, z: c.z + 16.2 * s, w: 46.8 * s, d: 31.6 * s, fill: '#334155', stroke: '#f8fafc' },
    bays: [
      { x: c.x + 10.5 * s, z: c.z + 1.2 * s, w: 8.6 * s, d: 3.2 * s, fill: '#f97316' },
      { x: c.x, z: c.z + 1.2 * s, w: 8.6 * s, d: 3.2 * s, fill: '#fb923c' },
      { x: c.x - 10.5 * s, z: c.z + 1.2 * s, w: 8.6 * s, d: 3.2 * s, fill: '#f97316' },
    ],
  };
}

/**
 * Crisp architectural block silhouettes representing Metropolis's real downtown street grid
 * (east of Midtown NYC, matching metropolis.glb bounds x: 840..3280, z: -1200..1200).
 */
export function buildMetropolisMapGrid(): {
  roads: Array<Array<[number, number]>>;
  roadClasses: string[];
  buildings: Array<Array<[number, number]>>;
} {
  const roads: Array<Array<[number, number]>> = [];
  const roadClasses: string[] = [];
  const buildings: Array<Array<[number, number]>> = [];

  const xs = [920, 1280, 1660, 2060, 2460, 2860, 3220];
  const zs = [-1120, -760, -400, 0, 400, 760, 1120];

  for (let i = 0; i < xs.length; i++) {
    roads.push([
      [xs[i], -1140],
      [xs[i], 1140],
    ]);
    roadClasses.push(i === 0 || i === 3 || i === 6 ? 'primary' : 'secondary');
  }
  for (let j = 0; j < zs.length; j++) {
    roads.push([
      [900, zs[j]],
      [3240, zs[j]],
    ]);
    roadClasses.push(j === 0 || j === 3 || j === 6 ? 'primary' : 'secondary');
  }

  // Crisp downtown city block & skyscraper corner silhouettes inside each block
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < zs.length - 1; j++) {
      const x0 = xs[i] + 38;
      const x1 = xs[i + 1] - 38;
      const z0 = zs[j] + 38;
      const z1 = zs[j + 1] - 38;
      const mx = (x0 + x1) * 0.5;
      const mz = (z0 + z1) * 0.5;
      const pattern = (i * 7 + j * 13) % 4;
      if (pattern === 0) {
        // Two twin towers with courtyard
        buildings.push([
          [x0, z0],
          [mx - 18, z0],
          [mx - 18, z1],
          [x0, z1],
        ]);
        buildings.push([
          [mx + 18, z0],
          [x1, z0],
          [x1, z1],
          [mx + 18, z1],
        ]);
      } else if (pattern === 1) {
        // L-shaped podium + corner plaza
        buildings.push([
          [x0, z0],
          [x1, z0],
          [x1, mz - 16],
          [mx + 12, mz - 16],
          [mx + 12, z1],
          [x0, z1],
        ]);
      } else if (pattern === 2) {
        // Four quadrant downtown buildings
        buildings.push([
          [x0, z0],
          [mx - 16, z0],
          [mx - 16, mz - 16],
          [x0, mz - 16],
        ]);
        buildings.push([
          [mx + 16, z0],
          [x1, z0],
          [x1, mz - 16],
          [mx + 16, mz - 16],
        ]);
        buildings.push([
          [x0, mz + 16],
          [mx - 16, mz + 16],
          [mx - 16, z1],
          [x0, z1],
        ]);
        buildings.push([
          [mx + 16, mz + 16],
          [x1, mz + 16],
          [x1, z1],
          [mx + 16, z1],
        ]);
      } else {
        // Central landmark tower block
        buildings.push([
          [x0 + 22, z0 + 22],
          [x1 - 22, z0 + 22],
          [x1 - 22, z1 - 22],
          [x0 + 22, z1 - 22],
        ]);
      }
    }
  }

  return { roads, roadClasses, buildings };
}

export interface CarWashMapFootprint {
  id: CarWashSiteSpec['id'];
  name: string;
  shortLabel: string;
  variant: CarWashSiteSpec['variant'];
  x: number;
  z: number;
  bayX: number;
  bayZ: number;
  rotY: number;
  roadStartX: number;
  roadStartZ: number;
  roadEndX: number;
  roadEndZ: number;
  roadWidth: number;
  /** Local-space shapes centered on the wash bay (rotated by -rotY on 2D canvas). */
  pad: MapRect;
  sideBuildings: MapRect[];
  tunnel: MapRect;
  doors: MapRect[];
  brushes: MapCircle[];
}

export function buildCarWashMapFootprints(): CarWashMapFootprint[] {
  return CAR_WASH_SITES.map((site) => {
    const bay = getCarWashBayWorldCenter(site);
    const isBig = site.variant === 'big_city_zones';
    const tunnelW = Math.max(10.0, CAR_WASH_BAY_HALF_WIDTH_M * 2 + 0.8);
    const tunnelD = Math.max(13.6, CAR_WASH_BAY_HALF_LENGTH_M * 2 - 1.6);
    const doorZ = tunnelD * 0.5 - 0.5;
    const padHalfW = site.padWidth * 0.5;
    const padHalfD = site.padDepth * 0.5;

    // Real compound buildings flanking the drive-through wash tunnel on each GLB lot
    const sideBuildings: MapRect[] = isBig
      ? [
          { x: -16.5, z: -2.0, w: 14.0, d: 24.0, fill: '#1e293b', stroke: '#94a3b8' },
          { x: 16.5, z: 3.0, w: 12.5, d: 18.0, fill: '#1e293b', stroke: '#94a3b8' },
          { x: -13.0, z: Math.min(padHalfD - 10, 20.5), w: 18.0, d: 8.5, fill: '#334155', stroke: '#94a3b8' },
        ]
      : [
          { x: -15.5, z: 0, w: 12.0, d: 22.0, fill: '#1e293b', stroke: '#94a3b8' },
          { x: 15.0, z: -3.5, w: 11.5, d: 16.5, fill: '#1e293b', stroke: '#94a3b8' },
        ];

    return {
      id: site.id,
      name: site.label,
      shortLabel: site.shortLabel,
      variant: site.variant,
      x: site.x,
      z: site.z,
      bayX: bay.x,
      bayZ: bay.z,
      rotY: site.rotY,
      roadStartX: site.roadStartX,
      roadStartZ: site.roadStartZ,
      roadEndX: site.roadEndX,
      roadEndZ: site.roadEndZ,
      roadWidth: site.roadWidth,
      pad: {
        x: 0,
        z: 0,
        w: Math.max(site.padWidth, padHalfW * 2),
        d: Math.max(site.padDepth, padHalfD * 2),
        fill: 'rgba(148, 163, 184, 0.34)',
        stroke: 'rgba(255, 255, 255, 0.48)',
      },
      sideBuildings,
      tunnel: {
        x: 0,
        z: 0,
        w: tunnelW,
        d: tunnelD,
        fill: '#0f2d45',
        stroke: '#38bdf8',
      },
      doors: [
        { x: 0, z: -doorZ, w: 8.4, d: 1.4, fill: '#22d3ee' },
        { x: 0, z: doorZ, w: 8.4, d: 1.4, fill: '#22d3ee' },
      ],
      brushes: [
        { x: -2.6, z: -1.4, r: 1.55, fill: '#38bdf8', stroke: '#e0f2fe' },
        { x: 2.6, z: -1.4, r: 1.55, fill: '#38bdf8', stroke: '#e0f2fe' },
        { x: 0, z: 1.8, r: 1.75, fill: '#06b6d4', stroke: '#e0f2fe' },
      ],
    };
  });
}

export const CAR_WASH_FOOTPRINTS: readonly CarWashMapFootprint[] =
  buildCarWashMapFootprints();

