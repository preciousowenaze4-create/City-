import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  DRIVER_AVATAR_PRESETS,
  createAvatarRigController,
  getAvatarPresetById,
  loadAvatarGltfCached,
  type AvatarRigController,
} from './driverAvatars';

export interface CharacterRoomHandle {
  setAvatarId: (avatarId: string) => void;
  setDimmed: (dimmed: boolean) => void;
  addDragYaw: (deltaRad: number) => void;
  resetYaw: () => void;
  resize: () => void;
  dispose: () => void;
}

export interface CharacterRoomOptions {
  onLoadingChange?: (loadingAvatarId: string | null) => void;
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

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createBrickTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRandom(4109);

  ctx.fillStyle = '#241a15';
  ctx.fillRect(0, 0, size, size);

  const rows = 12;
  const cols = 6;
  const brickH = size / rows;
  const brickW = size / cols;
  const mortar = 2;

  const palette = [
    [102, 52, 38],
    [88, 44, 33],
    [116, 61, 43],
    [72, 38, 29],
    [56, 33, 27],
    [126, 68, 48],
    [94, 49, 36],
  ];

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (brickW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const base = palette[Math.floor(rand() * palette.length)];
      const jitter = (rand() - 0.5) * 18;
      const cr = Math.max(24, Math.min(165, Math.round(base[0] + jitter)));
      const cg = Math.max(16, Math.min(115, Math.round(base[1] + jitter * 0.6)));
      const cb = Math.max(12, Math.min(95, Math.round(base[2] + jitter * 0.5)));

      const x = c * brickW + offset + mortar * 0.5;
      const y = r * brickH + mortar * 0.5;
      const w = brickW - mortar;
      const h = brickH - mortar;

      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctx.fillRect(x, y, w, h);

      ctx.fillStyle = 'rgba(255,215,180,0.06)';
      ctx.fillRect(x, y, w, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(x, y + h - 3, w, 3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.4, 2.2);
  return tex;
}

function createWoodPlankTexture(opts: {
  vertical: boolean;
  seed: number;
  baseRgb: [number, number, number];
  planks: number;
  repeatX: number;
  repeatY: number;
}): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRandom(opts.seed);
  const [br, bg, bb] = opts.baseRgb;

  const plankSpan = size / opts.planks;
  for (let i = 0; i < opts.planks; i++) {
    const shift = (rand() - 0.5) * 26;
    const r = Math.max(18, Math.min(235, Math.round(br + shift)));
    const g = Math.max(14, Math.min(200, Math.round(bg + shift * 0.8)));
    const b = Math.max(10, Math.min(165, Math.round(bb + shift * 0.6)));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    if (opts.vertical) {
      ctx.fillRect(i * plankSpan, 0, plankSpan, size);
    } else {
      ctx.fillRect(0, i * plankSpan, size, plankSpan);
    }

    for (let s = 0; s < 8; s++) {
      const alpha = 0.03 + rand() * 0.06;
      ctx.fillStyle = rand() > 0.45 ? `rgba(28,14,4,${alpha})` : `rgba(255,220,170,${alpha * 0.55})`;
      const pos = i * plankSpan + rand() * plankSpan;
      const thick = 0.8 + rand() * 1.8;
      if (opts.vertical) {
        ctx.fillRect(pos, 0, thick, size);
      } else {
        ctx.fillRect(0, pos, size, thick);
      }
    }

    ctx.fillStyle = 'rgba(20,10,4,0.42)';
    if (opts.vertical) {
      ctx.fillRect(i * plankSpan, 0, 1.5, size);
    } else {
      ctx.fillRect(0, i * plankSpan, size, 1.5);
      const jointX = (i * 89 + Math.floor(rand() * 48)) % size;
      ctx.fillRect(jointX, i * plankSpan, 1.5, plankSpan);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(opts.repeatX, opts.repeatY);
  return tex;
}

function createNebulaArtTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRandom(8821);

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#070812');
  bg.addColorStop(0.5, '#100c1a');
  bg.addColorStop(1, '#06070f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const clouds: Array<[number, number, number, string]> = [
    [84, 66, 69, 'rgba(186,88,62,0.55)'],
    [74, 59, 46, 'rgba(240,152,104,0.55)'],
    [96, 76, 54, 'rgba(128,74,142,0.48)'],
    [83, 67, 24, 'rgba(255,214,176,0.68)'],
    [196, 99, 36, 'rgba(130,118,176,0.42)'],
    [197, 99, 14, 'rgba(232,206,245,0.62)'],
  ];
  for (const [cx, cy, rad, color] of clouds) {
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, rad);
    g.addColorStop(0, color);
    g.addColorStop(0.55, color.replace(/0\.\d+\)$/, '0.18)'));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(255,250,245,${0.35 + rand() * 0.65})`;
    ctx.beginPath();
    ctx.arc(rand() * w, rand() * h, 0.4 + rand() * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.58)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = useShadows;
  if (useShadows) {
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const maxAniso = isSoftwareGl || isMobile ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x16110d);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  const envTarget = pmrem.fromScene(envScene, 0.04);
  envScene.dispose();
  scene.environment = envTarget.texture;

  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 35);

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Lightweight procedural loft materials (256px textures for fast startup & crisp framing)
  const brickTex = track(createBrickTexture());
  brickTex.anisotropy = maxAniso;
  const oakTex = track(
    createWoodPlankTexture({
      vertical: true,
      seed: 1207,
      baseRgb: [164, 108, 58],
      planks: 14,
      repeatX: 2.2,
      repeatY: 1.0,
    }),
  );
  oakTex.anisotropy = maxAniso;
  const floorTex = track(
    createWoodPlankTexture({
      vertical: false,
      seed: 3391,
      baseRgb: [108, 72, 44],
      planks: 10,
      repeatX: 3.0,
      repeatY: 3.0,
    }),
  );
  floorTex.anisotropy = maxAniso;
  const artTex = track(createNebulaArtTexture());
  artTex.anisotropy = maxAniso;
  const shadowTex = track(createContactShadowTexture());

  const brickMat = track(
    new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.9, metalness: 0.02, envMapIntensity: 0.25 }),
  );
  const oakMat = track(
    new THREE.MeshStandardMaterial({ map: oakTex, roughness: 0.72, metalness: 0.02, envMapIntensity: 0.35 }),
  );
  const floorMat = track(
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.56, metalness: 0.04, envMapIntensity: 0.42 }),
  );
  const darkWoodMat = track(
    new THREE.MeshStandardMaterial({ color: 0x3a2314, roughness: 0.74, metalness: 0.04, envMapIntensity: 0.3 }),
  );
  const blackMetalMat = track(
    new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.42, metalness: 0.65, envMapIntensity: 0.55 }),
  );
  const ledStripMat = track(new THREE.MeshBasicMaterial({ color: 0xfff4d4 }));

  const bayHalfW = 1.68;
  const backZ = -1.72;
  const wallH = 3.5;

  const floor = new THREE.Mesh(track(new THREE.PlaneGeometry(11, 10)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = useShadows;
  scene.add(floor);

  const ceiling = new THREE.Mesh(
    track(new THREE.PlaneGeometry(11, 10)),
    track(new THREE.MeshStandardMaterial({ color: 0x1e1813, roughness: 0.95 })),
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = wallH;
  scene.add(ceiling);

  const backWall = new THREE.Mesh(track(new THREE.PlaneGeometry(bayHalfW * 2 + 0.1, wallH)), brickMat);
  backWall.position.set(0, wallH * 0.5, backZ);
  backWall.receiveShadow = useShadows;
  scene.add(backWall);

  const sideWallDepth = 3.6;
  const sideWallGeo = track(new THREE.BoxGeometry(0.12, wallH, sideWallDepth));
  const leftWoodWall = new THREE.Mesh(sideWallGeo, oakMat);
  leftWoodWall.position.set(-bayHalfW - 0.04, wallH * 0.5, backZ + sideWallDepth * 0.5);
  leftWoodWall.receiveShadow = useShadows;
  scene.add(leftWoodWall);

  const rightWoodWall = new THREE.Mesh(sideWallGeo, oakMat);
  rightWoodWall.position.set(bayHalfW + 0.04, wallH * 0.5, backZ + sideWallDepth * 0.5);
  rightWoodWall.receiveShadow = useShadows;
  scene.add(rightWoodWall);

  const outerBrickGeo = track(new THREE.PlaneGeometry(3.2, wallH));
  const rightOuterBrick = new THREE.Mesh(outerBrickGeo, brickMat);
  rightOuterBrick.position.set(bayHalfW + 1.65, wallH * 0.5, backZ + sideWallDepth - 0.02);
  scene.add(rightOuterBrick);

  const leftOuterBrick = new THREE.Mesh(outerBrickGeo, brickMat);
  leftOuterBrick.position.set(-bayHalfW - 1.65, wallH * 0.5, backZ + sideWallDepth - 0.02);
  scene.add(leftOuterBrick);

  const ledGeo = track(new THREE.BoxGeometry(0.032, wallH, 0.032));
  const leftLed = new THREE.Mesh(ledGeo, ledStripMat);
  leftLed.position.set(-bayHalfW + 0.02, wallH * 0.5, backZ + 0.02);
  scene.add(leftLed);

  const rightLed = new THREE.Mesh(ledGeo, ledStripMat);
  rightLed.position.set(bayHalfW - 0.02, wallH * 0.5, backZ + 0.02);
  scene.add(rightLed);

  const artFrame = new THREE.Mesh(track(new THREE.BoxGeometry(1.56, 0.96, 0.04)), blackMetalMat);
  artFrame.position.set(-0.22, 2.28, backZ + 0.03);
  scene.add(artFrame);

  const artCanvas = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.48, 0.88)),
    track(new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.48, metalness: 0.05 })),
  );
  artCanvas.position.set(-0.22, 2.28, backZ + 0.052);
  scene.add(artCanvas);

  const mirrorFrame = new THREE.Mesh(track(new THREE.BoxGeometry(0.54, 1.56, 0.04)), blackMetalMat);
  mirrorFrame.position.set(0.24, 0.78, backZ + 0.04);
  scene.add(mirrorFrame);
  const mirrorFace = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.50, 1.52)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0xe9e6df,
        roughness: 0.22,
        metalness: 0.12,
        envMapIntensity: 0.65,
      }),
    ),
  );
  mirrorFace.position.set(0.24, 0.78, backZ + 0.062);
  scene.add(mirrorFace);

  const shelfGeo = track(new THREE.BoxGeometry(0.28, 0.045, 2.2));
  for (const sy of [0.68, 1.24, 1.78]) {
    const shelf = new THREE.Mesh(shelfGeo, darkWoodMat);
    shelf.position.set(-bayHalfW + 0.16, sy, -0.35);
    scene.add(shelf);
  }
  const bookMats = [0x2c423f, 0x3b2f2f, 0x222731, 0x4b3b2c].map((c) =>
    track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.78 })),
  );
  const bookSpecs: Array<[number, number, number, number, number, number]> = [
    [0.72, 0.28, 0.18, 0.04, 0.28, 0],
    [0.76, 0.25, 0.16, 0.036, 0.24, 1],
    [1.28, -0.52, 0.19, 0.038, 0.28, 2],
    [1.38, 0.42, 0.15, 0.22, 0.05, 3],
    [1.38, 0.49, 0.15, 0.20, 0.045, 0],
  ];
  for (const [by, bz, bw, bh, bd, ci] of bookSpecs) {
    const book = new THREE.Mesh(track(new THREE.BoxGeometry(bw, bh, bd)), bookMats[ci]);
    book.position.set(-bayHalfW + 0.16, by, bz);
    scene.add(book);
  }

  // Right wall clothing rack
  const rack = new THREE.Group();
  rack.position.set(bayHalfW - 0.36, 0, -0.38);
  rack.rotation.y = -Math.PI / 2;
  scene.add(rack);

  const rackW = 1.48;
  const rackH = 1.44;
  const cornerR = 0.09;
  const tubeR = 0.022;

  const postGeo = track(new THREE.CylinderGeometry(tubeR, tubeR, rackH - cornerR, 8));
  const leftPost = new THREE.Mesh(postGeo, blackMetalMat);
  leftPost.position.set(-rackW * 0.5, (rackH - cornerR) * 0.5 + 0.04, 0);
  rack.add(leftPost);
  const rightPost = new THREE.Mesh(postGeo, blackMetalMat);
  rightPost.position.set(rackW * 0.5, (rackH - cornerR) * 0.5 + 0.04, 0);
  rack.add(rightPost);

  const topBar = new THREE.Mesh(
    track(new THREE.CylinderGeometry(tubeR, tubeR, rackW - cornerR * 2, 8)),
    blackMetalMat,
  );
  topBar.rotation.z = Math.PI / 2;
  topBar.position.set(0, rackH + 0.04, 0);
  rack.add(topBar);

  const elbowGeo = track(new THREE.TorusGeometry(cornerR, tubeR, 8, 10, Math.PI / 2));
  const elbowR = new THREE.Mesh(elbowGeo, blackMetalMat);
  elbowR.position.set(rackW * 0.5 - cornerR, rackH - cornerR + 0.04, 0);
  rack.add(elbowR);
  const elbowL = new THREE.Mesh(elbowGeo, blackMetalMat);
  elbowL.rotation.z = Math.PI / 2;
  elbowL.position.set(-rackW * 0.5 + cornerR, rackH - cornerR + 0.04, 0);
  rack.add(elbowL);

  const bottomBar = new THREE.Mesh(
    track(new THREE.BoxGeometry(rackW + 0.08, 0.045, 0.24)),
    blackMetalMat,
  );
  bottomBar.position.set(0, 0.06, 0);
  rack.add(bottomBar);

  const footGeo = track(new THREE.BoxGeometry(0.055, 0.08, 0.42));
  const footL = new THREE.Mesh(footGeo, blackMetalMat);
  footL.position.set(-rackW * 0.5 - 0.02, 0.04, 0);
  rack.add(footL);
  const footR = new THREE.Mesh(footGeo, blackMetalMat);
  footR.position.set(rackW * 0.5 + 0.02, 0.04, 0);
  rack.add(footR);

  const hangerArmGeo = track(new THREE.BoxGeometry(0.22, 0.018, 0.014));
  const hangerHookGeo = track(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 6));
  for (const hx of [-0.46, -0.17, 0.16, 0.48]) {
    const hook = new THREE.Mesh(hangerHookGeo, blackMetalMat);
    hook.position.set(hx, rackH + 0.01, 0);
    rack.add(hook);
    const armL = new THREE.Mesh(hangerArmGeo, blackMetalMat);
    armL.position.set(hx - 0.08, rackH - 0.045, 0);
    armL.rotation.z = 0.42;
    rack.add(armL);
    const armR = new THREE.Mesh(hangerArmGeo, blackMetalMat);
    armR.position.set(hx + 0.08, rackH - 0.045, 0);
    armR.rotation.z = -0.42;
    rack.add(armR);
  }

  const garmentSpecs: Array<[number, number, number, number, number, number]> = [
    [-0.46, rackH - 0.34, 0.14, 0.48, 0.08, 0x2f4356],
    [-0.17, rackH - 0.42, 0.25, 0.72, 0.10, 0x555b63],
    [0.16, rackH - 0.43, 0.26, 0.74, 0.11, 0x1d2530],
  ];
  for (const [gx, gy, gw, gh, gd, color] of garmentSpecs) {
    const gMat = track(
      new THREE.MeshStandardMaterial({ color, roughness: 0.84, metalness: 0.02, envMapIntensity: 0.3 }),
    );
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(gw, gh, gd)), gMat);
    mesh.position.set(gx, gy, 0);
    rack.add(mesh);
  }

  const boxBottom = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.46, 0.12, 0.28)),
    track(new THREE.MeshStandardMaterial({ color: 0x3f4e3d, roughness: 0.82 })),
  );
  boxBottom.position.set(0.10, 0.145, 0);
  rack.add(boxBottom);

  const boxTop = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.42, 0.10, 0.26)),
    track(new THREE.MeshStandardMaterial({ color: 0x767a80, roughness: 0.78 })),
  );
  boxTop.position.set(0.08, 0.255, 0);
  boxTop.rotation.y = 0.06;
  rack.add(boxTop);

  // Soft contact shadow directly under character's feet (fast & looks clean without mobile shadow maps)
  const contactShadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.18, 1.18)),
    track(new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.004;
  scene.add(contactShadow);

  // Fast 3-light studio rig (keeps mobile GPU load minimal while staying warm & crisp)
  const hemi = new THREE.HemisphereLight(0xffe9cc, 0x3b2c20, isMobile ? 1.05 : 0.82);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff1dc, isMobile ? 2.15 : 1.95);
  keyLight.position.set(-1.6, 3.0, 2.8);
  if (useShadows) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 10;
    keyLight.shadow.camera.left = -2.0;
    keyLight.shadow.camera.right = 2.0;
    keyLight.shadow.camera.top = 2.4;
    keyLight.shadow.camera.bottom = -0.4;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xcbe0ff, 0.68);
  rimLight.position.set(1.5, 2.4, -1.4);
  scene.add(rimLight);

  if (!isMobile) {
    const leftGlow = new THREE.PointLight(0xffcf84, 2.2, 4.2, 1.4);
    leftGlow.position.set(-bayHalfW + 0.35, 1.55, backZ + 0.35);
    scene.add(leftGlow);

    const rightGlow = new THREE.PointLight(0xffcf84, 2.2, 4.2, 1.4);
    rightGlow.position.set(bayHalfW - 0.35, 1.55, backZ + 0.35);
    scene.add(rightGlow);
  }

  // Character pivot with cached mounted clones so switching avatars is instant (0 ms, no re-clone)
  const avatarPivot = new THREE.Group();
  avatarPivot.position.set(-0.04, 0, 0);
  scene.add(avatarPivot);

  interface MountedAvatarEntry {
    clone: THREE.Object3D;
    rig: AvatarRigController;
  }
  const mountedCache = new Map<string, MountedAvatarEntry>();

  const DEFAULT_YAW = 0.16;
  let targetYaw = DEFAULT_YAW;
  let currentYaw = DEFAULT_YAW;
  let dimmedTarget = false;
  let exposureCurrent = 1.08;

  let activeAvatarId: string | null = null;
  let activeRig: AvatarRigController | null = null;
  let loadSeq = 0;
  let disposed = false;
  let preloadTimer: number | null = null;
  let needsDimmedStaticRender = true;

  const showMountedEntry = (presetId: string, entry: MountedAvatarEntry) => {
    mountedCache.forEach((other, id) => {
      other.clone.visible = id === presetId;
    });
    activeAvatarId = presetId;
    activeRig = entry.rig;
    entry.rig.applyStandingIdle(clock.getElapsedTime());
    needsDimmedStaticRender = true;
  };

  const ensureMountedEntry = async (presetId: string): Promise<MountedAvatarEntry | null> => {
    const cached = mountedCache.get(presetId);
    if (cached) return cached;
    const gltf = await loadAvatarGltfCached(presetId);
    if (disposed) return null;
    const doubleCheck = mountedCache.get(presetId);
    if (doubleCheck) return doubleCheck;
    const clone = SkeletonUtils.clone(gltf.scene);
    clone.visible = false;
    clone.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = useShadows;
        mesh.receiveShadow = useShadows;
        mesh.frustumCulled = false;
      }
    });
    avatarPivot.add(clone);
    const rig = createAvatarRigController(clone);
    rig.applyStandingIdle(0);
    const entry: MountedAvatarEntry = { clone, rig };
    mountedCache.set(presetId, entry);
    return entry;
  };

  const setAvatarId = (avatarId: string) => {
    const preset = getAvatarPresetById(avatarId);
    if (preset.id === activeAvatarId && mountedCache.has(preset.id)) {
      options?.onLoadingChange?.(null);
      return;
    }

    const cached = mountedCache.get(preset.id);
    if (cached) {
      loadSeq++;
      showMountedEntry(preset.id, cached);
      options?.onLoadingChange?.(null);
      return;
    }

    const seq = ++loadSeq;
    options?.onLoadingChange?.(preset.id);
    void ensureMountedEntry(preset.id)
      .then((entry) => {
        if (disposed || seq !== loadSeq || !entry) return;
        showMountedEntry(preset.id, entry);
        options?.onLoadingChange?.(null);
      })
      .catch(() => {
        if (!disposed && seq === loadSeq) {
          options?.onLoadingChange?.(null);
        }
      });
  };

  // Gently preload remaining avatars one-by-one during idle time so tapping them feels instant
  const scheduleBackgroundPreload = (startId: string) => {
    if (isSoftwareGl) return;
    const queue = DRIVER_AVATAR_PRESETS.map((p) => p.id).filter((id) => id !== startId);
    let idx = 0;
    const step = () => {
      if (disposed || idx >= queue.length) return;
      const nextId = queue[idx++];
      if (mountedCache.has(nextId)) {
        preloadTimer = window.setTimeout(step, 120);
        return;
      }
      // Only fetch/parse the GLB into cache (do not clone/upload on main thread until selected on mobile)
      void loadAvatarGltfCached(nextId)
        .then(() => (isMobile ? null : ensureMountedEntry(nextId)))
        .catch(() => null)
        .finally(() => {
          if (!disposed) {
            preloadTimer = window.setTimeout(step, isMobile ? 900 : 450);
          }
        });
    };
    preloadTimer = window.setTimeout(step, isMobile ? 1600 : 800);
  };

  const resize = () => {
    if (disposed) return;
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const aspect = width / height;
    const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.15 : 1.5);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.aspect = aspect;

    if (aspect < 1.0) {
      camera.fov = 44;
      const dist = 3.95 / Math.max(0.62, aspect);
      camera.position.set(0.18, 1.06, Math.min(5.2, dist));
      camera.lookAt(-0.14, 0.88, 0);
    } else {
      camera.fov = 38;
      camera.position.set(-0.36, 1.12, aspect > 1.9 ? 3.55 : 3.85);
      camera.lookAt(0.06, 0.89, -0.05);
    }
    camera.updateProjectionMatrix();
    needsDimmedStaticRender = true;
  };

  const clock = new THREE.Clock();
  resize();
  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }
  const initialPreset = getAvatarPresetById(initialAvatarId);
  setAvatarId(initialPreset.id);
  scheduleBackgroundPreload(initialPreset.id);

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
    avatarPivot.rotation.y = currentYaw;

    const targetExp = dimmedTarget ? 0.62 : 1.08;
    exposureCurrent = THREE.MathUtils.damp(exposureCurrent, targetExp, 8, dt);
    renderer.toneMappingExposure = exposureCurrent;

    // While the Sign In / Sign Up overlay is open and faded, avoid churning GPU every frame
    const settledDimmed =
      dimmedTarget &&
      !needsDimmedStaticRender &&
      Math.abs(exposureCurrent - prevExp) < 0.002 &&
      Math.abs(currentYaw - prevYaw) < 0.001;

    if (!settledDimmed) {
      if (activeRig && !dimmedTarget) {
        activeRig.applyStandingIdle(elapsed);
      }
      renderer.render(scene, camera);
      needsDimmedStaticRender = false;
    }

    if (settledDimmed) {
      scheduleNext(180);
    } else if (isSoftwareGl) {
      scheduleAfterDraw(tick);
    } else if (isMobile) {
      // Smooth 30fps cap on mobile dressing room leaves plenty of CPU/GPU headroom for instant taps
      scheduleNext(30);
    } else {
      scheduleNext();
    }
  };

  tick();

  return {
    setAvatarId,
    setDimmed: (dimmed: boolean) => {
      if (dimmedTarget !== dimmed) {
        dimmedTarget = dimmed;
        needsDimmedStaticRender = true;
      }
    },
    addDragYaw: (deltaRad: number) => {
      targetYaw += deltaRad;
      needsDimmedStaticRender = true;
    },
    resetYaw: () => {
      targetYaw = DEFAULT_YAW;
      needsDimmedStaticRender = true;
    },
    resize,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      loadSeq++;
      window.removeEventListener('resize', onWindowResize);
      if (preloadTimer !== null) {
        window.clearTimeout(preloadTimer);
        preloadTimer = null;
      }
      if (frameId !== null) {
        if (isTimeout) {
          window.clearTimeout(frameId);
        } else {
          window.cancelAnimationFrame(frameId);
        }
        frameId = null;
      }
      // Detach all shared cached avatar clones BEFORE disposing room GPU resources
      mountedCache.forEach((entry) => {
        avatarPivot.remove(entry.clone);
      });
      mountedCache.clear();
      activeRig = null;
      activeAvatarId = null;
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
