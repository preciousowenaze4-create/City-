import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';

export const LOCAL_PEDS_BASE = '/assets/peds/';
export const REMOTE_PEDS_BASE =
  'https://raw.githubusercontent.com/Aarymanv/hillbomb-sf/main/public/assets/peds/';

export const REQUESTED_MALE_IDS = [
  'sports_male_01',
  'sports_male_02',
  'male_adult_08',
] as const;

export const REQUESTED_FEMALE_IDS = [
  'sports_female_02',
  'female_adult_12',
  'female_adult_16',
] as const;

export type PedLineupMode = 'mixed' | 'walk' | 'stand';
export type PedGender = 'm' | 'f';

export interface PedIndexAvatar {
  id: string;
  g: PedGender;
  h: number;
  hip: number;
  tris?: [number, number, number];
  tags?: string[];
  w?: number;
}

export interface PedIndexData {
  v?: number;
  player?: string;
  avatars: PedIndexAvatar[];
}

export interface PedClipMeta {
  g: PedGender;
  fps: number;
  loop: boolean;
  frames: number;
  dur: number;
  off: number;
  speed?: number;
  loopErr?: number;
  phase0?: number;
}

export interface PedClipsMeta {
  fps: number;
  bones: string[];
  parents: number[];
  stride: number;
  hip0: { f: number; m: number };
  clips: Record<string, PedClipMeta>;
}

export interface PedClipsBundle {
  meta: PedClipsMeta;
  data: Int16Array;
  baseUrl?: string;
}

export interface ResolvedPedSource {
  baseUrl: string;
  index: PedIndexData;
  byId: Map<string, PedIndexAvatar>;
  malePool: string[];
  femalePool: string[];
}

export interface ResolvedSixLineup {
  males: string[];
  females: string[];
  ordered: Array<{ id: string; g: PedGender; slotIndex: number }>;
  missingRequested: string[];
  baseUrl: string;
}

export const CLIP_STRIDE_INT16 = 139;
export const CLIP_FRAME_BYTES = CLIP_STRIDE_INT16 * 2; // 278 bytes/frame

/**
 * Resolves the 3 male + 3 female lineup strictly from index.json with zero duplicates.
 * Requested IDs are placed first when present; missing IDs are skipped (never fake dummies)
 * and filled from remaining real entries of the same gender in index.json.
 */
export function resolveSixPersonLineup(
  index: PedIndexData,
  maleSwapOffset = 0,
): ResolvedSixLineup & { malePool: string[]; femalePool: string[] } {
  const byId = new Map<string, PedIndexAvatar>();
  const allMales: string[] = [];
  const allFemales: string[] = [];

  for (const a of index.avatars) {
    if (!a || typeof a.id !== 'string' || !a.id.trim()) continue;
    if (byId.has(a.id)) continue;
    byId.set(a.id, a);
    if (a.g === 'm') allMales.push(a.id);
    else if (a.g === 'f') allFemales.push(a.id);
  }

  const prioritize = (
    requested: readonly string[],
    pool: string[],
    preferredPrefixRe: RegExp,
  ): string[] => {
    const ordered: string[] = [];
    const used = new Set<string>();
    for (const id of requested) {
      if (byId.has(id) && !used.has(id)) {
        ordered.push(id);
        used.add(id);
      }
    }
    for (const id of pool) {
      if (!used.has(id) && preferredPrefixRe.test(id)) {
        ordered.push(id);
        used.add(id);
      }
    }
    for (const id of pool) {
      if (!used.has(id)) {
        ordered.push(id);
        used.add(id);
      }
    }
    return ordered;
  };

  const malePool = prioritize(REQUESTED_MALE_IDS, allMales, /^(sports_male_|male_adult_)/);
  const femalePool = prioritize(
    REQUESTED_FEMALE_IDS,
    allFemales,
    /^(sports_female_|female_adult_)/,
  );

  const missingRequested: string[] = [];
  for (const id of [...REQUESTED_MALE_IDS, ...REQUESTED_FEMALE_IDS]) {
    if (!byId.has(id)) missingRequested.push(id);
  }

  const pickUnique = (pool: string[], count: number, offset: number): string[] => {
    if (pool.length === 0) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    const safeOffset = ((offset % pool.length) + pool.length) % pool.length;
    for (let i = 0; i < pool.length && out.length < count; i++) {
      const candidate = pool[(safeOffset + i) % pool.length];
      if (!seen.has(candidate)) {
        seen.add(candidate);
        out.push(candidate);
      }
    }
    return out;
  };

  const males = pickUnique(malePool, 3, maleSwapOffset);
  const females = pickUnique(femalePool, 3, 0);

  const ordered: Array<{ id: string; g: PedGender; slotIndex: number }> = [
    ...males.map((id, i) => ({ id, g: 'm' as const, slotIndex: i })),
    ...females.map((id, i) => ({ id, g: 'f' as const, slotIndex: 3 + i })),
  ];

  return {
    males,
    females,
    ordered,
    missingRequested,
    baseUrl: '',
    malePool,
    femalePool,
  };
}

/**
 * Decodes a single interpolated frame from clips.bin (stride = 139 Int16LE, 278 bytes/frame).
 * Frame layout: [px_mm, py_mm, pz_mm, q0x, q0y, q0z, q0w, ..., q33x, q33y, q33z, q33w].
 */
export function sampleBinaryClipFrame(
  data: Int16Array,
  meta: PedClipMeta,
  timeSec: number,
  boneCount: number,
  outPos: THREE.Vector3,
  outQuats: THREE.Quaternion[],
  tmpQ0: THREE.Quaternion,
  tmpQ1: THREE.Quaternion,
): boolean {
  const frames = meta.frames;
  if (frames <= 0) return false;
  const fps = meta.fps > 0 ? meta.fps : 30;
  const dur = meta.dur > 0 ? meta.dur : frames / fps;
  const localT = meta.loop ? ((timeSec % dur) + dur) % dur : Math.max(0, Math.min(dur, timeSec));
  const fFloat = localT * fps;
  const f0 = Math.min(frames - 1, Math.floor(fFloat));
  const f1 = meta.loop ? (f0 + 1) % frames : Math.min(frames - 1, f0 + 1);
  const alpha = fFloat - Math.floor(fFloat);

  const baseShort = Math.floor(meta.off / 2);
  const off0 = baseShort + f0 * CLIP_STRIDE_INT16;
  const off1 = baseShort + f1 * CLIP_STRIDE_INT16;
  if (off0 + CLIP_STRIDE_INT16 > data.length || off1 + CLIP_STRIDE_INT16 > data.length) {
    return false;
  }

  const p0x = data[off0] * 0.001;
  const p0y = data[off0 + 1] * 0.001;
  const p0z = data[off0 + 2] * 0.001;
  const p1x = data[off1] * 0.001;
  const p1y = data[off1 + 1] * 0.001;
  const p1z = data[off1 + 2] * 0.001;
  outPos.set(
    p0x + (p1x - p0x) * alpha,
    p0y + (p1y - p0y) * alpha,
    p0z + (p1z - p0z) * alpha,
  );

  const inv = 1 / 32767;
  const count = Math.min(boneCount, outQuats.length);
  for (let b = 0; b < count; b++) {
    const q0Idx = off0 + 3 + b * 4;
    const q1Idx = off1 + 3 + b * 4;
    tmpQ0.set(data[q0Idx] * inv, data[q0Idx + 1] * inv, data[q0Idx + 2] * inv, data[q0Idx + 3] * inv);
    tmpQ1.set(data[q1Idx] * inv, data[q1Idx + 1] * inv, data[q1Idx + 2] * inv, data[q1Idx + 3] * inv);
    if (tmpQ0.lengthSq() > 1e-6) tmpQ0.normalize();
    else tmpQ0.identity();
    if (tmpQ1.lengthSq() > 1e-6) tmpQ1.normalize();
    else tmpQ1.identity();
    outQuats[b].slerpQuaternions(tmpQ0, tmpQ1, alpha);
  }
  return true;
}

// ---------------------------------------------------------------------------
// Persistent Cache API + in-memory cache (zero slow reloading)
// ---------------------------------------------------------------------------
const PED_CACHE_NAME = 'driver-ped-cache-v1';

let resolvedSourcePromise: Promise<ResolvedPedSource> | null = null;
let clipsPromise: Promise<{ meta: PedClipsMeta; data: Int16Array; baseUrl: string } | null> | null =
  null;
let resolvedClipsImmediate: { meta: PedClipsMeta; data: Int16Array; baseUrl: string } | null = null;

let sharedLoader: GLTFLoader | null = null;
let sharedTexLoader: THREE.TextureLoader | null = null;
const gltfCache = new Map<string, Promise<GLTF>>();
const materialCache = new Map<string, Promise<THREE.MeshStandardMaterial>>();
const textureDisposables: THREE.Texture[] = [];

function getLoader(): GLTFLoader {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
    sharedLoader.setCrossOrigin('anonymous');
    sharedLoader.setMeshoptDecoder(MeshoptDecoder);
  }
  return sharedLoader;
}

function getTexLoader(): THREE.TextureLoader {
  if (!sharedTexLoader) {
    sharedTexLoader = new THREE.TextureLoader();
    sharedTexLoader.setCrossOrigin('anonymous');
  }
  return sharedTexLoader;
}

async function fetchWithPersistentCache(url: string): Promise<Response | null> {
  try {
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(PED_CACHE_NAME);
      const hit = await cache.match(url);
      if (hit && hit.ok) {
        return hit;
      }
      const res = await fetch(url);
      if (!res.ok) return null;
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('text/html') && !url.endsWith('.html')) return null;
      try {
        await cache.put(url, res.clone());
      } catch {
        // Ignore quota limits
      }
      return res;
    }
  } catch {
    // Fallback to plain fetch if Cache API is blocked in sandboxed iframe
  }
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('text/html') && !url.endsWith('.html')) return null;
    return res;
  } catch {
    return null;
  }
}

async function fetchJsonWithFallback(path: string): Promise<{ baseUrl: string; data: unknown }> {
  const candidates = [LOCAL_PEDS_BASE, REMOTE_PEDS_BASE];
  let lastErr: unknown = null;
  for (const base of candidates) {
    try {
      const res = await fetchWithPersistentCache(`${base}${path}`);
      if (!res) continue;
      const text = await res.text();
      if (text.trimStart().startsWith('<')) continue;
      return { baseUrl: base, data: JSON.parse(text) };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error(`Could not load ${path}`);
}

export function loadPedIndex(): Promise<ResolvedPedSource> {
  if (resolvedSourcePromise) return resolvedSourcePromise;
  resolvedSourcePromise = (async () => {
    const { baseUrl, data } = await fetchJsonWithFallback('index.json');
    const index = data as PedIndexData;
    const byId = new Map<string, PedIndexAvatar>();
    for (const a of index.avatars ?? []) {
      if (a && typeof a.id === 'string' && !byId.has(a.id)) {
        byId.set(a.id, a);
      }
    }
    const resolved = resolveSixPersonLineup(index, 0);
    return {
      baseUrl,
      index,
      byId,
      malePool: resolved.malePool,
      femalePool: resolved.femalePool,
    };
  })();
  resolvedSourcePromise.catch(() => {
    resolvedSourcePromise = null;
  });
  return resolvedSourcePromise;
}

export function getLoadedPedClipsImmediate(): {
  meta: PedClipsMeta;
  data: Int16Array;
  baseUrl: string;
} | null {
  return resolvedClipsImmediate;
}

export function loadPedClipsBinary(): Promise<{
  meta: PedClipsMeta;
  data: Int16Array;
  baseUrl: string;
} | null> {
  if (clipsPromise) return clipsPromise;
  clipsPromise = (async () => {
    try {
      const src = await loadPedIndex();
      const bases =
        src.baseUrl === LOCAL_PEDS_BASE
          ? [LOCAL_PEDS_BASE, REMOTE_PEDS_BASE]
          : [REMOTE_PEDS_BASE];
      for (const base of bases) {
        try {
          const metaRes = await fetchWithPersistentCache(`${base}clips.json`);
          if (!metaRes) continue;
          const metaText = await metaRes.text();
          if (metaText.trimStart().startsWith('<')) continue;
          const meta = JSON.parse(metaText) as PedClipsMeta;
          if (!meta || meta.stride !== CLIP_STRIDE_INT16 || !Array.isArray(meta.bones)) {
            continue;
          }
          const binRes = await fetchWithPersistentCache(`${base}clips.bin`);
          if (!binRes) continue;
          const buf = await binRes.arrayBuffer();
          if (buf.byteLength < CLIP_FRAME_BYTES) continue;
          const evenLen = buf.byteLength - (buf.byteLength % 2);
          const bundle = {
            meta,
            data: new Int16Array(buf, 0, evenLen / 2),
            baseUrl: base,
          };
          resolvedClipsImmediate = bundle;
          return bundle;
        } catch {
          // Try next base URL
        }
      }
      return null;
    } catch {
      return null;
    }
  })();
  return clipsPromise;
}

async function loadTextureCached(
  url: string,
  colorSpace: THREE.ColorSpace,
): Promise<THREE.Texture | null> {
  try {
    const res = await fetchWithPersistentCache(url);
    if (res) {
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      return await new Promise<THREE.Texture | null>((resolve) => {
        getTexLoader().load(
          objUrl,
          (tex) => {
            URL.revokeObjectURL(objUrl);
            tex.colorSpace = colorSpace;
            tex.flipY = false;
            tex.needsUpdate = true;
            textureDisposables.push(tex);
            resolve(tex);
          },
          undefined,
          () => {
            URL.revokeObjectURL(objUrl);
            resolve(null);
          },
        );
      });
    }
  } catch {
    // Fall back to direct TextureLoader
  }

  return new Promise((resolve) => {
    getTexLoader().load(
      url,
      (tex) => {
        tex.colorSpace = colorSpace;
        tex.flipY = false;
        tex.needsUpdate = true;
        textureDisposables.push(tex);
        resolve(tex);
      },
      undefined,
      () => resolve(null),
    );
  });
}

/**
 * Resolves immediately once albedo (<id>_alb.webp) finishes loading and hot-attaches
 * normal map (<id>_nrm.png) in the background so characters appear ~2x faster.
 */
export function loadPedMaterialCached(
  id: string,
  baseUrl: string,
): Promise<THREE.MeshStandardMaterial> {
  const key = `${baseUrl}|${id}`;
  const existing = materialCache.get(key);
  if (existing) return existing;

  const task = (async () => {
    const alb = await loadTextureCached(`${baseUrl}${id}_alb.webp`, THREE.SRGBColorSpace);
    const mat = new THREE.MeshStandardMaterial({
      name: `ped_${id}`,
      map: alb ?? undefined,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
      side: THREE.FrontSide,
      roughness: 0.78,
      metalness: 0.0,
    });
    if (alb) {
      alb.colorSpace = THREE.SRGBColorSpace;
      alb.flipY = false;
      alb.needsUpdate = true;
    }

    // Stream normal map non-blocking so UI renders without waiting for an extra 310 KB texture
    void loadTextureCached(`${baseUrl}${id}_nrm.png`, THREE.NoColorSpace).then((nrm) => {
      if (nrm) {
        nrm.colorSpace = THREE.NoColorSpace;
        nrm.flipY = false;
        nrm.needsUpdate = true;
        mat.normalMap = nrm;
        mat.needsUpdate = true;
      }
    });

    return mat;
  })();

  task.catch(() => {
    materialCache.delete(key);
  });
  materialCache.set(key, task);
  return task;
}

export function loadPedGltfCached(id: string, baseUrl: string): Promise<GLTF> {
  const key = `${baseUrl}|${id}`;
  const existing = gltfCache.get(key);
  if (existing) return existing;

  const url = `${baseUrl}${id}.glb`;
  const task = (async () => {
    const res = await fetchWithPersistentCache(url);
    if (res) {
      const buf = await res.arrayBuffer();
      return await getLoader().parseAsync(buf, baseUrl);
    }
    return await getLoader().loadAsync(url);
  })();

  task.catch(() => {
    gltfCache.delete(key);
  });
  gltfCache.set(key, task);
  return task;
}

/**
 * Silent background prefetch so entering the Dressing Room or stepping out of the car
 * renders with zero wait time. Safe to call repeatedly.
 */
let prefetchStarted = false;
export function prefetchDriverAssets(avatarId?: string): void {
  if (typeof window === 'undefined') return;
  const run = () => {
    void (async () => {
      try {
        const src = await loadPedIndex();
        const targetId =
          avatarId && src.byId.has(avatarId)
            ? avatarId
            : (src.malePool[0] ?? src.femalePool[0]);
        if (targetId) {
          void loadPedGltfCached(targetId, src.baseUrl);
          void loadPedMaterialCached(targetId, src.baseUrl);
        }
        if (!prefetchStarted) {
          prefetchStarted = true;
          // Stagger clips.bin download slightly after initial scene settle
          window.setTimeout(() => {
            void loadPedClipsBinary();
          }, 900);
        }
      } catch {
        // Silent background warmup
      }
    })();
  };

  if (typeof (window as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback === 'function') {
    (window as { requestIdleCallback: (cb: () => void) => void }).requestIdleCallback(run);
  } else {
    window.setTimeout(run, 180);
  }
}

/**
 * Applies the strict LOD0-only & opaque MeshStandardMaterial rule to a cloned ped hierarchy.
 */
export function applyPedLod0AndMaterial(
  root: THREE.Object3D,
  material: THREE.MeshStandardMaterial,
  castShadow: boolean,
  receiveShadow: boolean,
): void {
  root.traverse((obj) => {
    const name = obj.name || '';
    if (/^LOD[12](\b|_|$)/i.test(name) || /_LOD[12]$/i.test(name)) {
      obj.visible = false;
      return;
    }
    if (/^LOD0(\b|_|$)/i.test(name)) {
      obj.visible = true;
    }
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.material = material;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      mesh.frustumCulled = false;
    }
  });
}

// ---------------------------------------------------------------------------
// 34-bone Bip01 Animator (binary clips.bin + slerpQuaternions + breathing + procedural fallback)
// ---------------------------------------------------------------------------
const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion();
const _qBreath = new THREE.Quaternion();
const _qProc = new THREE.Quaternion();
const _vPelvis = new THREE.Vector3();
const _eTmp = new THREE.Euler(0, 0, 0, 'XYZ');

export type PedAnimState = 'walk' | 'run' | 'stand' | 'sit' | 'emote';

export interface PedCustomClipSelection {
  idleClipId?: string | null;
  walkClipId?: string | null;
  runClipId?: string | null;
  sitClipId?: string | null;
  emoteClipId?: string | null;
}

export interface PedAnimator {
  update: (state: PedAnimState, elapsedSec: number, dt: number, speedScale?: number) => void;
  setClipsBundle: (bundle: PedClipsBundle | null) => void;
  setCustomClips: (sel: PedCustomClipSelection) => void;
  resetClipTime: () => void;
  getBoneBySanitizedName: (name: string) => THREE.Object3D | undefined;
  usingBinaryClips: boolean;
}

export function resolveBinaryClip(
  meta: PedClipsMeta,
  gender: PedGender,
  requestedBase: string | null | undefined,
  fallbacks: readonly string[],
): PedClipMeta | null {
  const prefix = gender === 'f' ? 'f' : 'm';
  const oppPrefix = gender === 'f' ? 'm' : 'f';
  const tryLookup = (raw: string): PedClipMeta | null => {
    const clean = raw.replace(/^(f|m)_/, '');
    return (
      meta.clips[`${prefix}_${clean}`] ??
      meta.clips[raw] ??
      meta.clips[`${oppPrefix}_${clean}`] ??
      null
    );
  };
  if (requestedBase) {
    const hit = tryLookup(requestedBase);
    if (hit) return hit;
  }
  for (const fb of fallbacks) {
    const hit = tryLookup(fb);
    if (hit) return hit;
  }
  return null;
}

export function createPedAnimator(
  root: THREE.Object3D,
  gender: PedGender,
  initialClipsBundle: PedClipsBundle | null,
  phaseOffset = 0,
): PedAnimator {
  const bySanitized = new Map<string, THREE.Object3D>();
  const restQuats = new Map<string, THREE.Quaternion>();
  const restPos = new Map<string, THREE.Vector3>();
  const skinnedMeshes: THREE.SkinnedMesh[] = [];

  root.traverse((obj) => {
    if (obj.name) {
      const san = THREE.PropertyBinding.sanitizeNodeName(obj.name);
      if (!bySanitized.has(san)) bySanitized.set(san, obj);
      if (!bySanitized.has(obj.name)) bySanitized.set(obj.name, obj);
      restQuats.set(san, obj.quaternion.clone());
      restPos.set(san, obj.position.clone());
    }
    const sm = obj as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh) {
      skinnedMeshes.push(sm);
    }
  });

  const sanName = (name: string) => THREE.PropertyBinding.sanitizeNodeName(name);
  const pelvisBone = bySanitized.get(sanName('Bip01 Pelvis'));
  const spineBone = bySanitized.get(sanName('Bip01 Spine'));
  const spine1Bone = bySanitized.get(sanName('Bip01 Spine1'));
  const spine2Bone = bySanitized.get(sanName('Bip01 Spine2'));
  const lThigh = bySanitized.get(sanName('Bip01 L Thigh'));
  const rThigh = bySanitized.get(sanName('Bip01 R Thigh'));
  const lCalf = bySanitized.get(sanName('Bip01 L Calf'));
  const rCalf = bySanitized.get(sanName('Bip01 R Calf'));
  const lUpperArm = bySanitized.get(sanName('Bip01 L UpperArm'));
  const rUpperArm = bySanitized.get(sanName('Bip01 R UpperArm'));
  const lForearm = bySanitized.get(sanName('Bip01 L Forearm'));
  const rForearm = bySanitized.get(sanName('Bip01 R Forearm'));

  const mappedBones: Array<THREE.Object3D | null> = [];
  const sampledQuats: THREE.Quaternion[] = [];

  let clipsBundle: PedClipsBundle | null = null;
  let customSel: PedCustomClipSelection = {};
  let walkClip: PedClipMeta | null = null;
  let runClip: PedClipMeta | null = null;
  let idleClip: PedClipMeta | null = null;
  let sitClip: PedClipMeta | null = null;
  let emoteClip: PedClipMeta | null = null;
  let hasBinary = false;
  const pelvisRestY = pelvisBone ? pelvisBone.position.y : gender === 'f' ? 0.92 : 0.896;
  let hipScale = 1;

  const rebuildClips = () => {
    mappedBones.length = 0;
    sampledQuats.length = 0;
    walkClip = null;
    runClip = null;
    idleClip = null;
    sitClip = null;
    emoteClip = null;
    hasBinary = false;
    hipScale = 1;

    if (!clipsBundle) return;
    const { meta } = clipsBundle;
    for (const rawBoneName of meta.bones) {
      mappedBones.push(bySanitized.get(sanName(rawBoneName)) ?? null);
      sampledQuats.push(new THREE.Quaternion());
    }

    walkClip = resolveBinaryClip(meta, gender, customSel.walkClipId, [
      'walk_neutral',
      'walk_neutral_01',
      'walk_stroll_01',
      'walk_cool_01',
    ]);
    runClip =
      resolveBinaryClip(meta, gender, customSel.runClipId, [
        'run_neutral',
        'run_neutral_01',
        'run_fast_01',
      ]) ?? walkClip;
    idleClip = resolveBinaryClip(meta, gender, customSel.idleClipId, [
      'idle_neutral_01',
      'idle_breathe_01',
      'idle_waiting_01',
    ]);
    sitClip =
      resolveBinaryClip(meta, gender, customSel.sitClipId, [
        'sit_chair_idle_neutral_01',
        'sit_chair_idle_relaxed_01',
      ]) ?? idleClip;
    emoteClip =
      resolveBinaryClip(meta, gender, customSel.emoteClipId, [
        'wave_01',
        'idle_neutral_01',
      ]) ?? idleClip;

    hasBinary = Boolean(walkClip && idleClip && mappedBones.length > 0);
    const hip0 = meta.hip0?.[gender] ?? pelvisRestY;
    hipScale = hip0 > 0.2 ? pelvisRestY / hip0 : 1;
  };

  clipsBundle = initialClipsBundle;
  rebuildClips();

  const applyProceduralFallback = (state: PedAnimState, t: number) => {
    const restoreBone = (b: THREE.Object3D | undefined) => {
      if (!b) return;
      const rq = restQuats.get(sanName(b.name));
      if (rq) b.quaternion.copy(rq);
    };
    for (const b of [
      pelvisBone,
      spineBone,
      spine1Bone,
      spine2Bone,
      lThigh,
      rThigh,
      lCalf,
      rCalf,
      lUpperArm,
      rUpperArm,
      lForearm,
      rForearm,
    ]) {
      restoreBone(b);
    }

    const breath = Math.sin(t * 1.9 + phaseOffset);
    if (spineBone) {
      _eTmp.set(breath * 0.014, 0, 0);
      spineBone.quaternion.multiply(_qProc.setFromEuler(_eTmp));
    }
    if (spine1Bone) {
      _eTmp.set(breath * 0.02, 0, 0);
      spine1Bone.quaternion.multiply(_qProc.setFromEuler(_eTmp));
    }

    if (lUpperArm) {
      _eTmp.set(0, 0, -1.05);
      lUpperArm.quaternion.multiply(_qProc.setFromEuler(_eTmp));
    }
    if (rUpperArm) {
      _eTmp.set(0, 0, 1.05);
      rUpperArm.quaternion.multiply(_qProc.setFromEuler(_eTmp));
    }

    if (state === 'walk' || state === 'run') {
      const isRun = state === 'run';
      const cycle = t * (isRun ? 9.4 : 5.2) + phaseOffset * 2.0;
      const amp = isRun ? 0.68 : 0.42;
      const swing = Math.sin(cycle) * amp;
      const kneeL = Math.max(0, -Math.cos(cycle)) * (isRun ? 0.95 : 0.55);
      const kneeR = Math.max(0, Math.cos(cycle)) * (isRun ? 0.95 : 0.55);
      if (lThigh) lThigh.quaternion.multiply(_qProc.setFromEuler(_eTmp.set(0, 0, swing)));
      if (rThigh) rThigh.quaternion.multiply(_qProc.setFromEuler(_eTmp.set(0, 0, -swing)));
      if (lCalf) lCalf.quaternion.multiply(_qProc.setFromEuler(_eTmp.set(0, 0, -kneeL)));
      if (rCalf) rCalf.quaternion.multiply(_qProc.setFromEuler(_eTmp.set(0, 0, -kneeR)));
      if (lUpperArm) lUpperArm.quaternion.multiply(_qProc.setFromEuler(_eTmp.set(0, 0, -swing * 0.65)));
      if (rUpperArm) rUpperArm.quaternion.multiply(_qProc.setFromEuler(_eTmp.set(0, 0, swing * 0.65)));
      if (pelvisBone) {
        const rp = restPos.get(sanName(pelvisBone.name));
        pelvisBone.position.set(
          rp?.x ?? 0,
          pelvisRestY + Math.abs(Math.sin(cycle)) * (isRun ? 0.05 : 0.025),
          rp?.z ?? 0,
        );
      }
    } else if (state === 'sit') {
      if (lThigh) lThigh.quaternion.multiply(_qProc.setFromEuler(_eTmp.set(0, 0, 1.4)));
      if (rThigh) rThigh.quaternion.multiply(_qProc.setFromEuler(_eTmp.set(0, 0, 1.4)));
      if (lCalf) lCalf.quaternion.multiply(_qProc.setFromEuler(_eTmp.set(0, 0, -1.45)));
      if (rCalf) rCalf.quaternion.multiply(_qProc.setFromEuler(_eTmp.set(0, 0, -1.45)));
      if (pelvisBone) {
        const rp = restPos.get(sanName(pelvisBone.name));
        pelvisBone.position.set(rp?.x ?? 0, pelvisRestY - 0.36, rp?.z ?? 0);
      }
    } else if (pelvisBone) {
      const rp = restPos.get(sanName(pelvisBone.name));
      pelvisBone.position.set(rp?.x ?? 0, pelvisRestY + breath * 0.004, rp?.z ?? 0);
    }
  };

  let blendTime = phaseOffset;

  const update = (
    state: PedAnimState,
    elapsedSec: number,
    dt: number,
    speedScale = 1,
  ) => {
    blendTime += Math.min(0.05, Math.max(0, dt)) * Math.max(0.2, Math.min(2.4, speedScale));
    if (hasBinary && clipsBundle && walkClip && idleClip) {
      const activeClip =
        state === 'run'
          ? (runClip ?? walkClip)
          : state === 'walk'
            ? walkClip
            : state === 'sit'
              ? (sitClip ?? idleClip)
              : state === 'emote'
                ? (emoteClip ?? idleClip)
                : idleClip;
      const ok = sampleBinaryClipFrame(
        clipsBundle.data,
        activeClip,
        blendTime,
        mappedBones.length,
        _vPelvis,
        sampledQuats,
        _q0,
        _q1,
      );
      if (ok) {
        for (let i = 0; i < mappedBones.length; i++) {
          const bone = mappedBones[i];
          if (bone) {
            bone.quaternion.copy(sampledQuats[i]);
          }
        }
        if (pelvisBone) {
          pelvisBone.position.set(0, _vPelvis.y * hipScale, 0);
        }
        if (state === 'stand' || state === 'sit') {
          const b = Math.sin(elapsedSec * 1.85 + phaseOffset);
          _eTmp.set(b * 0.011, 0, b * 0.005);
          _qBreath.setFromEuler(_eTmp);
          if (spineBone) spineBone.quaternion.multiply(_qBreath);
          _eTmp.set(b * 0.014, 0, -b * 0.004);
          _qBreath.setFromEuler(_eTmp);
          if (spine1Bone) spine1Bone.quaternion.multiply(_qBreath);
          if (spine2Bone) spine2Bone.quaternion.multiply(_qBreath);
        }
        for (let i = 0; i < skinnedMeshes.length; i++) {
          skinnedMeshes[i].skeleton?.update();
        }
        return;
      }
    }

    applyProceduralFallback(state, elapsedSec);
    for (let i = 0; i < skinnedMeshes.length; i++) {
      skinnedMeshes[i].skeleton?.update();
    }
  };

  const api: PedAnimator = {
    update,
    setClipsBundle: (bundle) => {
      clipsBundle = bundle;
      rebuildClips();
      api.usingBinaryClips = hasBinary;
    },
    setCustomClips: (sel) => {
      customSel = { ...customSel, ...sel };
      rebuildClips();
    },
    resetClipTime: () => {
      blendTime = 0;
    },
    getBoneBySanitizedName: (name: string) => bySanitized.get(sanName(name)),
    usingBinaryClips: hasBinary,
  };
  return api;
}

export interface LoadedPedInstance {
  id: string;
  gender: PedGender;
  heightM: number;
  root: THREE.Object3D;
  animator: PedAnimator;
  baseUrl: string;
}

/**
 * Spawns a real Bip01 ped fast: awaits only the single GLB + primary albedo texture,
 * and hot-upgrades the animator cleanly once clips.bin resolves in the background.
 */
export async function spawnRealPedInstance(
  id: string,
  options?: {
    baseUrl?: string;
    castShadow?: boolean;
    receiveShadow?: boolean;
    phaseOffset?: number;
    customClips?: PedCustomClipSelection;
  },
): Promise<LoadedPedInstance | null> {
  const src = await loadPedIndex();
  const meta = src.byId.get(id);
  if (!meta) return null; // Never fake missing IDs
  const baseUrl = options?.baseUrl ?? src.baseUrl;

  // Kick off binary clips non-blocking, use immediately if already cached
  const clipsPromiseBg = loadPedClipsBinary();
  const [gltf, mat] = await Promise.all([
    loadPedGltfCached(id, baseUrl),
    loadPedMaterialCached(id, baseUrl),
  ]);

  const cloned = cloneSkeleton(gltf.scene);
  applyPedLod0AndMaterial(
    cloned,
    mat,
    options?.castShadow ?? false,
    options?.receiveShadow ?? false,
  );
  const animator = createPedAnimator(
    cloned,
    meta.g,
    resolvedClipsImmediate ? { meta: resolvedClipsImmediate.meta, data: resolvedClipsImmediate.data } : null,
    options?.phaseOffset ?? 0,
  );
  if (options?.customClips) {
    animator.setCustomClips(options.customClips);
  }
  animator.update('stand', 0, 0);

  if (!resolvedClipsImmediate) {
    void clipsPromiseBg.then((clips) => {
      if (clips) {
        animator.setClipsBundle({ meta: clips.meta, data: clips.data });
      }
    });
  }

  return {
    id,
    gender: meta.g,
    heightM: meta.h || (meta.g === 'f' ? 1.73 : 1.81),
    root: cloned,
    animator,
    baseUrl,
  };
}
