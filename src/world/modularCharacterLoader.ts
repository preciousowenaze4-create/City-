import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { fetchGlbWithProgress } from './glbCache';

export const MODULAR_CC_BASE_URL =
  'https://raw.githubusercontent.com/kblood/CharacterCreator/master/output/';

export interface ModularClothingCatalogItem {
  id: string;
  file: string;
  mesh: string;
  label: { da?: string; en: string };
  slot: string;
  occupies?: string[];
  conflicts?: string[];
  layer?: number;
  sex?: 'male' | 'female';
  collidesAsLayer?: boolean;
  hidesBodyZones?: string[];
  colors: { primary: string; secondary?: string };
  bytes?: number;
  armClearance?: {
    deg: number;
    max?: number;
    morphs?: Record<string, number>;
  };
}

export interface ModularClothingCatalog {
  version: number;
  bodyZoneAttribute?: string;
  bodyZones: Record<string, number>;
  slots: string[];
  underwearSlots?: string[];
  defaultUnderwear?: { male?: string[]; female?: string[] };
  default?: string[];
  items: ModularClothingCatalogItem[];
}

export interface ModularHairStyleEntry {
  id: string;
  file: string;
  mesh: string;
  label: { da?: string; en: string };
  bytes?: number;
}

export interface ModularHairCatalog {
  version: number;
  default: string;
  defaultColor: string;
  styles: ModularHairStyleEntry[];
}

export interface ModularJointsSidecar {
  version: number;
  rig: string;
  bones: Record<string, [number, number, number]>;
  morphs: Record<string, Record<string, [number, number, number]>>;
}

export interface ModularAnimationClipData {
  format?: string;
  version?: number;
  name: string;
  loop: boolean;
  fps: number;
  frames: number;
  duration: number;
  boneMap: Record<string, string>;
  rootBone?: string;
  root?: Array<[number, number, number]>;
  joints: Record<string, Array<[number, number, number, number]>>;
}

const BASE_BODY_BYTES = 7_235_000;
const MODULAR_CACHE_NAME = 'city-online-modular-cc-v1';

async function fetchCachedBinary(
  url: string,
  expectedBytes: number,
  onProgress?: (loadedBytes: number, totalBytes: number) => void,
): Promise<ArrayBuffer> {
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(MODULAR_CACHE_NAME);
      const hit = await cache.match(url);
      if (hit && hit.ok) {
        const buf = await hit.arrayBuffer();
        if (buf.byteLength > 256) {
          onProgress?.(buf.byteLength, buf.byteLength);
          return buf;
        }
      }
    } catch {
      // Ignore Cache API restrictions (private mode / quota)
    }
  }
  const buffer = await fetchGlbWithProgress(url, { expectedBytes, onProgress });
  if (typeof caches !== 'undefined' && buffer.byteLength > 256) {
    void caches
      .open(MODULAR_CACHE_NAME)
      .then((cache) => cache.put(url, new Response(buffer.slice(0))))
      .catch(() => {});
  }
  return buffer;
}

let sharedLoader: GLTFLoader | null = null;
function getLoader(): GLTFLoader {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
    sharedLoader.setMeshoptDecoder(MeshoptDecoder);
  }
  return sharedLoader;
}

const glbCache = new Map<string, Promise<GLTF>>();
const jsonCache = new Map<string, Promise<unknown>>();
const animCache = new Map<string, Promise<ModularAnimationClipData>>();

async function fetchJsonCached<T>(relPath: string): Promise<T> {
  const url = `${MODULAR_CC_BASE_URL}${relPath}`;
  let p = jsonCache.get(url) as Promise<T> | undefined;
  if (!p) {
    p = (async () => {
      if (typeof caches !== 'undefined') {
        try {
          const cache = await caches.open(MODULAR_CACHE_NAME);
          const hit = await cache.match(url);
          if (hit && hit.ok) {
            return (await hit.json()) as T;
          }
        } catch {
          // Ignore cache read error
        }
      }
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Failed to fetch ${relPath} (HTTP ${res.status})`);
      const clone = res.clone();
      if (typeof caches !== 'undefined') {
        void caches
          .open(MODULAR_CACHE_NAME)
          .then((cache) => cache.put(url, clone))
          .catch(() => {});
      }
      return (await res.json()) as T;
    })();
    jsonCache.set(url, p);
    p.catch(() => {
      jsonCache.delete(url);
    });
  }
  return p;
}

async function parseGlbBuffer(buffer: ArrayBuffer): Promise<GLTF> {
  const loader = getLoader();
  return loader.parseAsync(buffer.slice(0), '');
}

export function loadModularBaseBodyGltf(
  onProgress?: (loadedBytes: number, totalBytes: number) => void,
): Promise<GLTF> {
  const url = `${MODULAR_CC_BASE_URL}base_body.glb`;
  let p = glbCache.get(url);
  if (!p) {
    p = (async () => {
      const buffer = await fetchCachedBinary(url, BASE_BODY_BYTES, onProgress);
      return parseGlbBuffer(buffer);
    })();
    glbCache.set(url, p);
    p.catch(() => {
      glbCache.delete(url);
    });
  }
  return p;
}

export function loadModularGarmentGltf(file: string, expectedBytes = 650_000): Promise<GLTF> {
  const url = `${MODULAR_CC_BASE_URL}${file}`;
  let p = glbCache.get(url);
  if (!p) {
    p = (async () => {
      const buffer = await fetchCachedBinary(url, expectedBytes);
      return parseGlbBuffer(buffer);
    })();
    glbCache.set(url, p);
    p.catch(() => {
      glbCache.delete(url);
    });
  }
  return p;
}

export function loadModularHairGltf(file: string, expectedBytes = 1_500_000): Promise<GLTF> {
  const url = `${MODULAR_CC_BASE_URL}${file}`;
  let p = glbCache.get(url);
  if (!p) {
    p = (async () => {
      const buffer = await fetchCachedBinary(url, expectedBytes);
      return parseGlbBuffer(buffer);
    })();
    glbCache.set(url, p);
    p.catch(() => {
      glbCache.delete(url);
    });
  }
  return p;
}

export function loadModularClothingCatalog(): Promise<ModularClothingCatalog> {
  return fetchJsonCached<ModularClothingCatalog>('clothing.json');
}

export function loadModularHairCatalog(): Promise<ModularHairCatalog> {
  return fetchJsonCached<ModularHairCatalog>('hair.json');
}

export function loadModularJointsSidecar(): Promise<ModularJointsSidecar> {
  return fetchJsonCached<ModularJointsSidecar>('base_body.joints.json');
}

export function loadModularAnimationClip(name: string): Promise<ModularAnimationClipData> {
  const key = `animations/${name}.json`;
  let p = animCache.get(key);
  if (!p) {
    p = fetchJsonCached<ModularAnimationClipData>(key);
    animCache.set(key, p);
    p.catch(() => {
      animCache.delete(key);
    });
  }
  return p;
}

export interface ModularBaseBundle {
  bodyGltf: GLTF;
  joints: ModularJointsSidecar;
  clothingCatalog: ModularClothingCatalog;
  hairCatalog: ModularHairCatalog;
}

export async function loadModularBaseBundle(
  onProgress?: (pct: number, stage: string) => void,
): Promise<ModularBaseBundle> {
  onProgress?.(6, 'Loading wardrobe catalogs...');
  const [joints, clothingCatalog, hairCatalog, bodyGltf] = await Promise.all([
    loadModularJointsSidecar(),
    loadModularClothingCatalog(),
    loadModularHairCatalog(),
    loadModularBaseBodyGltf((loaded, total) => {
      const ratio = total > 0 ? Math.min(1, loaded / total) : 0;
      onProgress?.(10 + Math.round(ratio * 84), 'Loading young 3D character...');
    }),
  ]);
  onProgress?.(98, 'Preparing dressing room...');
  return { bodyGltf, joints, clothingCatalog, hairCatalog };
}
