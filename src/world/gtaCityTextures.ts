import * as THREE from 'three';

export interface GtaCityMaterialPalette {
  boulevardRoadMat: THREE.MeshStandardMaterial;
  avenueRoadMat: THREE.MeshStandardMaterial;
  intersectionMat: THREE.MeshStandardMaterial;
  sidewalkMat: THREE.MeshStandardMaterial;
  curbConcreteMat: THREE.MeshStandardMaterial;
  bridgeDeckMat: THREE.MeshStandardMaterial;
  viaductConcreteMat: THREE.MeshStandardMaterial;
  pillarConcreteMat: THREE.MeshStandardMaterial;
  marblePillarMat: THREE.MeshStandardMaterial;
  plazaStoneMat: THREE.MeshStandardMaterial;
  boardwalkWoodMat: THREE.MeshStandardMaterial;
  harborWaterMat: THREE.ShaderMaterial;
  poolWaterMat: THREE.MeshStandardMaterial;
  lawnGrassMat: THREE.MeshStandardMaterial;
  glassCurtainMat: THREE.MeshStandardMaterial;
  darkFrameMat: THREE.MeshStandardMaterial;
  steelMat: THREE.MeshStandardMaterial;
  roofPadMat: THREE.MeshStandardMaterial;
  helipadMat: THREE.MeshStandardMaterial;
  hotelMarqueeMat: THREE.MeshStandardMaterial;
  casinoMarqueeMat: THREE.MeshStandardMaterial;
  highwaySignMat: THREE.MeshStandardMaterial;
  palmBarkMat: THREE.MeshStandardMaterial;
  palmLeafMat: THREE.MeshStandardMaterial;
  treeBarkMat: THREE.MeshStandardMaterial;
  treeLeafMat: THREE.MeshStandardMaterial;
  signalRedMat: THREE.MeshStandardMaterial;
  signalGreenMat: THREE.MeshStandardMaterial;
  skyscraperMats: THREE.MeshStandardMaterial[];
  stoneFacadeMats: THREE.MeshStandardMaterial[];
  houseFacadeMats: THREE.MeshStandardMaterial[];
  shopFacadeMats: THREE.MeshStandardMaterial[];
  brickFacadeMats: THREE.MeshStandardMaterial[];
  updateTime: (elapsed: number) => void;
  updateSunLighting: (
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    skyHorizon: THREE.Color,
    skyZenith: THREE.Color,
  ) => void;
  dispose: () => void;
}

function finalizeCanvasTex(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor = true,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function paintAsphaltBase(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  baseColor: string,
  laneCenters: number[],
): void {
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, w, h);

  // Clean subtle fine mineral aggregate grain (zero boxy repair patches or zigzag cracks)
  for (let i = 0; i < 12000; i++) {
    const x = (i * 7919) % w;
    const y = (i * 104729) % h;
    const m = (i * 17) % 5;
    ctx.fillStyle =
      m === 0
        ? 'rgba(218, 224, 232, 0.045)'
        : m === 1
          ? 'rgba(155, 162, 172, 0.035)'
          : 'rgba(12, 14, 18, 0.08)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Soft feathered rubber tire-wear tracks inside every driving lane
  for (const frac of laneCenters) {
    for (const offset of [-0.03, 0.03]) {
      const cy = h * (frac + offset);
      const bandH = h * 0.04;
      const g = ctx.createLinearGradient(0, cy - bandH, 0, cy + bandH);
      g.addColorStop(0, 'rgba(12, 14, 18, 0)');
      g.addColorStop(0.5, 'rgba(12, 14, 18, 0.19)');
      g.addColorStop(1, 'rgba(12, 14, 18, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, cy - bandH, w, bandH * 2);
    }
  }

  // Clean soft gutter shading along road edges
  const topEdge = ctx.createLinearGradient(0, 0, 0, h * 0.05);
  topEdge.addColorStop(0, 'rgba(15, 18, 22, 0.22)');
  topEdge.addColorStop(1, 'rgba(15, 18, 22, 0)');
  ctx.fillStyle = topEdge;
  ctx.fillRect(0, 0, w, h * 0.05);

  const botEdge = ctx.createLinearGradient(0, h * 0.95, 0, h);
  botEdge.addColorStop(0, 'rgba(15, 18, 22, 0)');
  botEdge.addColorStop(1, 'rgba(15, 18, 22, 0.22)');
  ctx.fillStyle = botEdge;
  ctx.fillRect(0, h * 0.95, w, h * 0.05);
}

function makeWideBoulevardTexture(anisotropy: number, sixLane: boolean): THREE.CanvasTexture {
  const w = 1024;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const lanes = sixLane
    ? [0.11, 0.25, 0.4, 0.6, 0.75, 0.89]
    : [0.16, 0.37, 0.63, 0.84];
  paintAsphaltBase(ctx, w, h, '#2a2e35', lanes);

  // Outer solid white edge stripes
  ctx.fillStyle = '#e8e4da';
  ctx.fillRect(0, 22, w, 10);
  ctx.fillRect(0, h - 32, w, 10);

  // Double gold-yellow centerline
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, h * 0.5 - 16, w, 11);
  ctx.fillRect(0, h * 0.5 + 5, w, 11);

  // Crisp dashed white lane dividers
  ctx.fillStyle = '#f1f5f9';
  const dividers = sixLane ? [0.18, 0.325, 0.675, 0.82] : [0.265, 0.735];
  for (const div of dividers) {
    for (let x = 24; x < w; x += 128) {
      ctx.fillRect(x, h * div - 4, 68, 8);
    }
  }

  // Painted lane directional arrows & manhole grates
  ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
  const arrowY = sixLane ? h * 0.39 : h * 0.36;
  ctx.beginPath();
  ctx.moveTo(220, arrowY - 12);
  ctx.lineTo(300, arrowY - 12);
  ctx.lineTo(300, arrowY - 28);
  ctx.lineTo(356, arrowY);
  ctx.lineTo(300, arrowY + 28);
  ctx.lineTo(300, arrowY + 12);
  ctx.lineTo(220, arrowY + 12);
  ctx.closePath();
  ctx.fill();

  const arrowY2 = sixLane ? h * 0.61 : h * 0.64;
  ctx.beginPath();
  ctx.moveTo(800, arrowY2 - 12);
  ctx.lineTo(720, arrowY2 - 12);
  ctx.lineTo(720, arrowY2 - 28);
  ctx.lineTo(664, arrowY2);
  ctx.lineTo(720, arrowY2 + 28);
  ctx.lineTo(720, arrowY2 + 12);
  ctx.lineTo(800, arrowY2 + 12);
  ctx.closePath();
  ctx.fill();

  // Iron storm drains near curb
  for (const gx of [180, 690]) {
    ctx.fillStyle = '#1b1e23';
    ctx.fillRect(gx, 46, 36, 20);
    ctx.strokeStyle = '#0d0f12';
    ctx.lineWidth = 2;
    for (let s = 4; s < 34; s += 6) {
      ctx.beginPath();
      ctx.moveTo(gx + s, 46);
      ctx.lineTo(gx + s, 66);
      ctx.stroke();
    }
  }

  return finalizeCanvasTex(c, anisotropy, true, 1, 1);
}

function makeIntersectionTexture(anisotropy: number): THREE.CanvasTexture {
  const s = 1024;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  paintAsphaltBase(ctx, s, s, '#292d34', [0.22, 0.38, 0.62, 0.78]);

  // Additional N-S rubber tire streaks across intersection
  for (const fx of [0.2, 0.36, 0.64, 0.8]) {
    const g = ctx.createLinearGradient(s * (fx - 0.04), 0, s * (fx + 0.04), 0);
    g.addColorStop(0, 'rgba(10,12,16,0)');
    g.addColorStop(0.5, 'rgba(10,12,16,0.28)');
    g.addColorStop(1, 'rgba(10,12,16,0)');
    ctx.fillStyle = g;
    ctx.fillRect(s * (fx - 0.04), 0, s * 0.08, s);
  }

  // Zebra crosswalk bars on all 4 approach edges + stop lines
  ctx.fillStyle = '#edeae2';
  const barLen = 84;
  const barW = 24;
  const step = 48;
  for (let p = 110; p <= s - 134; p += step) {
    ctx.fillRect(p, 20, barW, barLen);
    ctx.fillRect(p, s - 20 - barLen, barW, barLen);
    ctx.fillRect(20, p, barLen, barW);
    ctx.fillRect(s - 20 - barLen, p, barLen, barW);
  }
  // White stop lines inside crosswalks
  ctx.fillRect(110, 120, s * 0.38, 12);
  ctx.fillRect(s * 0.52, s - 132, s * 0.38, 12);
  ctx.fillRect(s - 132, 110, 12, s * 0.38);
  ctx.fillRect(120, s * 0.52, 12, s * 0.38);

  return finalizeCanvasTex(c, anisotropy, true, 1, 1);
}

function makeCurtainGlassTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const ec = document.createElement('canvas');
  ec.width = w;
  ec.height = h;
  const ectx = ec.getContext('2d')!;
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  // Aluminum spandrel base
  ctx.fillStyle = '#1b2735';
  ctx.fillRect(0, 0, w, h);

  const cols = 16;
  const rows = 16;
  const cw = w / cols;
  const rh = h / rows;

  for (let r = 0; r < rows; r++) {
    // Architectural spandrel beam every floor
    ctx.fillStyle = '#253344';
    ctx.fillRect(0, r * rh, w, 10);

    for (let col = 0; col < cols; col++) {
      const seed = Math.abs(Math.sin(r * 12.9898 + col * 78.233) * 43758.5453) % 1;
      const x = col * cw + 4;
      const y = r * rh + 11;
      const pw = cw - 8;
      const ph = rh - 14;

      const grad = ctx.createLinearGradient(x, y, x, y + ph);
      if (seed < 0.35) {
        grad.addColorStop(0, '#5a87ab');
        grad.addColorStop(0.55, '#335472');
        grad.addColorStop(1, '#1d3247');
      } else if (seed < 0.72) {
        grad.addColorStop(0, '#729ec2');
        grad.addColorStop(0.5, '#3f6382');
        grad.addColorStop(1, '#263d54');
      } else {
        grad.addColorStop(0, '#89b3d4');
        grad.addColorStop(0.5, '#4b7396');
        grad.addColorStop(1, '#2e4963');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, pw, ph);

      // Subtle interior Venetian blind bar on some windows
      if (seed > 0.62) {
        ctx.fillStyle = 'rgba(220, 232, 242, 0.22)';
        ctx.fillRect(x, y, pw, ph * (0.28 + (seed % 0.25)));
      }

      // Warm lit windows for dusk/night
      if (seed > 0.44) {
        ectx.fillStyle = seed > 0.78 ? '#ffd89a' : '#dbeafe';
        ectx.fillRect(x + 2, y + 2, pw - 4, ph - 4);
      }
    }
  }

  return {
    map: finalizeCanvasTex(c, anisotropy, true, 1, 1),
    emissive: finalizeCanvasTex(ec, anisotropy, true, 1, 1),
  };
}

function makeBoardwalkWoodTexture(anisotropy: number): THREE.CanvasTexture {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#7c5d41';
  ctx.fillRect(0, 0, s, s);
  const plankH = 32;
  for (let row = 0; row < s / plankH; row++) {
    const shade = ((row * 37) % 24) - 12;
    ctx.fillStyle = `rgb(${124 + shade}, ${93 + Math.round(shade * 0.75)}, ${65 + Math.round(shade * 0.55)})`;
    ctx.fillRect(0, row * plankH + 2, s, plankH - 3);
    ctx.fillStyle = 'rgba(32, 22, 14, 0.45)';
    ctx.fillRect(0, row * plankH, s, 2);
    const jointX = ((row * 179 + 64) % (s - 40)) + 20;
    ctx.fillRect(jointX, row * plankH, 3, plankH);
  }
  return finalizeCanvasTex(c, anisotropy, true, 1, 1);
}

function makeHelipadTexture(anisotropy: number): THREE.CanvasTexture {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#363b42';
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.arc(256, 256, 200, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(160, 128, 38, 256);
  ctx.fillRect(314, 128, 38, 256);
  ctx.fillRect(160, 236, 192, 40);
  return finalizeCanvasTex(c, anisotropy, true, 1, 1);
}

function makeMarqueeSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  accentHex: string,
  anisotropy: number,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 1024, 256);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 1000, 232);
  ctx.fillStyle = accentHex;
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 512, 124);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(subtitle, 512, 192);
  return finalizeCanvasTex(c, anisotropy, true, 1, 1);
}

export function createGtaCityMaterials(
  maxAnisotropy: number,
  isSoftwareGl: boolean,
): GtaCityMaterialPalette {
  const loader = new THREE.TextureLoader();
  const disposables: Array<{ dispose: () => void }> = [];
  const aniso = isSoftwareGl ? 1 : Math.min(maxAnisotropy, 6);

  const loadTex = (url: string, isColor: boolean, rx = 1, ry = 1): THREE.Texture => {
    const tex = loader.load(url);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = aniso;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    disposables.push(tex);
    return tex;
  };

  const asphaltNorm = loadTex('/openworld/textures/asphalt_normal.jpg', false, 1, 1);
  const concreteColor = loadTex('/openworld/textures/concrete_color.jpg', true, 1, 1);
  const concreteNorm = loadTex('/openworld/textures/concrete_normal.jpg', false, 1, 1);
  const sidewalkColor = loadTex('/openworld/textures/sidewalk_color.jpg', true, 1, 1);
  const sidewalkNorm = loadTex('/openworld/textures/sidewalk_normal.jpg', false, 1, 1);
  const pavingColor = loadTex('/openworld/textures/paving_color.jpg', true, 1, 1);
  const pavingNorm = loadTex('/openworld/textures/paving_normal.jpg', false, 1, 1);
  const grassColor = loadTex('/openworld/textures/grass_color.jpg', true, 1, 1);
  const grassNorm = loadTex('/openworld/textures/grass_normal.jpg', false, 1, 1);

  const sixLaneTex = makeWideBoulevardTexture(aniso, true);
  const fourLaneTex = makeWideBoulevardTexture(aniso, false);
  const interTex = makeIntersectionTexture(aniso);
  const glassSet = makeCurtainGlassTextures(aniso);
  const woodTex = makeBoardwalkWoodTexture(aniso);
  const helipadTex = makeHelipadTexture(aniso);
  const hotelSignTex = makeMarqueeSignTexture(
    'GRAND METRO HOTEL',
    'LUXURY OCEANFRONT RESORT & MARINA',
    '#0f172a',
    '#fbbf24',
    aniso,
  );
  const casinoSignTex = makeMarqueeSignTexture(
    'EMERALD BAY CASINO',
    'RESORT · SUITES · SKY LOUNGE',
    '#06241f',
    '#34d399',
    aniso,
  );
  const hwySignTex = makeMarqueeSignTexture(
    'INTERSTATE 405  SKYWAY',
    'DOWNTOWN · GRAND MARINA · BAY BRIDGE',
    '#064e3b',
    '#f8fafc',
    aniso,
  );
  disposables.push(
    sixLaneTex,
    fourLaneTex,
    interTex,
    glassSet.map,
    glassSet.emissive,
    woodTex,
    helipadTex,
    hotelSignTex,
    casinoSignTex,
    hwySignTex,
  );

  const boulevardRoadMat = new THREE.MeshStandardMaterial({
    map: sixLaneTex,
    normalMap: isSoftwareGl ? null : asphaltNorm,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughness: 0.72,
    metalness: 0.05,
    envMapIntensity: 0.48,
  });

  const avenueRoadMat = new THREE.MeshStandardMaterial({
    map: fourLaneTex,
    normalMap: isSoftwareGl ? null : asphaltNorm,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughness: 0.72,
    metalness: 0.05,
    envMapIntensity: 0.48,
  });

  const intersectionMat = new THREE.MeshStandardMaterial({
    map: interTex,
    normalMap: isSoftwareGl ? null : asphaltNorm,
    normalScale: new THREE.Vector2(0.26, 0.26),
    roughness: 0.72,
    metalness: 0.05,
    envMapIntensity: 0.48,
  });

  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: sidewalkColor,
    normalMap: isSoftwareGl ? null : sidewalkNorm,
    normalScale: new THREE.Vector2(0.6, 0.6),
    color: new THREE.Color('#dad5ca'),
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.35,
  });

  const curbConcreteMat = new THREE.MeshStandardMaterial({
    map: concreteColor,
    normalMap: isSoftwareGl ? null : concreteNorm,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: new THREE.Color('#c8c4bc'),
    roughness: 0.88,
    metalness: 0.04,
  });

  const bridgeDeckMat = new THREE.MeshStandardMaterial({
    map: fourLaneTex,
    normalMap: isSoftwareGl ? null : asphaltNorm,
    normalScale: new THREE.Vector2(0.26, 0.26),
    color: new THREE.Color('#e6ebf0'),
    roughness: 0.72,
    metalness: 0.06,
    envMapIntensity: 0.48,
  });

  const viaductConcreteMat = new THREE.MeshStandardMaterial({
    map: concreteColor,
    normalMap: isSoftwareGl ? null : concreteNorm,
    normalScale: new THREE.Vector2(0.65, 0.65),
    color: new THREE.Color('#b6b4ae'),
    roughness: 0.88,
    metalness: 0.04,
  });

  const pillarConcreteMat = new THREE.MeshStandardMaterial({
    map: concreteColor,
    normalMap: isSoftwareGl ? null : concreteNorm,
    normalScale: new THREE.Vector2(0.7, 0.7),
    color: new THREE.Color('#a8a6a0'),
    roughness: 0.86,
    metalness: 0.06,
  });

  const marblePillarMat = new THREE.MeshStandardMaterial({
    map: concreteColor,
    color: new THREE.Color('#f2ece1'),
    roughness: 0.34,
    metalness: 0.08,
    envMapIntensity: 0.65,
  });

  const plazaStoneMat = new THREE.MeshStandardMaterial({
    map: pavingColor,
    normalMap: isSoftwareGl ? null : pavingNorm,
    normalScale: new THREE.Vector2(0.6, 0.6),
    color: new THREE.Color('#dcd8cf'),
    roughness: 0.82,
    metalness: 0.04,
  });

  const boardwalkWoodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    color: new THREE.Color('#c9a781'),
    roughness: 0.86,
    metalness: 0.02,
  });

  const waterTimeUniform = { value: 0 };
  const harborWaterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: waterTimeUniform,
      uShallow: { value: new THREE.Color(0x0ea5e9) },
      uDeep: { value: new THREE.Color(0x074b7a) },
      uSkyTop: { value: new THREE.Color(0x286bd1) },
      uSkyHoriz: { value: new THREE.Color(0xb8dcf5) },
      uSunDir: { value: new THREE.Vector3(0.42, 0.86, 0.32).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHoriz;
      uniform vec3 uSunDir;
      varying vec3 vWorldPos;

      void main() {
        vec2 xz = vWorldPos.xz;
        float p1 = xz.x * 0.16 + xz.y * 0.09 - uTime * 1.45;
        float p2 = xz.x * -0.11 + xz.y * 0.19 - uTime * 1.95;
        float p3 = (xz.x + xz.y) * 0.36 + uTime * 2.4;
        vec3 n = normalize(vec3(
          cos(p1) * 0.065 + cos(p2) * 0.05 + cos(p3) * 0.025,
          1.0,
          sin(p1) * 0.06 + sin(p2) * 0.055 + sin(p3) * 0.025
        ));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float NoV = max(dot(n, V), 0.0);
        float fresnel = mix(0.05, 0.9, pow(1.0 - NoV, 4.2));
        vec3 R = reflect(-V, n);
        vec3 skyRefl = mix(uSkyHoriz, uSkyTop, pow(clamp(R.y, 0.0, 1.0), 0.6));
        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(n, H), 0.0), 150.0) * 1.55 + pow(max(dot(n, H), 0.0), 28.0) * 0.22;
        float shimmer = 0.5 + 0.5 * sin(p1) * cos(p2);
        vec3 waterCol = mix(uDeep, uShallow, 0.35 + shimmer * 0.45);
        vec3 finalCol = mix(waterCol, skyRefl, fresnel * 0.78) + vec3(1.0, 0.96, 0.86) * spec;
        gl_FragColor = vec4(finalCol, 0.94);
      }
    `,
    transparent: true,
  });

  const poolWaterMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#22d3ee'),
    emissive: new THREE.Color('#0891b2'),
    emissiveIntensity: 0.35,
    roughness: 0.08,
    metalness: 0.12,
    envMapIntensity: 1.2,
    transparent: true,
    opacity: 0.88,
  });

  const lawnGrassMat = new THREE.MeshStandardMaterial({
    map: grassColor,
    normalMap: isSoftwareGl ? null : grassNorm,
    normalScale: new THREE.Vector2(0.5, 0.5),
    color: new THREE.Color('#7fa35f'),
    roughness: 0.94,
    metalness: 0,
  });

  const glassCurtainMat = new THREE.MeshStandardMaterial({
    map: glassSet.map,
    emissiveMap: glassSet.emissive,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.16,
    roughness: 0.18,
    metalness: 0.55,
    envMapIntensity: 1.15,
  });

  const darkFrameMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1f2937'),
    roughness: 0.42,
    metalness: 0.65,
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#334155'),
    roughness: 0.36,
    metalness: 0.78,
    envMapIntensity: 0.85,
  });

  const roofPadMat = new THREE.MeshStandardMaterial({
    map: concreteColor,
    color: new THREE.Color('#64748b'),
    roughness: 0.9,
    metalness: 0.05,
  });

  const helipadMat = new THREE.MeshStandardMaterial({
    map: helipadTex,
    roughness: 0.82,
    metalness: 0.05,
  });

  const hotelMarqueeMat = new THREE.MeshStandardMaterial({
    map: hotelSignTex,
    emissiveMap: hotelSignTex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.85,
    roughness: 0.35,
  });

  const casinoMarqueeMat = new THREE.MeshStandardMaterial({
    map: casinoSignTex,
    emissiveMap: casinoSignTex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.85,
    roughness: 0.35,
  });

  const highwaySignMat = new THREE.MeshStandardMaterial({
    map: hwySignTex,
    roughness: 0.45,
  });

  const windTimeUniform = { value: 0 };
  const injectWindSway = (mat: THREE.MeshStandardMaterial, swayAmp: number, minHeight: number) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nuniform float uWindTime;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float instX = 0.0;
          float instZ = 0.0;
          #ifdef USE_INSTANCING
            instX = instanceMatrix[3][0];
            instZ = instanceMatrix[3][2];
          #endif
          float hFactor = smoothstep(${minHeight.toFixed(2)}, ${(minHeight + 6.5).toFixed(2)}, position.y + 1.0);
          float phase = instX * 0.13 + instZ * 0.11 + position.x * 0.45 + position.z * 0.35;
          float breeze = sin(uWindTime * 1.85 + phase) + 0.42 * cos(uWindTime * 3.1 + phase * 1.7);
          transformed.x += breeze * ${swayAmp.toFixed(3)} * hFactor;
          transformed.z += cos(uWindTime * 1.55 + phase * 0.9) * ${(swayAmp * 0.72).toFixed(3)} * hFactor;`,
        );
    };
  };

  const palmBarkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#8a7158'),
    roughness: 0.92,
    metalness: 0,
  });

  const palmLeafMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3d7a37'),
    roughness: 0.78,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  injectWindSway(palmLeafMat, 0.32, 8.2);

  const treeBarkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6d533c'),
    roughness: 0.94,
    metalness: 0,
  });

  const treeLeafMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#4a853c'),
    roughness: 0.85,
    metalness: 0,
  });
  injectWindSway(treeLeafMat, 0.18, 2.5);

  const signalRedMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ef4444'),
    emissive: new THREE.Color('#ef4444'),
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  const signalGreenMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#22c55e'),
    emissive: new THREE.Color('#22c55e'),
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  const makeFacadeMat = (
    file: string,
    roughness: number,
    metalness: number,
    tintHex = '#ffffff',
  ) => {
    const mat = new THREE.MeshStandardMaterial({
      map: loadTex(`/opengeoworld/facades/${file}`, true, 1, 1),
      color: new THREE.Color(tintHex),
      roughness,
      metalness,
      envMapIntensity: metalness > 0.2 ? 0.95 : 0.45,
    });
    disposables.push(mat);
    return mat;
  };

  const skyscraperMats = [
    makeFacadeMat('modern-1.jpg', 0.24, 0.42),
    makeFacadeMat('modern-2.jpg', 0.26, 0.38),
    makeFacadeMat('modern-3.jpg', 0.28, 0.35),
    makeFacadeMat('modern-4.jpg', 0.24, 0.44),
    makeFacadeMat('modern-5.jpg', 0.26, 0.4),
  ];

  const stoneFacadeMats = [
    makeFacadeMat('stone-1.jpg', 0.82, 0.04),
    makeFacadeMat('stone-2.jpg', 0.84, 0.03),
    makeFacadeMat('stone-4.jpg', 0.82, 0.04),
    makeFacadeMat('concrete-1.jpg', 0.86, 0.05),
    makeFacadeMat('render-2.jpg', 0.84, 0.03),
    makeFacadeMat('render-5.jpg', 0.84, 0.03),
  ];

  const houseFacadeMats = [
    makeFacadeMat('house-render-1.jpg', 0.82, 0.03),
    makeFacadeMat('house-render-2.jpg', 0.82, 0.03),
    makeFacadeMat('house-render-4.jpg', 0.82, 0.03),
    makeFacadeMat('house-render-6.jpg', 0.82, 0.03),
    makeFacadeMat('house-stone-1.jpg', 0.84, 0.03),
    makeFacadeMat('house-wood-1.jpg', 0.8, 0.02),
    makeFacadeMat('house-brick-1.jpg', 0.86, 0.02),
  ];

  const shopFacadeMats = [
    makeFacadeMat('shop-1.jpg', 0.62, 0.08),
    makeFacadeMat('shop-2.jpg', 0.62, 0.08),
    makeFacadeMat('shop-4.jpg', 0.62, 0.08),
    makeFacadeMat('shop-6.jpg', 0.62, 0.08),
  ];

  const brickFacadeMats = [
    makeFacadeMat('brick-1.jpg', 0.86, 0.02),
    makeFacadeMat('brick-2.jpg', 0.86, 0.02),
    makeFacadeMat('brick-4.jpg', 0.86, 0.02),
  ];

  disposables.push(
    boulevardRoadMat,
    avenueRoadMat,
    intersectionMat,
    sidewalkMat,
    curbConcreteMat,
    bridgeDeckMat,
    viaductConcreteMat,
    pillarConcreteMat,
    marblePillarMat,
    plazaStoneMat,
    boardwalkWoodMat,
    harborWaterMat,
    poolWaterMat,
    lawnGrassMat,
    glassCurtainMat,
    darkFrameMat,
    steelMat,
    roofPadMat,
    helipadMat,
    hotelMarqueeMat,
    casinoMarqueeMat,
    highwaySignMat,
    palmBarkMat,
    palmLeafMat,
    treeBarkMat,
    treeLeafMat,
    signalRedMat,
    signalGreenMat,
  );

  return {
    boulevardRoadMat,
    avenueRoadMat,
    intersectionMat,
    sidewalkMat,
    curbConcreteMat,
    bridgeDeckMat,
    viaductConcreteMat,
    pillarConcreteMat,
    marblePillarMat,
    plazaStoneMat,
    boardwalkWoodMat,
    harborWaterMat,
    poolWaterMat,
    lawnGrassMat,
    glassCurtainMat,
    darkFrameMat,
    steelMat,
    roofPadMat,
    helipadMat,
    hotelMarqueeMat,
    casinoMarqueeMat,
    highwaySignMat,
    palmBarkMat,
    palmLeafMat,
    treeBarkMat,
    treeLeafMat,
    signalRedMat,
    signalGreenMat,
    skyscraperMats,
    stoneFacadeMats,
    houseFacadeMats,
    shopFacadeMats,
    brickFacadeMats,
    updateTime: (elapsed: number) => {
      waterTimeUniform.value = elapsed;
      windTimeUniform.value = elapsed;
    },
    updateSunLighting: (
      sunDir: THREE.Vector3,
      _sunColor: THREE.Color,
      skyHorizon: THREE.Color,
      skyZenith: THREE.Color,
    ) => {
      harborWaterMat.uniforms.uSunDir.value.copy(sunDir).normalize();
      harborWaterMat.uniforms.uSkyHoriz.value.copy(skyHorizon);
      harborWaterMat.uniforms.uSkyTop.value.copy(skyZenith);
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
