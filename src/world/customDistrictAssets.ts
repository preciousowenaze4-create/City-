import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import {
  isUltraLowMemoryTvMode,
  TV_MAX_TEXTURE_COLOR_DIM,
  TV_MAX_TEXTURE_DATA_DIM,
} from './tvGraphicsProfile';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  applyDistrictOutlierTrim,
  computeAutoNormalizationScale,
  distToBoxXZ,
  DistrictSurfaceSampler,
  DistrictWallSampler,
  isGeometricSkyShellCandidate,
  isSkyDomeOrBackdropName,
  splitGeometryIntoSpatialChunks,
  type SkyShellPieceInfo,
} from './districtGeometryHelpers';
import { fetchGlbWithProgress, hasCachedGlb } from './glbCache';
import type { WorldTextureSet } from './proceduralTextures';
import {
  CUSTOM_DISTRICTS,
  type CustomDistrictSpec,
  type WorldZoneId,
} from './worldLayout';

export type DistrictSurfaceTag = 'road' | 'sidewalk' | 'grass' | 'gravel' | 'water';

export interface CustomDistrictsHandle {
  root: THREE.Group;
  waitUntilReady: Promise<void>;
  updateStreaming: (focusX: number, focusZ: number) => void;
  updateAnimations: (dt: number) => void;
  prioritizeZone: (id: WorldZoneId) => void;
  ensureZoneMounted: (id: WorldZoneId, timeoutMs?: number) => Promise<boolean>;
  setBackgroundPaused: (paused: boolean) => void;
  setCameraMoving: (moving: boolean) => void;
  setMiddleGarageDoorClosed: (closed: boolean, immediate?: boolean) => void;
  isMiddleGarageDoorClosed: () => boolean;
  isMiddleGarageDoorOpen: () => boolean;
  setZoneVisible: (id: WorldZoneId, visible: boolean) => void;
  setZoneAllowed: (id: WorldZoneId, allowed: boolean) => void;
  withZoneMountedForSnapshot: (id: WorldZoneId, fn: () => void) => boolean;
  groundAt: (x: number, z: number, hintY?: number) => number | null;
  surfaceAt: (x: number, z: number, hintY?: number) => DistrictSurfaceTag | null;
  resolveCircle: (x: number, z: number, r: number, carY?: number) => [number, number];
  dispose: () => void;
}

export interface StreamCustomDistrictsOptions {
  initialFocusX: number;
  initialFocusZ: number;
  maxAnisotropy: number;
  isSoftwareGl: boolean;
  textures?: WorldTextureSet;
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
    chunkCenterX?: number;
    chunkCenterZ?: number;
    chunkHalfSpan?: number;
    isGroundOrRoad?: boolean;
  }>;
  animatedScene?: THREE.Object3D;
  animations?: THREE.AnimationClip[];
  surfaceSampler?: DistrictSurfaceSampler;
  wallSampler?: DistrictWallSampler;
  disposables: Set<{ dispose: () => void }>;
}

interface ActiveDistrictInstance {
  spec: CustomDistrictSpec;
  group: THREE.Group;
  surfaceSampler?: DistrictSurfaceSampler;
  wallSampler?: DistrictWallSampler;
  localDisposables: Set<{ dispose: () => void }>;
  updateAnimation?: (dt: number) => void;
  setMiddleDoorClosed?: (closed: boolean, immediate?: boolean) => void;
  isMiddleDoorClosed?: () => boolean;
  isMiddleDoorOpen?: () => boolean;
}

const EXPECTED_BYTES: Record<string, number> = {
  cpm_garage: 24_160_000,
  metropolis: 1_620_296,
};

// Priority boot zone loads on 1%..100% so app opens fast; all other districts mount seamlessly
const BOOT_DEDUPE_KEYS = new Set<string>(['cpm_garage']);

const processedTextures = new WeakSet<THREE.Texture>();

function distToSpecBounds(spec: CustomDistrictSpec, x: number, z: number): number {
  return distToBoxXZ(spec.clearMinX, spec.clearMaxX, spec.clearMinZ, spec.clearMaxZ, x, z);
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
  matNames: string,
  stripSkyDomes = true,
): boolean {
  const fullName = getHierarchicalName(mesh);
  if (isSkyDomeOrBackdropName(fullName, matNames, stripSkyDomes)) {
    return true;
  }

  if (dedupeKey === 'metropolis') {
    if (/^DC_met_(?:A|B|C|SA|SB)\d+(?:\.\d+)?_/i.test(mesh.name)) {
      return true;
    }
  }

  if (dedupeKey === 'cpm_garage') {
    if (/chainlink/i.test(matNames)) {
      return true;
    }
  }

  return false;
}

function sanitizeAndCollectMaterial(
  mat: THREE.Material,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  isMobile: boolean,
  isIOS: boolean,
  disposables: Set<{ dispose: () => void }>,
  isHeroGarage = false,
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
    std.envMapIntensity = isHeroGarage ? 0.52 : 0.36;
  }
  if (/groundshadow/i.test(mat.name || '')) {
    std.depthWrite = false;
  }

  const isTvLowMem = isUltraLowMemoryTvMode();
  const maxColorDim = isTvLowMem
    ? TV_MAX_TEXTURE_COLOR_DIM
    : isHeroGarage
      ? isSoftwareGl
        ? 512
        : 1024
      : isSoftwareGl
        ? 256
        : isIOS
          ? 512
          : isMobile
            ? 640
            : 1024;
  const maxDataDim = isTvLowMem
    ? TV_MAX_TEXTURE_DATA_DIM
    : isHeroGarage
      ? isSoftwareGl
        ? 256
        : isIOS || isMobile
          ? 256
          : 512
      : isSoftwareGl
        ? 128
        : isIOS || isMobile
          ? 256
          : 512;

  // Preserve crisp, vibrant building & house surface colors
  const colorTextures = [std.map, std.emissiveMap];
  for (let i = 0; i < colorTextures.length; i++) {
    const tex = colorTextures[i];
    if (tex) {
      downscaleTextureIfOversized(tex, maxColorDim);
      tex.anisotropy = isTvLowMem
        ? 1
        : isHeroGarage
          ? Math.min(maxAnisotropy, isSoftwareGl ? 2 : isIOS || isMobile ? 4 : 8)
          : Math.min(maxAnisotropy, isSoftwareGl ? 1 : isIOS || isMobile ? 4 : 8);
      if (isTvLowMem) {
        tex.generateMipmaps = false;
        tex.minFilter = THREE.LinearFilter;
      } else {
        tex.minFilter = THREE.LinearMipmapLinearFilter;
      }
      tex.magFilter = THREE.LinearFilter;
      if (tex.image) {
        tex.needsUpdate = true;
      }
      disposables.add(tex);
    }
  }

  // On Smart TVs and software GL, strip all heavy secondary PBR maps to guarantee zero OOM.
  // On iOS/mobile districts, keep compact 256px normalMap + roughnessMap so houses/walls keep crisp depth instead of looking like flat blocks.
  const stripAllSecondary = isTvLowMem || isSoftwareGl;
  const stripExtraPbr = stripAllSecondary || ((isIOS || isMobile) && !isHeroGarage);
  if (stripExtraPbr) {
    const heavyKeys = stripAllSecondary
      ? ([
          'normalMap',
          'roughnessMap',
          'metalnessMap',
          'aoMap',
          'bumpMap',
          'clearcoatMap',
          'clearcoatRoughnessMap',
          'clearcoatNormalMap',
          'specularColorMap',
          'transmissionMap',
        ] as const)
      : ([
          'metalnessMap',
          'aoMap',
          'bumpMap',
          'clearcoatMap',
          'clearcoatRoughnessMap',
          'clearcoatNormalMap',
          'specularColorMap',
          'transmissionMap',
        ] as const);
    for (let i = 0; i < heavyKeys.length; i++) {
      const k = heavyKeys[i];
      const tex = std[k];
      if (tex) {
        tex.dispose();
        (std as unknown as Record<string, THREE.Texture | null>)[k] = null;
      }
    }
    if ('clearcoat' in std && typeof std.clearcoat === 'number') std.clearcoat = 0;
    if ('sheen' in std && typeof std.sheen === 'number') std.sheen = 0;
    if (!stripAllSecondary) {
      const keepMobileData = [std.normalMap, std.roughnessMap];
      for (let i = 0; i < keepMobileData.length; i++) {
        const tex = keepMobileData[i];
        if (tex) {
          downscaleTextureIfOversized(tex, maxDataDim);
          tex.anisotropy = 1;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          if (tex.image) tex.needsUpdate = true;
          disposables.add(tex);
        }
      }
    }
    if (std.alphaMap) {
      downscaleTextureIfOversized(std.alphaMap, maxDataDim);
      std.alphaMap.anisotropy = 1;
      if (isTvLowMem) {
        std.alphaMap.generateMipmaps = false;
        std.alphaMap.minFilter = THREE.LinearFilter;
      }
      if (std.alphaMap.image) {
        std.alphaMap.needsUpdate = true;
      }
      disposables.add(std.alphaMap);
    }
    mat.needsUpdate = true;
  } else {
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
        tex.anisotropy = Math.min(maxAnisotropy, 4);
        if (tex.image) {
          tex.needsUpdate = true;
        }
        disposables.add(tex);
      }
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

function simplifyOverdenseGeometry(
  geo: THREE.BufferGeometry,
  maxVertices: number,
): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  if (!pos || pos.count <= maxVertices || pos.count < 9) return geo;

  const triCount = Math.floor(pos.count / 3);
  const targetTris = Math.max(100, Math.floor(maxVertices / 3));
  if (triCount <= targetTris) return geo;

  const step = triCount / targetTris;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const color = geo.attributes.color;

  const outPos = new Float32Array(targetTris * 9);
  const outNorm = norm ? new Float32Array(targetTris * 9) : null;
  const outUv = uv ? new Float32Array(targetTris * 6) : null;
  const colSize = color ? color.itemSize : 0;
  const outCol = color ? new Float32Array(targetTris * 3 * colSize) : null;

  for (let t = 0; t < targetTris; t++) {
    const srcTri = Math.min(triCount - 1, Math.floor(t * step));
    const srcBase = srcTri * 3;
    const dstBase = t * 3;
    for (let k = 0; k < 3; k++) {
      const si = srcBase + k;
      const di = dstBase + k;
      outPos[di * 3] = pos.getX(si);
      outPos[di * 3 + 1] = pos.getY(si);
      outPos[di * 3 + 2] = pos.getZ(si);
      if (outNorm && norm) {
        outNorm[di * 3] = norm.getX(si);
        outNorm[di * 3 + 1] = norm.getY(si);
        outNorm[di * 3 + 2] = norm.getZ(si);
      }
      if (outUv && uv) {
        outUv[di * 2] = uv.getX(si);
        outUv[di * 2 + 1] = uv.getY(si);
      }
      if (outCol && color) {
        outCol[di * colSize] = color.getX(si);
        outCol[di * colSize + 1] = color.getY(si);
        outCol[di * colSize + 2] = color.getZ(si);
        if (colSize === 4) outCol[di * colSize + 3] = color.getW(si);
      }
    }
  }

  geo.dispose();
  const simplified = new THREE.BufferGeometry();
  simplified.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  if (outNorm) simplified.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
  if (outUv) simplified.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
  if (outCol) simplified.setAttribute('color', new THREE.BufferAttribute(outCol, colSize));
  return simplified;
}

const NEUTRAL_1PX_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

function parseGltfAsync(loader: GLTFLoader, buffer: ArrayBuffer): Promise<GLTF> {
  return new Promise((resolve, reject) => {
    loader.parse(buffer, '', resolve, reject);
  });
}

async function parseDistrictScene(
  raw: ArrayBuffer,
  gltfLoader: GLTFLoader,
): Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] }> {
  const gltf = await parseGltfAsync(gltfLoader, raw);
  return { scene: gltf.scene, animations: gltf.animations ?? [] };
}

function fetchWithTimeout(
  url: string,
  expectedBytes: number,
  parentSignal: AbortSignal,
  timeoutMs: number,
  onProgress?: (loadedBytes: number, totalBytes: number) => void,
): Promise<ArrayBuffer | null> {
  const localAbort = new AbortController();
  const onParentAbort = () => localAbort.abort();
  if (parentSignal.aborted) {
    return Promise.resolve(null);
  }
  parentSignal.addEventListener('abort', onParentAbort, { once: true });
  const timer = window.setTimeout(() => localAbort.abort(), timeoutMs);
  return fetchGlbWithProgress(url, {
    expectedBytes,
    signal: localAbort.signal,
    allowOfflineSkip: true,
    onProgress,
  })
    .catch(() => null)
    .finally(() => {
      window.clearTimeout(timer);
      parentSignal.removeEventListener('abort', onParentAbort);
    });
}

async function fetchDistrictGlbWithFallback(
  spec: CustomDistrictSpec,
  expectedBytes: number,
  signal: AbortSignal,
  onProgress?: (loadedBytes: number, totalBytes: number) => void,
): Promise<{ buf: ArrayBuffer | null; usedUrl: string }> {
  const isRemoteOnly = /^https?:/i.test(spec.url);
  const isHeroGarage = spec.dedupeKey === 'cpm_garage';
  const timeoutMs = isHeroGarage ? 28_000 : isRemoteOnly ? 10_000 : 14_000;
  const maxAttempts = isHeroGarage ? 2 : 1;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (signal.aborted) break;
    const primary = await fetchWithTimeout(spec.url, expectedBytes, signal, timeoutMs, onProgress);
    if (primary) {
      return { buf: primary, usedUrl: spec.url };
    }
    if (attempt + 1 < maxAttempts && !signal.aborted) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 600));
    }
  }
  if (spec.fallbackUrl && !signal.aborted) {
    const fallback = await fetchWithTimeout(
      spec.fallbackUrl,
      expectedBytes,
      signal,
      14_000,
      onProgress,
    );
    if (fallback) {
      return { buf: fallback, usedUrl: spec.fallbackUrl };
    }
  }
  return { buf: null, usedUrl: spec.url };
}

async function parseAndBakeTemplate(
  spec: CustomDistrictSpec,
  bufferHolder: { buf: ArrayBuffer | null; url?: string },
  gltfLoader: GLTFLoader,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  isMobile: boolean,
  isIOS: boolean,
): Promise<PreparedDistrictTemplate> {
  const disposables = new Set<{ dispose: () => void }>();
  let raw = bufferHolder.buf;
  bufferHolder.buf = null;
  if (!raw) {
    throw new Error(`Missing model buffer for ${spec.label}`);
  }
  const parsed = await parseDistrictScene(raw, gltfLoader);
  const rawScene = parsed.scene;
  const animations = parsed.animations;
  raw = null;
  rawScene.updateMatrixWorld(true);

  const stripSkies = spec.stripSkyDomes !== false;

  // Preserve unmerged animated node hierarchy when the GLB contains animations (e.g. CPM Garage doors)
  if (animations.length > 0) {
    const box = new THREE.Box3();
    const size = new THREE.Vector3();
    rawScene.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) {
        disposables.add(mesh.geometry);
        mesh.geometry.computeBoundingBox();
        if (mesh.geometry.boundingBox) {
          box.copy(mesh.geometry.boundingBox).getSize(size);
        } else {
          size.set(0, 0, 0);
        }
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const matNames = mats.map((m) => (m?.name || '').toLowerCase()).join('|');
      const fullName = getHierarchicalName(mesh);
      const isGarageClutterOrDirt =
        spec.dedupeKey === 'cpm_garage' &&
        (/garage_grime|dumpster|cardboard|drum_|chainlink|wire_?fence|fence_?net|mesh_?fence/i.test(
          fullName,
        ) ||
          /grime|mulch|tiremarks|oil|cracks|dumpster|cardboard|drum_|chainlink|wire_?fence|fence_?net|netting/i.test(
            matNames,
          ));
      const isSkyBackdrop = isSkyDomeOrBackdropName(fullName, matNames, stripSkies);

      for (let i = 0; i < mats.length; i++) {
        if (mats[i]) {
          sanitizeAndCollectMaterial(
            mats[i],
            maxAnisotropy,
            isSoftwareGl,
            isMobile,
            isIOS,
            disposables,
            spec.dedupeKey === 'cpm_garage',
          );
        }
      }
      const isGroundOrNoCast =
        /road|asphalt|terrain|grass|soil|sidewalk|ground|floor|pavement|city_pavers|city_asphalt|city_checker|city_sand|city_soil|city_hill|groundshadow|tree|bush|foliage|leaf|leaves/i.test(
          fullName,
        );
      const maxHoriz = Math.max(size.x, size.z);
      mesh.visible = !isGarageClutterOrDirt && !isSkyBackdrop;
      if (spec.dedupeKey === 'cpm_garage') {
        mesh.frustumCulled = false;
      }
      mesh.castShadow =
        mesh.visible &&
        !isSoftwareGl &&
        !isMobile &&
        !isGroundOrNoCast &&
        size.y >= 1.8 &&
        maxHoriz < 140;
      mesh.receiveShadow = mesh.visible && !/groundshadow|tree|bush|city_hill/i.test(fullName);
    });

    return {
      dedupeKey: spec.dedupeKey,
      parts: [],
      animatedScene: rawScene,
      animations,
      disposables,
    };
  }

  interface CandidatePiece extends SkyShellPieceInfo {
    geo: THREE.BufferGeometry;
    material: THREE.Material;
    uvSize: number;
    colorSize: number;
    fullName: string;
    matNames: string;
  }

  const candidatePieces: CandidatePiece[] = [];
  const meshes: THREE.Mesh[] = [];
  const sourceGeos = new Set<THREE.BufferGeometry>();

  rawScene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      meshes.push(obj as THREE.Mesh);
    }
  });

  const pushCandidate = (
    bakedRaw: THREE.BufferGeometry,
    mat: THREE.Material,
    uvSize: number,
    colorSize: number,
    fullName: string,
    matNames: string,
    isGroundOrRoad: boolean,
  ) => {
    const trimmed = applyDistrictOutlierTrim(bakedRaw, spec.dedupeKey);
    if (!trimmed.attributes.position || trimmed.attributes.position.count === 0) {
      trimmed.dispose();
      return;
    }
    trimmed.computeBoundingBox();
    if (!trimmed.boundingBox || trimmed.boundingBox.isEmpty()) {
      trimmed.dispose();
      return;
    }
    const pieceBox = trimmed.boundingBox.clone();
    const pieceSize = pieceBox.getSize(new THREE.Vector3());
    const pieceCenter = pieceBox.getCenter(new THREE.Vector3());
    candidatePieces.push({
      id: candidatePieces.length,
      geo: trimmed,
      material: mat,
      uvSize,
      colorSize,
      isGroundOrRoad,
      fullName,
      matNames,
      box: pieceBox,
      size: pieceSize,
      center: pieceCenter,
      isBackSide: mat.side === THREE.BackSide,
      isUnlitBasic: Boolean((mat as THREE.MeshBasicMaterial).isMeshBasicMaterial),
      posAttr: trimmed.attributes.position,
    });
  };

  let sliceStart = performance.now();

  for (let i = 0; i < meshes.length; i++) {
    if (i > 0 && performance.now() - sliceStart >= 8) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      sliceStart = performance.now();
    }

    const mesh = meshes[i];
    sourceGeos.add(mesh.geometry);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const matNames = mats.map((m) => m?.name || '').join('|');
    if (shouldSkipMesh(mesh, spec.dedupeKey, matNames, stripSkies)) {
      continue;
    }

    const fullName = getHierarchicalName(mesh);
    const isGroundOrRoad = /road|asphalt|terrain|grass|soil|sidewalk|ground|floor|pavement|track|course/i.test(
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
        const singleMatName = mat?.name || '';
        if (stripSkies && isSkyDomeOrBackdropName(fullName, singleMatName, true)) {
          continue;
        }
        sanitizeAndCollectMaterial(
          mat,
          maxAnisotropy,
          isSoftwareGl,
          isMobile,
          isIOS,
          disposables,
          spec.dedupeKey === 'cpm_garage',
        );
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
        pushCandidate(baked, mat, uvSize, colorSize, fullName, singleMatName, isGroundOrRoad);
      }
      nonIdxFull.dispose();
    } else {
      sanitizeAndCollectMaterial(
        primaryMat,
        maxAnisotropy,
        isSoftwareGl,
        isMobile,
        isIOS,
        disposables,
        spec.dedupeKey === 'cpm_garage',
      );
      const baked = prepareBakedGeometry(geo, mesh.matrixWorld, uvSize, colorSize);
      if (!baked) continue;
      pushCandidate(baked, primaryMat, uvSize, colorSize, fullName, matNames, isGroundOrRoad);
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

  // Geometric sky dome / enclosing backdrop shell removal pass
  const keptPieces: CandidatePiece[] = [];
  for (let i = 0; i < candidatePieces.length; i++) {
    const piece = candidatePieces[i];
    if (stripSkies && isGeometricSkyShellCandidate(piece, candidatePieces)) {
      piece.geo.dispose();
      continue;
    }
    keptPieces.push(piece);
  }

  // Dynamic toy / megascale normalization when spec specifies autoTargetSpan or minBuildHeight
  const preNormBox = new THREE.Box3();
  for (let i = 0; i < keptPieces.length; i++) {
    preNormBox.union(keptPieces[i].box);
  }
  const dynScale =
    spec.autoTargetSpan || spec.minBuildHeight
      ? computeAutoNormalizationScale(preNormBox, spec.autoTargetSpan, spec.minBuildHeight)
      : 1;
  if (Math.abs(dynScale - 1) > 1e-3) {
    for (let i = 0; i < keptPieces.length; i++) {
      const p = keptPieces[i];
      p.geo.scale(dynScale, dynScale, dynScale);
      p.geo.computeBoundingBox();
      if (p.geo.boundingBox) p.box.copy(p.geo.boundingBox);
    }
  }

  // Collect bounding boxes & populate merged material buckets
  const overallBox = new THREE.Box3();
  const sfCoreBox = new THREE.Box3();
  const londonCoreBox = new THREE.Box3();
  const russianCoreBox = new THREE.Box3();
  const buckets = new Map<
    string,
    {
      material: THREE.Material;
      geos: THREE.BufferGeometry[];
      isGroundOrRoad: boolean;
    }
  >();

  for (let i = 0; i < keptPieces.length; i++) {
    const p = keptPieces[i];
    overallBox.union(p.box);
    if (
      spec.centerMode === 'sfCore' &&
      /road|building|pavement|house|park/i.test(p.fullName) &&
      !/bridge/i.test(p.fullName)
    ) {
      sfCoreBox.union(p.box);
    }
    if (spec.centerMode === 'londonCore' && /WorldCityBuildings/i.test(p.matNames)) {
      londonCoreBox.union(p.box);
    }
    if (
      spec.centerMode === 'russianCore' &&
      /Warm_Limestone|Weathered_Zinc_Roof|Granite_Plinth/i.test(p.matNames)
    ) {
      russianCoreBox.union(p.box);
    }

    const key = `${p.material.uuid}|${p.uvSize}|${p.colorSize}|${p.isGroundOrRoad ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { material: p.material, geos: [], isGroundOrRoad: p.isGroundOrRoad };
      buckets.set(key, bucket);
    }
    bucket.geos.push(p.geo);
  }

  let offsetX = 0;
  let offsetY = 0;
  let offsetZ = 0;

  // Compute robust floorY ignoring deep stray foundation outliers (e.g. underground pipes/pilings)
  const sampledY: number[] = [];
  if (!overallBox.isEmpty()) {
    let totalVerts = 0;
    for (const bucket of buckets.values()) {
      for (let g = 0; g < bucket.geos.length; g++) {
        totalVerts += bucket.geos[g].attributes.position?.count ?? 0;
      }
    }
    const stride = Math.max(1, Math.floor(totalVerts / 4000));
    let seen = 0;
    for (const bucket of buckets.values()) {
      for (let g = 0; g < bucket.geos.length; g++) {
        const pos = bucket.geos[g].attributes.position;
        if (!pos) continue;
        for (let k = 0; k < pos.count; k++) {
          if (seen % stride === 0) sampledY.push(pos.getY(k));
          seen++;
        }
      }
    }
  }
  sampledY.sort((a, b) => a - b);
  const p01Y =
    sampledY.length >= 20
      ? sampledY[Math.floor(sampledY.length * 0.01)]
      : overallBox.min.y;
  const robustMinY =
    !overallBox.isEmpty() && Math.abs(p01Y - overallBox.min.y) > 4.0
      ? p01Y
      : overallBox.min.y;

  if (spec.centerMode === 'bboxMinY' && !overallBox.isEmpty()) {
    offsetX = -(overallBox.min.x + overallBox.max.x) * 0.5;
    offsetY = -robustMinY;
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
    offsetY = -robustMinY;
    offsetZ = -(core.min.z + core.max.z) * 0.5;
  }

  const needsTranslate =
    Math.abs(offsetX) > 1e-4 || Math.abs(offsetY) > 1e-4 || Math.abs(offsetZ) > 1e-4;

  const MAX_DISTRICT_VERTS = isIOS ? 14_000 : isMobile || isSoftwareGl ? 22_000 : 48_000;
  const MAX_BUCKET_VERTS = isIOS ? 10_000 : isMobile || isSoftwareGl ? 16_000 : 32_000;

  // Phase 1: Merge per-bucket geometries first so we know total non-ground triangle count across this GLB
  const mergedEntries: Array<{
    material: THREE.Material;
    isGroundOrRoad: boolean;
    geos: THREE.BufferGeometry[];
  }> = [];
  let totalNonGroundVerts = 0;

  sliceStart = performance.now();
  for (const bucket of buckets.values()) {
    if (bucket.geos.length === 0) continue;
    if (performance.now() - sliceStart >= 8) {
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

    if (!bucket.isGroundOrRoad) {
      for (let j = 0; j < finalGeos.length; j++) {
        totalNonGroundVerts += finalGeos[j].attributes.position?.count ?? 0;
      }
    }
    mergedEntries.push({
      material: bucket.material,
      isGroundOrRoad: bucket.isGroundOrRoad,
      geos: finalGeos,
    });
  }

  // Phase 2: Proportional per-district compression if uploaded GLB exceeds MAX_DISTRICT_VERTS
  const districtRatio =
    totalNonGroundVerts > MAX_DISTRICT_VERTS ? MAX_DISTRICT_VERTS / totalNonGroundVerts : 1;

  const parts: PreparedDistrictTemplate['parts'] = [];
  const samplerInputs: Array<{ geometry: THREE.BufferGeometry; isRoadSurface: boolean }> = [];
  const box = new THREE.Box3();
  const size = new THREE.Vector3();

  for (let e = 0; e < mergedEntries.length; e++) {
    const entry = mergedEntries[e];
    for (let j = 0; j < entry.geos.length; j++) {
      let partGeo = entry.geos[j];
      const rawVerts = partGeo.attributes.position?.count ?? 0;
      if (
        !entry.isGroundOrRoad &&
        spec.dedupeKey !== 'metropolis' &&
        rawVerts > 1200
      ) {
        const proportionalLimit =
          districtRatio < 1 ? Math.max(900, Math.floor(rawVerts * districtRatio)) : MAX_BUCKET_VERTS;
        const cap = Math.min(MAX_BUCKET_VERTS, proportionalLimit);
        if (rawVerts > cap) {
          partGeo = simplifyOverdenseGeometry(partGeo, cap);
        }
      }
      if (needsTranslate) {
        partGeo.translate(offsetX, offsetY, offsetZ);
      }

      const isWideDistrict = Boolean(spec.autoTargetSpan && spec.autoTargetSpan >= 800);
      const triCount = (partGeo.attributes.position?.count ?? 0) / 3;
      const chunkPieces =
        isWideDistrict && triCount > 120
          ? splitGeometryIntoSpatialChunks(partGeo, entry.isGroundOrRoad ? 760 : 520)
          : null;

      if (chunkPieces && chunkPieces.length > 1) {
        partGeo.dispose();
        const isUnlit = Boolean((entry.material as THREE.MeshBasicMaterial).isMeshBasicMaterial);
        for (let c = 0; c < chunkPieces.length; c++) {
          const ch = chunkPieces[c];
          const chGeo = ch.geometry;
          if (chGeo.boundingBox) {
            box.copy(chGeo.boundingBox);
            box.getSize(size);
          } else {
            chGeo.computeBoundingBox();
            chGeo.computeBoundingSphere();
            if (chGeo.boundingBox) {
              box.copy(chGeo.boundingBox);
              box.getSize(size);
            } else {
              size.set(0, 0, 0);
            }
          }
          disposables.add(chGeo);
          const height = size.y;
          const maxHoriz = Math.max(size.x, size.z);
          const castShadow =
            !isSoftwareGl &&
            !isMobile &&
            !isUnlit &&
            !entry.isGroundOrRoad &&
            height >= 1.8 &&
            maxHoriz < 140;
          parts.push({
            geometry: chGeo,
            material: entry.material,
            castShadow,
            receiveShadow: !isUnlit,
            chunkCenterX: ch.centerX,
            chunkCenterZ: ch.centerZ,
            chunkHalfSpan: ch.halfSpan,
            isGroundOrRoad: entry.isGroundOrRoad,
          });
          samplerInputs.push({
            geometry: chGeo,
            isRoadSurface: Boolean(entry.isGroundOrRoad || spec.isCircuitOrHighway),
          });
        }
      } else {
        if (chunkPieces) {
          chunkPieces.forEach((ch) => ch.geometry.dispose());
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
        const isUnlit = Boolean((entry.material as THREE.MeshBasicMaterial).isMeshBasicMaterial);
        const castShadow =
          !isSoftwareGl &&
          !isMobile &&
          !isUnlit &&
          !entry.isGroundOrRoad &&
          height >= 1.8 &&
          maxHoriz < 140;

        parts.push({
          geometry: partGeo,
          material: entry.material,
          castShadow,
          receiveShadow: !isUnlit,
        });
        samplerInputs.push({
          geometry: partGeo,
          isRoadSurface: Boolean(entry.isGroundOrRoad || spec.isCircuitOrHighway),
        });
      }
    }
  }

  const plotSpan = Math.max(
    40,
    spec.clearMaxX - spec.clearMinX,
    spec.clearMaxZ - spec.clearMinZ,
  ) / Math.max(spec.scale, 0.05);
  const surfaceSampler = new DistrictSurfaceSampler(samplerInputs, plotSpan);
  const wallSampler = spec.skipAutoWallColliders
    ? undefined
    : new DistrictWallSampler(
        samplerInputs,
        0.55 / Math.max(spec.scale, 0.05),
        plotSpan,
      );

  return {
    dedupeKey: spec.dedupeKey,
    parts,
    surfaceSampler,
    wallSampler,
    disposables,
  };
}

function addLocalEdgeCompletionProps(
  _group: THREE.Group,
  _dedupeKey: string,
  _disposables: Set<{ dispose: () => void }>,
): void {
  // city_online_garage.glb ships its own full courtyard pavers, asphalt roads, and rolling hills.
}

interface SkylineLodKit {
  boxGeo: THREE.BoxGeometry;
  tarMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshStandardMaterial;
  towerMat: THREE.MeshStandardMaterial;
  paletteMats: THREE.MeshStandardMaterial[];
  roofMats: THREE.MeshStandardMaterial[];
  mountainMat: THREE.MeshStandardMaterial;
  laneMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function createSkylineLodKit(textures?: WorldTextureSet): SkylineLodKit {
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);

  const tarMat = new THREE.MeshStandardMaterial({
    map: textures?.streetAsphalt ?? textures?.urbanTarFloor ?? null,
    color: textures ? 0xdde2e8 : 0x3d424b,
    roughness: 0.86,
    metalness: 0.04,
    envMapIntensity: 0.35,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    map: textures?.towerFacadeMap ?? null,
    color: 0xc2def4,
    roughness: 0.18,
    metalness: 0.42,
    envMapIntensity: 0.95,
  });
  const towerMat = new THREE.MeshStandardMaterial({
    map: textures?.towerFacadeMap ?? null,
    color: 0xe6eff7,
    roughness: 0.3,
    metalness: 0.35,
    envMapIntensity: 0.78,
  });
  const mountainMat = new THREE.MeshStandardMaterial({
    map: textures?.grassTerrain ?? null,
    color: textures ? 0x99ab78 : 0x6d7a55,
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.3,
  });
  const laneMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7, metalness: 0.05 });

  const wallColors = [0xd6cfc3, 0xb8c2cd, 0xd4b69e, 0x76aba4, 0xc3b4a4, 0xcfa48c, 0xadb8c4];
  const roofColors = [0xb35c47, 0x56616e, 0x82634c, 0x456b82];
  const paletteMats = wallColors.map(
    (hex) =>
      new THREE.MeshStandardMaterial({
        map: textures?.stuccoWall ?? null,
        color: hex,
        roughness: 0.78,
        metalness: 0.06,
        envMapIntensity: 0.58,
      }),
  );
  const roofMats = roofColors.map(
    (hex, idx) =>
      new THREE.MeshStandardMaterial({
        map: idx === 0 ? textures?.clayRoofTiles ?? null : textures?.corrugatedMetal ?? null,
        color: idx === 0 && textures ? 0xffffff : hex,
        roughness: 0.78,
        metalness: 0.1,
        envMapIntensity: 0.52,
      }),
  );

  return {
    boxGeo,
    tarMat,
    glassMat,
    towerMat,
    paletteMats,
    roofMats,
    mountainMat,
    laneMat,
    dispose: () => {
      boxGeo.dispose();
      tarMat.dispose();
      glassMat.dispose();
      towerMat.dispose();
      mountainMat.dispose();
      laneMat.dispose();
      paletteMats.forEach((m) => m.dispose());
      roofMats.forEach((m) => m.dispose());
    },
  };
}

function createSkylineLodGroup(
  spec: CustomDistrictSpec,
  index: number,
  kit: SkylineLodKit,
): THREE.Group {
  const g = new THREE.Group();
  g.name = `lod_${spec.id}`;
  const cx = (spec.clearMinX + spec.clearMaxX) * 0.5;
  const cz = (spec.clearMinZ + spec.clearMaxZ) * 0.5;
  const spanX = Math.max(24, spec.clearMaxX - spec.clearMinX - 8);
  const spanZ = Math.max(24, spec.clearMaxZ - spec.clearMinZ - 8);
  g.position.set(cx, 0.01, cz);

  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
  ) => {
    const m = new THREE.Mesh(kit.boxGeo, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    g.add(m);
  };

  const isRoad = Boolean(spec.isCircuitOrHighway);
  const isSkyscraper = spec.dedupeKey === 'metropolis';

  if (isRoad) {
    addBox(spanX * 0.94, 0.25, spanZ * 0.94, 0, 0.12, 0, kit.tarMat);
    addBox(spanX * 0.75, 0.3, 1.4, 0, 0.16, 0, kit.laneMat);
    return g;
  }

  // Dark tar urban pad under district
  addBox(spanX * 0.94, 0.24, spanZ * 0.94, 0, 0.12, 0, kit.tarMat);

  if (isSkyscraper) {
    const cols = spanX > 220 ? 3 : 2;
    const rows = spanZ > 220 ? 3 : 2;
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const seed = index * 17 + c * 5 + r * 9;
        const bx = ((c + 0.5) / cols - 0.5) * spanX * 0.72;
        const bz = ((r + 0.5) / rows - 0.5) * spanZ * 0.72;
        const bw = (spanX / cols) * (0.48 + (seed % 3) * 0.08);
        const bd = (spanZ / rows) * (0.48 + ((seed + 1) % 3) * 0.08);
        const bh = 38 + (seed % 5) * 18;
        const wallMat = seed % 2 === 0 ? kit.towerMat : kit.paletteMats[seed % kit.paletteMats.length];
        addBox(bw, bh, bd, bx, bh * 0.5, bz, wallMat);
        addBox(bw * 0.82, 4.2, bd * 0.82, bx, bh + 2.1, bz, kit.roofMats[seed % kit.roofMats.length]);
      }
    }
    return g;
  }

  if (spec.dedupeKey === 'cpm_garage') {
    addBox(spanX * 0.94, 0.24, spanZ * 0.94, 0, 0.12, 0, kit.tarMat);
    addBox(spanX * 0.44, 13, spanZ * 0.34, 0, 6.5, 18, kit.paletteMats[1]);
    addBox(spanX * 0.46, 1.8, spanZ * 0.36, 0, 13.8, 18, kit.roofMats[0]);
    return g;
  }

  // Realistic stepped stucco/clay-roof commercial & residential silhouette (No cartoon cones!)
  const wallMat = kit.paletteMats[index % kit.paletteMats.length];
  const altWallMat = kit.paletteMats[(index + 2) % kit.paletteMats.length];
  const roofMat = kit.roofMats[index % kit.roofMats.length];
  const bw = spanX * 0.64;
  const bd = spanZ * 0.58;
  const bh = Math.min(28, Math.max(13, Math.min(spanX, spanZ) * 0.17));
  addBox(bw, bh, bd, -bw * 0.08, bh * 0.5, 0, wallMat);
  addBox(bw * 0.46, bh * 0.82, bd * 0.76, bw * 0.44, bh * 0.41, bd * 0.08, altWallMat);
  addBox(bw * 0.9, bh * 0.24, bd * 1.02, -bw * 0.08, bh * 0.62, 0, kit.glassMat);
  addBox(bw * 1.05, 1.4, bd * 1.05, -bw * 0.08, bh + 0.7, 0, roofMat);
  addBox(bw * 0.76, 1.6, bd * 0.76, -bw * 0.08, bh + 2.1, 0, roofMat);

  return g;
}

function createGarageDoorShowcaseController(
  sceneObj: THREE.Object3D,
  clips: THREE.AnimationClip[],
): {
  update: (dt: number) => void;
  setMiddleDoorClosed: (closed: boolean, immediate?: boolean) => void;
  isMiddleDoorClosed: () => boolean;
  isMiddleDoorOpen: () => boolean;
  dispose: () => void;
} | undefined {
  if (clips.length === 0) return undefined;
  const singleDoorClip = clips.find((c) => /^GarageDoor_Open$/i.test(c.name));
  const door1Open = clips.find((c) => /^Door1_Open$/i.test(c.name));
  const door2Open = clips.find((c) => /^Door2_Open$/i.test(c.name));
  const door3Open = clips.find((c) => /^Door3_Open$/i.test(c.name));
  const door2Close = clips.find((c) => /^Door2_Close$/i.test(c.name));
  const fallbackOpen =
    clips.find((c) => /AllDoors_Open/i.test(c.name)) ??
    clips.find((c) => /Open/i.test(c.name)) ??
    clips[0];

  const mixer = new THREE.AnimationMixer(sceneObj);

  // Single rolling door clip in city_online_garage.glb (GarageDoor_Open: 3.0s scale.y 1.0 -> 0.07)
  if (singleDoorClip) {
    const doorAction = mixer.clipAction(singleDoorClip);
    doorAction.setLoop(THREE.LoopOnce, 1);
    doorAction.clampWhenFinished = true;
    doorAction.reset().play();
    doorAction.paused = true;
    doorAction.time = 0;
    mixer.update(0);

    let closedTarget = true;
    let doorLocked = true;
    let doorOpen = false;
    let settled = true;

    return {
      update: (dt: number) => {
        if (dt <= 0 || settled) return;
        mixer.update(dt);
        if (closedTarget) {
          if (!doorAction.isRunning() || doorAction.time <= 0.02) {
            doorAction.time = 0;
            doorAction.paused = true;
            mixer.update(0);
            doorLocked = true;
            doorOpen = false;
            settled = true;
          }
        } else if (!doorAction.isRunning() || doorAction.time >= singleDoorClip.duration - 0.02) {
          doorAction.time = singleDoorClip.duration;
          doorAction.paused = true;
          mixer.update(0);
          doorLocked = false;
          doorOpen = true;
          settled = true;
        }
      },
      setMiddleDoorClosed: (closed: boolean, immediate = false) => {
        closedTarget = closed;
        if (closed) {
          doorOpen = false;
          if (immediate || doorAction.time <= 0.01) {
            doorAction.play();
            doorAction.paused = true;
            doorAction.time = 0;
            doorAction.timeScale = 1;
            mixer.update(0);
            doorLocked = true;
            settled = true;
          } else {
            doorAction.paused = false;
            doorAction.timeScale = -1.55;
            doorAction.play();
            doorLocked = false;
            settled = false;
          }
        } else {
          doorLocked = false;
          if (immediate || doorAction.time >= singleDoorClip.duration - 0.01) {
            doorAction.play();
            doorAction.paused = true;
            doorAction.time = singleDoorClip.duration;
            doorAction.timeScale = 1;
            mixer.update(0);
            doorOpen = true;
            settled = true;
          } else {
            doorAction.paused = false;
            doorAction.timeScale = 1.45;
            doorAction.play();
            doorOpen = false;
            settled = false;
          }
        }
      },
      isMiddleDoorClosed: () => doorLocked,
      isMiddleDoorOpen: () => doorOpen,
      dispose: () => {
        mixer.stopAllAction();
        mixer.uncacheRoot(sceneObj);
      },
    };
  }

  if (door1Open && door2Open && door3Open && door2Close) {
    const a1 = mixer.clipAction(door1Open);
    const a2Open = mixer.clipAction(door2Open);
    const a3 = mixer.clipAction(door3Open);
    const a2Close = mixer.clipAction(door2Close);

    for (const act of [a1, a2Open, a3, a2Close]) {
      act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = true;
    }

    a1.reset().play();
    a1.paused = true;
    a1.time = 0;
    a3.reset().play();
    a3.paused = true;
    a3.time = 0;
    a2Open.reset().play();
    a2Open.paused = true;
    a2Open.time = 0;
    mixer.update(0);

    let middleClosedTarget = true;
    let middleDoorLocked = true;
    let middleDoorOpen = false;
    let settled = true;

    return {
      update: (dt: number) => {
        if (dt <= 0) return;
        if (!settled) {
          mixer.update(dt);
          if (middleClosedTarget) {
            if (!a2Close.isRunning() || a2Close.time >= door2Close.duration - 0.02) {
              middleDoorLocked = true;
              middleDoorOpen = false;
              settled = true;
            }
          } else {
            if (!a2Open.isRunning() || a2Open.time >= door2Open.duration - 0.02) {
              middleDoorLocked = false;
              middleDoorOpen = true;
              settled = true;
            }
          }
        }
      },
      setMiddleDoorClosed: (closed: boolean, immediate = false) => {
        middleClosedTarget = closed;
        if (closed) {
          middleDoorOpen = false;
          a2Open.stop();
          a2Close.reset();
          a2Close.paused = false;
          a2Close.timeScale = 1.25;
          a2Close.play();
          if (immediate) {
            mixer.update(door2Close.duration + 0.1);
            middleDoorLocked = true;
            settled = true;
          } else {
            middleDoorLocked = false;
            settled = false;
          }
        } else {
          middleDoorLocked = false;
          a2Close.stop();
          a2Open.reset();
          a2Open.paused = false;
          a2Open.timeScale = 1.05;
          a2Open.play();
          if (immediate) {
            mixer.update(door2Open.duration + 0.1);
            middleDoorOpen = true;
            settled = true;
          } else {
            middleDoorOpen = false;
            settled = false;
          }
        }
      },
      isMiddleDoorClosed: () => middleDoorLocked,
      isMiddleDoorOpen: () => middleDoorOpen,
      dispose: () => {
        mixer.stopAllAction();
        mixer.uncacheRoot(sceneObj);
      },
    };
  }

  const openAction = mixer.clipAction(fallbackOpen);
  openAction.setLoop(THREE.LoopOnce, 1);
  openAction.clampWhenFinished = true;
  openAction.reset().play();
  mixer.update(Math.max(0, fallbackOpen.duration - 0.5));
  let settled = false;

  return {
    update: (dt: number) => {
      if (settled || dt <= 0) return;
      mixer.update(dt);
      if (!openAction.isRunning() || openAction.time >= fallbackOpen.duration - 0.01) {
        settled = true;
      }
    },
    setMiddleDoorClosed: () => {},
    isMiddleDoorClosed: () => true,
    isMiddleDoorOpen: () => true,
    dispose: () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(sceneObj);
    },
  };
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

  const localDisposables = new Set<{ dispose: () => void }>();
  let updateAnimation: ((dt: number) => void) | undefined;
  let setMiddleDoorClosed: ((closed: boolean, immediate?: boolean) => void) | undefined;
  let isMiddleDoorClosed: (() => boolean) | undefined;
  let isMiddleDoorOpen: (() => boolean) | undefined;

  if (template.animatedScene) {
    const clonedScene = template.animatedScene.clone(true);
    group.add(clonedScene);
    if (template.animations && template.animations.length > 0) {
      const controller = createGarageDoorShowcaseController(clonedScene, template.animations);
      if (controller) {
        updateAnimation = controller.update;
        setMiddleDoorClosed = controller.setMiddleDoorClosed;
        isMiddleDoorClosed = controller.isMiddleDoorClosed;
        isMiddleDoorOpen = controller.isMiddleDoorOpen;
        localDisposables.add({ dispose: controller.dispose });
      }
    }
  } else {
    const cosY = Math.cos(spec.rotY);
    const sinY = Math.sin(spec.rotY);
    for (let i = 0; i < template.parts.length; i++) {
      const part = template.parts[i];
      const mesh = new THREE.Mesh(part.geometry, part.material);
      mesh.castShadow = part.castShadow;
      mesh.receiveShadow = part.receiveShadow;
      if (typeof part.chunkCenterX === 'number' && typeof part.chunkCenterZ === 'number') {
        const lx = part.chunkCenterX * spec.scale;
        const lz = part.chunkCenterZ * spec.scale;
        mesh.userData.__chunkWorldX = spec.centerX + (lx * cosY + lz * sinY);
        mesh.userData.__chunkWorldZ = spec.centerZ + (-lx * sinY + lz * cosY);
        mesh.userData.__chunkHalfSpan = (part.chunkHalfSpan ?? 220) * spec.scale;
        mesh.userData.__isGroundChunk = Boolean(part.isGroundOrRoad);
      }
      group.add(mesh);
    }
  }

  addLocalEdgeCompletionProps(group, spec.dedupeKey, localDisposables);
  return {
    spec,
    group,
    surfaceSampler: template.surfaceSampler,
    wallSampler: template.wallSampler,
    localDisposables,
    updateAnimation,
    setMiddleDoorClosed,
    isMiddleDoorClosed,
    isMiddleDoorOpen,
  };
}

export function streamCustomDistricts(
  options: StreamCustomDistrictsOptions,
): CustomDistrictsHandle {
  const {
    initialFocusX,
    initialFocusZ,
    maxAnisotropy,
    isSoftwareGl,
    textures,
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

  const manager = new THREE.LoadingManager();
  manager.setURLModifier((u) => (/\.exr(?:$|\?)/i.test(u) ? NEUTRAL_1PX_PNG : u));

  const draco = new DRACOLoader();
  draco.setDecoderPath('/draco/');
  draco.preload();
  const loader = new GLTFLoader(manager);
  loader.setDRACOLoader(draco);
  loader.setCrossOrigin('anonymous');

  // CPM-style 2-Tier On-Demand Streaming: lightweight silhouettes far away, full detailed models fetched & mounted only when near
  const isTvLowMemDistrict = isUltraLowMemoryTvMode();
  const MOUNT_RADIUS = isTvLowMemDistrict ? 380 : isIOS ? 620 : isMobile || isSoftwareGl ? 760 : 1150;
  const UNLOAD_RADIUS = isTvLowMemDistrict ? 520 : isIOS ? 820 : isMobile || isSoftwareGl ? 1020 : 1480;
  const MAX_ACTIVE_DISTRICTS = isTvLowMemDistrict ? 1 : isIOS ? 2 : isMobile || isSoftwareGl ? 2 : 3;

  const skylineKit = createSkylineLodKit(textures);
  const lodGroups = new Map<WorldZoneId, THREE.Group>();
  for (let i = 0; i < CUSTOM_DISTRICTS.length; i++) {
    const spec = CUSTOM_DISTRICTS[i];
    const lod = createSkylineLodGroup(spec, i, skylineKit);
    lod.userData.hiddenByFullGlb = false;
    lodGroups.set(spec.id, lod);
    root.add(lod);
  }

  const specsByKey = new Map<string, CustomDistrictSpec[]>();
  const bootLoadedBytesByKey = new Map<string, number>();
  const bootTotalBytesByKey = new Map<string, number>();
  const pausedKeys = new Set<string>();
  const countedKeys = new Set<string>();
  const failedUrls = new Map<string, number>();
  const activeInstances = new Map<WorldZoneId, ActiveDistrictInstance>();
  const activeTemplates = new Map<string, PreparedDistrictTemplate>();
  const mountingPromises = new Map<string, Promise<PreparedDistrictTemplate | null>>();
  const disallowedZones = new Set<WorldZoneId>();
  let latestFocusX = initialFocusX;
  let latestFocusZ = initialFocusZ;
  let prioritizedZoneId: WorldZoneId | null = null;
  let cameraMoving = false;
  let backgroundPaused = false;
  let initialReadyDone = false;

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

  const setLodHidden = (id: WorldZoneId, hidden: boolean) => {
    const lod = lodGroups.get(id);
    if (lod) {
      lod.userData.hiddenByFullGlb = hidden;
      lod.visible = !hidden;
    }
  };

  const disposeInstance = (id: WorldZoneId) => {
    const inst = activeInstances.get(id);
    if (!inst) return;
    root.remove(inst.group);
    inst.localDisposables.forEach((d) => d.dispose());
    activeInstances.delete(id);
    setLodHidden(id, false);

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
    const scored = CUSTOM_DISTRICTS.filter((spec) => !disallowedZones.has(spec.id))
      .map((spec) => ({
        spec,
        dist: spec.id === prioritizedZoneId ? -1 : distToSpecBounds(spec, fx, fz),
        keepLoaded:
          activeInstances.has(spec.id) &&
          distToSpecBounds(spec, fx, fz) <= UNLOAD_RADIUS,
      }))
      .sort((a, b) => a.dist - b.dist);

    const desired = new Set<WorldZoneId>();
    for (let i = 0; i < scored.length; i++) {
      const { spec, dist, keepLoaded } = scored[i];
      if (desired.size >= MAX_ACTIVE_DISTRICTS) break;
      if (dist <= MOUNT_RADIUS || keepLoaded) {
        desired.add(spec.id);
      }
    }
    return desired;
  };

  const waitWhileMoving = async (urgent: boolean) => {
    if (urgent || !cameraMoving) return;
    const deadline = performance.now() + 900;
    while (!disposed && cameraMoving && performance.now() < deadline) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 120));
    }
  };

  let parseChain: Promise<void> = Promise.resolve();
  const enqueueParse = <T>(urgent: boolean, task: () => Promise<T>): Promise<T> => {
    const runTask = async () => {
      await waitWhileMoving(urgent);
      const result = await task();
      await new Promise<void>((resolve) => window.setTimeout(resolve, 6));
      return result;
    };
    const next = parseChain.then(runTask, runTask);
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
    if (disposed || disallowedZones.has(spec.id) || activeInstances.has(spec.id)) return;
    const dist = distToSpecBounds(spec, latestFocusX, latestFocusZ);
    if (spec.id !== prioritizedZoneId && dist > MOUNT_RADIUS) return;
    const key = spec.dedupeKey;
    const isUrgent = dist < 550 || spec.id === prioritizedZoneId;

    let tpl: PreparedDistrictTemplate | null | undefined = activeTemplates.get(key);
    if (!tpl) {
      let inFlight = mountingPromises.get(key);
      if (!inFlight) {
        const retryAt = failedUrls.get(spec.url) ?? 0;
        if (!preloadedBuffer && retryAt > performance.now()) return;
        inFlight = (async (): Promise<PreparedDistrictTemplate | null> => {
          try {
            const expected = EXPECTED_BYTES[key] ?? 1_200_000;
            const fetched = preloadedBuffer
              ? { buf: preloadedBuffer, usedUrl: spec.url }
              : await fetchDistrictGlbWithFallback(spec, expected, abortController.signal);
            const bufferHolder: { buf: ArrayBuffer | null; url?: string } = {
              buf: fetched.buf,
              url: fetched.usedUrl,
            };
            if (!bufferHolder.buf || disposed) {
              if (!disposed) {
                const backoffMs = spec.dedupeKey === 'cpm_garage' ? 2_500 : 18_000;
                failedUrls.set(spec.url, performance.now() + backoffMs);
              }
              return null;
            }
            failedUrls.delete(spec.url);
            const prepared = await enqueueParse(isUrgent, () =>
              parseAndBakeTemplate(
                spec,
                bufferHolder,
                loader,
                maxAnisotropy,
                isSoftwareGl,
                isMobile,
                isIOS,
              ),
            );
            bufferHolder.buf = null;
            if (disposed) {
              prepared.disposables.forEach((d) => d.dispose());
              return null;
            }
            activeTemplates.set(key, prepared);
            markKeyCountedOnce(specsByKey.get(key) ?? [spec]);
            return prepared;
          } catch (err) {
            if (!disposed) {
              failedUrls.set(spec.url, performance.now() + 12_000);
              const error =
                err instanceof Error ? err : new Error(`On-demand load failed for ${spec.label}`);
              onDistrictError?.(spec.id, error);
            }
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

    const postDist = distToSpecBounds(spec, latestFocusX, latestFocusZ);
    if (
      disposed ||
      activeInstances.has(spec.id) ||
      (spec.id !== prioritizedZoneId && postDist > UNLOAD_RADIUS)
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
    setLodHidden(spec.id, true);
    onDistrictReady(spec.id, inst.group);
  };

  let mountPumpRunning = false;
  const syncOnDemandDistricts = async () => {
    if (mountPumpRunning || disposed) return;
    mountPumpRunning = true;
    try {
      while (!disposed) {
        const desired = wantMountedSet(latestFocusX, latestFocusZ);
        // Unload disallowed or distant instances beyond UNLOAD_RADIUS or exceeding MAX_ACTIVE_DISTRICTS
        const toUnload: Array<{ id: WorldZoneId; dist: number }> = [];
        activeInstances.forEach((inst, id) => {
          const d = distToSpecBounds(inst.spec, latestFocusX, latestFocusZ);
          if (disallowedZones.has(id)) {
            toUnload.push({ id, dist: d + 1e6 });
          } else if (id === 'cpm_garage') {
            // Never evict the hero garage while allowed in Garage mode
            return;
          } else if (id !== prioritizedZoneId && d > UNLOAD_RADIUS) {
            toUnload.push({ id, dist: d });
          } else if (!desired.has(id) && activeInstances.size > MAX_ACTIVE_DISTRICTS) {
            toUnload.push({ id, dist: d });
          }
        });
        toUnload.sort((a, b) => b.dist - a.dist);
        for (let i = 0; i < toUnload.length; i++) {
          disposeInstance(toUnload[i].id);
        }

        const now = performance.now();
        const pending = CUSTOM_DISTRICTS.filter(
          (spec) =>
            desired.has(spec.id) &&
            !activeInstances.has(spec.id) &&
            (!backgroundPaused || spec.id === prioritizedZoneId) &&
            (failedUrls.get(spec.url) ?? 0) <= now,
        ).sort((a, b) => {
          if (a.id === prioritizedZoneId) return -1;
          if (b.id === prioritizedZoneId) return 1;
          return (
            distToSpecBounds(a, latestFocusX, latestFocusZ) -
            distToSpecBounds(b, latestFocusX, latestFocusZ)
          );
        });
        if (pending.length === 0) break;
        await ensureMountedFromCache(pending[0]);
      }
    } finally {
      mountPumpRunning = false;
    }
  };

  const updateStreaming = (focusX: number, focusZ: number) => {
    latestFocusX = focusX;
    latestFocusZ = focusZ;
    if (disposed || !initialReadyDone || backgroundPaused) return;
    void syncOnDemandDistricts();
  };

  const setBackgroundPaused = (paused: boolean) => {
    backgroundPaused = paused;
    if (!paused && !disposed && initialReadyDone) {
      void syncOnDemandDistricts();
    }
  };

  const setCameraMoving = (moving: boolean) => {
    cameraMoving = moving;
  };

  const initialDesired = wantMountedSet(initialFocusX, initialFocusZ);
  const allGroups = Array.from(specsByKey.values());
  const bootGroups = allGroups
    .filter((g) => BOOT_DEDUPE_KEYS.has(g[0].dedupeKey))
    .sort((a, b) => {
      const dA = Math.min(...a.map((s) => distToSpecBounds(s, initialFocusX, initialFocusZ)));
      const dB = Math.min(...b.map((s) => distToSpecBounds(s, initialFocusX, initialFocusZ)));
      return dA - dB;
    });
  const nonBootGroups = allGroups.filter((g) => !BOOT_DEDUPE_KEYS.has(g[0].dedupeKey));

  let completedCount = 0;
  const totalCount = CUSTOM_DISTRICTS.length;
  let bootCursor = 0;
  const BOOT_WORKER_COUNT = isIOS ? 2 : isMobile ? 2 : 4;

  const markKeyCountedOnce = (groupSpecs: CustomDistrictSpec[]) => {
    if (groupSpecs.length === 0) return;
    const key = groupSpecs[0].dedupeKey;
    if (countedKeys.has(key)) return;
    countedKeys.add(key);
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
      const expected = bootTotalBytesByKey.get(key) ?? 650_000;

      try {
        const fetched = await fetchDistrictGlbWithFallback(
          primarySpec,
          expected,
          abortController.signal,
          (loaded, total) => {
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
        );
        const bufferHolder: { buf: ArrayBuffer | null; url?: string } = {
          buf: fetched.buf,
          url: fetched.usedUrl,
        };
        if (disposed) return;

        pausedKeys.delete(key);
        emitPaused();

        if (!bufferHolder.buf) {
          bootLoadedBytesByKey.set(key, bootTotalBytesByKey.get(key) ?? expected);
          emitBootBytes();
          continue;
        }

        const tpl = await enqueueParse(true, () =>
          parseAndBakeTemplate(
            primarySpec,
            bufferHolder,
            loader,
            maxAnisotropy,
            isSoftwareGl,
            isMobile,
            isIOS,
          ),
        );
        bufferHolder.buf = null;
        if (disposed) {
          tpl.disposables.forEach((d) => d.dispose());
          return;
        }
        activeTemplates.set(key, tpl);

        for (let i = 0; i < groupSpecs.length; i++) {
          const spec = groupSpecs[i];
          const mustMountGarage =
            spec.dedupeKey === 'cpm_garage' && !disallowedZones.has(spec.id);
          if ((mustMountGarage || initialDesired.has(spec.id)) && !activeInstances.has(spec.id)) {
            const inst = instantiateDistrictGroup(spec, tpl);
            root.add(inst.group);
            activeInstances.set(spec.id, inst);
            setLodHidden(spec.id, true);
            onDistrictReady(spec.id, inst.group);
          }
        }

        bootLoadedBytesByKey.set(key, bootTotalBytesByKey.get(key) ?? expected);
        emitBootBytes();
        markKeyCountedOnce(groupSpecs);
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
        markKeyCountedOnce(groupSpecs);
      }
    }
  };

  // Pre-register already-cached districts with a zero-RAM IndexedDB key check
  const hydratePreCachedKeys = Promise.all(
    nonBootGroups.map(async (groupSpecs) => {
      const cached = await hasCachedGlb(groupSpecs[0].url);
      if (cached && !disposed) {
        markKeyCountedOnce(groupSpecs);
      }
    }),
  );

  const prioritizeZone = (id: WorldZoneId) => {
    const targetSpec = CUSTOM_DISTRICTS.find((d) => d.id === id);
    if (!targetSpec) return;
    prioritizedZoneId = id;
    failedUrls.delete(targetSpec.url);
    latestFocusX = targetSpec.centerX;
    latestFocusZ = targetSpec.centerZ;
    updateStreaming(targetSpec.centerX, targetSpec.centerZ);
  };

  const ensureZoneMounted = async (id: WorldZoneId, timeoutMs = 30_000): Promise<boolean> => {
    if (disposed) return false;
    if (activeInstances.has(id)) return true;
    const targetSpec = CUSTOM_DISTRICTS.find((d) => d.id === id);
    if (!targetSpec) return false;
    prioritizedZoneId = id;
    failedUrls.delete(targetSpec.url);
    latestFocusX = targetSpec.centerX;
    latestFocusZ = targetSpec.centerZ;
    await Promise.race([
      ensureMountedFromCache(targetSpec),
      new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
    ]);
    return activeInstances.has(id);
  };

  const bootWorkerPromises = Array.from({ length: BOOT_WORKER_COUNT }, () => runBootWorker());
  const waitUntilReady = Promise.all([
    Promise.allSettled(bootWorkerPromises),
    hydratePreCachedKeys,
  ]).then(async () => {
    if (disposed) return;
    initialReadyDone = true;
    pausedKeys.clear();
    emitPaused();

    // Pure on-demand streaming: mount only the nearest initial districts without bulk background downloads
    await syncOnDemandDistricts();
  });

  const updateAnimations = (dt: number) => {
    if (disposed || dt <= 0) return;
    activeInstances.forEach((inst) => {
      inst.updateAnimation?.(dt);
    });
  };

  const withZoneMountedForSnapshot = (id: WorldZoneId, fn: () => void): boolean => {
    if (disposed) return false;
    if (activeInstances.has(id)) {
      fn();
      return true;
    }
    const spec = CUSTOM_DISTRICTS.find((d) => d.id === id);
    if (!spec) return false;
    const tpl = activeTemplates.get(spec.dedupeKey);
    if (!tpl) return false;

    const inst = instantiateDistrictGroup(spec, tpl);
    root.add(inst.group);
    setLodHidden(id, true);
    try {
      fn();
    } finally {
      root.remove(inst.group);
      inst.localDisposables.forEach((d) => d.dispose());
      setLodHidden(id, false);
    }
    return true;
  };

  const setMiddleGarageDoorClosed = (closed: boolean, immediate = false) => {
    const inst = activeInstances.get('cpm_garage');
    inst?.setMiddleDoorClosed?.(closed, immediate);
  };

  const isMiddleGarageDoorClosed = (): boolean => {
    const inst = activeInstances.get('cpm_garage');
    return inst?.isMiddleDoorClosed?.() ?? false;
  };

  const isMiddleGarageDoorOpen = (): boolean => {
    const inst = activeInstances.get('cpm_garage');
    return inst?.isMiddleDoorOpen?.() ?? false;
  };

  const setZoneVisible = (id: WorldZoneId, visible: boolean) => {
    const allowed = !disallowedZones.has(id);
    const effective = visible && allowed;
    const inst = activeInstances.get(id);
    if (inst) {
      inst.group.visible = effective;
    }
    const lod = lodGroups.get(id);
    if (lod) {
      lod.visible = effective && !lod.userData.hiddenByFullGlb;
    }
  };

  const setZoneAllowed = (id: WorldZoneId, allowed: boolean) => {
    if (!allowed) {
      disallowedZones.add(id);
      if (prioritizedZoneId === id) {
        prioritizedZoneId = null;
      }
      disposeInstance(id);
      const lod = lodGroups.get(id);
      if (lod) {
        lod.visible = false;
      }
    } else if (disallowedZones.delete(id)) {
      const lod = lodGroups.get(id);
      if (lod) {
        lod.visible = !lod.userData.hiddenByFullGlb;
      }
    }
  };

  const groundAt = (x: number, z: number, hintY?: number): number | null => {
    if (disposed) return null;
    for (const inst of activeInstances.values()) {
      const s = inst.spec;
      if (s.dedupeKey === 'cpm_garage' || !inst.surfaceSampler) continue;
      if (
        x < s.clearMinX - 8 ||
        x > s.clearMaxX + 8 ||
        z < s.clearMinZ - 8 ||
        z > s.clearMaxZ + 8
      ) {
        continue;
      }
      const scale = Math.max(s.scale, 0.05);
      const cos = Math.cos(s.rotY);
      const sin = Math.sin(s.rotY);
      const dx = x - s.centerX;
      const dz = z - s.centerZ;
      const lx = (dx * cos - dz * sin) / scale;
      const lz = (dx * sin + dz * cos) / scale;
      const lHintY =
        typeof hintY === 'number' && Number.isFinite(hintY)
          ? (hintY - s.centerY) / scale
          : undefined;
      const hit = inst.surfaceSampler.sampleAt(
        lx,
        lz,
        lHintY,
        1.85 / scale,
        3.5 / scale,
      );
      if (hit) {
        return s.centerY + hit.y * scale;
      }
    }
    return null;
  };

  const surfaceAt = (x: number, z: number, hintY?: number): DistrictSurfaceTag | null => {
    if (disposed) return null;
    for (const inst of activeInstances.values()) {
      const s = inst.spec;
      if (s.dedupeKey === 'cpm_garage' || !inst.surfaceSampler) continue;
      if (
        x < s.clearMinX - 8 ||
        x > s.clearMaxX + 8 ||
        z < s.clearMinZ - 8 ||
        z > s.clearMaxZ + 8
      ) {
        continue;
      }
      const scale = Math.max(s.scale, 0.05);
      const cos = Math.cos(s.rotY);
      const sin = Math.sin(s.rotY);
      const dx = x - s.centerX;
      const dz = z - s.centerZ;
      const lx = (dx * cos - dz * sin) / scale;
      const lz = (dx * sin + dz * cos) / scale;
      const lHintY =
        typeof hintY === 'number' && Number.isFinite(hintY)
          ? (hintY - s.centerY) / scale
          : undefined;
      const hit = inst.surfaceSampler.sampleAt(
        lx,
        lz,
        lHintY,
        1.85 / scale,
        3.5 / scale,
      );
      if (hit) {
        return hit.isRoad ? 'road' : 'sidewalk';
      }
    }
    return null;
  };

  const resolveCircle = (
    x: number,
    z: number,
    r: number,
    carY?: number,
  ): [number, number] => {
    if (disposed) return [x, z];
    let wx = x;
    let wz = z;
    for (const inst of activeInstances.values()) {
      const s = inst.spec;
      if (s.skipAutoWallColliders || !inst.wallSampler) continue;
      if (
        wx + r < s.clearMinX - 4 ||
        wx - r > s.clearMaxX + 4 ||
        wz + r < s.clearMinZ - 4 ||
        wz - r > s.clearMaxZ + 4
      ) {
        continue;
      }
      const scale = Math.max(s.scale, 0.05);
      const cos = Math.cos(s.rotY);
      const sin = Math.sin(s.rotY);
      const dx = wx - s.centerX;
      const dz = wz - s.centerZ;
      const lx = (dx * cos - dz * sin) / scale;
      const lz = (dx * sin + dz * cos) / scale;
      const lCarY =
        typeof carY === 'number' && Number.isFinite(carY)
          ? (carY - s.centerY) / scale
          : undefined;
      const [rx, rz] = inst.wallSampler.resolveCircle(
        lx,
        lz,
        r / scale,
        lCarY,
        1.55 / scale,
        0.35 / scale,
      );
      if (rx !== lx || rz !== lz) {
        wx = s.centerX + scale * (rx * cos + rz * sin);
        wz = s.centerZ + scale * (-rx * sin + rz * cos);
      }
    }
    return [wx, wz];
  };

  return {
    root,
    waitUntilReady,
    updateStreaming,
    updateAnimations,
    prioritizeZone,
    ensureZoneMounted,
    setBackgroundPaused,
    setCameraMoving,
    setMiddleGarageDoorClosed,
    isMiddleGarageDoorClosed,
    isMiddleGarageDoorOpen,
    setZoneVisible,
    setZoneAllowed,
    withZoneMountedForSnapshot,
    groundAt,
    surfaceAt,
    resolveCircle,
    dispose: () => {
      disposed = true;
      abortController.abort();
      draco.dispose();
      Array.from(activeInstances.keys()).forEach(disposeInstance);
      activeTemplates.forEach((tpl) => {
        tpl.disposables.forEach((d) => d.dispose());
      });
      activeTemplates.clear();
      lodGroups.forEach((lod) => root.remove(lod));
      lodGroups.clear();
      skylineKit.dispose();
    },
  };
}
