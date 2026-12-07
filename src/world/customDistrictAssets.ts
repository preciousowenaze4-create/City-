import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fetchGlbWithProgress } from './glbCache';
import {
  CUSTOM_DISTRICTS,
  type CustomDistrictSpec,
  type WorldZoneId,
} from './worldLayout';

export interface CustomDistrictsHandle {
  root: THREE.Group;
  waitUntilReady: Promise<void>;
  dispose: () => void;
}

export interface StreamCustomDistrictsOptions {
  maxAnisotropy: number;
  isSoftwareGl: boolean;
  onDistrictReady: (id: WorldZoneId, group: THREE.Group) => void;
  onProgress?: (loadedCount: number, totalCount: number) => void;
  onByteProgress?: (loadedBytes: number, totalBytes: number) => void;
  onDistrictError?: (id: WorldZoneId, error: Error) => void;
}

interface PreparedDistrictTemplate {
  spec: CustomDistrictSpec;
  parts: Array<{
    geometry: THREE.BufferGeometry;
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
  }>;
}

// Known exact byte sizes across all 16 unique Supabase GLBs so 1..100 progress is smooth and accurate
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
};

const processedTextures = new WeakSet<THREE.Texture>();

function getImageSize(img: unknown): { w: number; h: number } | null {
  if (!img || typeof img !== 'object') return null;
  const candidate = img as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number };
  const w = candidate.naturalWidth || candidate.width || 0;
  const h = candidate.naturalHeight || candidate.height || 0;
  return w > 0 && h > 0 ? { w, h } : null;
}

function downscaleTextureIfOversized(
  tex: THREE.Texture,
  maxDim: number,
): void {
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

function sanitizeAndCollectMaterial(
  mat: THREE.Material,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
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

  const isMobile =
    typeof navigator !== 'undefined' &&
    /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const maxColorDim = isSoftwareGl || isMobile ? 512 : 1024;
  const maxDataDim = isSoftwareGl || isMobile ? 256 : 512;

  const colorTextures = [std.map, std.emissiveMap];
  for (let i = 0; i < colorTextures.length; i++) {
    const tex = colorTextures[i];
    if (tex) {
      downscaleTextureIfOversized(tex, maxColorDim);
      tex.anisotropy = Math.min(maxAnisotropy, 4);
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
  if (pos) {
    geo.setAttribute('position', toFloat32Attribute(pos, 3));
  }
  const norm = geo.attributes.normal;
  if (norm) {
    geo.setAttribute('normal', toFloat32Attribute(norm, 3));
  }
  if (uvSize > 0 && geo.attributes.uv) {
    geo.setAttribute('uv', toFloat32Attribute(geo.attributes.uv, 2));
  }
  if (colorSize > 0 && geo.attributes.color) {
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

  nonIdx.applyMatrix4(worldMatrix);
  if (worldMatrix.determinant() < 0) {
    flipWindingAndNormals(nonIdx);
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

async function loadAndMergeTemplate(
  spec: CustomDistrictSpec,
  loader: GLTFLoader,
  expectedBytes: number,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  disposables: Set<{ dispose: () => void }>,
  onByteChunk?: (loaded: number, total: number) => void,
): Promise<PreparedDistrictTemplate> {
  let buffer: ArrayBuffer | null = await fetchGlbWithProgress(
    spec.url,
    expectedBytes,
    onByteChunk,
  );
  const gltf = await parseGltfAsync(loader, buffer);
  // Release raw GLB ArrayBuffer immediately so mobile PWA RAM never spikes
  buffer = null;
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
  const meshes: THREE.Mesh[] = [];
  const sourceGeos = new Set<THREE.BufferGeometry>();

  rawScene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      meshes.push(obj as THREE.Mesh);
    }
  });

  const recordBoundingBoxes = (baked: THREE.BufferGeometry, fullName: string) => {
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
  };

  for (let i = 0; i < meshes.length; i++) {
    if (i > 0 && i % 140 === 0) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    }

    const mesh = meshes[i];
    sourceGeos.add(mesh.geometry);
    meshBox.setFromObject(mesh);
    if (meshBox.isEmpty() || shouldSkipMesh(mesh, spec.dedupeKey, meshBox)) {
      continue;
    }

    const fullName = getHierarchicalName(mesh);
    const isGroundOrRoad = /road|asphalt|terrain|grass|soil|sidewalk|ground|floor|pavement/i.test(
      fullName,
    );

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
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
        sanitizeAndCollectMaterial(mat, maxAnisotropy, isSoftwareGl, disposables);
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
        const baked = prepareBakedGeometry(subGeo, mesh.matrixWorld, uvSize, colorSize);
        subGeo.dispose();
        if (!baked) continue;

        recordBoundingBoxes(baked, fullName);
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
      sanitizeAndCollectMaterial(primaryMat, maxAnisotropy, isSoftwareGl, disposables);
      const baked = prepareBakedGeometry(geo, mesh.matrixWorld, uvSize, colorSize);
      if (!baked) continue;

      recordBoundingBoxes(baked, fullName);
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
  }

  const needsTranslate =
    Math.abs(offsetX) > 1e-4 || Math.abs(offsetY) > 1e-4 || Math.abs(offsetZ) > 1e-4;

  const parts: PreparedDistrictTemplate['parts'] = [];
  const box = new THREE.Box3();
  const size = new THREE.Vector3();

  for (const bucket of buckets.values()) {
    if (bucket.geos.length === 0) continue;

    let finalGeos: THREE.BufferGeometry[];
    if (bucket.geos.length === 1) {
      finalGeos = [bucket.geos[0]];
    } else {
      const merged = mergeGeometries(bucket.geos, false);
      if (merged) {
        bucket.geos.forEach((g) => g.dispose());
        finalGeos = [merged];
      } else {
        // Fallback so zero meshes are ever dropped if attributes differ unexpectedly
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

  return { spec, parts };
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
    // scale = 8.6, raw size ~18.2 x 10.1 -> ~156m x 87m city pad
    addApron(22.5, 14.0, 0, -0.015, 0, 0x373b42);
  } else if (dedupeKey === 'beautiful_city') {
    // scale = 9.2, raw size ~17.1 x 11.9 -> ~157m x 109m metro pad
    addApron(20.5, 15.0, 0, -0.015, 0, 0x3a3e45);
  } else if (dedupeKey === 'city_scene') {
    // scale = 1.08, raw size ~103.5 x 143.3
    addApron(118, 158, 0, -0.04, 0, 0x3b3f46);
  } else if (dedupeKey === 'city_building') {
    // scale = 0.34, raw size ~109.9 x 148.4
    addApron(140, 176, 0, -0.05, 0, 0xc2b7a3);
  } else if (dedupeKey === 'art_gallery') {
    // scale = 2.35, raw size ~30.6 x 15.1 -> ~72m x 35m gallery plaza
    addApron(40, 24, 0, -0.03, 0, 0xcabca6);
  } else if (dedupeKey === 'cider_house') {
    // scale = 4.8, raw size ~6.0 x 5.1 -> ~29m x 25m stone yard
    addApron(9.5, 8.5, 0, -0.02, 0, 0x72695b);
  } else if (dedupeKey === 'forest_night_road') {
    // scale = 7.8, raw size ~19.24 x 9.82 -> seamless forest shoulder
    addApron(19.6, 11.8, 0, -0.022, 0, 0x3b482f);
  }
}

function instantiateDistrictGroup(
  spec: CustomDistrictSpec,
  template: PreparedDistrictTemplate,
  disposables: Set<{ dispose: () => void }>,
): THREE.Group {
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

  addLocalEdgeCompletionProps(group, spec.dedupeKey, disposables);
  return group;
}

export function streamCustomDistricts(
  options: StreamCustomDistrictsOptions,
): CustomDistrictsHandle {
  const {
    maxAnisotropy,
    isSoftwareGl,
    onDistrictReady,
    onProgress,
    onByteProgress,
    onDistrictError,
  } = options;
  const root = new THREE.Group();
  root.name = 'custom_supabase_districts';
  const disposables = new Set<{ dispose: () => void }>();
  let disposed = false;

  const draco = new DRACOLoader();
  draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  loader.setCrossOrigin('anonymous');

  const specsByKey = new Map<string, CustomDistrictSpec[]>();
  const loadedBytesByKey = new Map<string, number>();
  const totalBytesByKey = new Map<string, number>();

  for (let i = 0; i < CUSTOM_DISTRICTS.length; i++) {
    const spec = CUSTOM_DISTRICTS[i];
    let list = specsByKey.get(spec.dedupeKey);
    if (!list) {
      list = [];
      specsByKey.set(spec.dedupeKey, list);
      loadedBytesByKey.set(spec.dedupeKey, 0);
      totalBytesByKey.set(spec.dedupeKey, EXPECTED_BYTES[spec.dedupeKey] ?? 10_000_000);
    }
    list.push(spec);
  }

  const emitBytes = () => {
    if (disposed || !onByteProgress) return;
    let loaded = 0;
    let total = 0;
    loadedBytesByKey.forEach((v) => {
      loaded += v;
    });
    totalBytesByKey.forEach((v) => {
      total += v;
    });
    onByteProgress(loaded, Math.max(total, 1));
  };

  let completedCount = 0;
  const totalCount = CUSTOM_DISTRICTS.length;

  const loadWithRetry = async (
    primarySpec: CustomDistrictSpec,
  ): Promise<PreparedDistrictTemplate> => {
    const key = primarySpec.dedupeKey;
    const expected = totalBytesByKey.get(key) ?? 10_000_000;
    const handleByteChunk = (loaded: number, total: number) => {
      if (disposed) return;
      const totalForKey = total > 0 ? total : expected;
      totalBytesByKey.set(key, totalForKey);
      // Reserve 8% of each asset's byte budget for DRACO decode + geometry merging
      const clampedLoaded = Math.min(totalForKey * 0.92, loaded * 0.92);
      const prev = loadedBytesByKey.get(key) ?? 0;
      if (clampedLoaded > prev) {
        loadedBytesByKey.set(key, clampedLoaded);
        emitBytes();
      }
    };

    try {
      return await loadAndMergeTemplate(
        primarySpec,
        loader,
        expected,
        maxAnisotropy,
        isSoftwareGl,
        disposables,
        handleByteChunk,
      );
    } catch {
      if (disposed) throw new Error('Disposed');
      await new Promise<void>((r) => window.setTimeout(r, 400));
      return loadAndMergeTemplate(
        primarySpec,
        loader,
        expected,
        maxAnisotropy,
        isSoftwareGl,
        disposables,
        handleByteChunk,
      );
    }
  };

  // Use 1 worker on mobile Home-Screen PWAs (2 on desktop) so peak RAM stays safely below OS kill thresholds
  const isMobile =
    typeof navigator !== 'undefined' &&
    /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const queue = Array.from(specsByKey.values());
  let cursor = 0;
  const WORKER_COUNT = isMobile || isSoftwareGl ? 1 : 2;

  const runWorker = async () => {
    while (!disposed) {
      const idx = cursor++;
      if (idx >= queue.length) break;
      const groupSpecs = queue[idx];
      const primarySpec = groupSpecs[0];
      const key = primarySpec.dedupeKey;

      try {
        const template = await loadWithRetry(primarySpec);
        if (disposed) return;

        loadedBytesByKey.set(key, totalBytesByKey.get(key) ?? 10_000_000);
        emitBytes();

        for (let i = 0; i < groupSpecs.length; i++) {
          if (disposed) return;
          const spec = groupSpecs[i];
          const districtGroup = instantiateDistrictGroup(spec, template, disposables);
          root.add(districtGroup);
          completedCount += 1;
          onDistrictReady(spec.id, districtGroup);
          onProgress?.(completedCount, totalCount);
        }
      } catch (err) {
        loadedBytesByKey.set(key, totalBytesByKey.get(key) ?? 10_000_000);
        emitBytes();
        const error =
          err instanceof Error ? err : new Error(`Failed loading ${primarySpec.label}`);
        for (let i = 0; i < groupSpecs.length; i++) {
          completedCount += 1;
          onDistrictError?.(groupSpecs[i].id, error);
          onProgress?.(completedCount, totalCount);
        }
      }
    }
  };

  const workerPromises = Array.from({ length: WORKER_COUNT }, () => runWorker());
  const waitUntilReady = Promise.allSettled(workerPromises).then(() => {
    draco.dispose();
  });

  return {
    root,
    waitUntilReady,
    dispose: () => {
      disposed = true;
      disposables.forEach((d) => d.dispose());
    },
  };
}
