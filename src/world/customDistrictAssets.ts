import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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

// Known exact byte sizes for the 6 unique Supabase district GLBs so 1..100 progress is smooth even if lengthComputable is false
const EXPECTED_BYTES: Record<string, number> = {
  burgerpiz: 11_956_532,
  diner: 9_355_968,
  laundry_main: 7_861_200,
  laundry_props: 6_311_948,
  tacos: 12_084_892,
  trailer_park: 19_554_384,
};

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

  const textures = [
    std.map,
    std.normalMap,
    std.roughnessMap,
    std.metalnessMap,
    std.aoMap,
    std.emissiveMap,
    std.bumpMap,
    std.alphaMap,
    std.clearcoatMap,
    std.clearcoatRoughnessMap,
    std.clearcoatNormalMap,
    std.specularColorMap,
    std.transmissionMap,
  ];
  for (let i = 0; i < textures.length; i++) {
    const tex = textures[i];
    if (tex) {
      tex.anisotropy = Math.min(maxAnisotropy, 4);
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

async function loadAndMergeTemplate(
  spec: CustomDistrictSpec,
  loader: GLTFLoader,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  disposables: Set<{ dispose: () => void }>,
  onDownloadProgress?: (evt: ProgressEvent<EventTarget>) => void,
): Promise<PreparedDistrictTemplate> {
  const gltf = await loader.loadAsync(spec.url, onDownloadProgress);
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
  const meshes: THREE.Mesh[] = [];
  const sourceGeos = new Set<THREE.BufferGeometry>();

  rawScene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      meshes.push(obj as THREE.Mesh);
    }
  });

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
    const isGroundOrRoad = /road|asphalt|terrain|grass|soil|sidewalk|ground|floor/i.test(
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
        sanitizeAndCollectMaterial(mat, maxAnisotropy, disposables);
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
      sanitizeAndCollectMaterial(primaryMat, maxAnisotropy, disposables);
      const baked = prepareBakedGeometry(geo, mesh.matrixWorld, uvSize, colorSize);
      if (!baked) continue;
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
    const apronMat = new THREE.MeshStandardMaterial({
      color: 0x3f434a,
      roughness: 0.84,
      metalness: 0.04,
      envMapIntensity: 0.2,
    });
    const apronGeo = new THREE.PlaneGeometry(98, 12.0);
    apronGeo.rotateX(-Math.PI / 2);
    const apron = new THREE.Mesh(apronGeo, apronMat);
    apron.position.set(0, -0.095, 17.5);
    apron.receiveShadow = true;
    group.add(apron);
    disposables.add(apronMat);
    disposables.add(apronGeo);
  } else if (dedupeKey === 'laundry_props') {
    const grassMat = new THREE.MeshStandardMaterial({
      color: 0x627747,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.14,
    });
    const grassGeo = new THREE.PlaneGeometry(96, 98);
    grassGeo.rotateX(-Math.PI / 2);
    const grass = new THREE.Mesh(grassGeo, grassMat);
    grass.position.set(-16, -0.155, -8);
    grass.receiveShadow = true;
    group.add(grass);
    disposables.add(grassMat);
    disposables.add(grassGeo);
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
    const handleProgress = (evt: ProgressEvent<EventTarget>) => {
      if (disposed) return;
      const expected = totalBytesByKey.get(key) ?? 10_000_000;
      const totalForKey = evt.lengthComputable && evt.total > 0 ? evt.total : expected;
      totalBytesByKey.set(key, totalForKey);
      // Reserve 8% of each asset's byte budget for DRACO decode + geometry baking
      const clampedLoaded = Math.min(totalForKey * 0.92, evt.loaded * 0.92);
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
        maxAnisotropy,
        isSoftwareGl,
        disposables,
        handleProgress,
      );
    } catch {
      if (disposed) throw new Error('Disposed');
      await new Promise<void>((r) => window.setTimeout(r, 350));
      return loadAndMergeTemplate(
        primarySpec,
        loader,
        maxAnisotropy,
        isSoftwareGl,
        disposables,
        handleProgress,
      );
    }
  };

  const loadPromises = Array.from(specsByKey.values()).map(async (groupSpecs) => {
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
      // Never block world entry if a single remote asset fails after retry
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
  });

  const waitUntilReady = Promise.allSettled(loadPromises).then(() => {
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
