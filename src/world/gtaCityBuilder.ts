import * as THREE from 'three';
import {
  buildGtaCityBlueprint,
  type ArchedBridgeSpec,
  type GtaCityBlueprint,
  type HotelResortSpec,
  type ModernHouseSpec,
  type RoadSegmentSpec,
  type SkyscraperSpec,
} from './gtaCityLayout';
import type { GtaCityMaterialPalette } from './gtaCityTextures';
import { hash01, SpatialHash } from './openWorldGeo';

interface StaticRectCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface StaticCircleCollider {
  x: number;
  z: number;
  r: number;
}

interface BridgeSurfaceSpan {
  orientation: 'ns' | 'ew';
  cx: number;
  cz: number;
  halfLen: number;
  halfW: number;
  baseY: number;
  peakY: number;
}

interface FlatDeckZone {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number;
}

interface MeshAccumulator {
  pos: number[];
  norm: number[];
  uv: number[];
}

class SectorMaterialBatcher {
  private readonly buckets = new Map<
    string,
    {
      mat: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      acc: MeshAccumulator;
    }
  >();
  private readonly matIds = new Map<THREE.Material, number>();
  private nextMatId = 1;

  private getAcc(
    sectorX: number,
    sectorZ: number,
    mat: THREE.Material,
    castShadow: boolean,
    receiveShadow: boolean,
  ): MeshAccumulator {
    let mid = this.matIds.get(mat);
    if (!mid) {
      mid = this.nextMatId++;
      this.matIds.set(mat, mid);
    }
    const key = `${sectorX}:${sectorZ}:${mid}:${castShadow ? 1 : 0}`;
    let entry = this.buckets.get(key);
    if (!entry) {
      entry = {
        mat,
        castShadow,
        receiveShadow,
        acc: { pos: [], norm: [], uv: [] },
      };
      this.buckets.set(key, entry);
    }
    return entry.acc;
  }

  public addQuad(
    mat: THREE.Material,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
    dx: number,
    dy: number,
    dz: number,
    nx: number,
    ny: number,
    nz: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    castShadow = false,
    receiveShadow = true,
  ): void {
    const mx = (ax + bx + cx + dx) * 0.25;
    const mz = (az + bz + cz + dz) * 0.25;
    const sx = Math.floor(mx / 1000);
    const sz = Math.floor(mz / 1000);
    const acc = this.getAcc(sx, sz, mat, castShadow, receiveShadow);

    // Ensure CCW winding relative to normal (ab x ac . n >= 0)
    const abx = bx - ax;
    const aby = by - ay;
    const abz = bz - az;
    const acx = cx - ax;
    const acy = cy - ay;
    const acz = cz - az;
    const crx = aby * acz - abz * acy;
    const cry = abz * acx - abx * acz;
    const crz = abx * acy - aby * acx;
    const dot = crx * nx + cry * ny + crz * nz;

    if (dot >= 0) {
      acc.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz);
      acc.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
    } else {
      acc.pos.push(ax, ay, az, cx, cy, cz, bx, by, bz, ax, ay, az, dx, dy, dz, cx, cy, cz);
      acc.uv.push(u0, v0, u1, v1, u1, v0, u0, v0, u0, v1, u1, v1);
    }
    for (let i = 0; i < 6; i++) {
      acc.norm.push(nx, ny, nz);
    }
  }

  public addBox(
    mat: THREE.Material,
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    uvScale = 12,
    castShadow = true,
    receiveShadow = true,
    skipBottom = true,
    rotY = 0,
  ): void {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const hd = d * 0.5;
    const cos = rotY === 0 ? 1 : Math.cos(rotY);
    const sin = rotY === 0 ? 0 : Math.sin(rotY);

    const tx = (lx: number, lz: number) => cx + lx * cos - lz * sin;
    const tz = (lx: number, lz: number) => cz + lx * sin + lz * cos;
    const nx = (lx: number, lz: number) => lx * cos - lz * sin;
    const nz = (lx: number, lz: number) => lx * sin + lz * cos;

    const y0 = cy - hh;
    const y1 = cy + hh;

    // Front (+Z)
    this.addQuad(
      mat,
      tx(-hw, hd), y0, tz(-hw, hd),
      tx(hw, hd), y0, tz(hw, hd),
      tx(hw, hd), y1, tz(hw, hd),
      tx(-hw, hd), y1, tz(-hw, hd),
      nx(0, 1), 0, nz(0, 1),
      0, 0, w / uvScale, h / uvScale,
      castShadow, receiveShadow,
    );
    // Back (-Z)
    this.addQuad(
      mat,
      tx(hw, -hd), y0, tz(hw, -hd),
      tx(-hw, -hd), y0, tz(-hw, -hd),
      tx(-hw, -hd), y1, tz(-hw, -hd),
      tx(hw, -hd), y1, tz(hw, -hd),
      nx(0, -1), 0, nz(0, -1),
      0, 0, w / uvScale, h / uvScale,
      castShadow, receiveShadow,
    );
    // Right (+X)
    this.addQuad(
      mat,
      tx(hw, hd), y0, tz(hw, hd),
      tx(hw, -hd), y0, tz(hw, -hd),
      tx(hw, -hd), y1, tz(hw, -hd),
      tx(hw, hd), y1, tz(hw, hd),
      nx(1, 0), 0, nz(1, 0),
      0, 0, d / uvScale, h / uvScale,
      castShadow, receiveShadow,
    );
    // Left (-X)
    this.addQuad(
      mat,
      tx(-hw, -hd), y0, tz(-hw, -hd),
      tx(-hw, hd), y0, tz(-hw, hd),
      tx(-hw, hd), y1, tz(-hw, hd),
      tx(-hw, -hd), y1, tz(-hw, -hd),
      nx(-1, 0), 0, nz(-1, 0),
      0, 0, d / uvScale, h / uvScale,
      castShadow, receiveShadow,
    );
    // Top (+Y)
    this.addQuad(
      mat,
      tx(-hw, hd), y1, tz(-hw, hd),
      tx(hw, hd), y1, tz(hw, hd),
      tx(hw, -hd), y1, tz(hw, -hd),
      tx(-hw, -hd), y1, tz(-hw, -hd),
      0, 1, 0,
      0, 0, w / uvScale, d / uvScale,
      castShadow, receiveShadow,
    );
    if (!skipBottom) {
      this.addQuad(
        mat,
        tx(-hw, -hd), y0, tz(-hw, -hd),
        tx(hw, -hd), y0, tz(hw, -hd),
        tx(hw, hd), y0, tz(hw, hd),
        tx(-hw, hd), y0, tz(-hw, hd),
        0, -1, 0,
        0, 0, w / uvScale, d / uvScale,
        castShadow, receiveShadow,
      );
    }
  }

  public addGroundPlane(
    mat: THREE.Material,
    cx: number,
    y: number,
    cz: number,
    w: number,
    d: number,
    uRep: number,
    vRep: number,
  ): void {
    const hw = w * 0.5;
    const hd = d * 0.5;
    this.addQuad(
      mat,
      cx - hw, y, cz + hd,
      cx + hw, y, cz + hd,
      cx + hw, y, cz - hd,
      cx - hw, y, cz - hd,
      0, 1, 0,
      0, 0, uRep, vRep,
      false, true,
    );
  }

  public buildInto(root: THREE.Group, disposables: Array<{ dispose: () => void }>): void {
    for (const entry of this.buckets.values()) {
      const { pos, norm, uv } = entry.acc;
      if (pos.length === 0) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, entry.mat);
      mesh.castShadow = entry.castShadow;
      mesh.receiveShadow = entry.receiveShadow;
      root.add(mesh);
      disposables.push(geo);
    }
  }
}

export interface BuiltGtaMetropolis {
  root: THREE.Group;
  blueprint: GtaCityBlueprint;
  groundAt: (x: number, z: number) => number | null;
  resolveCircle: (x: number, z: number, r: number) => [number, number];
  updateDynamic: (elapsed: number) => void;
  dispose: () => void;
}

export function buildGtaMetropolis(options: {
  mats: GtaCityMaterialPalette;
  streetLampGlowMaterial: THREE.MeshStandardMaterial;
  windowGlowMaterial: THREE.MeshStandardMaterial;
  stationGlowMaterial: THREE.MeshStandardMaterial;
  isSoftwareGl: boolean;
}): BuiltGtaMetropolis {
  const { mats, streetLampGlowMaterial, windowGlowMaterial, stationGlowMaterial, isSoftwareGl } = options;
  const root = new THREE.Group();
  root.name = 'GtaMetropolisCity';

  const disposables: Array<{ dispose: () => void }> = [];
  const blueprint = buildGtaCityBlueprint();
  const batch = new SectorMaterialBatcher();

  const rectHash = new SpatialHash<StaticRectCollider>(48);
  const circleHash = new SpatialHash<StaticCircleCollider>(36);
  const bridgeSpans: BridgeSurfaceSpan[] = [];
  const flatDecks: FlatDeckZone[] = [];
  const roadZones: FlatDeckZone[] = [];
  const sidewalkZones: FlatDeckZone[] = [];
  const urbanPadZones: FlatDeckZone[] = [];

  const pushRectCollider = (minX: number, maxX: number, minZ: number, maxZ: number) => {
    rectHash.insert(minX, minZ, maxX, maxZ, { minX, maxX, minZ, maxZ });
  };
  const pushBoxCollider = (cx: number, cz: number, w: number, d: number, rotY = 0) => {
    const absC = Math.abs(Math.cos(rotY));
    const absS = Math.abs(Math.sin(rotY));
    const hw = (w * absC + d * absS) * 0.5;
    const hd = (w * absS + d * absC) * 0.5;
    pushRectCollider(cx - hw, cx + hw, cz - hd, cz + hd);
  };
  const pushCircleCollider = (x: number, z: number, r: number) => {
    circleHash.insert(x - r, z - r, x + r, z + r, { x, z, r });
  };

  // Instanced prop transform lists
  const streetLampTransforms: Array<{ x: number; y: number; z: number; rotY: number }> = [];
  const viaductPillarTransforms: Array<{ x: number; y: number; z: number; rotY: number }> = [];
  const trafficSignalTransforms: Array<{ x: number; y: number; z: number; rotY: number }> = [];
  const palmTransforms: Array<{ x: number; y: number; z: number; rotY: number; scale: number }> = [];
  const treeTransforms: Array<{ x: number; y: number; z: number; rotY: number; scale: number }> = [];
  const yachtTransforms: Array<{ x: number; y: number; z: number; rotY: number; scale: number }> = [];
  const beaconPositions: Array<{ x: number; y: number; z: number }> = [];

  const lampCellSeen = new Set<string>();
  const addStreetLamp = (x: number, y: number, z: number, rotY: number, checkCollision = true) => {
    const key = `${Math.round(x / 18)}:${Math.round(z / 18)}`;
    if (lampCellSeen.has(key)) return;
    lampCellSeen.add(key);
    streetLampTransforms.push({ x, y, z, rotY });
    if (checkCollision) pushCircleCollider(x, z, 0.42);
  };

  // ============================================================================
  // 1. WIDE TIRE-MARKED BOULEVARDS, SIDEWALKS & INTERSECTIONS
  // ============================================================================
  const lampInterval = isSoftwareGl ? 76 : 54;
  for (const r of blueprint.roads) {
    const isEW = Math.abs(r.z1 - r.z2) < 0.5;
    const minX = Math.min(r.x1, r.x2);
    const maxX = Math.max(r.x1, r.x2);
    const minZ = Math.min(r.z1, r.z2);
    const maxZ = Math.max(r.z1, r.z2);
    const len = isEW ? maxX - minX : maxZ - minZ;
    if (len < 10) continue;

    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const roadMat = r.sixLane ? mats.boulevardRoadMat : mats.avenueRoadMat;
    const uRep = Math.max(1, len / 38);

    // Slice long road segments into <= 240m chunks so sector culling stays tight
    const slices = Math.max(1, Math.ceil(len / 240));
    const sliceLen = len / slices;
    for (let si = 0; si < slices; si++) {
      const sOff = (si + 0.5 - slices * 0.5) * sliceLen;
      if (isEW) {
        const sx = cx + sOff;
        batch.addQuad(
          roadMat,
          sx - sliceLen * 0.5, 0.08, cz + r.width * 0.5,
          sx + sliceLen * 0.5, 0.08, cz + r.width * 0.5,
          sx + sliceLen * 0.5, 0.08, cz - r.width * 0.5,
          sx - sliceLen * 0.5, 0.08, cz - r.width * 0.5,
          0, 1, 0,
          0, 0, uRep / slices, 1,
          false, true,
        );
        // Sidewalks & raised curbs
        for (const side of [-1, 1] as const) {
          const swZ = cz + side * (r.width * 0.5 + r.sidewalkWidth * 0.5);
          batch.addGroundPlane(
            mats.sidewalkMat,
            sx,
            0.22,
            swZ,
            sliceLen,
            r.sidewalkWidth,
            sliceLen / 6,
            r.sidewalkWidth / 6,
          );
          const curbZ = cz + side * (r.width * 0.5 + 0.14);
          batch.addBox(mats.curbConcreteMat, sx, 0.15, curbZ, sliceLen, 0.14, 0.28, 6, false, true, true);
          sidewalkZones.push({
            minX: sx - sliceLen * 0.5,
            maxX: sx + sliceLen * 0.5,
            minZ: swZ - r.sidewalkWidth * 0.5,
            maxZ: swZ + r.sidewalkWidth * 0.5,
            y: 0.22,
          });
        }
      } else {
        const sz = cz + sOff;
        // Rotate UVs 90 degrees so road lanes run along Z!
        const hw = r.width * 0.5;
        const z0 = sz - sliceLen * 0.5;
        const z1 = sz + sliceLen * 0.5;
        batch.addQuad(
          roadMat,
          cx - hw, 0.08, z0,
          cx - hw, 0.08, z1,
          cx + hw, 0.08, z1,
          cx + hw, 0.08, z0,
          0, 1, 0,
          0, 0, uRep / slices, 1,
          false, true,
        );
        for (const side of [-1, 1] as const) {
          const swX = cx + side * (hw + r.sidewalkWidth * 0.5);
          batch.addGroundPlane(
            mats.sidewalkMat,
            swX,
            0.22,
            sz,
            r.sidewalkWidth,
            sliceLen,
            r.sidewalkWidth / 6,
            sliceLen / 6,
          );
          const curbX = cx + side * (hw + 0.14);
          batch.addBox(mats.curbConcreteMat, curbX, 0.15, sz, 0.28, 0.14, sliceLen, 6, false, true, true);
          sidewalkZones.push({
            minX: swX - r.sidewalkWidth * 0.5,
            maxX: swX + r.sidewalkWidth * 0.5,
            minZ: z0,
            maxZ: z1,
            y: 0.22,
          });
        }
      }
    }

    roadZones.push({
      minX: isEW ? minX : cx - r.width * 0.5,
      maxX: isEW ? maxX : cx + r.width * 0.5,
      minZ: isEW ? cz - r.width * 0.5 : minZ,
      maxZ: isEW ? cz + r.width * 0.5 : maxZ,
      y: 0.08,
    });

    // Place streetlamps & boulevard trees cleanly along sidewalks (skipping intersections!)
    const steps = Math.floor(len / lampInterval);
    for (let i = 1; i < steps; i++) {
      const dist = i * lampInterval;
      if (dist < 26 || len - dist < 26) continue;
      if (isEW) {
        const lx = minX + dist;
        if (i % 2 === 1) {
          addStreetLamp(lx, 0.22, cz - r.width * 0.5 - 1.4, Math.PI * 0.5);
        } else {
          addStreetLamp(lx, 0.22, cz + r.width * 0.5 + 1.4, -Math.PI * 0.5);
        }
        if (i % 2 === 0 && (r.district.includes('marina') || r.district.includes('canal') || r.district.includes('south'))) {
          palmTransforms.push({ x: lx, y: 0.22, z: cz - r.width * 0.5 - 3.0, rotY: dist * 0.3, scale: 0.9 + (i % 3) * 0.12 });
        } else if (i % 3 === 0) {
          treeTransforms.push({ x: lx, y: 0.22, z: cz + r.width * 0.5 + 3.0, rotY: dist * 0.4, scale: 0.85 + (i % 3) * 0.1 });
        }
      } else {
        const lz = minZ + dist;
        if (i % 2 === 1) {
          addStreetLamp(cx - r.width * 0.5 - 1.4, 0.22, lz, 0);
        } else {
          addStreetLamp(cx + r.width * 0.5 + 1.4, 0.22, lz, Math.PI);
        }
        if (i % 2 === 0 && (r.district.includes('marina') || r.district.includes('canal') || r.district.includes('south'))) {
          palmTransforms.push({ x: cx - r.width * 0.5 - 3.0, y: 0.22, z: lz, rotY: dist * 0.3, scale: 0.9 + (i % 3) * 0.12 });
        }
      }
    }
  }

  // Intersection Zebra Crosswalk Pads + Traffic Signal Gantries
  for (const inter of blueprint.intersections) {
    batch.addGroundPlane(mats.intersectionMat, inter.x, 0.088, inter.z, inter.w, inter.d, 1, 1);
    roadZones.push({
      minX: inter.x - inter.w * 0.5,
      maxX: inter.x + inter.w * 0.5,
      minZ: inter.z - inter.d * 0.5,
      maxZ: inter.z + inter.d * 0.5,
      y: 0.088,
    });
    if (inter.hasTrafficSignals) {
      trafficSignalTransforms.push({
        x: inter.x - inter.w * 0.5 - 1.2,
        y: 0.22,
        z: inter.z - inter.d * 0.5 - 1.2,
        rotY: Math.PI * 0.25,
      });
      trafficSignalTransforms.push({
        x: inter.x + inter.w * 0.5 + 1.2,
        y: 0.22,
        z: inter.z + inter.d * 0.5 + 1.2,
        rotY: -Math.PI * 0.75,
      });
    }
  }

  // ============================================================================
  // 1b. URBAN STONE & CONCRETE BLOCK GROUND PADS (eliminates green gaps next to sidewalks)
  // ============================================================================
  const addUrbanBlockPad = (minX: number, maxX: number, minZ: number, maxZ: number) => {
    const w = maxX - minX;
    const d = maxZ - minZ;
    if (w <= 0 || d <= 0) return;
    urbanPadZones.push({ minX, maxX, minZ, maxZ, y: 0.06 });
    const nx = Math.max(1, Math.ceil(w / 320));
    const nz = Math.max(1, Math.ceil(d / 320));
    const sx = w / nx;
    const sz = d / nz;
    for (let ix = 0; ix < nx; ix++) {
      for (let iz = 0; iz < nz; iz++) {
        const cx = minX + (ix + 0.5) * sx;
        const cz = minZ + (iz + 0.5) * sz;
        batch.addGroundPlane(
          mats.plazaStoneMat,
          cx,
          0.06,
          cz,
          sx,
          sz,
          Math.max(1, sx / 16),
          Math.max(1, sz / 16),
        );
      }
    }
  };

  // Downtown Financial Core (north of Davis, framing Civic Plaza at x:50..310, z:-1170..-910)
  addUrbanBlockPad(-1250, 50, -1850, -520);
  addUrbanBlockPad(50, 310, -1850, -1170);
  addUrbanBlockPad(50, 310, -910, -520);
  addUrbanBlockPad(310, 2250, -1850, -520);
  // Downtown West Corridor (west of Davis x=-640, east of West Marina)
  addUrbanBlockPad(-1250, -640, -520, 1520);
  // East Midtown Commercial Core (east of Davis x=1380, south of dtNorth z=-520)
  addUrbanBlockPad(1380, 2250, -520, -40);
  // Waterfront Commercial & Hotel Strips (stopping cleanly outside basin promenades)
  addUrbanBlockPad(-3380, -1250, -40, 516);
  addUrbanBlockPad(-3380, -1250, 1984, 2250);
  addUrbanBlockPad(1380, 3120, -40, 536);
  addUrbanBlockPad(1380, 3120, 1944, 2250);
  addUrbanBlockPad(2084, 2616, 536, 1436);

  // ============================================================================
  // 2. WATER BASINS, SEAWALLS, PROMENADES & ARCHED CONCRETE BRIDGES
  // ============================================================================
  for (const wb of blueprint.waterBasins) {
    const w = wb.maxX - wb.minX;
    const d = wb.maxZ - wb.minZ;
    const cx = (wb.minX + wb.maxX) * 0.5;
    const cz = (wb.minZ + wb.maxZ) * 0.5;

    // Tile water plane in <= 350m pieces for smooth culling
    const nx = Math.max(1, Math.ceil(w / 350));
    const nz = Math.max(1, Math.ceil(d / 350));
    const sx = w / nx;
    const sz = d / nz;
    for (let ix = 0; ix < nx; ix++) {
      for (let iz = 0; iz < nz; iz++) {
        batch.addGroundPlane(
          mats.harborWaterMat,
          wb.minX + (ix + 0.5) * sx,
          wb.y,
          wb.minZ + (iz + 0.5) * sz,
          sx,
          sz,
          1,
          1,
        );
      }
    }

    if (wb.hasSeawall && wb.id !== 'downtown_reflecting_pool') {
      // Wide Stone Waterfront Promenade & Vertical Seawall Coping around the basin
      const promW = 24;
      const wallH = 0.45;
      // North promenade & quay
      batch.addGroundPlane(mats.plazaStoneMat, cx, 0.34, wb.minZ - promW * 0.5, w + promW * 2, promW, w / 8, 3);
      batch.addBox(mats.curbConcreteMat, cx, 0.22, wb.minZ - 0.8, w + 2, wallH, 1.6, 12, false, true, true);
      // South promenade & quay
      batch.addGroundPlane(mats.plazaStoneMat, cx, 0.34, wb.maxZ + promW * 0.5, w + promW * 2, promW, w / 8, 3);
      batch.addBox(mats.curbConcreteMat, cx, 0.22, wb.maxZ + 0.8, w + 2, wallH, 1.6, 12, false, true, true);
      // West & East promenades
      batch.addGroundPlane(mats.plazaStoneMat, wb.minX - promW * 0.5, 0.34, cz, promW, d, 3, d / 8);
      batch.addBox(mats.curbConcreteMat, wb.minX - 0.8, 0.22, cz, 1.6, wallH, d, 12, false, true, true);
      batch.addGroundPlane(mats.plazaStoneMat, wb.maxX + promW * 0.5, 0.34, cz, promW, d, 3, d / 8);
      batch.addBox(mats.curbConcreteMat, wb.maxX + 0.8, 0.22, cz, 1.6, wallH, d, 12, false, true, true);

      flatDecks.push(
        { minX: wb.minX - promW, maxX: wb.maxX + promW, minZ: wb.minZ - promW, maxZ: wb.minZ, y: 0.34 },
        { minX: wb.minX - promW, maxX: wb.maxX + promW, minZ: wb.maxZ, maxZ: wb.maxZ + promW, y: 0.34 },
        { minX: wb.minX - promW, maxX: wb.minX, minZ: wb.minZ, maxZ: wb.maxZ, y: 0.34 },
        { minX: wb.maxX, maxX: wb.maxX + promW, minZ: wb.minZ, maxZ: wb.maxZ, y: 0.34 },
      );

      // Waterfront palm trees & boardwalk lamps along North and South quays
      for (let x = wb.minX + 60; x <= wb.maxX - 60; x += 72) {
        palmTransforms.push({ x, y: 0.34, z: wb.minZ - 8, rotY: x * 0.2, scale: 1.05 });
        palmTransforms.push({ x, y: 0.34, z: wb.maxZ + 8, rotY: x * 0.3, scale: 1.05 });
        addStreetLamp(x + 24, 0.34, wb.minZ - 3.5, Math.PI * 0.5, false);
        addStreetLamp(x + 24, 0.34, wb.maxZ + 3.5, -Math.PI * 0.5, false);
      }

      // Low protective seawall parapet segments (leaving clear gaps where bridges & piers cross!)
      const isBridgeOrPierGap = (px: number, pz: number): boolean => {
        for (const br of blueprint.bridges) {
          if (br.orientation === 'ns' && Math.abs(px - br.cx) < br.width * 0.7) return true;
          if (br.orientation === 'ew' && Math.abs(pz - br.cz) < br.width * 0.7) return true;
        }
        for (const pr of blueprint.piers) {
          if (pr.axis === 'ns' && Math.abs(px - pr.cx) < pr.width * 0.9 && Math.abs(pz - pr.cz) < pr.length * 0.65) {
            return true;
          }
        }
        return false;
      };

      const wallStep = 28;
      for (let x = wb.minX; x < wb.maxX; x += wallStep) {
        const segMid = x + wallStep * 0.5;
        if (!isBridgeOrPierGap(segMid, wb.minZ)) {
          batch.addBox(mats.curbConcreteMat, segMid, 0.66, wb.minZ - 0.9, wallStep - 0.5, 0.65, 0.7, 6, false, true, true);
          pushRectCollider(x, x + wallStep, wb.minZ - 1.3, wb.minZ - 0.4);
        }
        if (!isBridgeOrPierGap(segMid, wb.maxZ)) {
          batch.addBox(mats.curbConcreteMat, segMid, 0.66, wb.maxZ + 0.9, wallStep - 0.5, 0.65, 0.7, 6, false, true, true);
          pushRectCollider(x, x + wallStep, wb.maxZ + 0.4, wb.maxZ + 1.3);
        }
      }
      for (let z = wb.minZ; z < wb.maxZ; z += wallStep) {
        const segMid = z + wallStep * 0.5;
        if (!isBridgeOrPierGap(wb.minX, segMid)) {
          batch.addBox(mats.curbConcreteMat, wb.minX - 0.9, 0.66, segMid, 0.7, 0.65, wallStep - 0.5, 6, false, true, true);
          pushRectCollider(wb.minX - 1.3, wb.minX - 0.4, z, z + wallStep);
        }
        if (!isBridgeOrPierGap(wb.maxX, segMid)) {
          batch.addBox(mats.curbConcreteMat, wb.maxX + 0.9, 0.66, segMid, 0.7, 0.65, wallStep - 0.5, 6, false, true, true);
          pushRectCollider(wb.maxX + 0.4, wb.maxX + 1.3, z, z + wallStep);
        }
      }
    }
  }

  // Arched Concrete Harbor & Canal Bridges on Tall Concrete Piers
  const bridgeHeight = (br: ArchedBridgeSpec, x: number, z: number): number => {
    const coord = br.orientation === 'ns' ? z - br.cz : x - br.cx;
    const u = THREE.MathUtils.clamp((coord + br.length * 0.5) / br.length, 0, 1);
    const arch = Math.sin(u * Math.PI);
    return br.baseY + Math.pow(arch, 1.35) * (br.peakY - br.baseY);
  };

  for (const br of blueprint.bridges) {
    const segs = 36;
    const hw = br.width * 0.5;
    const halfLen = br.length * 0.5;
    bridgeSpans.push({
      orientation: br.orientation,
      cx: br.cx,
      cz: br.cz,
      halfLen,
      halfW: hw,
      baseY: br.baseY,
      peakY: br.peakY,
    });

    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const s0 = -halfLen + t0 * br.length;
      const s1 = -halfLen + t1 * br.length;
      const y0 = br.baseY + Math.pow(Math.sin(t0 * Math.PI), 1.35) * (br.peakY - br.baseY);
      const y1 = br.baseY + Math.pow(Math.sin(t1 * Math.PI), 1.35) * (br.peakY - br.baseY);

      if (br.orientation === 'ns') {
        const z0 = br.cz + s0;
        const z1 = br.cz + s1;
        // Road deck
        batch.addQuad(
          mats.bridgeDeckMat,
          br.cx - hw, y0, z0,
          br.cx - hw, y1, z1,
          br.cx + hw, y1, z1,
          br.cx + hw, y0, z0,
          0, 1, 0,
          0, 0, (br.length / segs) / 30, 1,
          false, true,
        );
        // Box girder side aprons + concrete safety barriers
        for (const side of [-1, 1] as const) {
          const bx = br.cx + side * (hw + 0.35);
          const ym = (y0 + y1) * 0.5;
          batch.addBox(mats.viaductConcreteMat, bx, ym - 0.15, (z0 + z1) * 0.5, 0.75, 2.2, z1 - z0 + 0.4, 8, !isSoftwareGl, true, false);
        }
        pushRectCollider(br.cx + hw + 0.1, br.cx + hw + 0.9, z0, z1);
        pushRectCollider(br.cx - hw - 0.9, br.cx - hw - 0.1, z0, z1);
      } else {
        const x0 = br.cx + s0;
        const x1 = br.cx + s1;
        batch.addQuad(
          mats.bridgeDeckMat,
          x0, y0, br.cz + hw,
          x1, y1, br.cz + hw,
          x1, y1, br.cz - hw,
          x0, y0, br.cz - hw,
          0, 1, 0,
          0, 0, (br.length / segs) / 30, 1,
          false, true,
        );
        for (const side of [-1, 1] as const) {
          const bz = br.cz + side * (hw + 0.35);
          const ym = (y0 + y1) * 0.5;
          batch.addBox(mats.viaductConcreteMat, (x0 + x1) * 0.5, ym - 0.15, bz, x1 - x0 + 0.4, 2.2, 0.75, 8, !isSoftwareGl, true, false);
        }
        pushRectCollider(x0, x1, br.cz + hw + 0.1, br.cz + hw + 0.9);
        pushRectCollider(x0, x1, br.cz - hw - 0.9, br.cz - hw - 0.1);
      }
    }

    // Bridge Concrete Piers standing in the water + Bridge Streetlamps
    for (let pi = 1; pi < br.pierCount; pi++) {
      const s = -halfLen + (pi / br.pierCount) * br.length;
      const px = br.orientation === 'ns' ? br.cx : br.cx + s;
      const pz = br.orientation === 'ns' ? br.cz + s : br.cz;
      const deckY = bridgeHeight(br, px, pz);
      // Two twin concrete support pillars + crossbeam cap
      const off = hw * 0.65;
      const p1x = br.orientation === 'ns' ? px - off : px;
      const p1z = br.orientation === 'ns' ? pz : pz - off;
      const p2x = br.orientation === 'ns' ? px + off : px;
      const p2z = br.orientation === 'ns' ? pz : pz + off;
      const colH = deckY + 2.2;
      batch.addBox(mats.pillarConcreteMat, p1x, colH * 0.5 - 2.0, p1z, 2.2, colH, 2.2, 6, !isSoftwareGl, true, true);
      batch.addBox(mats.pillarConcreteMat, p2x, colH * 0.5 - 2.0, p2z, 2.2, colH, 2.2, 6, !isSoftwareGl, true, true);
      batch.addBox(
        mats.viaductConcreteMat,
        px,
        deckY - 1.1,
        pz,
        br.orientation === 'ns' ? br.width : 2.8,
        1.4,
        br.orientation === 'ns' ? 2.8 : br.width,
        8,
        !isSoftwareGl,
        true,
        true,
      );
      if (pi % 2 === 1) {
        addStreetLamp(
          br.orientation === 'ns' ? px - hw + 0.3 : px,
          deckY + 0.6,
          br.orientation === 'ns' ? pz : pz - hw + 0.3,
          br.orientation === 'ns' ? 0 : Math.PI * 0.5,
          false,
        );
      }
    }
  }

  // Timber Marina Piers + Pilings + Luxury Yachts
  for (let pi = 0; pi < blueprint.piers.length; pi++) {
    const pr = blueprint.piers[pi];
    const pw = pr.axis === 'ns' ? pr.width : pr.length;
    const pd = pr.axis === 'ns' ? pr.length : pr.width;
    batch.addBox(mats.boardwalkWoodMat, pr.cx, 0.36, pr.cz, pw, 0.34, pd, 4, !isSoftwareGl, true, true);
    flatDecks.push({
      minX: pr.cx - pw * 0.5,
      maxX: pr.cx + pw * 0.5,
      minZ: pr.cz - pd * 0.5,
      maxZ: pr.cz + pd * 0.5,
      y: 0.53,
    });
    // Wooden pier pilings along edges
    const step = 18;
    const count = Math.floor(pr.length / step);
    for (let k = 0; k <= count; k++) {
      const off = -pr.length * 0.5 + k * step;
      const x1 = pr.cx - pr.width * 0.45;
      const x2 = pr.cx + pr.width * 0.45;
      const z = pr.cz + off;
      batch.addBox(mats.palmBarkMat, x1, 0.45, z, 0.55, 2.4, 0.55, 2, false, true, true);
      batch.addBox(mats.palmBarkMat, x2, 0.45, z, 0.55, 2.4, 0.55, 2, false, true, true);
    }
    if (pr.hasYachts) {
      yachtTransforms.push({ x: pr.cx - 11.5, y: 0.04, z: pr.cz - 22, rotY: 0.04, scale: 1.0 });
      yachtTransforms.push({ x: pr.cx + 11.5, y: 0.04, z: pr.cz + 26, rotY: Math.PI + 0.03, scale: 0.92 });
    }
  }

  // ============================================================================
  // 3. ELEVATED METRO SKYWAY VIADUCT & MONUMENTAL CONCRETE T-PILLARS
  // ============================================================================
  const nearAnyIntersection = (x: number, z: number, pad = 26): boolean => {
    for (let i = 0; i < blueprint.intersections.length; i++) {
      const it = blueprint.intersections[i];
      if (Math.abs(x - it.x) < it.w * 0.5 + pad && Math.abs(z - it.z) < it.d * 0.5 + pad) {
        return true;
      }
    }
    return false;
  };

  for (const v of blueprint.viaducts) {
    const isEW = Math.abs(v.z1 - v.z2) < 1;
    const len = isEW ? Math.abs(v.x2 - v.x1) : Math.abs(v.z2 - v.z1);
    const minC = isEW ? Math.min(v.x1, v.x2) : Math.min(v.z1, v.z2);
    const cx = (v.x1 + v.x2) * 0.5;
    const cz = (v.z1 + v.z2) * 0.5;

    // Elevated box-girder deck + twin safety parapets + glowing transit strip
    const segs = Math.max(1, Math.ceil(len / 200));
    const segLen = len / segs;
    for (let si = 0; si < segs; si++) {
      const mid = minC + (si + 0.5) * segLen;
      const bx = isEW ? mid : cx;
      const bz = isEW ? cz : mid;
      const bw = isEW ? segLen : v.width;
      const bd = isEW ? v.width : segLen;
      batch.addBox(mats.viaductConcreteMat, bx, v.deckY - 0.85, bz, bw, 1.7, bd, 10, !isSoftwareGl, true, false);
      // Parapets
      for (const side of [-1, 1] as const) {
        const px = isEW ? bx : bx + side * (v.width * 0.5 - 0.35);
        const pz = isEW ? bz + side * (v.width * 0.5 - 0.35) : bz;
        batch.addBox(
          mats.curbConcreteMat,
          px,
          v.deckY + 0.6,
          pz,
          isEW ? segLen : 0.7,
          1.2,
          isEW ? 0.7 : segLen,
          8,
          !isSoftwareGl,
          true,
          true,
        );
      }
      // Subtle illuminated skyway accent strip along girder side
      batch.addBox(
        stationGlowMaterial,
        isEW ? bx : bx + (v.width * 0.5 + 0.06),
        v.deckY - 0.7,
        isEW ? bz + (v.width * 0.5 + 0.06) : bz,
        isEW ? segLen : 0.12,
        0.24,
        isEW ? 0.12 : segLen,
        10,
        false,
        false,
        true,
      );
    }

    // Concrete T-Pillars spaced cleanly along median (skipping intersections!)
    const pCount = Math.floor(len / v.pillarSpacing);
    for (let pi = 0; pi <= pCount; pi++) {
      const c = minC + pi * v.pillarSpacing;
      const px = isEW ? c : cx;
      const pz = isEW ? cz : c;
      if (nearAnyIntersection(px, pz, 22)) continue;
      // Avoid Davis interior if any span touches it
      if (px > -590 && px < 1340 && pz > -440 && pz < 1490) continue;
      viaductPillarTransforms.push({ x: px, y: 0, z: pz, rotY: isEW ? 0 : Math.PI * 0.5 });
      pushBoxCollider(px, pz, 2.8, 2.8, 0);
    }

    // Overhead Freeway Gantry Signs along viaduct
    for (const frac of [0.22, 0.55, 0.82]) {
      const sc = minC + len * frac;
      const sx = isEW ? sc : cx;
      const sz = isEW ? cz : sc;
      batch.addBox(mats.steelMat, sx, v.deckY + 4.8, sz, isEW ? 0.8 : 11.5, 0.8, isEW ? 11.5 : 0.8, 4, !isSoftwareGl, true, true);
      batch.addBox(mats.highwaySignMat, sx, v.deckY + 4.8, sz, isEW ? 1.1 : 9.4, 2.8, isEW ? 9.4 : 1.1, 9.4, false, true, true);
    }
  }

  // ============================================================================
  // 4. DOWNTOWN SKYSCRAPERS & CIVIC PLAZA
  // ============================================================================
  // Central Civic Plaza & Reflecting Pool at (180, -1040)
  {
    const px = 180;
    const pz = -1040;
    batch.addGroundPlane(mats.plazaStoneMat, px, 0.24, pz, 260, 260, 26, 26);
    flatDecks.push({ minX: px - 130, maxX: px + 130, minZ: pz - 130, maxZ: pz + 130, y: 0.24 });
    // Travertine colonnade pillars framing the reflecting pool
    for (let i = -3; i <= 3; i++) {
      batch.addBox(mats.marblePillarMat, px + i * 24, 5.2, pz - 84, 1.8, 10, 1.8, 6, !isSoftwareGl, true, true);
      batch.addBox(mats.marblePillarMat, px + i * 24, 5.2, pz + 84, 1.8, 10, 1.8, 6, !isSoftwareGl, true, true);
      pushBoxCollider(px + i * 24, pz - 84, 1.9, 1.9);
      pushBoxCollider(px + i * 24, pz + 84, 1.9, 1.9);
    }
    batch.addBox(mats.marblePillarMat, px, 10.7, pz - 84, 152, 1.4, 4.5, 10, !isSoftwareGl, true, false);
    batch.addBox(mats.marblePillarMat, px, 10.7, pz + 84, 152, 1.4, 4.5, 10, !isSoftwareGl, true, false);
    for (const side of [-1, 1] as const) {
      palmTransforms.push({ x: px + side * 95, y: 0.24, z: pz - 50, rotY: 0.5, scale: 1.1 });
      palmTransforms.push({ x: px + side * 95, y: 0.24, z: pz + 50, rotY: 1.2, scale: 1.1 });
    }
  }

  for (const sk of blueprint.skyscrapers) {
    const facadeMat = mats.skyscraperMats[sk.facadeIdx % mats.skyscraperMats.length];
    const stoneMat = mats.stoneFacadeMats[sk.stoneIdx % mats.stoneFacadeMats.length];

    // Concrete plaza apron pad
    batch.addGroundPlane(mats.plazaStoneMat, sk.cx, 0.23, sk.cz, sk.w + 18, sk.d + 18, 6, 6);
    // Stone Podium Base
    batch.addBox(stoneMat, sk.cx, sk.podiumH * 0.5 + 0.22, sk.cz, sk.w, sk.podiumH, sk.d, 14, !isSoftwareGl, true, true);
    // Ground-floor glass lobby band
    batch.addBox(mats.glassCurtainMat, sk.cx, 2.8, sk.cz, sk.w + 0.4, 4.8, sk.d + 0.4, 10, false, true, true);

    // Street-level Colonnade Pillars around podium perimeter
    if (sk.hasColonnade) {
      const pSpan = 10;
      const nxCols = Math.max(2, Math.floor(sk.w / pSpan));
      for (let ci = 0; ci <= nxCols; ci++) {
        const px = sk.cx - sk.w * 0.5 - 2.2 + (ci / nxCols) * (sk.w + 4.4);
        batch.addBox(mats.marblePillarMat, px, 4.2, sk.cz + sk.d * 0.5 + 2.4, 1.3, 8.0, 1.3, 6, !isSoftwareGl, true, true);
        batch.addBox(mats.marblePillarMat, px, 4.2, sk.cz - sk.d * 0.5 - 2.4, 1.3, 8.0, 1.3, 6, !isSoftwareGl, true, true);
      }
      // Portico overhang roof connecting colonnade pillars
      batch.addBox(mats.curbConcreteMat, sk.cx, 8.5, sk.cz + sk.d * 0.5 + 1.4, sk.w + 5.6, 0.9, 3.6, 8, !isSoftwareGl, true, false);
      batch.addBox(mats.curbConcreteMat, sk.cx, 8.5, sk.cz - sk.d * 0.5 - 1.4, sk.w + 5.6, 0.9, 3.6, 8, !isSoftwareGl, true, false);
    }

    // Main Curtain-Wall Skyscraper Shaft (with architectural stepped upper setback)
    const shaftBottom = sk.podiumH + 0.22;
    const tier1H = Math.round((sk.height - sk.podiumH) * 0.68);
    const tier2H = Math.max(10, sk.height - sk.podiumH - tier1H);
    const w1 = sk.w * 0.86;
    const d1 = sk.d * 0.86;
    const w2 = sk.w * 0.64;
    const d2 = sk.d * 0.64;

    batch.addBox(facadeMat, sk.cx, shaftBottom + tier1H * 0.5, sk.cz, w1, tier1H, d1, 18, !isSoftwareGl, true, true);
    // Corner architectural aluminum fins on main shaft
    for (const sx of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        batch.addBox(
          mats.darkFrameMat,
          sk.cx + sx * (w1 * 0.5 - 0.5),
          shaftBottom + tier1H * 0.5,
          sk.cz + sz * (d1 * 0.5 - 0.5),
          1.4,
          tier1H + 1.0,
          1.4,
          10,
          false,
          true,
          true,
        );
      }
    }

    // Setback upper tier
    const tier2Mat = sk.isLandmark ? mats.glassCurtainMat : facadeMat;
    batch.addBox(tier2Mat, sk.cx, shaftBottom + tier1H + tier2H * 0.5, sk.cz, w2, tier2H, d2, 16, !isSoftwareGl, true, true);

    // Glowing architectural crown ring + rooftop parapet & mechanical penthouse
    const roofY = shaftBottom + tier1H + tier2H;
    batch.addBox(windowGlowMaterial, sk.cx, roofY + 0.5, sk.cz, w2 + 0.6, 1.0, d2 + 0.6, 12, false, false, true);
    batch.addBox(mats.roofPadMat, sk.cx, roofY + 1.2, sk.cz, w2, 0.5, d2, 12, false, true, true);
    batch.addBox(mats.steelMat, sk.cx - w2 * 0.16, roofY + 3.2, sk.cz - d2 * 0.14, w2 * 0.34, 3.6, d2 * 0.34, 6, !isSoftwareGl, true, true);

    if (sk.hasHelipad) {
      batch.addGroundPlane(mats.helipadMat, sk.cx + w2 * 0.12, roofY + 1.52, sk.cz + d2 * 0.12, 12, 12, 1, 1);
    }
    if (sk.height > 110) {
      batch.addBox(mats.steelMat, sk.cx, roofY + 11, sk.cz, 1.2, 20, 1.2, 6, false, false, true);
      beaconPositions.push({ x: sk.cx, y: roofY + 21.5, z: sk.cz });
    }

    pushBoxCollider(sk.cx, sk.cz, sk.w + (sk.hasColonnade ? 5.0 : 0.4), sk.d + (sk.hasColonnade ? 5.0 : 0.4));
  }

  // ============================================================================
  // 5. GRAND METRO HOTEL & EMERALD BAY CASINO HOTEL
  // ============================================================================
  const buildHotelResort = (h: HotelResortSpec) => {
    const isGrand = h.kind === 'grand_hotel';
    const stoneMat = isGrand ? mats.stoneFacadeMats[0] : mats.stoneFacadeMats[2];
    const glassMat = isGrand ? mats.glassCurtainMat : mats.skyscraperMats[3];
    const marqueeMat = isGrand ? mats.hotelMarqueeMat : mats.casinoMarqueeMat;

    // 1. Grand Travertine Resort Grounds + Valet Arrival Loop Driveway
    batch.addGroundPlane(mats.plazaStoneMat, h.cx, 0.24, h.cz, 380, 310, 38, 31);
    flatDecks.push({ minX: h.cx - 190, maxX: h.cx + 190, minZ: h.cz - 155, maxZ: h.cz + 155, y: 0.24 });

    // Paved Asphalt Valet Drop-off Driveway on North Boulevard Side (z = cz - 125)
    batch.addGroundPlane(mats.avenueRoadMat, h.cx, 0.25, h.cz - 115, 220, 22, 6, 1);

    // 2. Central 32-Story Luxury Resort Tower + Twin Flanking 18-Story Resort Wings
    const mainH = isGrand ? 112 : 96;
    const wingH = isGrand ? 64 : 58;
    // Podium
    batch.addBox(stoneMat, h.cx, 6.2, h.cz - 22, 164, 12, 68, 14, !isSoftwareGl, true, true);
    batch.addBox(mats.glassCurtainMat, h.cx, 4.0, h.cz - 22, 165, 7.2, 69, 12, false, true, true);

    // Main central tower
    batch.addBox(glassMat, h.cx, 12 + mainH * 0.5, h.cz - 22, 68, mainH, 46, 16, !isSoftwareGl, true, true);
    // Horizontal projecting balcony slabs every 6.5m on South (Waterfront) and North faces!
    for (let by = 18; by < 12 + mainH - 4; by += 6.5) {
      batch.addBox(mats.marblePillarMat, h.cx, by, h.cz - 22, 71.5, 0.65, 50.5, 10, false, true, false);
    }

    // Twin Wings
    for (const side of [-1, 1] as const) {
      const wx = h.cx + side * 66;
      batch.addBox(stoneMat, wx, 12 + wingH * 0.5, h.cz - 16, 48, wingH, 42, 14, !isSoftwareGl, true, true);
      batch.addBox(glassMat, wx, 12 + wingH * 0.5, h.cz - 16, 44, wingH - 2, 43.2, 14, false, true, true);
      for (let by = 18; by < 12 + wingH - 4; by += 6.5) {
        batch.addBox(mats.marblePillarMat, wx, by, h.cz - 16, 51, 0.6, 46, 10, false, true, false);
      }
    }

    // Glowing Hotel Crown Sign & Helipad
    const topY = 12 + mainH;
    batch.addBox(windowGlowMaterial, h.cx, topY + 1.0, h.cz - 22, 70, 2.0, 48, 12, false, false, true);
    batch.addGroundPlane(mats.helipadMat, h.cx, topY + 2.1, h.cz - 22, 16, 16, 1, 1);
    beaconPositions.push({ x: h.cx, y: topY + 8, z: h.cz - 22 });

    // 3. GRAND MARBLE PILLARED PORTE-COCHERE (12 FLUTED COLUMNS + MARQUEE CANOPY!)
    const porteZ = h.cz - 82;
    for (let px = -55; px <= 55; px += 22) {
      batch.addBox(mats.marblePillarMat, h.cx + px, 5.4, porteZ - 14, 1.9, 10.4, 1.9, 6, !isSoftwareGl, true, true);
      batch.addBox(mats.marblePillarMat, h.cx + px, 5.4, porteZ + 10, 1.9, 10.4, 1.9, 6, !isSoftwareGl, true, true);
      pushBoxCollider(h.cx + px, porteZ - 14, 2.0, 2.0);
      pushBoxCollider(h.cx + px, porteZ + 10, 2.0, 2.0);
    }
    // Sweeping Porte-Cochere Roof Canopy + Illuminated Hotel Marquee Sign
    batch.addBox(mats.marblePillarMat, h.cx, 11.2, porteZ - 2, 128, 1.6, 32, 12, !isSoftwareGl, true, false);
    batch.addBox(marqueeMat, h.cx, 12.8, porteZ - 17, 68, 6.2, 1.2, 68, false, false, true);
    batch.addBox(marqueeMat, h.cx, topY - 8, h.cz + 2, 60, 9.5, 1.2, 60, false, false, true);

    // 4. WATERFRONT INFINITY POOL PLAZA + CABANAS + PALMS (z = cz + 55..135)
    const poolZ = h.cz + 82;
    batch.addBox(mats.marblePillarMat, h.cx, 0.35, poolZ, 126, 0.5, 58, 12, false, true, true);
    batch.addGroundPlane(mats.poolWaterMat, h.cx, 0.62, poolZ, 118, 50, 1, 1);
    // Resort colonnade pergola pillars beside pool
    for (const side of [-1, 1] as const) {
      for (let pz = -24; pz <= 24; pz += 16) {
        batch.addBox(mats.marblePillarMat, h.cx + side * 74, 3.2, poolZ + pz, 1.1, 6.0, 1.1, 4, !isSoftwareGl, true, true);
      }
      batch.addBox(mats.marblePillarMat, h.cx + side * 74, 6.4, poolZ, 4.2, 0.7, 56, 8, !isSoftwareGl, true, false);
    }
    for (let px = -140; px <= 140; px += 35) {
      if (Math.abs(px) > 65) {
        palmTransforms.push({ x: h.cx + px, y: 0.24, z: h.cz + 125, rotY: px * 0.2, scale: 1.18 });
        palmTransforms.push({ x: h.cx + px, y: 0.24, z: h.cz - 135, rotY: px * 0.3, scale: 1.15 });
      }
    }

    pushBoxCollider(h.cx, h.cz - 22, 166, 70);
  };
  blueprint.hotels.forEach(buildHotelResort);

  // ============================================================================
  // 6. COMMERCIAL SHOPPING PLAZAS
  // ============================================================================
  for (const cb of blueprint.commercials) {
    const shopMat = mats.shopFacadeMats[cb.shopIdx % mats.shopFacadeMats.length];
    const upperMat = mats.stoneFacadeMats[cb.upperIdx % mats.stoneFacadeMats.length];
    batch.addGroundPlane(mats.plazaStoneMat, cb.cx, 0.23, cb.cz, cb.w + 16, cb.d + 16, 4, 4);
    batch.addBox(shopMat, cb.cx, 3.6, cb.cz, cb.w, 6.8, cb.d, 12, !isSoftwareGl, true, true, cb.rotY);
    if (cb.height > 8) {
      batch.addBox(upperMat, cb.cx, 7.0 + (cb.height - 7) * 0.5, cb.cz, cb.w * 0.94, cb.height - 7, cb.d * 0.9, 12, !isSoftwareGl, true, true, cb.rotY);
    }
    // Front colonnade pillars
    for (let px = -cb.w * 0.42; px <= cb.w * 0.42; px += 10) {
      const cos = Math.cos(cb.rotY);
      const sin = Math.sin(cb.rotY);
      const lz = cb.d * 0.5 + 2.2;
      batch.addBox(mats.marblePillarMat, cb.cx + px * cos - lz * sin, 3.6, cb.cz + px * sin + lz * cos, 0.9, 6.8, 0.9, 4, !isSoftwareGl, true, true, cb.rotY);
    }
    pushBoxCollider(cb.cx, cb.cz, cb.w + 3, cb.d + 3, cb.rotY);
  }

  // ============================================================================
  // 7. REALISTIC MULTI-PART MODERN GTA HOUSES & LUXURY VILLAS (300+ HOMES!)
  // ============================================================================
  const buildModernHouse = (hs: ModernHouseSpec) => {
    const facadeMat = mats.houseFacadeMats[hs.facadeIdx % mats.houseFacadeMats.length];
    const accentStoneMat = mats.stoneFacadeMats[hs.stoneIdx % mats.stoneFacadeMats.length];
    const cos = Math.cos(hs.rotY);
    const sin = Math.sin(hs.rotY);
    const toW = (lx: number, lz: number): [number, number] => [
      hs.cx + lx * cos - lz * sin,
      hs.cz + lx * sin + lz * cos,
    ];

    // 1. Yard Lawn Pad & Paved Driveway connecting to street
    batch.addGroundPlane(mats.lawnGrassMat, hs.cx, 0.21, hs.cz, hs.lotW - 2, hs.lotD - 2, 4, 4);
    const [drvX, drvZ] = toW(hs.lotW * 0.24, hs.lotD * 0.28);
    batch.addBox(mats.plazaStoneMat, drvX, 0.23, drvZ, 9.5, 0.08, hs.lotD * 0.44, 4, false, true, true, hs.rotY);

    const mainW = Math.min(28, hs.lotW * 0.58);
    const mainD = Math.min(20, hs.lotD * 0.42);
    const groundH = hs.tier === 'villa' ? 4.4 : 3.8;
    const upperH = hs.stories === 3 ? 7.6 : 4.0;

    // 2. Travertine Foundation Plinth
    const [bX, bZ] = toW(-hs.lotW * 0.08, -2);
    batch.addBox(mats.curbConcreteMat, bX, 0.45, bZ, mainW + 3, 0.5, mainD + 3, 8, false, true, true, hs.rotY);

    // 3. Ground Floor Living Volume + Recessed Panoramic Window Glass Wall
    batch.addBox(accentStoneMat, bX, 0.7 + groundH * 0.5, bZ, mainW, groundH, mainD, 10, !isSoftwareGl, true, true, hs.rotY);
    batch.addBox(mats.glassCurtainMat, bX, 0.7 + groundH * 0.5, bZ, mainW * 0.72, groundH * 0.78, mainD + 0.35, 8, false, true, true, hs.rotY);

    // 4. Attached 2-Car Garage Wing with Sectional Door
    const [garX, garZ] = toW(hs.lotW * 0.24, 1.5);
    batch.addBox(facadeMat, garX, 0.7 + 1.85, garZ, 10.5, 3.7, 9.5, 8, !isSoftwareGl, true, true, hs.rotY);
    batch.addBox(mats.darkFrameMat, garX, 0.7 + 1.45, garZ + (cos > 0 ? 4.82 : -4.82), 7.6, 2.7, 0.25, 4, false, true, true, hs.rotY);

    // 5. Cantilevered Second/Third Floor Volume (offset asymmetrically like Los Santos/Vinewood modern architecture!)
    const [upX, upZ] = toW(-hs.lotW * 0.02, -0.5);
    batch.addBox(facadeMat, upX, 0.7 + groundH + upperH * 0.5, upZ, mainW * 0.88, upperH, mainD * 0.92, 10, !isSoftwareGl, true, true, hs.rotY);
    batch.addBox(mats.glassCurtainMat, upX, 0.7 + groundH + upperH * 0.5, upZ, mainW * 0.62, upperH * 0.72, mainD * 0.94, 8, false, true, true, hs.rotY);

    // 6. Sleek Architectural Portico Pillars & Cantilevered Roof Eaves + Glass Balcony Railings
    const roofY = 0.7 + groundH + upperH;
    batch.addBox(mats.darkFrameMat, upX, roofY + 0.35, upZ, mainW * 0.98, 0.7, mainD * 1.08, 10, !isSoftwareGl, true, false, hs.rotY);
    // Front Porch Overhang & Portico Pillars
    const [porX, porZ] = toW(-hs.lotW * 0.08, mainD * 0.5 + 2.1);
    batch.addBox(mats.marblePillarMat, porX, 0.7 + groundH + 0.1, porZ, mainW * 0.6, 0.45, 4.2, 8, !isSoftwareGl, true, false, hs.rotY);
    for (const pOff of [-mainW * 0.26, 0, mainW * 0.26]) {
      const [px, pz] = toW(-hs.lotW * 0.08 + pOff, mainD * 0.5 + 3.6);
      batch.addBox(mats.marblePillarMat, px, 0.7 + groundH * 0.5, pz, 0.65, groundH, 0.65, 4, !isSoftwareGl, true, true, hs.rotY);
    }

    // 7. Perimeter Privacy Wall with Stone Entry Gate Pillars
    const wallZFront = hs.lotD * 0.46;
    const [gL_x, gL_z] = toW(hs.lotW * 0.13, wallZFront);
    const [gR_x, gR_z] = toW(hs.lotW * 0.35, wallZFront);
    batch.addBox(accentStoneMat, gL_x, 1.35, gL_z, 1.1, 2.3, 1.1, 4, !isSoftwareGl, true, true, hs.rotY);
    batch.addBox(accentStoneMat, gR_x, 1.35, gR_z, 1.1, 2.3, 1.1, 4, !isSoftwareGl, true, true, hs.rotY);
    const [wallL_x, wallL_z] = toW(-hs.lotW * 0.16, wallZFront);
    batch.addBox(facadeMat, wallL_x, 1.0, wallL_z, hs.lotW * 0.52, 1.6, 0.55, 8, !isSoftwareGl, true, true, hs.rotY);

    // 8. Luxury Backyard Swimming Pool Water + Courtyard Palms
    if (hs.hasPool) {
      const [plX, plZ] = toW(-hs.lotW * 0.08, -hs.lotD * 0.34);
      batch.addBox(mats.marblePillarMat, plX, 0.3, plZ, 15.5, 0.22, 8.5, 6, false, true, true, hs.rotY);
      batch.addBox(mats.poolWaterMat, plX, 0.43, plZ, 13.5, 0.06, 6.8, 1, false, true, true, hs.rotY);
    }

    const [trX, trZ] = toW(-hs.lotW * 0.36, hs.lotD * 0.3);
    if (hs.tier === 'villa') {
      palmTransforms.push({ x: trX, y: 0.22, z: trZ, rotY: hs.cx * 0.1, scale: 0.88 });
    } else {
      treeTransforms.push({ x: trX, y: 0.22, z: trZ, rotY: hs.cz * 0.1, scale: 0.85 });
    }

    // Solid building collider covering house footprint
    pushBoxCollider(hs.cx, hs.cz - 1.5, mainW + 6, mainD + 4, hs.rotY);
  };
  blueprint.houses.forEach(buildModernHouse);

  // Flush all chunked static buildings, roads, sidewalks, bridges & water into scene!
  batch.buildInto(root, disposables);

  // ============================================================================
  // 8. GPU INSTANCED PROPS (STREETLIGHTS, VIADUCT PILLARS, PALMS, TREES, YACHTS)
  // ============================================================================
  const dummy = new THREE.Object3D();

  // 8a. Multi-part Street Lights (plinth + mast + outreach arm + glowing LED head)
  if (streetLampTransforms.length > 0) {
    const count = streetLampTransforms.length;
    const baseGeo = new THREE.CylinderGeometry(0.22, 0.32, 0.9, 6);
    baseGeo.translate(0, 0.45, 0);
    const mastGeo = new THREE.CylinderGeometry(0.11, 0.17, 8.4, 6);
    mastGeo.translate(0, 4.65, 0);
    const armGeo = new THREE.BoxGeometry(2.6, 0.14, 0.16);
    armGeo.translate(1.2, 8.75, 0);
    const headGeo = new THREE.BoxGeometry(1.1, 0.18, 0.48);
    headGeo.translate(2.35, 8.64, 0);

    const baseInst = new THREE.InstancedMesh(baseGeo, mats.steelMat, count);
    const mastInst = new THREE.InstancedMesh(mastGeo, mats.steelMat, count);
    const armInst = new THREE.InstancedMesh(armGeo, mats.steelMat, count);
    const headInst = new THREE.InstancedMesh(headGeo, streetLampGlowMaterial, count);
    mastInst.castShadow = !isSoftwareGl;

    for (let i = 0; i < count; i++) {
      const t = streetLampTransforms[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      baseInst.setMatrixAt(i, dummy.matrix);
      mastInst.setMatrixAt(i, dummy.matrix);
      armInst.setMatrixAt(i, dummy.matrix);
      headInst.setMatrixAt(i, dummy.matrix);
    }
    for (const inst of [baseInst, mastInst, armInst, headInst]) {
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      root.add(inst);
      disposables.push(inst);
    }
    disposables.push(baseGeo, mastGeo, armGeo, headGeo);
  }

  // 8b. Monumental Concrete Viaduct T-Pillars (footing + ribbed shaft + flared hammerhead cap)
  if (viaductPillarTransforms.length > 0) {
    const count = viaductPillarTransforms.length;
    const footingGeo = new THREE.BoxGeometry(3.4, 1.0, 3.8);
    footingGeo.translate(0, 0.5, 0);
    const shaftGeo = new THREE.BoxGeometry(2.0, 8.4, 2.4);
    shaftGeo.translate(0, 5.1, 0);
    const capGeo = new THREE.BoxGeometry(2.6, 1.8, 12.6);
    capGeo.translate(0, 9.7, 0);

    const footInst = new THREE.InstancedMesh(footingGeo, mats.curbConcreteMat, count);
    const shaftInst = new THREE.InstancedMesh(shaftGeo, mats.pillarConcreteMat, count);
    const capInst = new THREE.InstancedMesh(capGeo, mats.viaductConcreteMat, count);
    shaftInst.castShadow = !isSoftwareGl;
    capInst.castShadow = !isSoftwareGl;
    shaftInst.receiveShadow = true;
    capInst.receiveShadow = true;

    for (let i = 0; i < count; i++) {
      const t = viaductPillarTransforms[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      footInst.setMatrixAt(i, dummy.matrix);
      shaftInst.setMatrixAt(i, dummy.matrix);
      capInst.setMatrixAt(i, dummy.matrix);
    }
    for (const inst of [footInst, shaftInst, capInst]) {
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      root.add(inst);
      disposables.push(inst);
    }
    disposables.push(footingGeo, shaftGeo, capGeo);
  }

  // 8c. Intersection Traffic Signal Gantries
  if (trafficSignalTransforms.length > 0) {
    const count = trafficSignalTransforms.length;
    const poleGeo = new THREE.CylinderGeometry(0.16, 0.22, 7.2, 6);
    poleGeo.translate(0, 3.6, 0);
    const armGeo = new THREE.BoxGeometry(6.8, 0.22, 0.22);
    armGeo.translate(3.2, 6.9, 0);
    const boxGeo = new THREE.BoxGeometry(0.45, 1.25, 0.45);
    boxGeo.translate(4.8, 6.4, 0);
    const lampGeo = new THREE.BoxGeometry(0.52, 0.34, 0.52);
    lampGeo.translate(4.8, 6.72, 0);

    const poleInst = new THREE.InstancedMesh(poleGeo, mats.darkFrameMat, count);
    const armInst = new THREE.InstancedMesh(armGeo, mats.darkFrameMat, count);
    const boxInst = new THREE.InstancedMesh(boxGeo, mats.darkFrameMat, count);
    const lampInst = new THREE.InstancedMesh(lampGeo, mats.signalGreenMat, count);

    for (let i = 0; i < count; i++) {
      const t = trafficSignalTransforms[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleInst.setMatrixAt(i, dummy.matrix);
      armInst.setMatrixAt(i, dummy.matrix);
      boxInst.setMatrixAt(i, dummy.matrix);
      lampInst.setMatrixAt(i, dummy.matrix);
    }
    for (const inst of [poleInst, armInst, boxInst, lampInst]) {
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      root.add(inst);
      disposables.push(inst);
    }
    disposables.push(poleGeo, armGeo, boxGeo, lampGeo);
  }

  // 8d. California Palm Trees
  if (palmTransforms.length > 0) {
    const count = palmTransforms.length;
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.42, 11.5, 6);
    trunkGeo.translate(0, 5.75, 0);

    // Build curved 6-frond radial palm crown geometry cleanly
    const frondBatch = new SectorMaterialBatcher();
    for (let f = 0; f < 6; f++) {
      const a = (f / 6) * Math.PI * 2;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      frondBatch.addQuad(
        mats.palmLeafMat,
        cos * 0.2, 11.4, sin * 0.2,
        cos * 2.6 - sin * 0.55, 12.1, sin * 2.6 + cos * 0.55,
        cos * 4.8, 10.7, sin * 4.8,
        cos * 2.6 + sin * 0.55, 12.1, sin * 2.6 - cos * 0.55,
        0, 1, 0,
        0, 0, 1, 1,
        !isSoftwareGl, true,
      );
    }
    const frondHolder = new THREE.Group();
    frondBatch.buildInto(frondHolder, disposables);
    const crownMesh = frondHolder.children[0] as THREE.Mesh | undefined;

    const trunkInst = new THREE.InstancedMesh(trunkGeo, mats.palmBarkMat, count);
    trunkInst.castShadow = !isSoftwareGl;
    const crownInst = crownMesh
      ? new THREE.InstancedMesh(crownMesh.geometry, mats.palmLeafMat, count)
      : null;
    if (crownInst) crownInst.castShadow = !isSoftwareGl;

    for (let i = 0; i < count; i++) {
      const t = palmTransforms[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
      crownInst?.setMatrixAt(i, dummy.matrix);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    root.add(trunkInst);
    disposables.push(trunkInst, trunkGeo);

    if (crownInst) {
      crownInst.instanceMatrix.needsUpdate = true;
      crownInst.computeBoundingSphere();
      root.add(crownInst);
      disposables.push(crownInst);
    }
  }

  // 8e. Urban Broadleaf Boulevard & Courtyard Trees
  if (treeTransforms.length > 0) {
    const count = treeTransforms.length;
    const tTrunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 4.2, 5);
    tTrunkGeo.translate(0, 2.1, 0);
    const tCrownGeo = new THREE.IcosahedronGeometry(2.8, 1);
    tCrownGeo.scale(1.1, 0.9, 1.1);
    tCrownGeo.translate(0, 5.4, 0);

    const tTrunkInst = new THREE.InstancedMesh(tTrunkGeo, mats.treeBarkMat, count);
    const tCrownInst = new THREE.InstancedMesh(tCrownGeo, mats.treeLeafMat, count);
    tCrownInst.castShadow = !isSoftwareGl;

    for (let i = 0; i < count; i++) {
      const t = treeTransforms[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      tTrunkInst.setMatrixAt(i, dummy.matrix);
      tCrownInst.setMatrixAt(i, dummy.matrix);
    }
    for (const inst of [tTrunkInst, tCrownInst]) {
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      root.add(inst);
      disposables.push(inst);
    }
    disposables.push(tTrunkGeo, tCrownGeo);
  }

  // 8f. Docked Luxury Marina Yachts
  if (yachtTransforms.length > 0) {
    const count = yachtTransforms.length;
    const hullGeo = new THREE.BoxGeometry(5.6, 1.9, 18.5);
    hullGeo.translate(0, 0.85, 0);
    const cabinGeo = new THREE.BoxGeometry(4.2, 1.8, 10.2);
    cabinGeo.translate(0, 2.6, -1.2);
    const glassGeo = new THREE.BoxGeometry(4.32, 0.85, 9.2);
    glassGeo.translate(0, 2.75, -1.2);

    const hullInst = new THREE.InstancedMesh(hullGeo, mats.marblePillarMat, count);
    const cabinInst = new THREE.InstancedMesh(cabinGeo, mats.marblePillarMat, count);
    const glassInst = new THREE.InstancedMesh(glassGeo, mats.glassCurtainMat, count);
    hullInst.castShadow = !isSoftwareGl;

    for (let i = 0; i < count; i++) {
      const t = yachtTransforms[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      hullInst.setMatrixAt(i, dummy.matrix);
      cabinInst.setMatrixAt(i, dummy.matrix);
      glassInst.setMatrixAt(i, dummy.matrix);
    }
    for (const inst of [hullInst, cabinInst, glassInst]) {
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      root.add(inst);
      disposables.push(inst);
    }
    disposables.push(hullGeo, cabinGeo, glassGeo);
  }

  // 8g. Rooftop Aviation Red Warning Beacons
  const beaconMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ef4444'),
    emissive: new THREE.Color('#ef4444'),
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  disposables.push(beaconMat);

  if (beaconPositions.length > 0) {
    const bGeo = new THREE.SphereGeometry(0.95, 8, 6);
    const bInst = new THREE.InstancedMesh(bGeo, beaconMat, beaconPositions.length);
    for (let i = 0; i < beaconPositions.length; i++) {
      const p = beaconPositions[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bInst.setMatrixAt(i, dummy.matrix);
    }
    bInst.instanceMatrix.needsUpdate = true;
    bInst.computeBoundingSphere();
    root.add(bInst);
    disposables.push(bInst, bGeo);
  }

  // ============================================================================
  // 9. HIGH-SPEED GROUND ELEVATION & COLLISION QUERIES
  // ============================================================================
  const groundAt = (x: number, z: number): number | null => {
    // 1. Elevated Harbor & Canal Bridges first
    let maxBridgeY: number | null = null;
    for (let i = 0; i < bridgeSpans.length; i++) {
      const b = bridgeSpans[i];
      const along = b.orientation === 'ns' ? z - b.cz : x - b.cx;
      const across = b.orientation === 'ns' ? x - b.cx : z - b.cz;
      if (Math.abs(along) <= b.halfLen + 1 && Math.abs(across) <= b.halfW + 0.8) {
        const u = THREE.MathUtils.clamp((along + b.halfLen) / (b.halfLen * 2), 0, 1);
        const y = b.baseY + Math.pow(Math.sin(u * Math.PI), 1.35) * (b.peakY - b.baseY) + 0.04;
        if (maxBridgeY === null || y > maxBridgeY) maxBridgeY = y;
      }
    }
    if (maxBridgeY !== null) return maxBridgeY;

    // 2. Waterfront Promenades, Resort Plazas & Marina Piers
    for (let i = 0; i < flatDecks.length; i++) {
      const d = flatDecks[i];
      if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) {
        return d.y;
      }
    }

    // 3. Wide City Roads & Intersections
    for (let i = 0; i < roadZones.length; i++) {
      const r = roadZones[i];
      if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
        return r.y;
      }
    }

    // 4. Sidewalks
    for (let i = 0; i < sidewalkZones.length; i++) {
      const s = sidewalkZones[i];
      if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) {
        return s.y;
      }
    }

    // 5. Urban Concrete / Stone Block Ground Pads
    for (let i = 0; i < urbanPadZones.length; i++) {
      const p = urbanPadZones[i];
      if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ) {
        return p.y;
      }
    }

    return null;
  };

  const resolveCircle = (x: number, z: number, r: number): [number, number] => {
    if (x < -3700 || x > 3400 || z < -3100 || z > 3350) return [x, z];
    let cx = x;
    let cz = z;

    for (let iter = 0; iter < 2; iter++) {
      let moved = false;
      const rects = rectHash.near(cx, cz, r + 4);
      for (let i = 0; i < rects.length; i++) {
        const b = rects[i];
        const clx = Math.max(b.minX, Math.min(cx, b.maxX));
        const clz = Math.max(b.minZ, Math.min(cz, b.maxZ));
        const dx = cx - clx;
        const dz = cz - clz;
        const d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          if (d2 > 1e-6) {
            const d = Math.sqrt(d2);
            const push = r - d;
            cx += (dx / d) * push;
            cz += (dz / d) * push;
          } else {
            // Inside rect: push out nearest edge
            const dl = cx - b.minX;
            const dr = b.maxX - cx;
            const dt = cz - b.minZ;
            const db = b.maxZ - cz;
            const m = Math.min(dl, dr, dt, db);
            if (m === dl) cx = b.minX - r;
            else if (m === dr) cx = b.maxX + r;
            else if (m === dt) cz = b.minZ - r;
            else cz = b.maxZ + r;
          }
          moved = true;
        }
      }

      const circles = circleHash.near(cx, cz, r + 2);
      for (let i = 0; i < circles.length; i++) {
        const c = circles[i];
        const dx = cx - c.x;
        const dz = cz - c.z;
        const minD = r + c.r;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD * minD) {
          const d = Math.sqrt(d2) || 1e-4;
          cx = c.x + (dx / d) * minD;
          cz = c.z + (dz / d) * minD;
          moved = true;
        }
      }
      if (!moved) break;
    }
    return [cx, cz];
  };

  // Prevent unused import lint warnings if hash01 isn't needed directly here
  void hash01;

  return {
    root,
    blueprint,
    groundAt,
    resolveCircle,
    updateDynamic: (elapsed: number) => {
      mats.updateTime(elapsed);
      const pulse = 1.1 + Math.sin(elapsed * 3.6) * 1.1;
      beaconMat.emissiveIntensity = Math.max(0.25, pulse);
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
