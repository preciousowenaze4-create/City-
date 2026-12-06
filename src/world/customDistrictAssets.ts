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
  dispose: () => void;
}

export interface StreamCustomDistrictsOptions {
  maxAnisotropy: number;
  isSoftwareGl: boolean;
  onDistrictReady: (id: WorldZoneId, group: THREE.Group) => void;
  onProgress?: (loadedCount: number, totalCount: number) => void;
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
    // Strip any far-off terrain spikes/cables extending beyond the park core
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

  // Convert expensive KHR_materials_transmission glass into zero-lag reflective alpha glass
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

function prepareBakedGeometry(
  sourceGeo: THREE.BufferGeometry,
  worldMatrix: THREE.Matrix4,
  keepUv: boolean,
  keepColor: boolean,
): THREE.BufferGeometry | null {
  if (!sourceGeo.attributes.position || sourceGeo.attributes.position.count === 0) {
    return null;
  }

  const nonIdx = sourceGeo.index ? sourceGeo.toNonIndexed() : sourceGeo.clone();
  // Strip any incompatible optional attributes before merging
  const attrNames = Object.keys(nonIdx.attributes);
  for (let i = 0; i < attrNames.length; i++) {
    const key = attrNames[i];
    if (key === 'position' || key === 'normal') continue;
    if (key === 'uv' && keepUv) continue;
    if (key === 'color' && keepColor) continue;
    nonIdx.deleteAttribute(key);
  }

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
): Promise<PreparedDistrictTemplate> {
  const gltf = await loader.loadAsync(spec.url);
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
    if (i > 0 && i % 120 === 0) {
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

    // Handle multi-material sub-meshes via groups if present, otherwise fast whole-mesh path
    const geo = mesh.geometry;
    const hasUv = Boolean(geo.attributes.uv);
    const hasColor = Boolean(geo.attributes.color);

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
        const posArr = (nonIdxFull.attributes.position.array as Float32Array).slice(
          start * 3,
          end * 3,
        );
        subGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
        if (nonIdxFull.attributes.normal) {
          const normArr = (nonIdxFull.attributes.normal.array as Float32Array).slice(
            start * 3,
            end * 3,
          );
          subGeo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
        }
        if (hasUv && nonIdxFull.attributes.uv) {
          const uvArr = (nonIdxFull.attributes.uv.array as Float32Array).slice(
            start * 2,
            end * 2,
          );
          subGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
        }
        if (hasColor && nonIdxFull.attributes.color) {
          const stride = nonIdxFull.attributes.color.itemSize;
          const colArr = (nonIdxFull.attributes.color.array as Float32Array).slice(
            start * stride,
            end * stride,
          );
          subGeo.setAttribute('color', new THREE.BufferAttribute(colArr, stride));
        }
        const baked = prepareBakedGeometry(subGeo, mesh.matrixWorld, hasUv, hasColor);
        subGeo.dispose();
        if (!baked) continue;

        const key = `${mat.uuid}|${hasUv ? 1 : 0}|${hasColor ? 1 : 0}|${isGroundOrRoad ? 1 : 0}`;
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
      const baked = prepareBakedGeometry(geo, mesh.matrixWorld, hasUv, hasColor);
      if (!baked) continue;
      const key = `${primaryMat.uuid}|${hasUv ? 1 : 0}|${hasColor ? 1 : 0}|${isGroundOrRoad ? 1 : 0}`;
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
    const merged =
      bucket.geos.length === 1
        ? bucket.geos[0]
        : mergeGeometries(bucket.geos, false);

    if (bucket.geos.length > 1) {
      bucket.geos.forEach((g) => g.dispose());
    }
    if (!merged) continue;

    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    if (merged.boundingBox) {
      box.copy(merged.boundingBox);
      box.getSize(size);
    } else {
      size.set(0, 0, 0);
    }

    disposables.add(merged);

    const height = size.y;
    const maxHoriz = Math.max(size.x, size.z);
    const castShadow =
      !isSoftwareGl &&
      !bucket.isGroundOrRoad &&
      height >= 1.8 &&
      maxHoriz < 140;

    parts.push({
      geometry: merged,
      material: bucket.material,
      castShadow,
      receiveShadow: true,
    });
  }

  return { spec, parts };
}

function addLocalEdgeCompletionProps(
  group: THREE.Group,
  dedupeKey: string,
  disposables: Set<{ dispose: () => void }>,
): void {
  if (dedupeKey === 'laundry_main') {
    // Bridge the 14m road gap between Terrain_Road_0 (x=119.5) and Terrain.001_Road_0 (x=133.7)
    // and widen Terrain.001_Road_0 from 7.9m to 14.8m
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
    // Extend Diner's front Asphalt_02 apron laterally so it meets the full city block cleanly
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
    // Mature grass border pad under outer apron where flat Background cards were removed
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
  const { maxAnisotropy, isSoftwareGl, onDistrictReady, onProgress, onDistrictError } =
    options;
  const root = new THREE.Group();
  root.name = 'custom_supabase_districts';
  const disposables = new Set<{ dispose: () => void }>();
  let disposed = false;

  const draco = new DRACOLoader();
  draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  loader.setCrossOrigin('anonymous');

  // Group districts by dedupeKey so identical GLBs (laundry.glb & laundry (1).glb) download once
  const specsByKey = new Map<string, CustomDistrictSpec[]>();
  for (let i = 0; i < CUSTOM_DISTRICTS.length; i++) {
    const spec = CUSTOM_DISTRICTS[i];
    let list = specsByKey.get(spec.dedupeKey);
    if (!list) {
      list = [];
      specsByKey.set(spec.dedupeKey, list);
    }
    list.push(spec);
  }

  let completedCount = 0;
  const totalCount = CUSTOM_DISTRICTS.length;

  const loadPromises = Array.from(specsByKey.values()).map(async (groupSpecs) => {
    const primarySpec = groupSpecs[0];
    try {
      const template = await loadAndMergeTemplate(
        primarySpec,
        loader,
        maxAnisotropy,
        isSoftwareGl,
        disposables,
      );
      if (disposed) return;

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
      const error =
        err instanceof Error ? err : new Error(`Failed loading ${primarySpec.label}`);
      for (let i = 0; i < groupSpecs.length; i++) {
        onDistrictError?.(groupSpecs[i].id, error);
      }
    }
  });

  Promise.allSettled(loadPromises).finally(() => {
    draco.dispose();
  });

  return {
    root,
    dispose: () => {
      disposed = true;
      disposables.forEach((d) => d.dispose());
    },
  };
}
