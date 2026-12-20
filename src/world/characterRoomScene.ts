import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import {
  applyPedLod0AndMaterial,
  createPedAnimator,
  loadPedClipsBinary,
  loadPedGltfCached,
  loadPedIndex,
  loadPedMaterialCached,
  resolveSixPersonLineup,
  type PedAnimator,
  type PedClipsMeta,
  type PedGender,
  type PedLineupMode,
} from './pedAssetLibrary';

export interface LineupSlotInfo {
  id: string;
  g: PedGender;
  slotIndex: number;
  state: 'walk' | 'stand';
}

export interface LineupStatusInfo {
  slots: LineupSlotInfo[];
  missingRequested: string[];
  usingBinaryClips: boolean;
  baseUrl: string;
  loading: boolean;
  error: string | null;
}

export interface CharacterRoomHandle {
  setAvatarId: (avatarId: string) => void;
  setMode: (mode: PedLineupMode) => void;
  swapMales: () => void;
  setDimmed: (dimmed: boolean) => void;
  addDragYaw: (deltaRad: number) => void;
  resetYaw: () => void;
  resize: () => void;
  dispose: () => void;
}

export interface CharacterRoomOptions {
  onLoadingChange?: (loadingAvatarId: string | null) => void;
  onLineupChange?: (info: LineupStatusInfo) => void;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas').getContext('webgl2');
    if (!probe) return true;
    const ext = probe.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
    const gpu = String(probe.getParameter(param));
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(18, 20, 26, 0.38)');
  g.addColorStop(0.5, 'rgba(18, 20, 26, 0.14)');
  g.addColorStop(1, 'rgba(18, 20, 26, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCycloramaBackdropTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#c8ced8');
  grad.addColorStop(0.45, '#dde2ea');
  grad.addColorStop(0.76, '#e6eaf0');
  grad.addColorStop(1.0, '#d0d6df');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface SlotPlacement {
  x: number;
  z: number;
  yawOffset: number;
}

// 3 men left, 3 women right, slight studio arc facing the camera
const LINEUP_SLOTS: readonly SlotPlacement[] = [
  { x: -2.28, z: 0.24, yawOffset: 0.16 },
  { x: -1.38, z: 0.06, yawOffset: 0.08 },
  { x: -0.50, z: -0.06, yawOffset: 0.02 },
  { x: 0.50, z: -0.06, yawOffset: -0.02 },
  { x: 1.38, z: 0.06, yawOffset: -0.08 },
  { x: 2.28, z: 0.24, yawOffset: -0.16 },
];

function slotAnimState(mode: PedLineupMode, slotIndex: number): 'walk' | 'stand' {
  if (mode === 'walk') return 'walk';
  if (mode === 'stand') return 'stand';
  // Mixed (3 Walk / 3 Stand): alternating across men & women
  return slotIndex % 2 === 0 ? 'walk' : 'stand';
}

interface MountedSlotEntry {
  slotIndex: number;
  id: string;
  g: PedGender;
  wrapper: THREE.Group;
  modelRoot: THREE.Object3D;
  animator: PedAnimator;
  shadowDisc: THREE.Mesh;
}

export function mountCharacterRoomScene(
  container: HTMLElement,
  initialAvatarId: string,
  options?: CharacterRoomOptions,
): CharacterRoomHandle {
  const isSoftwareGl = detectSoftwareGl();
  const isMobile =
    typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
  const useShadows = !isSoftwareGl && !isMobile;

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && !isMobile,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.94;
  renderer.shadowMap.enabled = useShadows;
  if (useShadows) {
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  // Explicit rule: disable fog completely for crisp studio identity checks
  scene.fog = null;
  const backdropTex = createCycloramaBackdropTexture();
  scene.background = backdropTex;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  const envTarget = pmrem.fromScene(envScene, 0.04);
  envScene.dispose();
  scene.environment = envTarget.texture;

  const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 40);

  const disposables: Array<{ dispose: () => void }> = [backdropTex];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Seamless studio cyclorama floor & subtle grid markings for grounded scale
  const floorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd8dde5,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.35,
    }),
  );
  const floor = new THREE.Mesh(track(new THREE.CircleGeometry(14, 48)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = useShadows;
  scene.add(floor);

  const floorArcMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xadb6c4,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    }),
  );
  const floorArc = new THREE.Mesh(track(new THREE.RingGeometry(3.15, 3.18, 64)), floorArcMat);
  floorArc.rotation.x = -Math.PI / 2;
  floorArc.position.y = 0.002;
  scene.add(floorArc);

  const dividerLine = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.018, 1.5)),
    track(
      new THREE.MeshBasicMaterial({
        color: 0x9aa4b5,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    ),
  );
  dividerLine.rotation.x = -Math.PI / 2;
  dividerLine.position.set(0, 0.003, 0.05);
  scene.add(dividerLine);

  // Clean floor selection ring under active player avatar (never tints character materials)
  const selectionRingGeo = track(new THREE.RingGeometry(0.32, 0.365, 48));
  const selectionRingMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xf5c400,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const selectionRing = new THREE.Mesh(selectionRingGeo, selectionRingMat);
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.006;
  selectionRing.visible = false;
  scene.add(selectionRing);

  // Balanced neutral studio lighting (key + fill + cool rim + hemisphere)
  const hemiLight = new THREE.HemisphereLight(0xf6f8fc, 0x9ea6b4, isMobile ? 1.05 : 0.92);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff9f0, isMobile ? 1.9 : 1.75);
  keyLight.position.set(3.2, 5.2, 4.8);
  if (useShadows) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 16;
    keyLight.shadow.camera.left = -4.2;
    keyLight.shadow.camera.right = 4.2;
    keyLight.shadow.camera.top = 2.8;
    keyLight.shadow.camera.bottom = -1.2;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.025;
  }
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xe6eefc, 0.85);
  fillLight.position.set(-4.0, 2.8, 3.2);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xdce8ff, 0.72);
  rimLight.position.set(0.0, 3.6, -4.4);
  scene.add(rimLight);

  const shadowTex = track(createContactShadowTexture());
  const shadowGeo = track(new THREE.PlaneGeometry(0.92, 0.92));
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    }),
  );

  // Lineup pivot so horizontal drag turns the whole 6-person showcase smoothly
  const lineupPivot = new THREE.Group();
  scene.add(lineupPivot);

  const slotEntries: Array<MountedSlotEntry | null> = [null, null, null, null, null, null];

  let lineupMode: PedLineupMode = 'mixed';
  let maleSwapOffset = 0;
  let activeAvatarId = initialAvatarId;
  let missingRequested: string[] = [];
  let usingBinaryClips = false;
  let resolvedBaseUrl = '';
  let lastError: string | null = null;
  let isLoading = true;
  let malePoolLen = 3;

  const DEFAULT_YAW = 0;
  let targetYaw = DEFAULT_YAW;
  let currentYaw = DEFAULT_YAW;
  let dimmedTarget = false;
  let exposureCurrent = 0.94;
  let needsStaticRender = true;
  let loadSeq = 0;
  let disposed = false;

  const emitLineupInfo = () => {
    const slots: LineupSlotInfo[] = [];
    for (let i = 0; i < 6; i++) {
      const entry = slotEntries[i];
      if (!entry) continue;
      slots.push({
        id: entry.id,
        g: entry.g,
        slotIndex: i,
        state: slotAnimState(lineupMode, i),
      });
    }
    options?.onLineupChange?.({
      slots,
      missingRequested: [...missingRequested],
      usingBinaryClips,
      baseUrl: resolvedBaseUrl,
      loading: isLoading,
      error: lastError,
    });
  };

  const syncSelectionRing = () => {
    let found: MountedSlotEntry | null = null;
    for (const entry of slotEntries) {
      if (entry && entry.id === activeAvatarId) {
        found = entry;
        break;
      }
    }
    if (!found) {
      found = slotEntries.find((e): e is MountedSlotEntry => e !== null) ?? null;
    }
    if (found) {
      const p = LINEUP_SLOTS[found.slotIndex];
      selectionRing.position.set(p.x, 0.006, p.z);
      // Reparent inside lineupPivot if not already so it rotates with the group
      if (selectionRing.parent !== lineupPivot) {
        scene.remove(selectionRing);
        lineupPivot.add(selectionRing);
      }
      selectionRing.visible = true;
    } else {
      selectionRing.visible = false;
    }
  };

  const clearSlot = (slotIndex: number) => {
    const prev = slotEntries[slotIndex];
    if (!prev) return;
    lineupPivot.remove(prev.wrapper);
    lineupPivot.remove(prev.shadowDisc);
    slotEntries[slotIndex] = null;
  };

  const mountSlot = async (
    slotIndex: number,
    id: string,
    gender: PedGender,
    baseUrl: string,
    clipsBundle: { meta: PedClipsMeta; data: Int16Array } | null,
    seq: number,
  ): Promise<boolean> => {
    const [gltf, mat] = await Promise.all([
      loadPedGltfCached(id, baseUrl),
      loadPedMaterialCached(id, baseUrl),
    ]);
    if (disposed || seq !== loadSeq) return false;

    clearSlot(slotIndex);

    const cloned = cloneSkeleton(gltf.scene);
    applyPedLod0AndMaterial(cloned, mat, useShadows, useShadows);

    const placement = LINEUP_SLOTS[slotIndex];
    const wrapper = new THREE.Group();
    wrapper.name = `PedSlot_${slotIndex}_${id}`;
    wrapper.position.set(placement.x, 0, placement.z);
    // Bip01 peds face native -Z, so rotate PI around Y to face the camera (+Z)
    wrapper.rotation.y = Math.PI + placement.yawOffset;
    wrapper.add(cloned);

    const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.set(placement.x, 0.004, placement.z);

    const animator = createPedAnimator(cloned, gender, clipsBundle, slotIndex * 0.43);
    animator.update(slotAnimState(lineupMode, slotIndex), clock.getElapsedTime(), 0);
    if (animator.usingBinaryClips) {
      usingBinaryClips = true;
    }

    lineupPivot.add(shadowDisc);
    lineupPivot.add(wrapper);
    slotEntries[slotIndex] = {
      slotIndex,
      id,
      g: gender,
      wrapper,
      modelRoot: cloned,
      animator,
      shadowDisc,
    };
    return true;
  };

  const loadLineup = async (onlyMales: boolean) => {
    const seq = ++loadSeq;
    isLoading = true;
    lastError = null;
    options?.onLoadingChange?.('lineup');
    emitLineupInfo();

    try {
      const [src, clips] = await Promise.all([loadPedIndex(), loadPedClipsBinary()]);
      if (disposed || seq !== loadSeq) return;

      resolvedBaseUrl = src.baseUrl;
      malePoolLen = Math.max(1, src.malePool.length);

      const resolved = resolveSixPersonLineup(src.index, maleSwapOffset);
      missingRequested = resolved.missingRequested;
      const clipsBundle = clips ? { meta: clips.meta, data: clips.data } : null;
      usingBinaryClips = Boolean(clipsBundle);

      const indicesToLoad = onlyMales ? [0, 1, 2] : [0, 1, 2, 3, 4, 5];
      const tasks = indicesToLoad.map(async (slotIndex) => {
        const spec = resolved.ordered[slotIndex];
        if (!spec) {
          clearSlot(slotIndex);
          return;
        }
        // Keep exact same already-mounted woman/man untouched if identical ID
        if (slotEntries[slotIndex]?.id === spec.id) return;
        await mountSlot(slotIndex, spec.id, spec.g, src.baseUrl, clipsBundle, seq);
      });

      await Promise.all(tasks);
      if (disposed || seq !== loadSeq) return;

      isLoading = false;
      syncSelectionRing();
      needsStaticRender = true;
      options?.onLoadingChange?.(null);
      emitLineupInfo();
    } catch (err) {
      if (disposed || seq !== loadSeq) return;
      isLoading = false;
      lastError = err instanceof Error ? err.message : 'Could not load ped assets';
      options?.onLoadingChange?.(null);
      emitLineupInfo();
    }
  };

  const setAvatarId = (avatarId: string) => {
    activeAvatarId = avatarId;
    syncSelectionRing();
    needsStaticRender = true;
  };

  const setMode = (mode: PedLineupMode) => {
    if (lineupMode === mode) return;
    lineupMode = mode;
    const elapsed = clock.getElapsedTime();
    for (let i = 0; i < slotEntries.length; i++) {
      const e = slotEntries[i];
      if (e) {
        e.animator.update(slotAnimState(lineupMode, i), elapsed, 0);
      }
    }
    needsStaticRender = true;
    emitLineupInfo();
  };

  const swapMales = () => {
    if (malePoolLen <= 3) return;
    maleSwapOffset = (maleSwapOffset + 3) % malePoolLen;
    void loadLineup(true);
  };

  const resize = () => {
    if (disposed) return;
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const aspect = width / height;
    const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.75);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.aspect = aspect;

    // Fit full 5.3m-wide x 1.9m-tall lineup comfortably inside any viewport aspect
    const halfLineupW = 2.95;
    const vFovDeg = aspect < 1.0 ? 44 : 34;
    camera.fov = vFovDeg;
    const vFovRad = THREE.MathUtils.degToRad(vFovDeg);
    const tanHalfH = Math.tan(vFovRad * 0.5) * Math.max(0.45, aspect);
    const distForWidth = halfLineupW / tanHalfH;
    const distForHeight = 1.28 / Math.tan(vFovRad * 0.5);
    const camDist = Math.max(4.6, Math.min(13.5, Math.max(distForWidth, distForHeight)));

    camera.position.set(0, aspect < 1.0 ? 1.38 : 1.26, camDist);
    camera.lookAt(0, aspect < 1.0 ? 0.80 : 0.88, 0.02);
    camera.updateProjectionMatrix();
    needsStaticRender = true;
  };

  const clock = new THREE.Clock();
  resize();
  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }
  void loadLineup(false);

  const onWindowResize = () => resize();
  window.addEventListener('resize', onWindowResize);

  let frameId: number | null = null;
  let isTimeout = false;

  const scheduleNext = (delayMs?: number) => {
    if (disposed) return;
    if (typeof delayMs === 'number' && delayMs > 0) {
      isTimeout = true;
      frameId = window.setTimeout(tick, delayMs);
    } else {
      isTimeout = false;
      frameId = window.requestAnimationFrame(tick);
    }
  };

  const scheduleAfterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (status === gl.UNSIGNALED) {
        isTimeout = true;
        frameId = window.setTimeout(poll, 8);
      } else {
        if (sync) gl.deleteSync(sync);
        isTimeout = true;
        frameId = window.setTimeout(cb, 80);
      }
    };
    isTimeout = true;
    frameId = window.setTimeout(poll, 8);
  };

  const tick = () => {
    if (disposed) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.getElapsedTime();

    const prevYaw = currentYaw;
    const prevExp = exposureCurrent;
    currentYaw = THREE.MathUtils.damp(currentYaw, targetYaw, 10, dt);
    lineupPivot.rotation.y = currentYaw;

    const targetExp = dimmedTarget ? 0.58 : 0.94;
    exposureCurrent = THREE.MathUtils.damp(exposureCurrent, targetExp, 8, dt);
    renderer.toneMappingExposure = exposureCurrent;

    const settledDimmed =
      dimmedTarget &&
      !needsStaticRender &&
      Math.abs(exposureCurrent - prevExp) < 0.002 &&
      Math.abs(currentYaw - prevYaw) < 0.001;

    if (!settledDimmed) {
      if (!dimmedTarget) {
        for (let i = 0; i < slotEntries.length; i++) {
          const entry = slotEntries[i];
          if (entry) {
            entry.animator.update(slotAnimState(lineupMode, i), elapsed, dt);
          }
        }
      }
      renderer.render(scene, camera);
      needsStaticRender = false;
    }

    if (settledDimmed) {
      scheduleNext(180);
    } else if (isSoftwareGl) {
      scheduleAfterDraw(tick);
    } else if (isMobile) {
      scheduleNext(28);
    } else {
      scheduleNext();
    }
  };

  tick();

  return {
    setAvatarId,
    setMode,
    swapMales,
    setDimmed: (dimmed: boolean) => {
      if (dimmedTarget !== dimmed) {
        dimmedTarget = dimmed;
        needsStaticRender = true;
      }
    },
    addDragYaw: (deltaRad: number) => {
      targetYaw = THREE.MathUtils.clamp(targetYaw + deltaRad, -1.1, 1.1);
      needsStaticRender = true;
    },
    resetYaw: () => {
      targetYaw = DEFAULT_YAW;
      needsStaticRender = true;
    },
    resize,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      loadSeq++;
      window.removeEventListener('resize', onWindowResize);
      if (frameId !== null) {
        if (isTimeout) window.clearTimeout(frameId);
        else window.cancelAnimationFrame(frameId);
        frameId = null;
      }
      for (let i = 0; i < 6; i++) clearSlot(i);
      for (const item of disposables) {
        try {
          item.dispose();
        } catch {
          // Ignore
        }
      }
      disposables.length = 0;
      scene.environment = null;
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
