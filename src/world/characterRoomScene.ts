import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadModularBaseBundle } from './modularCharacterLoader';
import { mountModularCharacter, type ModularCharacterHandle } from './modularCharacterRig';
import { setModularThumbsPaused } from './modularThumbRenderer';
import type { ModularCharacterConfig } from './modularCatalog';

export type RoomCameraFocus = 'full' | 'head' | 'shoes' | 'bag' | 'sit';

export interface DressingRoomStatus {
  loading: boolean;
  loadProgress: number;
  loadStage: string;
  garmentBusy: boolean;
  error: string | null;
}

export interface CharacterRoomHandle {
  setConfig: (cfg: ModularCharacterConfig) => void;
  setCameraFocus: (focus: RoomCameraFocus) => void;
  setDimmed: (dimmed: boolean) => void;
  addDragYaw: (deltaRad: number) => void;
  resetYaw: () => void;
  retryLoad: () => void;
  resize: () => void;
  dispose: () => void;
}

export interface CharacterRoomOptions {
  initialConfig: ModularCharacterConfig;
  onStatusChange?: (status: DressingRoomStatus) => void;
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

function makeRoomCanvasTex(
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  w = 512,
  h = 512,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function createBrickTexture(): THREE.CanvasTexture {
  return makeRoomCanvasTex((ctx, w, h) => {
    ctx.fillStyle = '#2b201b';
    ctx.fillRect(0, 0, w, h);
    const rows = 16;
    const cols = 8;
    const rowH = h / rows;
    const colW = w / cols;
    const palette = ['#5c2b21', '#693226', '#4d231b', '#75392a', '#442019', '#612d21'];
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (colW * 0.5);
      for (let c = -1; c <= cols; c++) {
        const idx = Math.abs((r * 7 + c * 13) % palette.length);
        ctx.fillStyle = palette[idx];
        const x = c * colW + offset + 3;
        const y = r * rowH + 3;
        ctx.fillRect(x, y, colW - 6, rowH - 6);
        ctx.fillStyle = 'rgba(255,210,180,0.06)';
        ctx.fillRect(x, y, colW - 6, 4);
      }
    }
  }, 512, 512, 2.2, 2.0);
}

function createWoodPlankTexture(repeatX = 2.5, repeatY = 1): THREE.CanvasTexture {
  return makeRoomCanvasTex((ctx, w, h) => {
    ctx.fillStyle = '#a46936';
    ctx.fillRect(0, 0, w, h);
    const planks = 8;
    const pw = w / planks;
    for (let i = 0; i < planks; i++) {
      const shade = 0.88 + ((i * 37) % 19) * 0.012;
      ctx.fillStyle = `rgb(${Math.round(166 * shade)}, ${Math.round(106 * shade)}, ${Math.round(54 * shade)})`;
      ctx.fillRect(i * pw + 1, 0, pw - 2, h);
      ctx.fillStyle = 'rgba(55, 28, 10, 0.22)';
      ctx.fillRect(i * pw, 0, 2, h);
      for (let s = 0; s < 14; s++) {
        ctx.fillStyle = s % 2 === 0 ? 'rgba(65,30,8,0.08)' : 'rgba(255,215,165,0.05)';
        ctx.fillRect(i * pw + 3 + ((s * 9) % (pw - 6)), (s * 41) % h, 2, 70 + (s % 4) * 35);
      }
    }
  }, 512, 512, repeatX, repeatY);
}

function createParquetFloorTexture(): THREE.CanvasTexture {
  return makeRoomCanvasTex((ctx, w, h) => {
    ctx.fillStyle = '#4e3522';
    ctx.fillRect(0, 0, w, h);
    const cells = 4;
    const cellSize = w / cells;
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const horiz = (r + c) % 2 === 0;
        const strips = 4;
        const stripW = cellSize / strips;
        for (let s = 0; s < strips; s++) {
          const v = 0.86 + (((r * 5 + c * 3 + s * 7) % 12) * 0.02);
          ctx.fillStyle = `rgb(${Math.round(102 * v)}, ${Math.round(70 * v)}, ${Math.round(44 * v)})`;
          if (horiz) {
            ctx.fillRect(c * cellSize + 1, r * cellSize + s * stripW + 1, cellSize - 2, stripW - 2);
          } else {
            ctx.fillRect(c * cellSize + s * stripW + 1, r * cellSize + 1, stripW - 2, cellSize - 2);
          }
        }
      }
    }
  }, 512, 512, 4, 4);
}

function createCosmicWallArtTexture(): THREE.CanvasTexture {
  return makeRoomCanvasTex((ctx, w, h) => {
    const bg = ctx.createRadialGradient(w * 0.36, h * 0.48, 8, w * 0.4, h * 0.5, w * 0.55);
    bg.addColorStop(0, '#ffd4b8');
    bg.addColorStop(0.22, '#c85a32');
    bg.addColorStop(0.5, '#59231f');
    bg.addColorStop(1, '#09090d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const g2 = ctx.createRadialGradient(w * 0.78, h * 0.65, 4, w * 0.78, h * 0.65, w * 0.22);
    g2.addColorStop(0, '#ffe3c4');
    g2.addColorStop(0.4, 'rgba(180,82,54,0.65)');
    g2.addColorStop(1, 'rgba(9,9,13,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(255,245,230,0.75)';
    for (let i = 0; i < 120; i++) {
      const sx = (i * 97) % w;
      const sy = (i * 53) % h;
      const sr = i % 3 === 0 ? 1.8 : 0.9;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 512, 256);
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(12, 8, 6, 0.54)');
  g.addColorStop(0.55, 'rgba(12, 8, 6, 0.22)');
  g.addColorStop(1, 'rgba(12, 8, 6, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Dark charcoal leather & walnut mid-century armchair matching CPM reference IMG_6480/6483 */
function buildStudioLoungeChair(
  track: <T extends { dispose: () => void }>(item: T) => T,
  useShadows: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const leatherMat = track(
    new THREE.MeshStandardMaterial({ color: '#24252a', roughness: 0.72, metalness: 0.06 }),
  );
  const woodMat = track(
    new THREE.MeshStandardMaterial({ color: '#3b281c', roughness: 0.62, metalness: 0.04 }),
  );

  // Seat cushion (angled slightly back)
  const seat = new THREE.Mesh(track(new THREE.BoxGeometry(0.62, 0.11, 0.56)), leatherMat);
  seat.position.set(0, 0.38, 0.02);
  seat.rotation.x = -0.09;
  seat.castShadow = useShadows;
  seat.receiveShadow = useShadows;
  g.add(seat);

  // Backrest cushion
  const back = new THREE.Mesh(track(new THREE.BoxGeometry(0.62, 0.44, 0.11)), leatherMat);
  back.position.set(0, 0.62, -0.22);
  back.rotation.x = -0.24;
  back.castShadow = useShadows;
  back.receiveShadow = useShadows;
  g.add(back);

  // Wooden armrests & angled legs
  for (const sx of [-0.33, 0.33]) {
    const arm = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, 0.04, 0.58)), woodMat);
    arm.position.set(sx, 0.56, 0.0);
    arm.castShadow = useShadows;
    g.add(arm);

    const fLeg = new THREE.Mesh(track(new THREE.BoxGeometry(0.045, 0.56, 0.045)), woodMat);
    fLeg.position.set(sx, 0.28, 0.24);
    fLeg.rotation.x = -0.08;
    fLeg.castShadow = useShadows;
    g.add(fLeg);

    const bLeg = new THREE.Mesh(track(new THREE.BoxGeometry(0.045, 0.56, 0.045)), woodMat);
    bLeg.position.set(sx, 0.28, -0.24);
    bLeg.rotation.x = 0.16;
    bLeg.castShadow = useShadows;
    g.add(bLeg);
  }
  return g;
}

/** Minimalist padded stool revealed automatically when previewing Sit poses */
function buildStudioSeatStool(
  track: <T extends { dispose: () => void }>(item: T) => T,
  useShadows: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const cushionMat = track(
    new THREE.MeshStandardMaterial({ color: '#26272c', roughness: 0.72, metalness: 0.06 }),
  );
  const legMat = track(
    new THREE.MeshStandardMaterial({ color: '#231b16', roughness: 0.55, metalness: 0.28 }),
  );
  const seat = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.07, 0.42)), cushionMat);
  seat.position.set(0, 0.375, -0.03);
  seat.castShadow = useShadows;
  seat.receiveShadow = useShadows;
  g.add(seat);

  for (const sx of [-0.18, 0.18]) {
    for (const sz of [-0.18, 0.12]) {
      const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.014, 0.35, 10)), legMat);
      leg.position.set(sx, 0.175, sz);
      leg.castShadow = useShadows;
      g.add(leg);
    }
  }
  return g;
}

export function mountCharacterRoomScene(
  container: HTMLElement,
  options: CharacterRoomOptions,
): CharacterRoomHandle {
  const isIOS =
    typeof navigator !== 'undefined' &&
    (/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  const isMobile =
    isIOS ||
    (typeof navigator !== 'undefined' && /Mobi|Android/i.test(navigator.userAgent));
  // Never spawn an extra throwaway WebGL2 probe context on mobile/iOS Safari
  const isSoftwareGl = isMobile ? false : detectSoftwareGl();
  const useShadows = !isSoftwareGl && !isMobile;

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && !isMobile,
    powerPreference: isMobile ? 'default' : 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.shadowMap.enabled = useShadows;
  if (useShadows) {
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = null;
  scene.background = new THREE.Color('#19130f');

  // Skip heavy RoomEnvironment + PMREMGenerator allocation on mobile/iOS to prevent Safari jetsam black screen
  let pmrem: THREE.PMREMGenerator | null = null;
  let envTarget: THREE.WebGLRenderTarget | null = null;
  if (!isMobile) {
    pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    envTarget = pmrem.fromScene(envScene, 0.04);
    envScene.dispose();
    scene.environment = envTarget.texture;
  }

  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 40);

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // -------------------------------------------------------------------------
  // Warm Brick + Wood-Panel Dressing Room (matching CPM IMG_6476–6483)
  // -------------------------------------------------------------------------
  const parquetTex = track(createParquetFloorTexture());
  const brickTex = track(createBrickTexture());
  const woodTex = track(createWoodPlankTexture(2.6, 1));
  const artTex = track(createCosmicWallArtTexture());

  const floor = new THREE.Mesh(
    track(new THREE.PlaneGeometry(11, 11)),
    track(new THREE.MeshStandardMaterial({ map: parquetTex, roughness: 0.48, metalness: 0.04 })),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = useShadows;
  scene.add(floor);

  const brickMat = track(new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.88, metalness: 0.02 }));
  const woodMat = track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.62, metalness: 0.03 }));
  const darkTrimMat = track(new THREE.MeshStandardMaterial({ color: '#1b1613', roughness: 0.55, metalness: 0.18 }));
  const steelMat = track(new THREE.MeshStandardMaterial({ color: '#b8bec7', roughness: 0.25, metalness: 0.85 }));

  const backBrickWall = new THREE.Mesh(track(new THREE.BoxGeometry(3.4, 3.8, 0.16)), brickMat);
  backBrickWall.position.set(-0.22, 1.9, -2.25);
  backBrickWall.receiveShadow = useShadows;
  scene.add(backBrickWall);

  const leftWoodWall = new THREE.Mesh(track(new THREE.BoxGeometry(3.6, 3.8, 0.14)), woodMat);
  leftWoodWall.position.set(-3.15, 1.9, -0.95);
  leftWoodWall.rotation.y = Math.PI * 0.29;
  leftWoodWall.receiveShadow = useShadows;
  scene.add(leftWoodWall);

  const rightWoodWall = new THREE.Mesh(track(new THREE.BoxGeometry(3.1, 3.8, 0.14)), woodMat);
  rightWoodWall.position.set(2.55, 1.9, -1.15);
  rightWoodWall.rotation.y = -Math.PI * 0.26;
  rightWoodWall.receiveShadow = useShadows;
  scene.add(rightWoodWall);

  // Subtle warm corner LED strips
  const ledMat = track(new THREE.MeshBasicMaterial({ color: '#ffecd0' }));
  for (const xPos of [-1.86, 1.42]) {
    const strip = new THREE.Mesh(track(new THREE.BoxGeometry(0.048, 3.6, 0.048)), ledMat);
    strip.position.set(xPos, 1.8, -2.16);
    scene.add(strip);
  }

  // Framed galaxy artwork on back brick wall
  const artFrame = new THREE.Mesh(track(new THREE.BoxGeometry(1.78, 0.86, 0.05)), darkTrimMat);
  artFrame.position.set(-0.32, 2.38, -2.15);
  scene.add(artFrame);
  const artCanvas = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.68, 0.76)),
    track(new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.4, emissive: '#2d1510', emissiveIntensity: 0.42 })),
  );
  artCanvas.position.set(-0.32, 2.38, -2.12);
  scene.add(artCanvas);

  // Soft freestanding mirror (no harsh white glare)
  const mirrorGroup = new THREE.Group();
  mirrorGroup.position.set(0.32, 0.88, -1.92);
  mirrorGroup.rotation.y = -0.18;
  const mirrorFrame = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 1.72, 0.05)), darkTrimMat);
  const mirrorGlass = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.60, 1.62)),
    track(new THREE.MeshStandardMaterial({ color: '#7a8391', roughness: 0.42, metalness: 0.32 })),
  );
  mirrorGlass.position.z = 0.028;
  mirrorGroup.add(mirrorFrame, mirrorGlass);
  scene.add(mirrorGroup);

  // Floating wood shelves + books on left wall
  for (const sy of [1.22, 1.64]) {
    const shelf = new THREE.Mesh(track(new THREE.BoxGeometry(1.65, 0.04, 0.24)), darkTrimMat);
    shelf.position.set(-2.55, sy, -0.58);
    shelf.rotation.y = Math.PI * 0.29;
    scene.add(shelf);
    const book = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.18, 0.22, 0.14)),
      track(new THREE.MeshStandardMaterial({ color: sy > 1.4 ? '#2e4a38' : '#732924', roughness: 0.75 })),
    );
    book.position.set(-2.62, sy + 0.13, -0.52);
    book.rotation.y = Math.PI * 0.29;
    scene.add(book);
  }

  // Dark charcoal & walnut lounge chair in bottom-left (replaces blown-out white/yellow GLB!)
  const chair = buildStudioLoungeChair(track, useShadows);
  chair.position.set(-2.05, 0, 0.42);
  chair.rotation.y = 0.78;
  scene.add(chair);

  // Clothing rack on right wall
  const rackGroup = new THREE.Group();
  rackGroup.position.set(1.68, 0, -1.32);
  rackGroup.rotation.y = -Math.PI * 0.26;
  const rackMat = track(new THREE.MeshStandardMaterial({ color: '#17181c', roughness: 0.4, metalness: 0.55 }));
  const topBar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.018, 1.38, 14)), rackMat);
  topBar.rotation.z = Math.PI * 0.5;
  topBar.position.y = 1.56;
  rackGroup.add(topBar);
  for (const sx of [-0.66, 0.66]) {
    const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.018, 1.56, 12)), rackMat);
    post.position.set(sx, 0.78, 0);
    const foot = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.02, 0.48, 10)), rackMat);
    foot.rotation.x = Math.PI * 0.5;
    foot.position.set(sx, 0.02, 0);
    rackGroup.add(post, foot);
  }
  ['#3c4f6e', '#6f7782', '#262b33'].forEach((col, i) => {
    const garment = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.24, 0.78, 0.06)),
      track(new THREE.MeshStandardMaterial({ color: col, roughness: 0.8 })),
    );
    garment.position.set(-0.36 + i * 0.34, 1.12, 0);
    garment.rotation.y = (i - 1) * 0.14;
    rackGroup.add(garment);
  });
  scene.add(rackGroup);

  const elevatorDoor = new THREE.Mesh(track(new THREE.BoxGeometry(0.92, 2.5, 0.08)), steelMat);
  elevatorDoor.position.set(3.48, 1.25, -0.05);
  elevatorDoor.rotation.y = -Math.PI * 0.32;
  scene.add(elevatorDoor);

  // Warm balanced studio lighting (brighter fill on mobile since PMREM env map is skipped to save iOS VRAM)
  const hemiLight = new THREE.HemisphereLight('#fff5e8', '#6b4c38', isMobile ? 1.55 : 0.92);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#fff5e6', isMobile ? 2.1 : 1.62);
  keyLight.position.set(1.8, 3.4, 3.3);
  if (useShadows) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.4;
    keyLight.shadow.camera.far = 10;
    keyLight.shadow.camera.left = -2.2;
    keyLight.shadow.camera.right = 2.2;
    keyLight.shadow.camera.top = 2.4;
    keyLight.shadow.camera.bottom = -0.8;
    keyLight.shadow.bias = -0.0006;
    keyLight.shadow.normalBias = 0.032;
  }
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight('#ffdfb8', 0.96);
  fillLight.position.set(-2.5, 2.1, 2.3);
  scene.add(fillLight);

  const rimLight = new THREE.PointLight('#ffdfad', 2.0, 7.5);
  rimLight.position.set(-0.2, 2.1, -1.6);
  scene.add(rimLight);

  const shadowDisc = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.95, 0.95)),
    track(
      new THREE.MeshBasicMaterial({
        map: track(createContactShadowTexture()),
        transparent: true,
        depthWrite: false,
      }),
    ),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.set(-0.18, 0.004, 0.08);
  scene.add(shadowDisc);

  // -------------------------------------------------------------------------
  // Hero Pivot + Modular 53-Bone Character + Sit Stool
  // -------------------------------------------------------------------------
  const heroPivot = new THREE.Group();
  heroPivot.position.set(-0.18, 0, 0.08);
  scene.add(heroPivot);

  const sitStool = buildStudioSeatStool(track, useShadows);
  sitStool.visible = false;
  heroPivot.add(sitStool);

  let heroHandle: ModularCharacterHandle | null = null;
  let activeConfig: ModularCharacterConfig = { ...options.initialConfig };
  let isLoading = true;
  let loadProgress = 4;
  let loadStage = 'Loading character...';
  let garmentBusy = false;
  let lastError: string | null = null;
  let disposed = false;

  const DEFAULT_YAW = 0.22;
  let targetYaw = DEFAULT_YAW;
  let currentYaw = DEFAULT_YAW;
  let focusMode: RoomCameraFocus = 'full';
  const camPosCurrent = new THREE.Vector3(0.06, 1.44, 3.55);
  const camLookCurrent = new THREE.Vector3(-0.08, 0.90, -0.05);
  let dimmedTarget = false;
  let exposureCurrent = 0.94;

  const emitStatus = () => {
    options.onStatusChange?.({
      loading: isLoading,
      loadProgress,
      loadStage,
      garmentBusy,
      error: lastError,
    });
  };

  const bootModularCharacter = async () => {
    setModularThumbsPaused(true);
    isLoading = true;
    loadProgress = 6;
    loadStage = 'Loading character...';
    lastError = null;
    emitStatus();

    try {
      const bundle = await loadModularBaseBundle((pct, stage) => {
        if (disposed) return;
        loadProgress = pct;
        loadStage = stage;
        emitStatus();
      });
      if (disposed) return;

      const handle = mountModularCharacter(
        bundle,
        activeConfig,
        useShadows,
        (busy) => {
          if (disposed) return;
          garmentBusy = busy;
          emitStatus();
        },
        () => {
          if (disposed) return;
          isLoading = false;
          loadProgress = 100;
          loadStage = 'Ready';
          setModularThumbsPaused(false);
          emitStatus();
        },
      );
      heroPivot.add(handle.root);
      heroHandle = handle;
      loadProgress = 92;
      loadStage = 'Fitting outfit...';
      emitStatus();
    } catch (err) {
      if (disposed) return;
      isLoading = false;
      setModularThumbsPaused(false);
      lastError = err instanceof Error ? err.message : 'Failed to load modular character';
      emitStatus();
    }
  };

  const getDesiredCamera = () => {
    const aspect = Math.max(0.6, container.clientWidth / Math.max(1, container.clientHeight));
    const wideShift = aspect < 1.3 ? 0.0 : 0.14;
    if (focusMode === 'head') {
      return {
        pos: new THREE.Vector3(0.02 + wideShift, 1.50, aspect < 1.1 ? 1.85 : 1.55),
        look: new THREE.Vector3(-0.14 + wideShift * 0.35, 1.47, 0.06),
      };
    }
    if (focusMode === 'bag') {
      return {
        pos: new THREE.Vector3(0.08 + wideShift, 1.28, aspect < 1.1 ? 2.55 : 2.25),
        look: new THREE.Vector3(-0.10 + wideShift * 0.35, 1.08, 0.04),
      };
    }
    if (focusMode === 'shoes') {
      return {
        pos: new THREE.Vector3(0.02 + wideShift, 0.56, 1.85),
        look: new THREE.Vector3(-0.14 + wideShift * 0.35, 0.25, 0.08),
      };
    }
    if (focusMode === 'sit') {
      return {
        pos: new THREE.Vector3(0.55 + wideShift, 1.08, aspect < 1.1 ? 3.2 : 2.75),
        look: new THREE.Vector3(-0.14 + wideShift * 0.3, 0.72, 0.06),
      };
    }
    return {
      pos: new THREE.Vector3(0.08 + wideShift, 1.24, aspect < 1.1 ? 3.95 : 3.32),
      look: new THREE.Vector3(-0.08 + wideShift * 0.3, 0.86, -0.06),
    };
  };

  const resize = () => {
    if (disposed) return;
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const dpr = isSoftwareGl
      ? 1
      : isIOS
        ? Math.min(window.devicePixelRatio || 1, 1.0)
        : Math.min(window.devicePixelRatio || 1, isMobile ? 1.15 : 1.75);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = width / height < 1.1 ? 44 : 38;
    camera.updateProjectionMatrix();
  };

  let contextLost = false;
  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
    lastError = 'Graphics paused by device — tap Retry';
    isLoading = false;
    emitStatus();
  };
  const onContextRestored = () => {
    contextLost = false;
    lastError = null;
    resize();
    if (!heroHandle) {
      void bootModularCharacter();
    } else {
      emitStatus();
    }
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

  const clock = new THREE.Clock();
  resize();
  const initCam = getDesiredCamera();
  camPosCurrent.copy(initCam.pos);
  camLookCurrent.copy(initCam.look);
  camera.position.copy(camPosCurrent);
  camera.lookAt(camLookCurrent);

  if (!isSoftwareGl && !isMobile) renderer.compile(scene, camera);
  void bootModularCharacter();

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

  const tick = () => {
    if (disposed) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.getElapsedTime();

    currentYaw = THREE.MathUtils.damp(currentYaw, targetYaw, 10, dt);
    heroPivot.rotation.y = currentYaw;

    const desired = getDesiredCamera();
    camPosCurrent.x = THREE.MathUtils.damp(camPosCurrent.x, desired.pos.x, 7.5, dt);
    camPosCurrent.y = THREE.MathUtils.damp(camPosCurrent.y, desired.pos.y, 7.5, dt);
    camPosCurrent.z = THREE.MathUtils.damp(camPosCurrent.z, desired.pos.z, 7.5, dt);
    camLookCurrent.x = THREE.MathUtils.damp(camLookCurrent.x, desired.look.x, 7.5, dt);
    camLookCurrent.y = THREE.MathUtils.damp(camLookCurrent.y, desired.look.y, 7.5, dt);
    camLookCurrent.z = THREE.MathUtils.damp(camLookCurrent.z, desired.look.z, 7.5, dt);
    camera.position.copy(camPosCurrent);
    camera.lookAt(camLookCurrent);

    const targetExp = dimmedTarget ? 0.56 : 0.94;
    exposureCurrent = THREE.MathUtils.damp(exposureCurrent, targetExp, 8, dt);
    renderer.toneMappingExposure = exposureCurrent;

    if (!dimmedTarget && heroHandle) {
      heroHandle.update(elapsed, dt);
      sitStool.visible = heroHandle.isSeatVisible();
    }

    if (!contextLost) {
      renderer.render(scene, camera);
    }

    if (contextLost) scheduleNext(250);
    else if (dimmedTarget) scheduleNext(160);
    else if (isMobile) scheduleNext(28);
    else scheduleNext();
  };

  tick();

  return {
    setConfig: (cfg) => {
      activeConfig = { ...cfg };
      heroHandle?.updateConfig(cfg);
    },
    setCameraFocus: (focus) => {
      if (focus === 'bag' && focusMode !== 'bag') {
        targetYaw = Math.PI - 0.34;
      } else if (focus === 'sit' && focusMode !== 'sit') {
        targetYaw = 0.58;
      } else if (focus !== 'bag' && focus !== 'sit' && (focusMode === 'bag' || focusMode === 'sit')) {
        targetYaw = DEFAULT_YAW;
      }
      focusMode = focus;
    },
    setDimmed: (dimmed) => {
      dimmedTarget = dimmed;
    },
    addDragYaw: (deltaRad) => {
      targetYaw += deltaRad;
    },
    resetYaw: () => {
      targetYaw = DEFAULT_YAW;
    },
    retryLoad: () => {
      if (disposed || heroHandle) return;
      void bootModularCharacter();
    },
    resize,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      setModularThumbsPaused(false);
      window.removeEventListener('resize', onWindowResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost, false);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored, false);
      if (frameId !== null) {
        if (isTimeout) window.clearTimeout(frameId);
        else window.cancelAnimationFrame(frameId);
        frameId = null;
      }
      if (heroHandle) {
        heroPivot.remove(heroHandle.root);
        heroHandle.dispose();
        heroHandle = null;
      }
      for (const item of disposables) {
        try { item.dispose(); } catch { /* ignore */ }
      }
      disposables.length = 0;
      scene.environment = null;
      envTarget?.dispose();
      pmrem?.dispose();
      renderer.dispose();
      try {
        renderer.forceContextLoss?.();
      } catch {
        // ignore if already lost
      }
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
