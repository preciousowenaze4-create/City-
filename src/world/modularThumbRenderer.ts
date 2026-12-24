import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  loadModularClothingCatalog,
  loadModularGarmentGltf,
  loadModularHairCatalog,
  loadModularHairGltf,
} from './modularCharacterLoader';
import {
  buildAlignedWearableFromGltf,
  disposeWearableBranch,
  loadWearableGltfCached,
  type WearableModelSpec,
} from './wearableAssetLoader';
import type { ModularAccessoryOption, ModularGarmentOption } from './modularCatalog';
import { isMobileUserAgent } from './gameSettings';

const thumbCache = new Map<string, string>();
const listeners = new Map<string, Set<(uri: string) => void>>();
const queued = new Set<string>();
const failed = new Set<string>();
const queue: Array<{ key: string; task: () => Promise<string | null> }> = [];
let activeWorkers = 0;
let thumbsPaused = false;
const MAX_WORKERS = 1;

export function setModularThumbsPaused(paused: boolean): void {
  thumbsPaused = paused;
  if (!paused) {
    pumpQueue();
  }
}

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let envTarget: THREE.WebGLRenderTarget | null = null;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = window.setTimeout(() => reject(new Error('thumb-timeout')), ms);
    promise.then(
      (v) => { window.clearTimeout(t); resolve(v); },
      (e) => { window.clearTimeout(t); reject(e); },
    );
  });
}

function ensureStudio(): boolean {
  if (typeof document === 'undefined') return false;
  if (renderer && scene && camera) return true;
  try {
    const r = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'low-power',
    });
    r.setSize(144, 144, false);
    r.setPixelRatio(1);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.12;

    const s = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(r);
    const env = new RoomEnvironment();
    const target = pmrem.fromScene(env, 0.04);
    env.dispose();
    pmrem.dispose();
    s.environment = target.texture;

    const hemi = new THREE.HemisphereLight('#fff7eb', '#4b4036', 1.15);
    const key = new THREE.DirectionalLight('#ffffff', 1.85);
    key.position.set(1.6, 2.4, 2.2);
    const fill = new THREE.DirectionalLight('#dbeafe', 0.9);
    fill.position.set(-1.8, 1.1, 1.4);
    s.add(hemi, key, fill);

    const cam = new THREE.PerspectiveCamera(32, 1, 0.01, 50);

    renderer = r;
    scene = s;
    camera = cam;
    envTarget = target;
    return true;
  } catch {
    return false;
  }
}

function pumpQueue(): void {
  if (thumbsPaused) return;
  while (activeWorkers < MAX_WORKERS && queue.length > 0) {
    // Prefer items that still have active mounted listeners (newest tab renders FIRST!)
    const nextIdx = queue.findIndex((item) => (listeners.get(item.key)?.size ?? 0) > 0);
    if (nextIdx === -1) {
      queue.length = 0;
      queued.clear();
      return;
    }
    const job = queue.splice(nextIdx, 1)[0];
    // Skip any unmounted items
    if ((listeners.get(job.key)?.size ?? 0) === 0) {
      queued.delete(job.key);
      continue;
    }
    activeWorkers++;
    void (async () => {
      try {
        const uri = await withTimeout(job.task(), 8500);
        if (uri) {
          thumbCache.set(job.key, uri);
          const subs = listeners.get(job.key);
          if (subs) {
            subs.forEach((fn) => fn(uri));
            listeners.delete(job.key);
          }
        } else {
          failed.add(job.key);
        }
      } catch {
        failed.add(job.key);
      } finally {
        queued.delete(job.key);
        activeWorkers--;
        window.setTimeout(pumpQueue, 8);
      }
    })();
  }
}

function enqueue(key: string, task: () => Promise<string | null>, cb: (uri: string) => void): () => void {
  const cached = thumbCache.get(key);
  if (cached) {
    cb(cached);
    return () => {};
  }
  if (failed.has(key)) {
    return () => {};
  }
  let set = listeners.get(key);
  if (!set) {
    set = new Set();
    listeners.set(key, set);
  }
  set.add(cb);

  if (!queued.has(key)) {
    queued.add(key);
    // Unshift so the currently viewed tab renders before older queued tabs!
    queue.unshift({ key, task });
    pumpQueue();
  }

  return () => {
    const s = listeners.get(key);
    if (s) {
      s.delete(cb);
      if (s.size === 0) listeners.delete(key);
    }
  };
}

function renderNormalizedObject(
  obj: THREE.Object3D,
  azimuth: number,
  elevation: number,
  zoom = 1.38,
): string | null {
  if (!ensureStudio() || !renderer || !scene || !camera) return null;
  const box = new THREE.Box3();
  obj.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  obj.traverse((n) => {
    const m = n as THREE.Mesh;
    if (!m.isMesh || !m.geometry?.attributes?.position) return;
    const pos = m.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(m.matrixWorld);
      box.expandByPoint(v);
    }
  });
  if (box.isEmpty()) return null;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(0.01, size.x, size.y, size.z);
  const inv = 1 / maxDim;

  const pivot = new THREE.Group();
  obj.scale.setScalar(inv);
  obj.position.set(-center.x * inv, -center.y * inv, -center.z * inv);
  pivot.add(obj);

  const dist = zoom * 2.02;
  camera.position.set(
    Math.sin(azimuth) * Math.cos(elevation) * dist,
    Math.sin(elevation) * dist,
    Math.cos(azimuth) * Math.cos(elevation) * dist,
  );
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);

  scene.add(pivot);
  renderer.clear();
  renderer.render(scene, camera);
  scene.remove(pivot);
  return renderer.domElement.toDataURL('image/png');
}

function buildStaticMeshCopy(srcScene: THREE.Object3D, primaryHex: string): THREE.Group {
  const g = new THREE.Group();
  srcScene.traverse((o) => {
    const sm = o as THREE.SkinnedMesh;
    if (!sm.isMesh || !sm.geometry) return;
    const geo = sm.geometry.clone();
    const rawMat = Array.isArray(sm.material) ? sm.material[0] : sm.material;
    const mat = (rawMat as THREE.MeshStandardMaterial).clone();
    const gain = Number((mat.userData as { tint?: { gain?: number } })?.tint?.gain);
    const gg = gain > 0 ? gain : 1;
    mat.color.set(primaryHex).multiplyScalar(gg);
    mat.side = THREE.DoubleSide;
    if (mat.roughness < 0.35) mat.roughness = 0.55;
    const staticMesh = new THREE.Mesh(geo, mat);
    g.add(staticMesh);
  });
  return g;
}

export function subscribeModularGarmentThumb(
  item: ModularGarmentOption,
  cb: (uri: string) => void,
): () => void {
  if (isMobileUserAgent() || item.kind === 'none') return () => {};
  if (item.kind === 'glb' && item.model) {
    return subscribeModularExternalThumb(`g:${item.id}`, item.model, item.category, cb);
  }
  if (!item.ccId) return () => {};
  const key = `cc:${item.id}`;
  return enqueue(
    key,
    async () => {
      const cat = await loadModularClothingCatalog();
      const entry = cat.items.find((x) => x.id === item.ccId);
      if (!entry) return null;
      const gltf = await loadModularGarmentGltf(entry.file, entry.bytes ?? 650_000);
      const copy = buildStaticMeshCopy(gltf.scene, item.primaryColor);
      const az = item.category === 'shoes' ? 0.92 : 0.25;
      const el = item.category === 'shoes' ? 0.32 : 0.14;
      const zoom = item.category === 'tops' || item.category === 'bottoms' ? 1.24 : 1.3;
      const uri = renderNormalizedObject(copy, az, el, zoom);
      disposeWearableBranch(copy);
      return uri;
    },
    cb,
  );
}

export function subscribeModularHairThumb(
  hairFileId: string,
  hairColor: string,
  cb: (uri: string) => void,
): () => void {
  if (isMobileUserAgent() || !hairFileId || hairFileId === 'none') return () => {};
  const key = `hair:${hairFileId}:${hairColor}`;
  return enqueue(
    key,
    async () => {
      const cat = await loadModularHairCatalog();
      const entry = cat.styles.find((h) => h.id === hairFileId);
      if (!entry) return null;
      const gltf = await loadModularHairGltf(entry.file, entry.bytes ?? 1_500_000);
      const copy = buildStaticMeshCopy(gltf.scene, hairColor);
      const uri = renderNormalizedObject(copy, 0.32, 0.22, 1.3);
      disposeWearableBranch(copy);
      return uri;
    },
    cb,
  );
}

export function subscribeModularExternalThumb(
  key: string,
  spec: WearableModelSpec,
  category: ModularAccessoryOption['category'] | ModularGarmentOption['category'],
  cb: (uri: string) => void,
): () => void {
  if (isMobileUserAgent()) return () => {};
  return enqueue(
    key,
    async () => {
      const gltf = await loadWearableGltfCached(spec.url);
      const aligned = buildAlignedWearableFromGltf(gltf, spec);
      const inner = new THREE.Group();
      inner.rotation.y = Math.PI;
      inner.add(aligned.root);
      const az =
        category === 'shoes' ? Math.PI * 0.68
        : category === 'bags' ? Math.PI * 0.82
        : category === 'glasses' ? -Math.PI * 0.14
        : -Math.PI * 0.22;
      const el = category === 'shoes' ? 0.32 : category === 'glasses' ? 0.22 : 0.26;
      const uri = renderNormalizedObject(inner, az, el, 1.34);
      disposeWearableBranch(inner);
      return uri;
    },
    cb,
  );
}

export function disposeModularThumbStudio(): void {
  queue.length = 0;
  queued.clear();
  listeners.clear();
  if (envTarget) {
    envTarget.dispose();
    envTarget = null;
  }
  if (renderer) {
    renderer.dispose();
    try {
      renderer.forceContextLoss?.();
    } catch {
      // ignore if already lost
    }
    renderer = null;
  }
  scene = null;
  camera = null;
}
