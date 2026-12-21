import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { getCachedGlb, fetchGlbWithProgress } from './glbCache';

const WEARABLE_CACHE_NAME = 'cpm-wearables-cache-v1';
const gltfPromiseCache = new Map<string, Promise<GLTF>>();
const sharedLoader = new GLTFLoader();

export interface WearableModelSpec {
  url: string;
  /** Y rotation in degrees so front (lenses / visor / toe / straps) faces -Z */
  rotYDeg: number;
  rotXDeg?: number;
  rotZDeg?: number;
  /** Optional regex to isolate one shoe/part from a multi-item GLB */
  meshIncludePattern?: string;
  /** Optional regex to skip unwanted display stands / hoses inside a GLB */
  meshExcludePattern?: string;
  /** Target real-world sizing hint multiplier (1.0 = exact anatomical match) */
  fitScale?: number;
  /** Vertical seating fraction override (category-specific) */
  seatBiasY?: number;
  /** Forward/back Z seating offset in meters */
  seatBiasZ?: number;
  /** Optional material colorway overrides (preserves PBR roughness/metalness/maps) */
  tintPrimary?: string;
  tintSecondary?: string;
  tintLens?: string;
  /** Optional KHR_materials_variants variant name */
  khrVariant?: string;
}

async function fetchTextOrArrayBufferWithCache(url: string): Promise<Response> {
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(WEARABLE_CACHE_NAME);
      const hit = await cache.match(url);
      if (hit && hit.ok) return hit;
      const net = await fetch(url, { mode: 'cors' });
      if (net.ok) {
        void cache.put(url, net.clone()).catch(() => {});
        return net;
      }
      return net;
    } catch {
      // Fallback below
    }
  }
  return fetch(url, { mode: 'cors' });
}

/**
 * Loads a real .glb or .gltf asset once and caches both network bytes (Cache API / IDB)
 * and the parsed Three.js GLTF scene graph in memory.
 */
export function loadWearableGltfCached(url: string): Promise<GLTF> {
  const existing = gltfPromiseCache.get(url);
  if (existing) return existing;

  const promise = (async (): Promise<GLTF> => {
    const isGlb = /\.glb(\?|$)/i.test(url);
    if (isGlb) {
      let buf = await getCachedGlb(url);
      if (!buf) {
        buf = await fetchGlbWithProgress(url, { expectedBytes: 512_000 });
      }
      return sharedLoader.parseAsync(buf, '');
    }

    // Multi-file .gltf (e.g. scene.gltf + scene.bin + textures/): cache root JSON & let Three.js load basePath
    const res = await fetchTextOrArrayBufferWithCache(url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} loading ${url}`);
    }
    const text = await res.text();
    const basePath = url.slice(0, url.lastIndexOf('/') + 1);
    return sharedLoader.parseAsync(text, basePath);
  })();

  gltfPromiseCache.set(url, promise);
  promise.catch(() => {
    if (gltfPromiseCache.get(url) === promise) {
      gltfPromiseCache.delete(url);
    }
  });
  return promise;
}

const _vTmp = new THREE.Vector3();

export function computeExactWorldVertexBounds(root: THREE.Object3D): THREE.Box3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    const geom = mesh.geometry;
    const pos = geom?.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) return;
    const mw = mesh.matrixWorld;
    for (let i = 0; i < pos.count; i++) {
      _vTmp.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(mw);
      box.expandByPoint(_vTmp);
    }
  });
  return box;
}

function isOccluderObject(obj: THREE.Object3D): boolean {
  if (/occluder/i.test(obj.name || '')) return true;
  const mesh = obj as THREE.Mesh;
  if (mesh.isMesh && mesh.material) {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (/occluder/i.test(m.name || '')) return true;
      // WebAR.rocks occluders sometimes use colorWrite=false
      if (m.colorWrite === false) return true;
    }
  }
  return false;
}

function cloneAndApplyMaterials(
  mesh: THREE.Mesh,
  spec: WearableModelSpec,
): THREE.Material | THREE.Material[] {
  const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const meshName = mesh.name || '';
  const isDetailTrim = /strap|buckle|zip|rivet|metal|hardware|lace|sole|tongue|trim|wire|teeth/i.test(
    `${meshName} ${srcMats.map((m) => m?.name || '').join(' ')}`,
  );
  const isLensMesh = /lens|verre|glass|visor|transparent/i.test(
    `${meshName} ${srcMats.map((m) => m?.name || '').join(' ')}`,
  );

  const mapped = srcMats.map((orig, idx) => {
    if (!orig) return new THREE.MeshStandardMaterial({ color: '#888888', roughness: 0.5 });
    const cloned = orig.clone() as THREE.MeshStandardMaterial;

    if (spec.tintLens && isLensMesh) {
      if (cloned.color) cloned.color.set(spec.tintLens);
      cloned.transparent = true;
      if (cloned.opacity > 0.96 || cloned.opacity <= 0.1) {
        cloned.opacity = 0.84;
      }
      if ('roughness' in cloned) cloned.roughness = 0.08;
      if ('metalness' in cloned) cloned.metalness = 0.35;
    } else if (!isLensMesh && !isDetailTrim) {
      const wantTint = idx === 0 ? spec.tintPrimary : (spec.tintSecondary ?? spec.tintPrimary);
      if (wantTint && cloned.color) {
        if (cloned.map) {
          // Subtle blend preserves baked texture highlights, stitching, and grime contrast
          cloned.color.lerp(new THREE.Color(wantTint), 0.72);
        } else {
          cloned.color.set(wantTint);
        }
      }
    } else if (isDetailTrim && spec.tintSecondary && !isLensMesh && cloned.color) {
      cloned.color.lerp(new THREE.Color(spec.tintSecondary), 0.6);
    }

    if ('side' in cloned && !isLensMesh) {
      cloned.side = THREE.DoubleSide;
    }
    cloned.needsUpdate = true;
    return cloned;
  });

  return Array.isArray(mesh.material) ? mapped : mapped[0];
}

export interface AlignedWearableInstance {
  /** Pivot whose origin = aligned center (or floor for shoes) in normalized meters (-Z front) */
  root: THREE.Group;
  bounds: THREE.Box3;
  size: THREE.Vector3;
  center: THREE.Vector3;
}

/**
 * Extracts valid visible geometry from a cached GLTF (filtering out occluders and
 * isolating left/right parts when needed), aligns front to -Z cleanly, and computes
 * exact vertex-accurate bounds in oriented local space.
 */
export function buildAlignedWearableFromGltf(
  gltf: GLTF,
  spec: WearableModelSpec,
  options?: { extraMeshPattern?: RegExp },
): AlignedWearableInstance {
  const sourceRoot = gltf.scene;
  sourceRoot.updateMatrixWorld(true);

  const includeRe = options?.extraMeshPattern ??
    (spec.meshIncludePattern ? new RegExp(spec.meshIncludePattern, 'i') : null);
  const excludeRe = spec.meshExcludePattern ? new RegExp(spec.meshExcludePattern, 'i') : null;

  const rotatedGroup = new THREE.Group();
  rotatedGroup.rotation.set(
    THREE.MathUtils.degToRad(spec.rotXDeg ?? 0),
    THREE.MathUtils.degToRad(spec.rotYDeg),
    THREE.MathUtils.degToRad(spec.rotZDeg ?? 0),
  );

  // Extract baked leaf meshes so rotated vertices compute true tight bounds with zero AABB inflation
  sourceRoot.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (isOccluderObject(mesh)) return;
    const nm = mesh.name || '';
    if (includeRe && !includeRe.test(nm)) return;
    if (excludeRe && excludeRe.test(nm)) return;

    const copyMesh = new THREE.Mesh(mesh.geometry, cloneAndApplyMaterials(mesh, spec));
    copyMesh.name = nm;
    copyMesh.castShadow = true;
    copyMesh.receiveShadow = true;
    // Bake node transform in original GLTF scene so rotation inside `rotatedGroup` is pure
    mesh.matrixWorld.decompose(copyMesh.position, copyMesh.quaternion, copyMesh.scale);
    rotatedGroup.add(copyMesh);
  });

  const wrapper = new THREE.Group();
  wrapper.add(rotatedGroup);
  const bounds = computeExactWorldVertexBounds(wrapper);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  if (bounds.isEmpty()) {
    size.set(0.1, 0.1, 0.1);
    bounds.setFromCenterAndSize(center, size);
  } else {
    bounds.getSize(size);
    bounds.getCenter(center);
  }

  return { root: wrapper, bounds, size, center };
}

export function disposeWearableBranch(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    // Geometry is owned by shared GLTF cache; dispose ONLY per-instance cloned materials
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        try {
          m.dispose();
        } catch {
          // ignore
        }
      }
    }
  });
}
