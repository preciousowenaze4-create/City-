import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  bridgeElevationAt,
  rampElevationAt,
  resolveLayerElevation,
} from './cityLayoutMath';
import {
  buildGtaCityBlueprint,
  type ArchedBridgeSpec,
  type GtaCityBlueprint,
  type HotelResortSpec,
  type ModernHouseSpec,
  type RampSpanSpec,
  type SkyscraperSpec,
  type ViaductSpanSpec,
} from './gtaCityLayout';
import type { GtaCityMaterialPalette } from './gtaCityTextures';
import { hash01, SpatialHash } from './openWorldGeo';
import { isInCustomDistrict } from './worldLayout';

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

interface BuiltSector {
  group: THREE.Group;
  cx: number;
  cz: number;
}

class SectorMaterialBatcher {
  private readonly buckets = new Map<
    string,
    {
      sx: number;
      sz: number;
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
        sx: sectorX,
        sz: sectorZ,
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

  // Continuous sloped 3D ribbon connecting centerline (x0,*,z0)->(x1,*,z1) with zero stair steps
  public addSlopedPrism(
    mat: THREE.Material,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    pxN: number,
    pzN: number,
    halfW: number,
    yBot0: number,
    yTop0: number,
    yBot1: number,
    yTop1: number,
    uRep: number,
    vSideRep: number,
    castShadow = true,
    receiveShadow = true,
    includeBottom = true,
  ): void {
    const lx0 = x0 - pxN * halfW;
    const lz0 = z0 - pzN * halfW;
    const rx0 = x0 + pxN * halfW;
    const rz0 = z0 + pzN * halfW;
    const lx1 = x1 - pxN * halfW;
    const lz1 = z1 - pzN * halfW;
    const rx1 = x1 + pxN * halfW;
    const rz1 = z1 + pzN * halfW;

    // Top sloped face
    this.addQuad(mat, lx0, yTop0, lz0, lx1, yTop1, lz1, rx1, yTop1, rz1, rx0, yTop0, rz0, 0, 1, 0, 0, 0, uRep, 1, castShadow, receiveShadow);
    if (includeBottom) {
      this.addQuad(mat, lx0, yBot0, lz0, rx0, yBot0, rz0, rx1, yBot1, rz1, lx1, yBot1, lz1, 0, -1, 0, 0, 0, uRep, 1, false, receiveShadow);
    }
    // Left & Right sloped vertical walls
    this.addQuad(mat, lx0, yBot0, lz0, lx1, yBot1, lz1, lx1, yTop1, lz1, lx0, yTop0, lz0, -pxN, 0, -pzN, 0, 0, uRep, vSideRep, castShadow, receiveShadow);
    this.addQuad(mat, rx0, yBot0, rz0, rx0, yTop0, rz0, rx1, yTop1, rz1, rx1, yBot1, rz1, pxN, 0, pzN, 0, 0, uRep, vSideRep, castShadow, receiveShadow);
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

  public buildInto(root: THREE.Group, disposables: Array<{ dispose: () => void }>): BuiltSector[] {
    const sectorGroups = new Map<string, BuiltSector>();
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

      const sKey = `${entry.sx}:${entry.sz}`;
      let sec = sectorGroups.get(sKey);
      if (!sec) {
        const group = new THREE.Group();
        group.name = `GtaSector_${entry.sx}_${entry.sz}`;
        root.add(group);
        sec = {
          group,
          cx: (entry.sx + 0.5) * 1000,
          cz: (entry.sz + 0.5) * 1000,
        };
        sectorGroups.set(sKey, sec);
      }
      sec.group.add(mesh);
      disposables.push(geo);
    }
    return Array.from(sectorGroups.values());
  }
}

export interface BuiltGtaMetropolis {
  root: THREE.Group;
  blueprint: GtaCityBlueprint;
  groundAt: (x: number, z: number, hintY?: number) => number | null;
  resolveCircle: (x: number, z: number, r: number) => [number, number];
  updateDynamic: (
    elapsed: number,
    camX?: number,
    camZ?: number,
    renderDistance?: number,
    propsDistance?: number,
  ) => void;
  updateSunLighting: (
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    skyHorizon: THREE.Color,
    skyZenith: THREE.Color,
  ) => void;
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
  const bridgeHash = new SpatialHash<ArchedBridgeSpec>(180);
  const rampHash = new SpatialHash<RampSpanSpec>(140);
  const viaductHash = new SpatialHash<ViaductSpanSpec>(160);
  const flatDeckHash = new SpatialHash<FlatDeckZone>(96);
  const roadHash = new SpatialHash<FlatDeckZone>(96);
  const sidewalkHash = new SpatialHash<FlatDeckZone>(96);
  const urbanPadHash = new SpatialHash<FlatDeckZone>(128);

  const flatDecks = {
    push: (z: FlatDeckZone) => flatDeckHash.insert(z.minX, z.minZ, z.maxX, z.maxZ, z),
  };
  const roadZones = {
    push: (z: FlatDeckZone) => roadHash.insert(z.minX, z.minZ, z.maxX, z.maxZ, z),
  };
  const sidewalkZones = {
    push: (z: FlatDeckZone) => sidewalkHash.insert(z.minX, z.minZ, z.maxX, z.maxZ, z),
  };
  const urbanPadZones = {
    push: (z: FlatDeckZone) => urbanPadHash.insert(z.minX, z.minZ, z.maxX, z.maxZ, z),
  };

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
    if (checkCollision) pushCircleCollider(x, z, 0.22);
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
  // Clean CPM Garage Boulevard & Downtown South Approach (replaces cluttered north strip)
  addUrbanBlockPad(-640, 1380, -520, 420);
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
  // Emerald Palms Island Coastal Plateau Urban Pads
  addUrbanBlockPad(4970, 6330, -400, 720);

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

      flatDecks.push({ minX: wb.minX - promW, maxX: wb.maxX + promW, minZ: wb.minZ - promW, maxZ: wb.minZ, y: 0.34 });
      flatDecks.push({ minX: wb.minX - promW, maxX: wb.maxX + promW, minZ: wb.maxZ, maxZ: wb.maxZ + promW, y: 0.34 });
      flatDecks.push({ minX: wb.minX - promW, maxX: wb.minX, minZ: wb.minZ, maxZ: wb.maxZ, y: 0.34 });
      flatDecks.push({ minX: wb.maxX, maxX: wb.maxX + promW, minZ: wb.minZ, maxZ: wb.maxZ, y: 0.34 });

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

  // Arched Concrete & Suspension Harbor / Island Bridges on Tall Concrete Piers
  const bridgeHeight = (br: ArchedBridgeSpec, x: number, z: number): number => {
    const h = bridgeElevationAt(br, x, z);
    return h ?? br.baseY;
  };

  for (const br of blueprint.bridges) {
    const segs = br.length > 400 ? 48 : 36;
    const hw = br.width * 0.5;
    const halfLen = br.length * 0.5;
    if (br.orientation === 'ns') {
      bridgeHash.insert(br.cx - hw - 2, br.cz - halfLen - 2, br.cx + hw + 2, br.cz + halfLen + 2, br);
    } else {
      bridgeHash.insert(br.cx - halfLen - 2, br.cz - hw - 2, br.cx + halfLen + 2, br.cz + hw + 2, br);
    }

    for (let i = 0; i < segs; i++) {
      const t0 = -1 + (i / segs) * 2;
      const t1 = -1 + ((i + 1) / segs) * 2;
      const s0 = t0 * halfLen;
      const s1 = t1 * halfLen;
      const y0 = br.baseY + 0.5 * (1 + Math.cos(t0 * Math.PI)) * (br.peakY - br.baseY);
      const y1 = br.baseY + 0.5 * (1 + Math.cos(t1 * Math.PI)) * (br.peakY - br.baseY);

      if (br.orientation === 'ns') {
        const z0 = br.cz + s0;
        const z1 = br.cz + s1;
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
        // Sloped concrete deck soffit + outer safety parapets (zero stair-stepping)
        batch.addSlopedPrism(mats.viaductConcreteMat, br.cx, z0, br.cx, z1, 1, 0, hw + 0.15, y0 - 1.25, y0 - 0.02, y1 - 1.25, y1 - 0.02, 2, 0.3, !isSoftwareGl, true, true);
        for (const side of [-1, 1] as const) {
          const bx = br.cx + side * (hw + 0.35);
          batch.addSlopedPrism(mats.viaductConcreteMat, bx, z0, bx, z1, 1, 0, 0.38, y0 - 1.25, y0 + 0.98, y1 - 1.25, y1 + 0.98, 2, 0.4, !isSoftwareGl, true, false);
        }
        pushRectCollider(br.cx + hw + 0.15, br.cx + hw + 0.9, z0, z1);
        pushRectCollider(br.cx - hw - 0.9, br.cx - hw - 0.15, z0, z1);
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
        batch.addSlopedPrism(mats.viaductConcreteMat, x0, br.cz, x1, br.cz, 0, 1, hw + 0.15, y0 - 1.25, y0 - 0.02, y1 - 1.25, y1 - 0.02, 2, 0.3, !isSoftwareGl, true, true);
        for (const side of [-1, 1] as const) {
          const bz = br.cz + side * (hw + 0.35);
          batch.addSlopedPrism(mats.viaductConcreteMat, x0, bz, x1, bz, 0, 1, 0.38, y0 - 1.25, y0 + 0.98, y1 - 1.25, y1 + 0.98, 2, 0.4, !isSoftwareGl, true, false);
        }
        pushRectCollider(x0, x1, br.cz + hw + 0.15, br.cz + hw + 0.9);
        pushRectCollider(x0, x1, br.cz - hw - 0.9, br.cz - hw - 0.15);
      }
    }

    // Bridge Concrete Piers standing cleanly in water + Bridge Streetlamps
    for (let pi = 1; pi < br.pierCount; pi++) {
      const s = -halfLen + (pi / br.pierCount) * br.length;
      const px = br.orientation === 'ns' ? br.cx : br.cx + s;
      const pz = br.orientation === 'ns' ? br.cz + s : br.cz;
      const deckY = bridgeHeight(br, px, pz);
      const off = hw * 0.78;
      const p1x = br.orientation === 'ns' ? px - off : px;
      const p1z = br.orientation === 'ns' ? pz : pz - off;
      const p2x = br.orientation === 'ns' ? px + off : px;
      const p2z = br.orientation === 'ns' ? pz : pz + off;
      const colH = deckY + 14.0;
      batch.addBox(mats.pillarConcreteMat, p1x, colH * 0.5 - 14.0, p1z, 2.6, colH, 2.6, 6, !isSoftwareGl, true, true);
      batch.addBox(mats.pillarConcreteMat, p2x, colH * 0.5 - 14.0, p2z, 2.6, colH, 2.6, 6, !isSoftwareGl, true, true);
      batch.addBox(
        mats.viaductConcreteMat,
        px,
        deckY - 1.1,
        pz,
        br.orientation === 'ns' ? br.width + 2 : 3.2,
        1.6,
        br.orientation === 'ns' ? 3.2 : br.width + 2,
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

    // Monumental Cable-Stay Suspension Pylon Towers over Emerald Strait!
    if (br.isSuspension && br.orientation === 'ew') {
      const pylonOffsets = [-br.length * 0.22, br.length * 0.22];
      const pylonH = 72;
      for (const po of pylonOffsets) {
        const px = br.cx + po;
        const deckY = bridgeHeight(br, px, br.cz);
        const sideZ = hw + 1.35;
        for (const sz of [-sideZ, sideZ] as const) {
          batch.addBox(mats.steelMat, px, pylonH * 0.5 - 12, br.cz + sz, 4.2, pylonH, 4.2, 8, !isSoftwareGl, true, true);
          beaconPositions.push({ x: px, y: pylonH - 11.2, z: br.cz + sz });
        }
        // High portal cross-braces
        batch.addBox(mats.steelMat, px, deckY + 26, br.cz, 3.6, 2.6, br.width + 4.4, 8, !isSoftwareGl, true, true);
        batch.addBox(mats.steelMat, px, pylonH - 16, br.cz, 3.8, 3.2, br.width + 4.8, 8, !isSoftwareGl, true, true);
        // Diagonal continuous stay cables fanning symmetrically from pylon to bridge barriers
        const topY = pylonH - 16;
        for (let ci = 1; ci <= 6; ci++) {
          const span = ci * 36;
          for (const dir of [-1, 1] as const) {
            const anchorX = px + dir * span;
            const anchorY = bridgeHeight(br, anchorX, br.cz) + 0.85;
            for (const szSign of [-1, 1] as const) {
              const czSide = br.cz + szSign * (sideZ - 0.4);
              batch.addSlopedPrism(
                mats.steelMat,
                px, czSide,
                anchorX, czSide,
                0, 1,
                0.14,
                topY - 0.18, topY + 0.18,
                anchorY - 0.18, anchorY + 0.18,
                4, 1,
                false, false, false,
              );
            }
          }
        }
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
  // 3. ELEVATED METRO SKYWAY VIADUCT & DRIVABLE "UPSTAIRS" RAMPS
  // ============================================================================
  const nearAnyIntersection = (x: number, z: number, pad = 34): boolean => {
    for (let i = 0; i < blueprint.intersections.length; i++) {
      const it = blueprint.intersections[i];
      if (Math.abs(x - it.x) < it.w * 0.5 + pad && Math.abs(z - it.z) < it.d * 0.5 + pad) {
        return true;
      }
    }
    return false;
  };

  const nearAnyRamp = (x: number, z: number, pad = 22): boolean => {
    for (let i = 0; i < blueprint.ramps.length; i++) {
      const rm = blueprint.ramps[i];
      const minX = Math.min(rm.x1, rm.x2) - rm.width * 0.5 - pad;
      const maxX = Math.max(rm.x1, rm.x2) + rm.width * 0.5 + pad;
      const minZ = Math.min(rm.z1, rm.z2) - rm.width * 0.5 - pad;
      const maxZ = Math.max(rm.z1, rm.z2) + rm.width * 0.5 + pad;
      if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
        return true;
      }
    }
    return false;
  };

  const isViaductParapetOpening = (v: ViaductSpanSpec, px: number, pz: number): boolean => {
    for (let i = 0; i < blueprint.ramps.length; i++) {
      const rm = blueprint.ramps[i];
      if (Math.abs(px - rm.x2) < rm.width * 0.5 + 3.0 && Math.abs(pz - rm.z2) < rm.width * 0.5 + 3.0) {
        return true;
      }
    }
    const isEW = Math.abs(v.z1 - v.z2) < 1;
    for (let i = 0; i < blueprint.viaducts.length; i++) {
      const ov = blueprint.viaducts[i];
      if (ov === v) continue;
      const oEW = Math.abs(ov.z1 - ov.z2) < 1;
      if (oEW === isEW) continue;
      if (isEW) {
        const ox = (ov.x1 + ov.x2) * 0.5;
        const oz0 = Math.min(ov.z1, ov.z2);
        const oz1 = Math.max(ov.z1, ov.z2);
        if (pz >= oz0 && pz <= oz1 && Math.abs(px - ox) < ov.width * 0.5 + 2.5) {
          return true;
        }
      } else {
        const oz = (ov.z1 + ov.z2) * 0.5;
        const ox0 = Math.min(ov.x1, ov.x2);
        const ox1 = Math.max(ov.x1, ov.x2);
        if (px >= ox0 && px <= ox1 && Math.abs(pz - oz) < ov.width * 0.5 + 2.5) {
          return true;
        }
      }
    }
    return false;
  };

  for (const v of blueprint.viaducts) {
    const isEW = Math.abs(v.z1 - v.z2) < 1;
    const len = isEW ? Math.abs(v.x2 - v.x1) : Math.abs(v.z2 - v.z1);
    const minC = isEW ? Math.min(v.x1, v.x2) : Math.min(v.z1, v.z2);
    const maxC = isEW ? Math.max(v.x1, v.x2) : Math.max(v.z1, v.z2);
    const cx = (v.x1 + v.x2) * 0.5;
    const cz = (v.z1 + v.z2) * 0.5;
    const hw = v.width * 0.5;

    if (isEW) {
      viaductHash.insert(minC - 2, cz - hw - 1, maxC + 2, cz + hw + 1, v);
    } else {
      viaductHash.insert(cx - hw - 1, minC - 2, cx + hw + 1, maxC + 2, v);
    }

    // Elevated box-girder deck + top driving asphalt deck + twin safety parapets + transit strip
    const segs = Math.max(1, Math.ceil(len / 200));
    const segLen = len / segs;
    for (let si = 0; si < segs; si++) {
      const mid = minC + (si + 0.5) * segLen;
      const bx = isEW ? mid : cx;
      const bz = isEW ? cz : mid;
      const bw = isEW ? segLen : v.width;
      const bd = isEW ? v.width : segLen;
      batch.addBox(mats.viaductConcreteMat, bx, v.deckY - 0.85, bz, bw, 1.7, bd, 10, !isSoftwareGl, true, false);
      // Crisp 2-lane skyway asphalt surface flush at v.deckY
      batch.addQuad(
        mats.bridgeDeckMat,
        bx - bw * 0.5, v.deckY + 0.02, bz + bd * 0.5,
        bx + bw * 0.5, v.deckY + 0.02, bz + bd * 0.5,
        bx + bw * 0.5, v.deckY + 0.02, bz - bd * 0.5,
        bx - bw * 0.5, v.deckY + 0.02, bz - bd * 0.5,
        0, 1, 0,
        0, 0, isEW ? bw / 32 : 1, isEW ? 1 : bd / 32,
        false, true,
      );

      // Segmented Parapets (automatically open at ramp entrances & viaduct junctions!)
      const pSegSize = 12;
      const pSubCount = Math.max(1, Math.round(segLen / pSegSize));
      const pSubLen = segLen / pSubCount;
      const segStart = minC + si * segLen;
      for (let pi = 0; pi < pSubCount; pi++) {
        const subMid = segStart + (pi + 0.5) * pSubLen;
        for (const side of [-1, 1] as const) {
          const px = isEW ? subMid : bx + side * (hw - 0.35);
          const pz = isEW ? bz + side * (hw - 0.35) : subMid;
          if (isViaductParapetOpening(v, px, pz)) continue;
          batch.addBox(
            mats.curbConcreteMat,
            px,
            v.deckY + 0.58,
            pz,
            isEW ? pSubLen : 0.7,
            1.15,
            isEW ? 0.7 : pSubLen,
            8,
            !isSoftwareGl,
            true,
            true,
          );
        }
      }

      // Subtle illuminated skyway accent strip along girder side
      batch.addBox(
        stationGlowMaterial,
        isEW ? bx : bx + (hw + 0.06),
        v.deckY - 0.7,
        isEW ? bz + (hw + 0.06) : bz,
        isEW ? segLen : 0.12,
        0.24,
        isEW ? 0.12 : segLen,
        10,
        false,
        false,
        true,
      );
    }

    // Concrete T-Pillars spaced cleanly along median (skipping intersections, ramps, Davis core & custom hubs!)
    const pCount = Math.floor(len / v.pillarSpacing);
    for (let pi = 0; pi <= pCount; pi++) {
      const c = minC + pi * v.pillarSpacing;
      const px = isEW ? c : cx;
      const pz = isEW ? cz : c;
      if (nearAnyIntersection(px, pz, 34)) continue;
      if (nearAnyRamp(px, pz, 22)) continue;
      if (isInCustomDistrict(px, pz, 12)) continue;
      if (px > -590 && px < 1340 && pz > 410 && pz < 1490) continue;
      viaductPillarTransforms.push({ x: px, y: 0, z: pz, rotY: isEW ? 0 : Math.PI * 0.5 });
      pushBoxCollider(px, pz, 2.2, 2.4, 0);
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

  // Smooth Drivable "Upstairs" Highway Ramps (0.08m ground <-> 11.4m viaduct)
  for (const rm of blueprint.ramps) {
    const rMinX = Math.min(rm.x1, rm.x2) - rm.width * 0.5 - 2;
    const rMaxX = Math.max(rm.x1, rm.x2) + rm.width * 0.5 + 2;
    const rMinZ = Math.min(rm.z1, rm.z2) - rm.width * 0.5 - 2;
    const rMaxZ = Math.max(rm.z1, rm.z2) + rm.width * 0.5 + 2;
    rampHash.insert(rMinX, rMinZ, rMaxX, rMaxZ, rm);

    const dx = rm.x2 - rm.x1;
    const dz = rm.z2 - rm.z1;
    const rLen = Math.hypot(dx, dz) || 1;
    const ux = dx / rLen;
    const uz = dz / rLen;
    const pxN = -uz;
    const pzN = ux;
    const hw = rm.width * 0.5;
    const rampAngle = Math.atan2(dx, dz);

    // Asphalt lead-in approach apron + lush park lawns & trees flanking downtown ramps
    if (rm.id === 'ramp_garage_ew_up' || rm.id === 'ramp_east_ew_down') {
      batch.addQuad(
        mats.avenueRoadMat,
        rm.x1 - hw, 0.085, -280,
        rm.x1 + hw, 0.085, -280,
        rm.x1 + hw, 0.085, -327,
        rm.x1 - hw, 0.085, -327,
        0, 1, 0,
        0, 0, 1.5, 1,
        false, true,
      );
      roadZones.push({
        minX: rm.x1 - hw - 1,
        maxX: rm.x1 + hw + 1,
        minZ: -330,
        maxZ: -275,
        y: 0.085,
      });
      // Landscaped green park panels + trees framing the ramp approach so it feels lush & alive
      for (const side of [-1, 1] as const) {
        const parkCx = rm.x1 + side * (hw + 32);
        batch.addGroundPlane(mats.lawnGrassMat, parkCx, 0.11, -400, 48, 178, 6, 18);
        batch.addBox(mats.curbConcreteMat, parkCx - side * 24, 0.16, -400, 0.6, 0.22, 178, 8, false, true, true);
        for (let tz = -475; tz <= -315; tz += 38) {
          treeTransforms.push({ x: parkCx + side * 6, y: 0.11, z: tz, rotY: tz * 0.2, scale: 1.05 });
          palmTransforms.push({ x: parkCx - side * 14, y: 0.11, z: tz + 16, rotY: tz * 0.3, scale: 1.0 });
        }
      }
    }

    const rSegs = 24;
    for (let i = 0; i < rSegs; i++) {
      const f0 = i / rSegs;
      const f1 = (i + 1) / rSegs;
      const x0 = rm.x1 + dx * f0;
      const z0 = rm.z1 + dz * f0;
      const x1 = rm.x1 + dx * f1;
      const z1 = rm.z1 + dz * f1;
      const y0 = rampElevationAt(rm, x0, z0) ?? rm.startY;
      const y1 = rampElevationAt(rm, x1, z1) ?? rm.endY;

      batch.addQuad(
        mats.bridgeDeckMat,
        x0 - pxN * hw, y0, z0 - pzN * hw,
        x1 - pxN * hw, y1, z1 - pzN * hw,
        x1 + pxN * hw, y1, z1 + pzN * hw,
        x0 + pxN * hw, y0, z0 + pzN * hw,
        0, 1, 0,
        0, 0, 1, (rLen / rSegs) / 28,
        false, true,
      );

      // Continuous sloped concrete box-girder soffit & outer safety parapets (ZERO horizontal steps!)
      batch.addSlopedPrism(
        mats.viaductConcreteMat,
        x0, z0, x1, z1,
        pxN, pzN,
        hw + 0.1,
        y0 - 1.2, y0 - 0.02,
        y1 - 1.2, y1 - 0.02,
        1.5, 0.35,
        !isSoftwareGl, true, true,
      );
      for (const side of [-1, 1] as const) {
        const bx0 = x0 + side * pxN * (hw + 0.32);
        const bz0 = z0 + side * pzN * (hw + 0.32);
        const bx1 = x1 + side * pxN * (hw + 0.32);
        const bz1 = z1 + side * pzN * (hw + 0.32);
        batch.addSlopedPrism(
          mats.curbConcreteMat,
          bx0, bz0, bx1, bz1,
          pxN, pzN,
          0.34,
          y0 - 1.2, y0 + 0.98,
          y1 - 1.2, y1 + 0.98,
          1.5, 0.45,
          !isSoftwareGl, true, false,
        );
      }
    }

    // Elevated ramp support piers under high portion
    for (const pf of [0.55, 0.8]) {
      const px = rm.x1 + dx * pf;
      const pz = rm.z1 + dz * pf;
      if (nearAnyIntersection(px, pz, 28)) continue;
      const topY = (rampElevationAt(rm, px, pz) ?? rm.startY) - 1.05;
      if (topY > 2.4) {
        batch.addBox(mats.pillarConcreteMat, px, topY * 0.5, pz, rm.width * 0.72, topY, 2.2, 6, !isSoftwareGl, true, true, rampAngle);
      }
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

    pushBoxCollider(sk.cx, sk.cz, sk.w + (sk.hasColonnade ? 1.2 : 0.1), sk.d + (sk.hasColonnade ? 1.2 : 0.1));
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
    pushBoxCollider(cb.cx, cb.cz, cb.w + 0.2, cb.d + 0.2, cb.rotY);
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
    batch.addBox(mats.glassCurtainMat, bX, 0.7 + groundH * 0.5, bZ, mainW * 0.72, groundH * 0.78, mainD + 0.7, 8, false, true, true, hs.rotY);

    // 4. Attached 2-Car Garage Wing with Sectional Door
    const [garX, garZ] = toW(hs.lotW * 0.24, 1.5);
    batch.addBox(facadeMat, garX, 0.7 + 1.85, garZ, 10.5, 3.7, 9.5, 8, !isSoftwareGl, true, true, hs.rotY);
    batch.addBox(mats.darkFrameMat, garX, 0.7 + 1.45, garZ + (cos > 0 ? 4.82 : -4.82), 7.6, 2.7, 0.35, 4, false, true, true, hs.rotY);

    // 5. Cantilevered Second/Third Floor Volume (offset asymmetrically like Los Santos/Vinewood modern architecture!)
    const [upX, upZ] = toW(-hs.lotW * 0.02, -0.5);
    batch.addBox(facadeMat, upX, 0.7 + groundH + upperH * 0.5, upZ, mainW * 0.88, upperH, mainD * 0.92, 10, !isSoftwareGl, true, true, hs.rotY);
    batch.addBox(mats.glassCurtainMat, upX, 0.7 + groundH + upperH * 0.5, upZ, mainW * 0.62, upperH * 0.72, mainD * 0.92 + 0.7, 8, false, true, true, hs.rotY);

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

    // Solid building collider matching exact house footprint (no invisible blocking wall)
    pushBoxCollider(hs.cx, hs.cz - 1.5, mainW + 0.2, mainD + 0.2, hs.rotY);
  };
  blueprint.houses.forEach(buildModernHouse);

  // Flush all chunked static buildings, roads, sidewalks, bridges & water into sector groups!
  const sectors = batch.buildInto(root, disposables);

  // ============================================================================
  // 8. GPU INSTANCED PROPS (STREETLIGHTS, VIADUCT PILLARS, PALMS, TREES, YACHTS)
  // ============================================================================
  const dummy = new THREE.Object3D();

  const propGroups: Array<{ obj: THREE.Object3D; minPropsDist: number }> = [];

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
      propGroups.push({ obj: inst, minPropsDist: 25 });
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

  // 8d. Lush Multi-Frond Coastal Palms (10 arched fronds for breezy coastal silhouette)
  if (palmTransforms.length > 0) {
    const count = palmTransforms.length;
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.44, 11.6, 7);
    trunkGeo.translate(0, 5.8, 0);

    const frondBatch = new SectorMaterialBatcher();
    for (let f = 0; f < 10; f++) {
      const a = (f / 10) * Math.PI * 2 + (f % 2) * 0.14;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const hLift = f % 2 === 0 ? 12.6 : 11.9;
      const midR = f % 2 === 0 ? 2.4 : 2.9;
      const tipR = f % 2 === 0 ? 4.8 : 5.3;
      const tipY = f % 2 === 0 ? 10.9 : 10.2;
      // Inner rising frond segment
      frondBatch.addQuad(
        mats.palmLeafMat,
        cos * 0.18, 11.5, sin * 0.18,
        cos * midR - sin * 0.62, hLift, sin * midR + cos * 0.62,
        cos * (midR + 0.6), hLift - 0.15, sin * (midR + 0.6),
        cos * midR + sin * 0.62, hLift, sin * midR - cos * 0.62,
        0, 1, 0,
        0, 0, 1, 1,
        !isSoftwareGl, true,
      );
      // Outer gracefully drooping tip segment
      frondBatch.addQuad(
        mats.palmLeafMat,
        cos * midR - sin * 0.62, hLift, sin * midR + cos * 0.62,
        cos * tipR - sin * 0.22, tipY, sin * tipR + cos * 0.22,
        cos * (tipR + 0.4), tipY - 0.55, sin * (tipR + 0.4),
        cos * midR + sin * 0.62, hLift, sin * midR - cos * 0.62,
        0, 1, 0,
        0, 0, 1, 1,
        !isSoftwareGl, true,
      );
    }
    const frondHolder = new THREE.Group();
    frondBatch.buildInto(frondHolder, disposables);
    const crownMesh = frondHolder.children[0]?.children[0] as THREE.Mesh | undefined;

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
    propGroups.push({ obj: trunkInst, minPropsDist: 45 });

    if (crownInst) {
      crownInst.instanceMatrix.needsUpdate = true;
      crownInst.computeBoundingSphere();
      root.add(crownInst);
      disposables.push(crownInst);
      propGroups.push({ obj: crownInst, minPropsDist: 45 });
    }
  }

  // 8e. Lush Organic Broadleaf Boulevard & Courtyard Trees (multi-cluster crown)
  if (treeTransforms.length > 0) {
    const count = treeTransforms.length;
    const tTrunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 4.4, 6);
    tTrunkGeo.translate(0, 2.2, 0);

    const lobeA = new THREE.IcosahedronGeometry(2.5, 1);
    lobeA.scale(1.12, 0.9, 1.12);
    lobeA.translate(0, 5.7, 0);
    const lobeB = new THREE.IcosahedronGeometry(1.9, 1);
    lobeB.translate(-1.3, 4.9, 0.8);
    const lobeC = new THREE.IcosahedronGeometry(1.85, 1);
    lobeC.translate(1.2, 5.0, -0.7);
    const tCrownGeo = mergeGeometries([lobeA, lobeB, lobeC], false) || lobeA;
    lobeA.dispose();
    lobeB.dispose();
    lobeC.dispose();

    const tTrunkInst = new THREE.InstancedMesh(tTrunkGeo, mats.treeBarkMat, count);
    const tCrownInst = new THREE.InstancedMesh(tCrownGeo, mats.treeLeafMat, count);
    tCrownInst.castShadow = !isSoftwareGl;
    tCrownInst.receiveShadow = true;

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
      propGroups.push({ obj: inst, minPropsDist: 35 });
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
      propGroups.push({ obj: inst, minPropsDist: 65 });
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
    propGroups.push({ obj: bInst, minPropsDist: 55 });
  }

  // ============================================================================
  // 9. HIGH-SPEED LAYERED GROUND ELEVATION & COLLISION QUERIES
  // ============================================================================
  const queryZones = (hash: SpatialHash<FlatDeckZone>, x: number, z: number): number | null => {
    const items = hash.near(x, z, 2);
    for (let i = 0; i < items.length; i++) {
      const d = items[i];
      if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) {
        return d.y;
      }
    }
    return null;
  };

  const groundAt = (x: number, z: number, hintY?: number): number | null => {
    const baseFlatH =
      queryZones(flatDeckHash, x, z) ??
      queryZones(roadHash, x, z) ??
      queryZones(sidewalkHash, x, z) ??
      queryZones(urbanPadHash, x, z);

    let bridgeH: number | null = null;
    const nearBridges = bridgeHash.near(x, z, 4);
    for (let i = 0; i < nearBridges.length; i++) {
      const bh = bridgeElevationAt(nearBridges[i], x, z);
      if (bh !== null && (bridgeH === null || bh > bridgeH)) {
        bridgeH = bh + 0.04;
      }
    }

    let rampH: number | null = null;
    const nearRamps = rampHash.near(x, z, 4);
    for (let i = 0; i < nearRamps.length; i++) {
      const rh = rampElevationAt(nearRamps[i], x, z);
      if (rh !== null && (rampH === null || rh > rampH)) {
        rampH = rh + 0.03;
      }
    }

    let viaductH: number | null = null;
    const nearViaducts = viaductHash.near(x, z, 4);
    for (let i = 0; i < nearViaducts.length; i++) {
      const v = nearViaducts[i];
      const isEW = Math.abs(v.z1 - v.z2) < 1;
      const hw = v.width * 0.5;
      const inSpan = isEW
        ? x >= Math.min(v.x1, v.x2) - 1 && x <= Math.max(v.x1, v.x2) + 1 && Math.abs(z - v.z1) <= hw + 0.4
        : z >= Math.min(v.z1, v.z2) - 1 && z <= Math.max(v.z1, v.z2) + 1 && Math.abs(x - v.x1) <= hw + 0.4;
      if (inSpan && (viaductH === null || v.deckY > viaductH)) {
        viaductH = v.deckY + 0.03;
      }
    }

    if (baseFlatH === null && bridgeH === null && rampH === null && viaductH === null) {
      return null;
    }

    return resolveLayerElevation({
      groundH: baseFlatH ?? 0,
      bridgeH,
      rampH,
      viaductH,
      hintY,
    });
  };

  const resolveCircle = (x: number, z: number, r: number): [number, number] => {
    if (x < -3700 || x > 6900 || z < -3100 || z > 3350) return [x, z];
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

  const defaultSectorCullDist = isSoftwareGl ? 3000 : 5600;
  let lastPropsDistApplied = -1;

  return {
    root,
    blueprint,
    groundAt,
    resolveCircle,
    updateDynamic: (
      elapsed: number,
      camX?: number,
      camZ?: number,
      renderDistance = 1000,
      propsDistance = 180,
    ) => {
      mats.updateTime(elapsed);
      const pulse = 1.1 + Math.sin(elapsed * 3.6) * 1.1;
      beaconMat.emissiveIntensity = Math.max(0.25, pulse);

      if (propsDistance !== lastPropsDistApplied) {
        lastPropsDistApplied = propsDistance;
        for (let i = 0; i < propGroups.length; i++) {
          const pg = propGroups[i];
          pg.obj.visible = propsDistance >= pg.minPropsDist;
        }
      }

      if (camX !== undefined && camZ !== undefined) {
        const effCull = Math.min(defaultSectorCullDist, Math.max(650, renderDistance * 2.8));
        const effCullSq = effCull * effCull;
        for (let i = 0; i < sectors.length; i++) {
          const s = sectors[i];
          const dx = s.cx - camX;
          const dz = s.cz - camZ;
          s.group.visible = dx * dx + dz * dz <= effCullSq;
        }
      }
    },
    updateSunLighting: (
      sunDir: THREE.Vector3,
      sunColor: THREE.Color,
      skyHorizon: THREE.Color,
      skyZenith: THREE.Color,
    ) => {
      mats.updateSunLighting(sunDir, sunColor, skyHorizon, skyZenith);
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
