import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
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
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRandom(4109);

  // Dark aged mortar base
  ctx.fillStyle = '#241a15';
  ctx.fillRect(0, 0, size, size);

  const rows = 16;
  const cols = 8;
  const brickH = size / rows;
  const brickW = size / cols;
  const mortar = 3;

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

      // Subtle brick top highlight & soot bottom edge
      ctx.fillStyle = 'rgba(255,215,180,0.06)';
      ctx.fillRect(x, y, w, 3);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(x, y + h - 4, w, 4);

      // Fine surface speckles
      for (let k = 0; k < 6; k++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(210,160,120,0.06)';
        ctx.fillRect(x + rand() * w, y + rand() * h, 2 + rand() * 5, 1 + rand() * 3);
      }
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
  const size = 512;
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

    // Fine wood grain streaks
    for (let s = 0; s < 14; s++) {
      const alpha = 0.03 + rand() * 0.07;
      ctx.fillStyle = rand() > 0.45 ? `rgba(28,14,4,${alpha})` : `rgba(255,220,170,${alpha * 0.55})`;
      const pos = i * plankSpan + rand() * plankSpan;
      const thick = 0.8 + rand() * 2.2;
      if (opts.vertical) {
        ctx.fillRect(pos, 0, thick, size);
      } else {
        ctx.fillRect(0, pos, size, thick);
      }
    }

    // Subtle knot dots on vertical oak wall planks
    if (opts.vertical && rand() > 0.45) {
      ctx.fillStyle = 'rgba(42,22,8,0.22)';
      ctx.beginPath();
      ctx.ellipse(
        i * plankSpan + plankSpan * (0.3 + rand() * 0.4),
        rand() * size,
        2.5,
        6 + rand() * 5,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }

    // Plank seam line
    ctx.fillStyle = 'rgba(20,10,4,0.42)';
    if (opts.vertical) {
      ctx.fillRect(i * plankSpan, 0, 2, size);
    } else {
      ctx.fillRect(0, i * plankSpan, size, 2);
      // Staggered cross-joint for hardwood floor
      const jointX = ((i * 173 + Math.floor(rand() * 90)) % size);
      ctx.fillRect(jointX, i * plankSpan, 2, plankSpan);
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
  const w = 512;
  const h = 320;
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

  // Soft swirling main warm nebula cloud
  const clouds: Array<[number, number, number, string]> = [
    [168, 132, 138, 'rgba(186,88,62,0.55)'],
    [148, 118, 92, 'rgba(240,152,104,0.55)'],
    [192, 152, 108, 'rgba(128,74,142,0.48)'],
    [166, 134, 48, 'rgba(255,214,176,0.68)'],
    [392, 198, 72, 'rgba(130,118,176,0.42)'],
    [394, 198, 28, 'rgba(232,206,245,0.62)'],
  ];
  for (const [cx, cy, rad, color] of clouds) {
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad);
    g.addColorStop(0, color);
    g.addColorStop(0.55, color.replace(/0\.\d+\)$/, '0.18)'));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dark cosmic dust streaks inside main nebula
  for (let i = 0; i < 18; i++) {
    ctx.strokeStyle = `rgba(12,8,16,${0.18 + rand() * 0.25})`;
    ctx.lineWidth = 4 + rand() * 8;
    ctx.beginPath();
    const ang = rand() * Math.PI * 2;
    const dist = 18 + rand() * 64;
    ctx.arc(168, 134, dist, ang, ang + 0.7 + rand() * 0.9);
    ctx.stroke();
  }

  // Crisp pinprick stars
  for (let i = 0; i < 220; i++) {
    const sx = rand() * w;
    const sy = rand() * h;
    const sr = 0.5 + rand() * 1.4;
    ctx.fillStyle = `rgba(255,250,245,${0.35 + rand() * 0.65})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.52)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.26)');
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
): CharacterRoomHandle {
  const isSoftwareGl = detectSoftwareGl();
  const isMobile = typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const maxAniso = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy());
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

  // Procedural loft materials
  const brickTex = track(createBrickTexture());
  brickTex.anisotropy = maxAniso;
  const oakTex = track(
    createWoodPlankTexture({
      vertical: true,
      seed: 1207,
      baseRgb: [164, 108, 58],
      planks: 16,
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
    new THREE.MeshStandardMaterial({
      map: brickTex,
      roughness: 0.9,
      metalness: 0.02,
      envMapIntensity: 0.25,
    }),
  );
  const oakMat = track(
    new THREE.MeshStandardMaterial({
      map: oakTex,
      roughness: 0.72,
      metalness: 0.02,
      envMapIntensity: 0.35,
    }),
  );
  const floorMat = track(
    new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.56,
      metalness: 0.04,
      envMapIntensity: 0.42,
    }),
  );
  const darkWoodMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3a2314,
      roughness: 0.74,
      metalness: 0.04,
      envMapIntensity: 0.3,
    }),
  );
  const blackMetalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x17181b,
      roughness: 0.42,
      metalness: 0.65,
      envMapIntensity: 0.55,
    }),
  );
  const ledStripMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xfff4d4,
    }),
  );

  // Room architecture (warm loft dressing bay)
  const bayHalfW = 1.68;
  const backZ = -1.72;
  const wallH = 3.5;

  const floor = new THREE.Mesh(track(new THREE.PlaneGeometry(11, 10)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = !isSoftwareGl;
  scene.add(floor);

  const ceiling = new THREE.Mesh(
    track(new THREE.PlaneGeometry(11, 10)),
    track(new THREE.MeshStandardMaterial({ color: 0x1e1813, roughness: 0.95 })),
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = wallH;
  scene.add(ceiling);

  // Recessed exposed brick back wall
  const backWall = new THREE.Mesh(track(new THREE.PlaneGeometry(bayHalfW * 2 + 0.1, wallH)), brickMat);
  backWall.position.set(0, wallH * 0.5, backZ);
  backWall.receiveShadow = !isSoftwareGl;
  scene.add(backWall);

  // Left & right honey-oak vertical wood plank side walls
  const sideWallDepth = 3.6;
  const leftWoodWall = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, wallH, sideWallDepth)), oakMat);
  leftWoodWall.position.set(-bayHalfW - 0.04, wallH * 0.5, backZ + sideWallDepth * 0.5);
  leftWoodWall.receiveShadow = !isSoftwareGl;
  scene.add(leftWoodWall);

  const rightWoodWall = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, wallH, sideWallDepth)), oakMat);
  rightWoodWall.position.set(bayHalfW + 0.04, wallH * 0.5, backZ + sideWallDepth * 0.5);
  rightWoodWall.receiveShadow = !isSoftwareGl;
  scene.add(rightWoodWall);

  // Outer dark brick wing walls beyond wood panels (prevents any void on ultrawide screens)
  const rightOuterBrick = new THREE.Mesh(track(new THREE.PlaneGeometry(3.2, wallH)), brickMat);
  rightOuterBrick.position.set(bayHalfW + 1.65, wallH * 0.5, backZ + sideWallDepth - 0.02);
  scene.add(rightOuterBrick);

  const leftOuterBrick = new THREE.Mesh(track(new THREE.PlaneGeometry(3.2, wallH)), brickMat);
  leftOuterBrick.position.set(-bayHalfW - 1.65, wallH * 0.5, backZ + sideWallDepth - 0.02);
  scene.add(leftOuterBrick);

  // Warm vertical LED corner glow strips tucked at brick-to-wood seams
  const ledGeo = track(new THREE.BoxGeometry(0.032, wallH, 0.032));
  const leftLed = new THREE.Mesh(ledGeo, ledStripMat);
  leftLed.position.set(-bayHalfW + 0.02, wallH * 0.5, backZ + 0.02);
  scene.add(leftLed);

  const rightLed = new THREE.Mesh(ledGeo, ledStripMat);
  rightLed.position.set(bayHalfW - 0.02, wallH * 0.5, backZ + 0.02);
  scene.add(rightLed);

  // Framed nebula galaxy canvas art on back brick wall
  const artFrame = new THREE.Mesh(track(new THREE.BoxGeometry(1.56, 0.96, 0.04)), blackMetalMat);
  artFrame.position.set(-0.22, 2.28, backZ + 0.03);
  scene.add(artFrame);

  const artCanvas = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.48, 0.88)),
    track(new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.48, metalness: 0.05 })),
  );
  artCanvas.position.set(-0.22, 2.28, backZ + 0.052);
  scene.add(artCanvas);

  // Tall matte white minimalist mirror panel leaning behind character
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

  // Left wall: 3 floating dark walnut shelves with stacked books
  const shelfGeo = track(new THREE.BoxGeometry(0.28, 0.045, 2.2));
  const shelfHeights = [0.68, 1.24, 1.78];
  for (const sy of shelfHeights) {
    const shelf = new THREE.Mesh(shelfGeo, darkWoodMat);
    shelf.position.set(-bayHalfW + 0.16, sy, -0.35);
    shelf.castShadow = !isSoftwareGl;
    shelf.receiveShadow = !isSoftwareGl;
    scene.add(shelf);
  }
  const bookColors = [0x2c423f, 0x3b2f2f, 0x222731, 0x4b3b2c];
  const bookSpecs: Array<[number, number, number, number, number, number]> = [
    [0.72, 0.28, 0.18, 0.04, 0.28, 0],
    [0.76, 0.25, 0.16, 0.036, 0.24, 1],
    [1.28, -0.52, 0.19, 0.038, 0.28, 2],
    [1.38, 0.42, 0.15, 0.22, 0.05, 3],
    [1.38, 0.49, 0.15, 0.20, 0.045, 0],
  ];
  for (const [by, bz, bw, bh, bd, ci] of bookSpecs) {
    const book = new THREE.Mesh(
      track(new THREE.BoxGeometry(bw, bh, bd)),
      track(new THREE.MeshStandardMaterial({ color: bookColors[ci], roughness: 0.78 })),
    );
    book.position.set(-bayHalfW + 0.16, by, bz);
    scene.add(book);
  }

  // Right wall: black tubular metal clothing rack with garments & stacked boxes
  const rack = new THREE.Group();
  rack.position.set(bayHalfW - 0.36, 0, -0.38);
  rack.rotation.y = -Math.PI / 2;
  scene.add(rack);

  const rackW = 1.48;
  const rackH = 1.44;
  const cornerR = 0.09;
  const tubeR = 0.022;

  const postGeo = track(new THREE.CylinderGeometry(tubeR, tubeR, rackH - cornerR, 12));
  const leftPost = new THREE.Mesh(postGeo, blackMetalMat);
  leftPost.position.set(-rackW * 0.5, (rackH - cornerR) * 0.5 + 0.04, 0);
  rack.add(leftPost);
  const rightPost = new THREE.Mesh(postGeo, blackMetalMat);
  rightPost.position.set(rackW * 0.5, (rackH - cornerR) * 0.5 + 0.04, 0);
  rack.add(rightPost);

  const topBar = new THREE.Mesh(
    track(new THREE.CylinderGeometry(tubeR, tubeR, rackW - cornerR * 2, 12)),
    blackMetalMat,
  );
  topBar.rotation.z = Math.PI / 2;
  topBar.position.set(0, rackH + 0.04, 0);
  rack.add(topBar);

  const elbowGeo = track(new THREE.TorusGeometry(cornerR, tubeR, 10, 14, Math.PI / 2));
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

  // Hangers & tailored hanging garments
  const hangerPositions = [-0.46, -0.17, 0.16, 0.48];
  const hangerArmGeo = track(new THREE.BoxGeometry(0.22, 0.018, 0.014));
  const hangerHookGeo = track(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 8));
  for (const hx of hangerPositions) {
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

  // Folded blue denim / scarf, grey jacket, dark navy blazer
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
    mesh.castShadow = !isSoftwareGl;
    rack.add(mesh);
  }

  // Two stacked matte storage boxes on rack base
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

  // Soft contact shadow directly under character's feet
  const contactShadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.18, 1.18)),
    track(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
      }),
    ),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.004;
  scene.add(contactShadow);

  // Warm studio-loft lighting matching reference
  const hemi = new THREE.HemisphereLight(0xffe9cc, 0x3b2c20, 0.78);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.95);
  keyLight.position.set(-1.6, 3.0, 2.8);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 10;
    keyLight.shadow.camera.left = -2.2;
    keyLight.shadow.camera.right = 2.2;
    keyLight.shadow.camera.top = 2.6;
    keyLight.shadow.camera.bottom = -0.6;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xcbe0ff, 0.62);
  rimLight.position.set(1.5, 2.4, -1.4);
  scene.add(rimLight);

  const leftGlow = new THREE.PointLight(0xffcf84, 2.6, 4.4, 1.4);
  leftGlow.position.set(-bayHalfW + 0.35, 1.55, backZ + 0.35);
  scene.add(leftGlow);

  const rightGlow = new THREE.PointLight(0xffcf84, 2.6, 4.4, 1.4);
  rightGlow.position.set(bayHalfW - 0.35, 1.55, backZ + 0.35);
  scene.add(rightGlow);

  // Character pivot
  const avatarPivot = new THREE.Group();
  avatarPivot.position.set(-0.04, 0, 0);
  scene.add(avatarPivot);

  const DEFAULT_YAW = 0.16;
  let targetYaw = DEFAULT_YAW;
  let currentYaw = DEFAULT_YAW;
  let dimmedTarget = false;
  let exposureCurrent = 1.06;

  let activeClone: THREE.Object3D | null = null;
  let activeRig: AvatarRigController | null = null;
  let loadSeq = 0;
  let disposed = false;

  const setAvatarId = (avatarId: string) => {
    const preset = getAvatarPresetById(avatarId);
    const seq = ++loadSeq;
    void loadAvatarGltfCached(preset.id)
      .then((gltf) => {
        if (disposed || seq !== loadSeq) return;
        if (activeClone) {
          avatarPivot.remove(activeClone);
          activeClone = null;
          activeRig = null;
        }
        const clone = SkeletonUtils.clone(gltf.scene);
        clone.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = !isSoftwareGl;
            mesh.receiveShadow = !isSoftwareGl;
            mesh.frustumCulled = false;
          }
        });
        avatarPivot.add(clone);
        activeClone = clone;
        activeRig = createAvatarRigController(clone);
        activeRig.applyStandingIdle(0);
      })
      .catch((err) => {
        console.warn('[CharacterRoomScene] Failed to load avatar:', preset.id, err);
      });
  };

  setAvatarId(initialAvatarId);

  const resize = () => {
    if (disposed) return;
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const aspect = width / height;
    const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 1.75);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.aspect = aspect;

    // Frame full body cleanly across landscape phones, desktops, and portrait screens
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
  };

  resize();

  const onWindowResize = () => resize();
  window.addEventListener('resize', onWindowResize);

  const clock = new THREE.Clock();
  let frameId: number | null = null;
  let isTimeout = false;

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
        frameId = window.setTimeout(cb, 70);
      }
    };
    isTimeout = true;
    frameId = window.setTimeout(poll, 8);
  };

  const tick = () => {
    if (disposed) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.getElapsedTime();

    currentYaw = THREE.MathUtils.damp(currentYaw, targetYaw, 10, dt);
    avatarPivot.rotation.y = currentYaw;

    const targetExp = dimmedTarget ? 0.62 : 1.06;
    exposureCurrent = THREE.MathUtils.damp(exposureCurrent, targetExp, 8, dt);
    renderer.toneMappingExposure = exposureCurrent;

    if (activeRig) {
      activeRig.applyStandingIdle(elapsed);
    }

    renderer.render(scene, camera);

    if (isSoftwareGl) {
      scheduleAfterDraw(tick);
    } else {
      isTimeout = false;
      frameId = window.requestAnimationFrame(tick);
    }
  };

  tick();

  return {
    setAvatarId,
    setDimmed: (dimmed: boolean) => {
      dimmedTarget = dimmed;
    },
    addDragYaw: (deltaRad: number) => {
      targetYaw += deltaRad;
    },
    resetYaw: () => {
      targetYaw = DEFAULT_YAW;
    },
    resize,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      loadSeq++;
      window.removeEventListener('resize', onWindowResize);
      if (frameId !== null) {
        if (isTimeout) {
          window.clearTimeout(frameId);
        } else {
          window.cancelAnimationFrame(frameId);
        }
        frameId = null;
      }
      // Detach shared cached avatar clone BEFORE disposing room GPU resources
      if (activeClone) {
        avatarPivot.remove(activeClone);
        activeClone = null;
      }
      activeRig = null;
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
