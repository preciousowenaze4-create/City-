import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  buildAlignedWearableFromGltf,
  disposeWearableBranch,
  loadWearableGltfCached,
  type WearableModelSpec,
} from './wearableAssetLoader';
import type { WardrobeCategory, WardrobeItem } from './wardrobeCatalog';

const thumbDataCache = new Map<string, string>();
const listenersByKey = new Map<string, Set<(uri: string) => void>>();

interface QueueJob {
  key: string;
  spec: WearableModelSpec;
  category: WardrobeCategory;
}

const jobQueue: QueueJob[] = [];
const queuedKeys = new Set<string>();
let draining = false;

let offscreenRenderer: THREE.WebGLRenderer | null = null;
let offscreenScene: THREE.Scene | null = null;
let offscreenCamera: THREE.PerspectiveCamera | null = null;
let offscreenEnvTarget: THREE.WebGLRenderTarget | null = null;

function ensureOffscreenStudio(): boolean {
  if (typeof document === 'undefined') return false;
  if (offscreenRenderer && offscreenScene && offscreenCamera) return true;
  try {
    const size = 144;
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'low-power',
    });
    renderer.setSize(size, size, false);
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    const envTarget = pmrem.fromScene(envScene, 0.04);
    envScene.dispose();
    pmrem.dispose();
    scene.environment = envTarget.texture;

    const hemi = new THREE.HemisphereLight('#fff7eb', '#3b322b', 0.85);
    const key = new THREE.DirectionalLight('#ffffff', 1.65);
    key.position.set(1.6, 2.4, 2.2);
    const fill = new THREE.DirectionalLight('#dbeafe', 0.72);
    fill.position.set(-1.8, 1.1, 1.4);
    scene.add(hemi, key, fill);

    const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 50);

    offscreenRenderer = renderer;
    offscreenScene = scene;
    offscreenCamera = camera;
    offscreenEnvTarget = envTarget;
    return true;
  } catch {
    return false;
  }
}

function getCameraAnglesForCategory(cat: WardrobeCategory): { azimuth: number; elevation: number; zoom: number } {
  switch (cat) {
    case 'shoes':
      return { azimuth: Math.PI * 0.68, elevation: 0.34, zoom: 1.42 };
    case 'glasses':
      return { azimuth: -Math.PI * 0.14, elevation: 0.22, zoom: 1.38 };
    case 'bags':
      return { azimuth: Math.PI * 0.82, elevation: 0.28, zoom: 1.42 };
    case 'gloves':
      return { azimuth: -Math.PI * 0.18, elevation: 0.32, zoom: 1.36 };
    default:
      return { azimuth: -Math.PI * 0.22, elevation: 0.28, zoom: 1.38 };
  }
}

function renderJobSnapshot(job: QueueJob): Promise<string | null> {
  return (async () => {
    if (!ensureOffscreenStudio() || !offscreenRenderer || !offscreenScene || !offscreenCamera) {
      return null;
    }

    const gltf = await loadWearableGltfCached(job.spec.url);
    const aligned = buildAlignedWearableFromGltf(gltf, job.spec);
    const root = aligned.root;

    // Normalize into unit 1.0 bounding radius centered at origin, facing +Z for camera framing
    const maxDim = Math.max(0.0001, aligned.size.x, aligned.size.y, aligned.size.z);
    const invScale = 1.0 / maxDim;
    const pivot = new THREE.Group();
    const inner = new THREE.Group();
    inner.add(root);
    root.scale.setScalar(invScale);
    root.position.set(
      -aligned.center.x * invScale,
      -aligned.center.y * invScale,
      -aligned.center.z * invScale,
    );
    // Flip aligned -Z front to +Z so positive camera Z looks cleanly at front of product
    inner.rotation.y = Math.PI;
    pivot.add(inner);

    const { azimuth, elevation, zoom } = getCameraAnglesForCategory(job.category);
    const dist = zoom * 2.15;
    offscreenCamera.position.set(
      Math.sin(azimuth) * Math.cos(elevation) * dist,
      Math.sin(elevation) * dist,
      Math.cos(azimuth) * Math.cos(elevation) * dist,
    );
    offscreenCamera.lookAt(0, 0, 0);
    offscreenCamera.updateMatrixWorld(true);

    offscreenScene.add(pivot);
    offscreenRenderer.clear();
    offscreenRenderer.render(offscreenScene, offscreenCamera);
    offscreenScene.remove(pivot);
    disposeWearableBranch(pivot);

    return offscreenRenderer.domElement.toDataURL('image/png');
  })().catch(() => null);
}

function scheduleDrain(): void {
  if (draining || jobQueue.length === 0) return;
  draining = true;

  const step = async () => {
    while (jobQueue.length > 0) {
      const job = jobQueue.shift()!;
      queuedKeys.delete(job.key);

      if (thumbDataCache.has(job.key)) continue;
      const uri = await renderJobSnapshot(job);
      if (uri) {
        thumbDataCache.set(job.key, uri);
        const subs = listenersByKey.get(job.key);
        if (subs) {
          subs.forEach((cb) => cb(uri));
          listenersByKey.delete(job.key);
        }
      }
      // Yield frame between snapshot renders so the live 3D room stays silky 60fps
      await new Promise<void>((r) => window.setTimeout(r, 16));
    }
    draining = false;
  };

  void step();
}

export function getCachedWearableThumbnail(itemId: string): string | null {
  return thumbDataCache.get(itemId) ?? null;
}

export function subscribeWearableThumbnail(
  item: WardrobeItem,
  cb: (uri: string) => void,
): () => void {
  if (!item.model) return () => {};

  const cached = thumbDataCache.get(item.id);
  if (cached) {
    cb(cached);
    return () => {};
  }

  let set = listenersByKey.get(item.id);
  if (!set) {
    set = new Set();
    listenersByKey.set(item.id, set);
  }
  set.add(cb);

  if (!queuedKeys.has(item.id)) {
    queuedKeys.add(item.id);
    jobQueue.push({
      key: item.id,
      spec: item.model,
      category: item.category,
    });
    scheduleDrain();
  }

  return () => {
    const cur = listenersByKey.get(item.id);
    if (cur) {
      cur.delete(cb);
      if (cur.size === 0) listenersByKey.delete(item.id);
    }
  };
}

export function disposeOffscreenThumbStudio(): void {
  if (offscreenEnvTarget) {
    offscreenEnvTarget.dispose();
    offscreenEnvTarget = null;
  }
  if (offscreenRenderer) {
    offscreenRenderer.dispose();
    offscreenRenderer = null;
  }
  offscreenScene = null;
  offscreenCamera = null;
}
