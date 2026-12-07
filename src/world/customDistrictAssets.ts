import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fetchGlbWithProgress, hasCachedGlb } from './glbCache';
import {
  CUSTOM_DISTRICTS,
  type CustomDistrictSpec,
  type WorldZoneId,
} from './worldLayout';

export interface CustomDistrictsHandle {
  root: THREE.Group;
  waitUntilReady: Promise<void>;
  updateStreaming: (focusX: number, focusZ: number) => void;
  prioritizeZone: (id: WorldZoneId) => void;
  dispose: () => void;
}

export interface StreamCustomDistrictsOptions {
  initialFocusX: number;
  initialFocusZ: number;
  maxAnisotropy: number;
  isSoftwareGl: boolean;
  onDistrictReady: (id: WorldZoneId, group: THREE.Group) => void;
  onProgress?: (loadedCount: number, totalCount: number) => void;
  onByteProgress?: (loadedBytes: number, totalBytes: number) => void;
  onConnectionStateChange?: (paused: boolean) => void;
  onDistrictError?: (id: WorldZoneId, error: Error) => void;
}

interface PreparedDistrictTemplate {
  dedupeKey: string;
  parts: Array<{
    geometry: THREE.BufferGeometry;
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
  }>;
  disposables: Set<{ dispose: () => void }>;
}

interface ActiveDistrictInstance {
  spec: CustomDistrictSpec;
  group: THREE.Group;
  localDisposables: Set<{ dispose: () => void }>;
}

// Known exact byte sizes across all 39 unique Supabase GLBs (~1.03 GB total)
const EXPECTED_BYTES: Record<string, number> = {
  burgerpiz: 11_956_532,
  diner: 9_355_968,
  laundry_main: 7_861_200,
  laundry_props: 6_311_948,
  tacos: 12_084_892,
  trailer_park: 19_554_384,
  forest_night_road: 29_086_420,
  american_road: 16_094_392,
  american_intersection: 31_485_536,
  cider_house: 36_241_852,
  art_gallery: 23_246_668,
  asian_city: 42_715_456,
  beautiful_city: 43_393_088,
  san_francisco: 21_837_928,
  city_building: 6_567_096,
  city_scene: 45_259_500,
  cobalt_loft: 35_286_772,
  free_london_skyscraper: 46_107_920,
  hongkong: 39_381_028,
  industrial_study: 10_234_156,
  loft_interior: 24_059_568,
  london_city: 10_121_236,
  maple_lantern: 36_320_424,
  courtyard_house: 43_409_540,
  new_york_city: 39_969_252,
  nfs_garage: 6_217_724,
  detective_office: 37_735_392,
  detective_office_1: 27_957_560,
  street_city_8: 7_050_452,
  warhammer: 25_924_064,
  russian_apt: 40_931_560,
  pine_garden: 29_673_008,
  road_hub: 26_021_144,
  road_1: 46_906_056,
  tunnel_road: 2_586_492,
  proc_city_5: 41_035_052,
  proc_city_3: 40_581_800,
  forest_mountains: 11_748_668,
  terrain: 33_784_404,
};

// Priority boot zone (~31.5 MB total) loads on 1%..100% so app opens fast; all other districts stream silently in background
const BOOT_DEDUPE_KEYS = new Set<string>([
  'diner',
  'nfs_garage',
  'street_city_8',
  'tunnel_road',
  'laundry_props',
]);

const processedTextures = new WeakSet<THREE.Texture>();

function distToSpecBounds(spec: CustomDistrictSpec, x: number, z: number): number {
  const dx = x < spec.clearMinX ? spec.clearMinX - x : x > spec.clearMaxX ? x - spec.clearMaxX : 0;
  const dz = z < spec.clearMinZ ? spec.clearMinZ - z : z > spec.clearMaxZ ? z - spec.clearMaxZ : 0;
  return Math.hypot(dx, dz);
}

function getImageSize(img: unknown): { w: number; h: number } | null {
  if (!img || typeof img !== 'object') return null;
  const candidate = img as {
    width?: number;
    height?: number;
    naturalWidth?: number;
    naturalHeight?: number;
  };
  const w = candidate.naturalWidth || candidate.width || 0;
  const h = candidate.naturalHeight || candidate.height || 0;
  return w > 0 && h > 0 ? { w, h } : null;
}

function downscaleTextureIfOversized(tex: THREE.Texture, maxDim: number): void {
  if (processedTextures.has(tex)) return;
  processedTextures.add(tex);

  const size = getImageSize(tex.image);
  if (!size) return;

  const peak = Math.max(size.w, size.h);
  if (peak <= maxDim) return;

  const scale = maxDim / peak;
  const targetW = Math.max(1, Math.round(size.w * scale));
  const targetH = Math.max(1, Math.round(size.h * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  try {
    ctx.drawImage(tex.image as CanvasImageSource, 0, 0, targetW, targetH);
    const prevImg = tex.image as { close?: () => void } | null;
    if (prevImg && typeof ImageBitmap !== 'undefined' && prevImg instanceof ImageBitmap) {
      prevImg.close();
    }
    // Preserve colorSpace, wrapS/T, repeat, offset, rotation, center for KHR_texture_transform
    tex.image = canvas;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.needsUpdate = true;
  } catch {
    // Keep original texture if canvas draw fails
  }
}

function getHierarchicalName(obj: THREE.Object3D): string {
  const parts: string[] = [];
  let curr: THREE.Object3D | null = obj;
  while (curr) {
    if (curr.name) parts.push(curr.name);
    curr = curr.parent;
  }
  return parts.join('/');
}

function shouldSkipMesh(
  mesh: THREE.Mesh,
  dedupeKey: string,
  worldBox: THREE.Box3,
  matNames: string,
): boolean {
  const fullName = getHierarchicalName(mesh);
  if (/background/i.test(fullName)) {
    return true;
  }

  if (dedupeKey === 'san_francisco') {
    if (/water|island|coin|zone/i.test(fullName)) {
      return true;
    }
  }

  if (dedupeKey === 'london_city') {
    if (/CollisionTrafficMat|WorldCityInvisibleWallMat|InvisibleWall|Collision/i.test(matNames)) {
      return true;
    }
  }

  if (dedupeKey === 'proc_city_3' && /WheelTex|CarTex/i.test(matNames)) {
    return true;
  }

  if (dedupeKey === 'russian_apt' && /Grass|Planting_Bed_Soil/i.test(matNames)) {
    return true;
  }

  if (dedupeKey === 'trailer_park') {
    if (/^terrain\.00[12]|\/terrain\.00[12]|cables_black/i.test(fullName)) {
      return true;
    }
    const center = worldBox.getCenter(new THREE.Vector3());
    const size = worldBox.getSize(new THREE.Vector3());
    if (
      Math.abs(center.x) > 155 ||
      Math.abs(center.z) > 155 ||
      Math.max(size.x, size.z) > 250
    ) {
      return true;
    }
  }

  return false;
}

function stripTriangleOutliersByBounds(
  geo: THREE.BufferGeometry,
  isOutlier: (x: number, y: number, z: number) => boolean,
): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  if (!pos || pos.count < 3) return geo;

  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const color = geo.attributes.color;

  const outPos: number[] = [];
  const outNorm: number[] = [];
  const outUv: number[] = [];
  const outCol: number[] = [];
  let stripped = false;

  for (let i = 0; i + 2 < pos.count; i += 3) {
    let keep = true;
    for (let k = 0; k < 3; k++) {
      if (isOutlier(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k))) {
        keep = false;
        break;
      }
    }
    if (!keep) {
      stripped = true;
      continue;
    }
    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      outPos.push(pos.getX(idx), pos.getY(idx), pos.getZ(idx));
      if (norm) outNorm.push(norm.getX(idx), norm.getY(idx), norm.getZ(idx));
      if (uv) outUv.push(uv.getX(idx), uv.getY(idx));
      if (color) {
        outCol.push(color.getX(idx), color.getY(idx), color.getZ(idx));
        if (color.itemSize === 4) outCol.push(color.getW(idx));
      }
    }
  }

  if (!stripped) return geo;
  geo.dispose();
  const clean = new THREE.BufferGeometry();
  clean.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  if (norm && outNorm.length > 0) clean.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
  if (uv && outUv.length > 0) clean.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  if (color && outCol.length > 0) {
    clean.setAttribute('color', new THREE.Float32BufferAttribute(outCol, color.itemSize));
  }
  return clean;
}

function stripLondonOutlierTriangles(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  return stripTriangleOutliersByBounds(
    geo,
    (vx, vy, vz) => vy < -28 || vy > 340 || vx < -440 || vx > 440 || vz < -1220 || vz > 180,
  );
}

function stripRussianApartmentOutliers(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  return stripTriangleOutliersByBounds(
    geo,
    (vx, _vy, vz) => vx < -12 || vx > 44 || vz < -18 || vz > 18,
  );
}

function sanitizeAndCollectMaterial(
  mat: THREE.Material,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  isMobile: boolean,
  disposables: Set<{ dispose: () => void }>,
): THREE.Material {
  disposables.add(mat);

  const std = mat as THREE.MeshPhysicalMaterial & {
    specularColorMap?: THREE.Texture | null;
    clearcoatMap?: THREE.Texture | null;
    clearcoatRoughnessMap?: THREE.Texture | null;
    clearcoatNormalMap?: THREE.Texture | null;
    transmissionMap?: THREE.Texture | null;
  };

  if ('transmission' in std && typeof std.transmission === 'number' && std.transmission > 0) {
    std.transmission = 0;
    std.transparent = true;
    std.opacity = Math.min(std.opacity || 1, 0.45);
    std.roughness = Math.min(std.roughness ?? 0.1, 0.12);
    std.metalness = Math.max(std.metalness ?? 0.1, 0.12);
    std.depthWrite = false;
    std.envMapIntensity = 0.72;
  } else if ('envMapIntensity' in std && typeof std.envMapIntensity === 'number') {
    std.envMapIntensity = 0.28;
  }

  const maxColorDim = isSoftwareGl || isMobile ? 512 : 1024;
  const maxDataDim = isSoftwareGl || isMobile ? 256 : 512;

  const colorTextures = [std.map, std.emissiveMap];
  for (let i = 0; i < colorTextures.length; i++) {
    const tex = colorTextures[i];
    if (tex) {
      downscaleTextureIfOversized(tex, maxColorDim);
      tex.anisotropy = Math.min(maxAnisotropy, isMobile ? 2 : 8);
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      disposables.add(tex);
    }
  }

  const dataTextures = [
    std.normalMap,
    std.roughnessMap,
    std.metalnessMap,
    std.aoMap,
    std.bumpMap,
    std.alphaMap,
    std.clearcoatMap,
    std.clearcoatRoughnessMap,
    std.clearcoatNormalMap,
    std.specularColorMap,
    std.transmissionMap,
  ];
  for (let i = 0; i < dataTextures.length; i++) {
    const tex = dataTextures[i];
    if (tex) {
      downscaleTextureIfOversized(tex, maxDataDim);
      tex.anisotropy = Math.min(maxAnisotropy, 2);
      tex.needsUpdate = true;
      disposables.add(tex);
    }
  }

  return mat;
}

function flipWindingAndNormals(nonIdx: THREE.BufferGeometry): void {
  const swapAttr = (
    attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined,
  ) => {
    if (!attr) return;
    const size = attr.itemSize;
    for (let i = 0; i + 2 < attr.count; i += 3) {
      const i1 = i + 1;
      const i2 = i + 2;
      if (size === 2) {
        const x1 = attr.getX(i1);
        const y1 = attr.getY(i1);
        attr.setXY(i1, attr.getX(i2), attr.getY(i2));
        attr.setXY(i2, x1, y1);
      } else if (size === 3) {
        const x1 = attr.getX(i1);
        const y1 = attr.getY(i1);
        const z1 = attr.getZ(i1);
        attr.setXYZ(i1, attr.getX(i2), attr.getY(i2), attr.getZ(i2));
        attr.setXYZ(i2, x1, y1, z1);
      } else if (size === 4) {
        const x1 = attr.getX(i1);
        const y1 = attr.getY(i1);
        const z1 = attr.getZ(i1);
        const w1 = attr.getW(i1);
        attr.setXYZW(i1, attr.getX(i2), attr.getY(i2), attr.getZ(i2), attr.getW(i2));
        attr.setXYZW(i2, x1, y1, z1, w1);
      }
    }
    attr.needsUpdate = true;
  };

  swapAttr(nonIdx.attributes.position);
  swapAttr(nonIdx.attributes.normal);
  swapAttr(nonIdx.attributes.uv);
  swapAttr(nonIdx.attributes.color);
}

function toFloat32Attribute(
  attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  targetSize: number,
  start = 0,
  end = attr.count,
): THREE.Float32BufferAttribute {
  const count = Math.max(0, end - start);
  const out = new Float32Array(count * targetSize);
  for (let i = 0; i < count; i++) {
    const srcIdx = start + i;
    const base = i * targetSize;
    out[base] = attr.getX(srcIdx);
    if (targetSize >= 2) out[base + 1] = attr.getY(srcIdx);
    if (targetSize >= 3) out[base + 2] = attr.getZ(srcIdx);
    if (targetSize >= 4) out[base + 3] = attr.getW(srcIdx);
  }
  return new THREE.Float32BufferAttribute(out, targetSize);
}

const _identityMatrix = new THREE.Matrix4();

function isFloat32Attr(
  attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined,
  targetSize: number,
): boolean {
  return Boolean(
    attr &&
      !('isInterleavedBufferAttribute' in attr && attr.isInterleavedBufferAttribute) &&
      (attr as THREE.BufferAttribute).array instanceof Float32Array &&
      attr.itemSize === targetSize,
  );
}

function normalizeGeometryAttributes(
  geo: THREE.BufferGeometry,
  uvSize: number,
  colorSize: number,
): void {
  const attrNames = Object.keys(geo.attributes);
  for (let i = 0; i < attrNames.length; i++) {
    const key = attrNames[i];
    if (key === 'position' || key === 'normal') continue;
    if (key === 'uv' && uvSize > 0) continue;
    if (key === 'color' && colorSize > 0) continue;
    geo.deleteAttribute(key);
  }

  const pos = geo.attributes.position;
  if (pos && !isFloat32Attr(pos, 3)) {
    geo.setAttribute('position', toFloat32Attribute(pos, 3));
  }
  const norm = geo.attributes.normal;
  if (norm && !isFloat32Attr(norm, 3)) {
    geo.setAttribute('normal', toFloat32Attribute(norm, 3));
  }
  if (uvSize > 0 && geo.attributes.uv && !isFloat32Attr(geo.attributes.uv, 2)) {
    geo.setAttribute('uv', toFloat32Attribute(geo.attributes.uv, 2));
  }
  if (colorSize > 0 && geo.attributes.color && !isFloat32Attr(geo.attributes.color, colorSize)) {
    geo.setAttribute('color', toFloat32Attribute(geo.attributes.color, colorSize));
  }
}

function prepareBakedGeometry(
  sourceGeo: THREE.BufferGeometry,
  worldMatrix: THREE.Matrix4,
  uvSize: number,
  colorSize: number,
): THREE.BufferGeometry | null {
  if (!sourceGeo.attributes.position || sourceGeo.attributes.position.count === 0) {
    return null;
  }

  const nonIdx = sourceGeo.index ? sourceGeo.toNonIndexed() : sourceGeo.clone();
  normalizeGeometryAttributes(nonIdx, uvSize, colorSize);

  if (!worldMatrix.equals(_identityMatrix)) {
    nonIdx.applyMatrix4(worldMatrix);
    if (worldMatrix.determinant() < 0) {
      flipWindingAndNormals(nonIdx);
    }
  }
  if (!nonIdx.attributes.normal) {
    nonIdx.computeVertexNormals();
  }
  return nonIdx;
}

function parseGltfAsync(loader: GLTFLoader, buffer: ArrayBuffer): Promise<GLTF> {
  return new Promise((resolve, reject) => {
    loader.parse(buffer, '', resolve, reject);
  });
}

async function parseAndBakeTemplate(
  spec: CustomDistrictSpec,
  buffer: ArrayBuffer,
  loader: GLTFLoader,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  isMobile: boolean,
): Promise<PreparedDistrictTemplate> {
  const disposables = new Set<{ dispose: () => void }>();
  const gltf = await parseGltfAsync(loader, buffer);
  const rawScene = gltf.scene;
  rawScene.updateMatrixWorld(true);

  const buckets = new Map<
    string,
    {
      material: THREE.Material;
      geos: THREE.BufferGeometry[];
      isGroundOrRoad: boolean;
    }
  >();

  const meshBox = new THREE.Box3();
  const overallBox = new THREE.Box3();
  const sfCoreBox = new THREE.Box3();
  const londonCoreBox = new THREE.Box3();
  const russianCoreBox = new THREE.Box3();
  const meshes: THREE.Mesh[] = [];
  const sourceGeos = new Set<THREE.BufferGeometry>();

  rawScene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      meshes.push(obj as THREE.Mesh);
    }
  });

  const recordBoundingBoxes = (baked: THREE.BufferGeometry, fullName: string, matNames: string) => {
    baked.computeBoundingBox();
    if (!baked.boundingBox) return;
    overallBox.union(baked.boundingBox);
    if (
      spec.centerMode === 'sfCore' &&
      /road|building|pavement|house|park/i.test(fullName) &&
      !/bridge/i.test(fullName)
    ) {
      sfCoreBox.union(baked.boundingBox);
    }
    if (spec.centerMode === 'londonCore' && /WorldCityBuildings/i.test(matNames)) {
      londonCoreBox.union(baked.boundingBox);
    }
    if (
      spec.centerMode === 'russianCore' &&
      /Warm_Limestone|Weathered_Zinc_Roof|Granite_Plinth/i.test(matNames)
    ) {
      russianCoreBox.union(baked.boundingBox);
    }
  };

  const needMeshBox = spec.dedupeKey === 'trailer_park';
  let sliceStart = performance.now();

  for (let i = 0; i < meshes.length; i++) {
    if (i > 0 && performance.now() - sliceStart >= 12) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      sliceStart = performance.now();
    }

    const mesh = meshes[i];
    sourceGeos.add(mesh.geometry);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const matNames = mats.map((m) => m?.name || '').join('|');
    if (needMeshBox) {
      meshBox.setFromObject(mesh);
      if (meshBox.isEmpty() || shouldSkipMesh(mesh, spec.dedupeKey, meshBox, matNames)) {
        continue;
      }
    } else if (shouldSkipMesh(mesh, spec.dedupeKey, meshBox, matNames)) {
      continue;
    }

    const fullName = getHierarchicalName(mesh);
    const isGroundOrRoad = /road|asphalt|terrain|grass|soil|sidewalk|ground|floor|pavement/i.test(
      fullName,
    );

    const primaryMat = mats[0];
    if (!primaryMat) continue;

    const geo = mesh.geometry;
    const uvSize = geo.attributes.uv ? 2 : 0;
    const colorSize = geo.attributes.color ? geo.attributes.color.itemSize : 0;

    if (mats.length > 1 && geo.groups.length > 0 && geo.index) {
      const nonIdxFull = geo.toNonIndexed();
      const idxCount = geo.index.count;
      for (let g = 0; g < geo.groups.length; g++) {
        const grp = geo.groups[g];
        const mat = mats[grp.materialIndex ?? 0] ?? primaryMat;
        sanitizeAndCollectMaterial(mat, maxAnisotropy, isSoftwareGl, isMobile, disposables);
        const start = grp.start;
        const end = Math.min(idxCount, grp.start + grp.count);
        if (end <= start) continue;

        const subGeo = new THREE.BufferGeometry();
        subGeo.setAttribute(
          'position',
          toFloat32Attribute(nonIdxFull.attributes.position, 3, start, end),
        );
        if (nonIdxFull.attributes.normal) {
          subGeo.setAttribute(
            'normal',
            toFloat32Attribute(nonIdxFull.attributes.normal, 3, start, end),
          );
        }
        if (uvSize > 0 && nonIdxFull.attributes.uv) {
          subGeo.setAttribute(
            'uv',
            toFloat32Attribute(nonIdxFull.attributes.uv, 2, start, end),
          );
        }
        if (colorSize > 0 && nonIdxFull.attributes.color) {
          subGeo.setAttribute(
            'color',
            toFloat32Attribute(nonIdxFull.attributes.color, colorSize, start, end),
          );
        }
        let baked = prepareBakedGeometry(subGeo, mesh.matrixWorld, uvSize, colorSize);
        subGeo.dispose();
        if (!baked) continue;
        if (spec.dedupeKey === 'london_city') {
          baked = stripLondonOutlierTriangles(baked);
          if (baked.attributes.position.count === 0) {
            baked.dispose();
            continue;
          }
        } else if (spec.dedupeKey === 'russian_apt') {
          baked = stripRussianApartmentOutliers(baked);
          if (baked.attributes.position.count === 0) {
            baked.dispose();
            continue;
          }
        }

        recordBoundingBoxes(baked, fullName, matNames);
        const key = `${mat.uuid}|${uvSize}|${colorSize}|${isGroundOrRoad ? 1 : 0}`;
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = { material: mat, geos: [], isGroundOrRoad };
          buckets.set(key, bucket);
        }
        bucket.geos.push(baked);
      }
      nonIdxFull.dispose();
    } else {
      sanitizeAndCollectMaterial(primaryMat, maxAnisotropy, isSoftwareGl, isMobile, disposables);
      let baked = prepareBakedGeometry(geo, mesh.matrixWorld, uvSize, colorSize);
      if (!baked) continue;
      if (spec.dedupeKey === 'london_city') {
        baked = stripLondonOutlierTriangles(baked);
        if (baked.attributes.position.count === 0) {
          baked.dispose();
          continue;
        }
      } else if (spec.dedupeKey === 'russian_apt') {
        baked = stripRussianApartmentOutliers(baked);
        if (baked.attributes.position.count === 0) {
          baked.dispose();
          continue;
        }
      }

      recordBoundingBoxes(baked, fullName, matNames);
      const key = `${primaryMat.uuid}|${uvSize}|${colorSize}|${isGroundOrRoad ? 1 : 0}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { material: primaryMat, geos: [], isGroundOrRoad };
        buckets.set(key, bucket);
      }
      bucket.geos.push(baked);
    }
  }

  sourceGeos.forEach((g) => g.dispose());
  rawScene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (let k = 0; k < mats.length; k++) {
        const mat = mats[k];
        if (!mat || disposables.has(mat)) continue;
        const texKeys = [
          'map',
          'emissiveMap',
          'normalMap',
          'roughnessMap',
          'metalnessMap',
          'aoMap',
          'bumpMap',
          'alphaMap',
          'clearcoatMap',
          'clearcoatRoughnessMap',
          'clearcoatNormalMap',
          'specularColorMap',
          'transmissionMap',
        ] as const;
        for (let t = 0; t < texKeys.length; t++) {
          const tex = (mat as unknown as Record<string, THREE.Texture | null | undefined>)[texKeys[t]];
          if (tex && !disposables.has(tex)) {
            tex.dispose();
          }
        }
        mat.dispose();
      }
    }
  });

  let offsetX = 0;
  let offsetY = 0;
  let offsetZ = 0;
  if (spec.centerMode === 'bboxMinY' && !overallBox.isEmpty()) {
    offsetX = -(overallBox.min.x + overallBox.max.x) * 0.5;
    offsetY = -overallBox.min.y;
    offsetZ = -(overallBox.min.z + overallBox.max.z) * 0.5;
  } else if (spec.centerMode === 'bboxZeroY' && !overallBox.isEmpty()) {
    offsetX = -(overallBox.min.x + overallBox.max.x) * 0.5;
    offsetY = -(spec.groundY ?? 0);
    offsetZ = -(overallBox.min.z + overallBox.max.z) * 0.5;
  } else if (spec.centerMode === 'sfCore' && !overallBox.isEmpty()) {
    const core = sfCoreBox.isEmpty() ? overallBox : sfCoreBox;
    offsetX = -(core.min.x + core.max.x) * 0.5;
    offsetY = -(spec.groundY ?? 42.0);
    offsetZ = -(core.min.z + core.max.z) * 0.5;
  } else if (spec.centerMode === 'londonCore' && !overallBox.isEmpty()) {
    const core = londonCoreBox.isEmpty() ? overallBox : londonCoreBox;
    offsetX = -(core.min.x + core.max.x) * 0.5;
    offsetY = -(spec.groundY ?? -7.5);
    offsetZ = -(core.min.z + core.max.z) * 0.5;
  } else if (spec.centerMode === 'russianCore' && !overallBox.isEmpty()) {
    const core = russianCoreBox.isEmpty() ? overallBox : russianCoreBox;
    offsetX = -(core.min.x + core.max.x) * 0.5;
    offsetY = -overallBox.min.y;
    offsetZ = -(core.min.z + core.max.z) * 0.5;
  }

  const needsTranslate =
    Math.abs(offsetX) > 1e-4 || Math.abs(offsetY) > 1e-4 || Math.abs(offsetZ) > 1e-4;

  const parts: PreparedDistrictTemplate['parts'] = [];
  const box = new THREE.Box3();
  const size = new THREE.Vector3();

  sliceStart = performance.now();
  for (const bucket of buckets.values()) {
    if (bucket.geos.length === 0) continue;
    if (performance.now() - sliceStart >= 12) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      sliceStart = performance.now();
    }

    let finalGeos: THREE.BufferGeometry[];
    if (bucket.geos.length === 1) {
      finalGeos = [bucket.geos[0]];
    } else {
      const merged = mergeGeometries(bucket.geos, false);
      if (merged) {
        bucket.geos.forEach((g) => g.dispose());
        finalGeos = [merged];
      } else {
        finalGeos = bucket.geos;
      }
    }

    for (let j = 0; j < finalGeos.length; j++) {
      const partGeo = finalGeos[j];
      if (needsTranslate) {
        partGeo.translate(offsetX, offsetY, offsetZ);
      }
      partGeo.computeBoundingBox();
      partGeo.computeBoundingSphere();
      if (partGeo.boundingBox) {
        box.copy(partGeo.boundingBox);
        box.getSize(size);
      } else {
        size.set(0, 0, 0);
      }

      disposables.add(partGeo);

      const height = size.y;
      const maxHoriz = Math.max(size.x, size.z);
      const castShadow =
        !isSoftwareGl &&
        !isMobile &&
        !bucket.isGroundOrRoad &&
        height >= 1.8 &&
        maxHoriz < 140;

      parts.push({
        geometry: partGeo,
        material: bucket.material,
        castShadow,
        receiveShadow: true,
      });
    }
  }

  return { dedupeKey: spec.dedupeKey, parts, disposables };
}

function addLocalEdgeCompletionProps(
  group: THREE.Group,
  dedupeKey: string,
  disposables: Set<{ dispose: () => void }>,
): void {
  const addApron = (w: number, d: number, x: number, y: number, z: number, color: number) => {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.88,
      metalness: 0.03,
      envMapIntensity: 0.16,
    });
    const geo = new THREE.PlaneGeometry(w, d);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    group.add(mesh);
    disposables.add(mat);
    disposables.add(geo);
  };

  if (dedupeKey === 'laundry_main') {
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x393d44,
      roughness: 0.84,
      metalness: 0.04,
      envMapIntensity: 0.2,
    });
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0xc2b7a3,
      roughness: 0.86,
      metalness: 0.03,
      envMapIntensity: 0.18,
    });
    const bridgeGeo = new THREE.PlaneGeometry(114, 14.8);
    bridgeGeo.rotateX(-Math.PI / 2);
    const bridge = new THREE.Mesh(bridgeGeo, roadMat);
    bridge.position.set(174.5, -0.125, 4.85);
    bridge.receiveShadow = true;

    const curbGeo = new THREE.BoxGeometry(112, 0.26, 1.4);
    const curbN = new THREE.Mesh(curbGeo, curbMat);
    curbN.position.set(175.5, -0.02, -3.2);
    curbN.receiveShadow = true;
    const curbS = new THREE.Mesh(curbGeo, curbMat);
    curbS.position.set(175.5, -0.02, 12.9);
    curbS.receiveShadow = true;

    group.add(bridge, curbN, curbS);
    disposables.add(roadMat);
    disposables.add(curbMat);
    disposables.add(bridgeGeo);
    disposables.add(curbGeo);
  } else if (dedupeKey === 'diner') {
    addApron(98, 12.0, 0, -0.095, 17.5, 0x3f434a);
  } else if (dedupeKey === 'laundry_props') {
    addApron(96, 98, -16, -0.155, -8, 0x627747);
  } else if (dedupeKey === 'asian_city') {
    addApron(22.5, 14.0, 0, -0.015, 0, 0x373b42);
  } else if (dedupeKey === 'beautiful_city') {
    addApron(20.5, 15.0, 0, -0.015, 0, 0x3a3e45);
  } else if (dedupeKey === 'city_scene') {
    addApron(118, 158, 0, -0.04, 0, 0x3b3f46);
  } else if (dedupeKey === 'city_building') {
    addApron(140, 176, 0, -0.05, 0, 0xc2b7a3);
  } else if (dedupeKey === 'art_gallery') {
    addApron(40, 24, 0, -0.03, 0, 0xcabca6);
  } else if (dedupeKey === 'cider_house') {
    addApron(9.5, 8.5, 0, -0.02, 0, 0x72695b);
  } else if (dedupeKey === 'forest_night_road') {
    addApron(19.6, 11.8, 0, -0.022, 0, 0x3b482f);
  } else if (dedupeKey === 'nfs_garage') {
    addApron(0.56, 0.56, 0, -0.001, 0, 0x262930);
  } else if (dedupeKey === 'cobalt_loft') {
    addApron(26, 26, 0, -0.03, 0, 0x393d44);
  } else if (dedupeKey === 'loft_interior') {
    addApron(44, 44, 0, -0.03, 0, 0xcabca6);
  } else if (dedupeKey === 'free_london_skyscraper') {
    addApron(74, 74, 0, -0.04, 0, 0x3a3e45);
  } else if (dedupeKey === 'courtyard_house') {
    addApron(64, 52, 0, -0.03, 0, 0x726d61);
  } else if (dedupeKey === 'industrial_study') {
    addApron(82, 42, 0, -0.03, 0, 0x43464b);
  } else if (dedupeKey === 'maple_lantern') {
    addApron(165, 155, 0, -0.04, 0, 0x627345);
  } else if (dedupeKey === 'hongkong') {
    addApron(120, 112, 0, -0.03, 0, 0x373b42);
  } else if (dedupeKey === 'new_york_city') {
    addApron(270, 215, 0, -0.03, 0, 0x363a41);
  } else if (dedupeKey === 'london_city') {
    addApron(780, 1220, 0, -10.5, 0, 0x373b42);
  } else if (dedupeKey === 'warhammer') {
    addApron(9.5, 8.5, 0, -0.02, 0, 0x3b3f46);
  } else if (dedupeKey === 'detective_office' || dedupeKey === 'detective_office_1') {
    addApron(11.0, 9.0, 0, -0.02, 0, 0x3b3f46);
  } else if (dedupeKey === 'street_city_8') {
    addApron(22, 26, 0, -0.03, 0, 0x3b3f46);
  } else if (dedupeKey === 'russian_apt') {
    addApron(64, 42, 0, -0.04, 0, 0x383c43);
  } else if (dedupeKey === 'pine_garden') {
    addApron(12.5, 12.5, 0, -0.02, 0, 0x5c6f42);
  } else if (dedupeKey === 'proc_city_5') {
    addApron(272, 262, 0, -0.04, 0, 0x373b42);
  } else if (dedupeKey === 'proc_city_3') {
    addApron(162, 172, 0, -0.04, 0, 0x373b42);
  }
}

function instantiateDistrictGroup(
  spec: CustomDistrictSpec,
  template: PreparedDistrictTemplate,
): ActiveDistrictInstance {
  const group = new THREE.Group();
  group.name = `district_${spec.id}`;
  group.position.set(spec.centerX, spec.centerY, spec.centerZ);
  group.rotation.y = spec.rotY;
  group.scale.setScalar(spec.scale);

  for (let i = 0; i < template.parts.length; i++) {
    const part = template.parts[i];
    const mesh = new THREE.Mesh(part.geometry, part.material);
    mesh.castShadow = part.castShadow;
    mesh.receiveShadow = part.receiveShadow;
    group.add(mesh);
  }

  const localDisposables = new Set<{ dispose: () => void }>();
  addLocalEdgeCompletionProps(group, spec.dedupeKey, localDisposables);
  return { spec, group, localDisposables };
}

export function streamCustomDistricts(
  options: StreamCustomDistrictsOptions,
): CustomDistrictsHandle {
  const {
    initialFocusX,
    initialFocusZ,
    maxAnisotropy,
    isSoftwareGl,
    onDistrictReady,
    onProgress,
    onByteProgress,
    onConnectionStateChange,
    onDistrictError,
  } = options;

  const isIOS =
    typeof navigator !== 'undefined' &&
    (/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  const isMobile =
    isIOS ||
    (typeof navigator !== 'undefined' && /Mobi|Android/i.test(navigator.userAgent));

  const root = new THREE.Group();
  root.name = 'custom_supabase_districts';
  const abortController = new AbortController();
  let disposed = false;

  const draco = new DRACOLoader();
  draco.setDecoderPath('/draco/');
  draco.preload();
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  loader.setCrossOrigin('anonymous');

  // Platform-safe skyline pre-mounting so cities appear before you get near without overflowing iPhone GPU/RAM
  const MOUNT_RADIUS = isIOS ? 1750 : isMobile || isSoftwareGl ? 2100 : 4200;
  const UNLOAD_RADIUS = isIOS ? 2200 : isMobile || isSoftwareGl ? 2600 : 5400;
  const MAX_ACTIVE_DISTRICTS = isIOS ? 8 : isMobile || isSoftwareGl ? 11 : 40;

  const specsByKey = new Map<string, CustomDistrictSpec[]>();
  const bootLoadedBytesByKey = new Map<string, number>();
  const bootTotalBytesByKey = new Map<string, number>();
  const pausedKeys = new Set<string>();
  const downloadedUrls = new Set<string>();
  const activeInstances = new Map<WorldZoneId, ActiveDistrictInstance>();
  const activeTemplates = new Map<string, PreparedDistrictTemplate>();
  const placeholderPads = new Map<WorldZoneId, THREE.Mesh>();
  const mountingPromises = new Map<string, Promise<PreparedDistrictTemplate | null>>();
  let latestFocusX = initialFocusX;
  let latestFocusZ = initialFocusZ;
  let initialReadyDone = false;

  // Lightweight CPM curbed foundation pads visible only while a distant building district is still downloading
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x2c313a,
    roughness: 0.88,
    metalness: 0.04,
    envMapIntensity: 0.14,
  });
  const sharedPadGeo = new THREE.PlaneGeometry(1, 1);
  sharedPadGeo.rotateX(-Math.PI / 2);

  const SKIP_PAD_KEYS = new Set([
    'american_road',
    'forest_night_road',
    'road_hub',
    'road_1',
    'tunnel_road',
    'terrain',
    'forest_mountains',
  ]);

  for (let i = 0; i < CUSTOM_DISTRICTS.length; i++) {
    const spec = CUSTOM_DISTRICTS[i];
    let list = specsByKey.get(spec.dedupeKey);
    if (!list) {
      list = [];
      specsByKey.set(spec.dedupeKey, list);
      if (BOOT_DEDUPE_KEYS.has(spec.dedupeKey)) {
        bootLoadedBytesByKey.set(spec.dedupeKey, 0);
        bootTotalBytesByKey.set(spec.dedupeKey, EXPECTED_BYTES[spec.dedupeKey] ?? 10_000_000);
      }
    }
    list.push(spec);

    // Place lightweight plaza pad so no empty grass sits under unmounted building districts
    if (!SKIP_PAD_KEYS.has(spec.dedupeKey)) {
      const pw = Math.max(24, spec.clearMaxX - spec.clearMinX - 8);
      const pd = Math.max(24, spec.clearMaxZ - spec.clearMinZ - 8);
      const pad = new THREE.Mesh(sharedPadGeo, padMat);
      pad.name = `pad_${spec.id}`;
      pad.scale.set(pw, 1, pd);
      pad.position.set(
        (spec.clearMinX + spec.clearMaxX) * 0.5,
        0.16,
        (spec.clearMinZ + spec.clearMaxZ) * 0.5,
      );
      pad.receiveShadow = true;
      root.add(pad);
      placeholderPads.set(spec.id, pad);
    }
  }

  const emitPaused = () => {
    if (disposed || initialReadyDone) return;
    onConnectionStateChange?.(pausedKeys.size > 0);
  };

  const emitBootBytes = () => {
    if (disposed || initialReadyDone || !onByteProgress) return;
    let loaded = 0;
    let total = 0;
    bootLoadedBytesByKey.forEach((v) => {
      loaded += v;
    });
    bootTotalBytesByKey.forEach((v) => {
      total += v;
    });
    onByteProgress(loaded, Math.max(total, 1));
  };

  const setPlaceholderVisible = (id: WorldZoneId, visible: boolean) => {
    const pad = placeholderPads.get(id);
    if (pad) pad.visible = visible;
  };

  const disposeInstance = (id: WorldZoneId) => {
    const inst = activeInstances.get(id);
    if (!inst) return;
    root.remove(inst.group);
    inst.localDisposables.forEach((d) => d.dispose());
    activeInstances.delete(id);
    setPlaceholderVisible(id, true);

    const key = inst.spec.dedupeKey;
    let stillUsed = false;
    activeInstances.forEach((other) => {
      if (other.spec.dedupeKey === key) stillUsed = true;
    });
    if (!stillUsed) {
      const tpl = activeTemplates.get(key);
      if (tpl) {
        tpl.disposables.forEach((d) => d.dispose());
        activeTemplates.delete(key);
      }
    }
  };

  const wantMountedSet = (fx: number, fz: number): Set<WorldZoneId> => {
    const scored = CUSTOM_DISTRICTS.map((spec) => ({
      spec,
      dist: distToSpecBounds(spec, fx, fz),
    })).sort((a, b) => a.dist - b.dist);

    const desired = new Set<WorldZoneId>();
    for (let i = 0; i < scored.length; i++) {
      const { spec, dist } = scored[i];
      if (desired.size >= MAX_ACTIVE_DISTRICTS) break;
      if (dist <= MOUNT_RADIUS || i === 0) {
        desired.add(spec.id);
      }
    }
    return desired;
  };

  let parseChain: Promise<void> = Promise.resolve();
  const enqueueParse = <T>(task: () => Promise<T>): Promise<T> => {
    const next = parseChain.then(task, task);
    parseChain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  };

  const ensureMountedFromCache = async (
    spec: CustomDistrictSpec,
    preloadedBuffer?: ArrayBuffer,
  ): Promise<void> => {
    if (disposed || activeInstances.has(spec.id)) return;
    const key = spec.dedupeKey;

    let tpl: PreparedDistrictTemplate | null | undefined = activeTemplates.get(key);
    if (!tpl) {
      let inFlight = mountingPromises.get(key);
      if (!inFlight) {
        if (!downloadedUrls.has(spec.url)) return;
        inFlight = (async (): Promise<PreparedDistrictTemplate | null> => {
          try {
            const expected = EXPECTED_BYTES[key] ?? 10_000_000;
            let buffer: ArrayBuffer | null =
              preloadedBuffer ??
              (await fetchGlbWithProgress(spec.url, {
                expectedBytes: expected,
                signal: abortController.signal,
                allowOfflineSkip: true,
              }));
            if (!buffer || disposed) return null;
            const parsedBuffer = buffer;
            buffer = null;
            const prepared = await enqueueParse(() =>
              parseAndBakeTemplate(
                spec,
                parsedBuffer,
                loader,
                maxAnisotropy,
                isSoftwareGl,
                isMobile,
              ),
            );
            if (disposed) {
              prepared.disposables.forEach((d) => d.dispose());
              return null;
            }
            activeTemplates.set(key, prepared);
            return prepared;
          } catch {
            return null;
          } finally {
            mountingPromises.delete(key);
          }
        })();
        mountingPromises.set(key, inFlight);
      }
      tpl = await inFlight;
      if (!tpl) return;
    }

    if (
      disposed ||
      activeInstances.has(spec.id) ||
      distToSpecBounds(spec, latestFocusX, latestFocusZ) > UNLOAD_RADIUS
    ) {
      let stillUsed = false;
      activeInstances.forEach((other) => {
        if (other.spec.dedupeKey === key) stillUsed = true;
      });
      if (!stillUsed && activeTemplates.get(key) === tpl) {
        tpl.disposables.forEach((d) => d.dispose());
        activeTemplates.delete(key);
      }
      return;
    }

    const inst = instantiateDistrictGroup(spec, tpl);
    root.add(inst.group);
    activeInstances.set(spec.id, inst);
    setPlaceholderVisible(spec.id, false);
    onDistrictReady(spec.id, inst.group);
  };

  const updateStreaming = (focusX: number, focusZ: number) => {
    latestFocusX = focusX;
    latestFocusZ = focusZ;
    if (disposed || !initialReadyDone) return;

    const desired = wantMountedSet(focusX, focusZ);

    const toRemove: WorldZoneId[] = [];
    activeInstances.forEach((inst, id) => {
      const d = distToSpecBounds(inst.spec, focusX, focusZ);
      if (d > UNLOAD_RADIUS || (!desired.has(id) && activeInstances.size > MAX_ACTIVE_DISTRICTS)) {
        toRemove.push(id);
      }
    });
    for (let i = 0; i < toRemove.length; i++) {
      disposeInstance(toRemove[i]);
    }

    desired.forEach((id) => {
      if (!activeInstances.has(id)) {
        const spec = CUSTOM_DISTRICTS.find((d) => d.id === id);
        if (spec) void ensureMountedFromCache(spec);
      }
    });
  };

  // Phase 1 (Boot): download ONLY nearby starting districts (~53 MB) so 1%->100% opens fast
  // Phase 2 (Background): silently download & cache the rest (~600 MB) into IndexedDB with priority on flyToZone!
  const initialDesired = wantMountedSet(initialFocusX, initialFocusZ);
  const allGroups = Array.from(specsByKey.values());
  const bootGroups = allGroups
    .filter((g) => BOOT_DEDUPE_KEYS.has(g[0].dedupeKey))
    .sort((a, b) => {
      const dA = Math.min(...a.map((s) => distToSpecBounds(s, initialFocusX, initialFocusZ)));
      const dB = Math.min(...b.map((s) => distToSpecBounds(s, initialFocusX, initialFocusZ)));
      return dA - dB;
    });
  const backgroundQueue = allGroups
    .filter((g) => !BOOT_DEDUPE_KEYS.has(g[0].dedupeKey))
    .sort((a, b) => {
      const dA = Math.min(...a.map((s) => distToSpecBounds(s, initialFocusX, initialFocusZ)));
      const dB = Math.min(...b.map((s) => distToSpecBounds(s, initialFocusX, initialFocusZ)));
      return dA - dB;
    });

  let completedCount = 0;
  const totalCount = CUSTOM_DISTRICTS.length;
  let bootCursor = 0;
  const BOOT_WORKER_COUNT = isIOS ? 2 : isMobile ? 3 : 5;
  const WORKER_COUNT = isSoftwareGl ? 2 : isIOS ? 1 : isMobile ? 2 : 6;

  const markGroupDone = (groupSpecs: CustomDistrictSpec[]) => {
    for (let i = 0; i < groupSpecs.length; i++) {
      completedCount += 1;
      onProgress?.(completedCount, totalCount);
    }
  };

  const runBootWorker = async () => {
    while (!disposed) {
      const idx = bootCursor++;
      if (idx >= bootGroups.length) break;
      const groupSpecs = bootGroups[idx];
      const primarySpec = groupSpecs[0];
      const key = primarySpec.dedupeKey;
      const expected = bootTotalBytesByKey.get(key) ?? 10_000_000;

      try {
        let buffer: ArrayBuffer | null = await fetchGlbWithProgress(primarySpec.url, {
          expectedBytes: expected,
          signal: abortController.signal,
          allowOfflineSkip: true,
          onProgress: (loaded, total) => {
            if (disposed) return;
            const totalForKey = total > 0 ? total : expected;
            bootTotalBytesByKey.set(key, totalForKey);
            const nextLoaded = Math.min(totalForKey * 0.92, loaded * 0.92);
            const prev = bootLoadedBytesByKey.get(key) ?? 0;
            if (nextLoaded > prev) {
              bootLoadedBytesByKey.set(key, nextLoaded);
              emitBootBytes();
            }
          },
        });
        if (disposed) return;

        pausedKeys.delete(key);
        emitPaused();

        if (!buffer) {
          // Offline on first launch: enter world immediately and queue for automatic background download when online
          backgroundQueue.push(groupSpecs);
          bootLoadedBytesByKey.set(key, bootTotalBytesByKey.get(key) ?? expected);
          emitBootBytes();
          continue;
        }

        downloadedUrls.add(primarySpec.url);
        const parsedBuffer = buffer;
        buffer = null;

        const tpl = await enqueueParse(() =>
          parseAndBakeTemplate(
            primarySpec,
            parsedBuffer,
            loader,
            maxAnisotropy,
            isSoftwareGl,
            isMobile,
          ),
        );
        if (disposed) {
          tpl.disposables.forEach((d) => d.dispose());
          return;
        }
        activeTemplates.set(key, tpl);

        for (let i = 0; i < groupSpecs.length; i++) {
          const spec = groupSpecs[i];
          if (initialDesired.has(spec.id) && !activeInstances.has(spec.id)) {
            const inst = instantiateDistrictGroup(spec, tpl);
            root.add(inst.group);
            activeInstances.set(spec.id, inst);
            setPlaceholderVisible(spec.id, false);
            onDistrictReady(spec.id, inst.group);
          }
        }

        bootLoadedBytesByKey.set(key, bootTotalBytesByKey.get(key) ?? expected);
        emitBootBytes();
        markGroupDone(groupSpecs);
      } catch (err) {
        pausedKeys.delete(key);
        emitPaused();
        if (disposed) return;
        const error =
          err instanceof Error ? err : new Error(`Failed loading ${primarySpec.label}`);
        for (let i = 0; i < groupSpecs.length; i++) {
          onDistrictError?.(groupSpecs[i].id, error);
        }
        bootLoadedBytesByKey.set(key, bootTotalBytesByKey.get(key) ?? expected);
        emitBootBytes();
        markGroupDone(groupSpecs);
      }
    }
  };

  // Pre-register already-cached districts with a zero-RAM IndexedDB key check
  const hydratePreCachedKeys = Promise.all(
    backgroundQueue.map(async (groupSpecs) => {
      const primary = groupSpecs[0];
      const cached = await hasCachedGlb(primary.url);
      if (cached && !disposed) {
        downloadedUrls.add(primary.url);
        markGroupDone(groupSpecs);
      }
    }),
  );

  const runBackgroundWorker = async () => {
    while (!disposed && backgroundQueue.length > 0) {
      // Pick closest pending district to player's live camera focus
      backgroundQueue.sort((a, b) => {
        const dA = Math.min(...a.map((s) => distToSpecBounds(s, latestFocusX, latestFocusZ)));
        const dB = Math.min(...b.map((s) => distToSpecBounds(s, latestFocusX, latestFocusZ)));
        return dA - dB;
      });
      const groupSpecs = backgroundQueue.shift();
      if (!groupSpecs) break;
      const primarySpec = groupSpecs[0];
      if (downloadedUrls.has(primarySpec.url)) continue;

      const key = primarySpec.dedupeKey;
      const expected = EXPECTED_BYTES[key] ?? 15_000_000;
      const preDesired = wantMountedSet(latestFocusX, latestFocusZ);
      const neededImmediately = groupSpecs.some((spec) => preDesired.has(spec.id));

      try {
        let buffer: ArrayBuffer | null = neededImmediately
          ? await fetchGlbWithProgress(primarySpec.url, {
              expectedBytes: expected,
              signal: abortController.signal,
            })
          : await fetchGlbWithProgress(primarySpec.url, {
              expectedBytes: expected,
              signal: abortController.signal,
              skipReturnBuffer: true,
            });
        if (disposed) return;

        downloadedUrls.add(primarySpec.url);
        markGroupDone(groupSpecs);

        const desired = wantMountedSet(latestFocusX, latestFocusZ);
        let mountedAny = false;
        for (let i = 0; i < groupSpecs.length; i++) {
          const spec = groupSpecs[i];
          if (desired.has(spec.id) && !activeInstances.has(spec.id)) {
            mountedAny = true;
            await ensureMountedFromCache(spec, buffer ?? undefined);
          }
        }
        buffer = null;
        if (!mountedAny) {
          updateStreaming(latestFocusX, latestFocusZ);
        }
      } catch (err) {
        if (disposed) return;
        const error =
          err instanceof Error ? err : new Error(`Background load failed for ${primarySpec.label}`);
        onDistrictError?.(primarySpec.id, error);
      }
    }
  };

  const prioritizeZone = (id: WorldZoneId) => {
    const targetSpec = CUSTOM_DISTRICTS.find((d) => d.id === id);
    if (!targetSpec) return;
    latestFocusX = targetSpec.centerX;
    latestFocusZ = targetSpec.centerZ;
    updateStreaming(targetSpec.centerX, targetSpec.centerZ);
  };

  const bootWorkerPromises = Array.from({ length: BOOT_WORKER_COUNT }, () => runBootWorker());
  const waitUntilReady = Promise.allSettled(bootWorkerPromises).then(() => {
    initialReadyDone = true;
    pausedKeys.clear();
    emitPaused();
    void hydratePreCachedKeys.then(() => {
      if (!disposed) updateStreaming(latestFocusX, latestFocusZ);
    });
    // Kick off fast parallel background downloads right after player enters
    for (let w = 0; w < WORKER_COUNT; w++) {
      void runBackgroundWorker();
    }
  });

  return {
    root,
    waitUntilReady,
    updateStreaming,
    prioritizeZone,
    dispose: () => {
      disposed = true;
      abortController.abort();
      draco.dispose();
      sharedPadGeo.dispose();
      padMat.dispose();
      placeholderPads.clear();
      Array.from(activeInstances.keys()).forEach(disposeInstance);
      activeTemplates.forEach((tpl) => {
        tpl.disposables.forEach((d) => d.dispose());
      });
      activeTemplates.clear();
    },
  };
}
