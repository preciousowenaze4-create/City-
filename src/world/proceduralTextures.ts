import * as THREE from 'three';

export interface WorldTextureSet {
  highwayAsphalt: THREE.CanvasTexture;
  streetAsphalt: THREE.CanvasTexture;
  curvedStreetAsphalt: THREE.CanvasTexture;
  crosswalk: THREE.CanvasTexture;
  sidewalkTile: THREE.CanvasTexture;
  cobblestoneYard: THREE.CanvasTexture;
  grassTerrain: THREE.CanvasTexture;
  urbanTarFloor: THREE.CanvasTexture;
  asphaltNormalMap: THREE.Texture;
  asphaltRoughMap: THREE.Texture;
  drySandTerrain: THREE.CanvasTexture;
  iceSnowTerrain: THREE.CanvasTexture;
  wetVillageGround: THREE.CanvasTexture;
  footballTurf: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  palmBark: THREE.CanvasTexture;
  concreteWall: THREE.CanvasTexture;
  retainingLattice: THREE.CanvasTexture;
  retainingLowerWall: THREE.CanvasTexture;
  stuccoWall: THREE.CanvasTexture;
  clayRoofTiles: THREE.CanvasTexture;
  tactileYellowPad: THREE.CanvasTexture;
  corrugatedMetal: THREE.CanvasTexture;
  towerFacadeMap: THREE.CanvasTexture;
  towerWindowEmissive: THREE.CanvasTexture;
  stationSignMap: THREE.CanvasTexture;
  stationPriceMap: THREE.CanvasTexture;
  pumpDashboardMap: THREE.CanvasTexture;
  playstationSignMap: THREE.CanvasTexture;
  garageSignMap: THREE.CanvasTexture;
  raceKerbMap: THREE.CanvasTexture;
  raceFinishMap: THREE.CanvasTexture;
  carPadMap: THREE.CanvasTexture;
  dispose: () => void;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  isColor = true,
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

function paintRealisticAsphalt(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  baseHex: string,
): void {
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Weathered darker repaired asphalt patch slabs (GTA V street wear!)
  for (let p = 0; p < 7; p++) {
    const px = (p * 173 + 31) % Math.max(1, w - 96);
    const py = (p * 269 + 47) % Math.max(1, h - 72);
    const pw = 48 + ((p * 29) % 72);
    const ph = 34 + ((p * 41) % 64);
    ctx.fillStyle = p % 2 === 0 ? 'rgba(22, 25, 30, 0.24)' : 'rgba(64, 68, 74, 0.18)';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = 'rgba(10, 12, 15, 0.48)';
    ctx.lineWidth = 2;
    ctx.strokeRect(px, py, pw, ph);
  }

  // Coarse stone mineral aggregate grain + grit
  for (let i = 0; i < 48000; i++) {
    const x = (i * 7919) % w;
    const y = (i * 104729) % h;
    const mod = (i * 31) % 6;
    ctx.fillStyle =
      mod === 0
        ? 'rgba(210, 214, 222, 0.075)'
        : mod === 1
          ? 'rgba(165, 170, 178, 0.055)'
          : mod === 2
            ? 'rgba(115, 108, 98, 0.06)'
            : 'rgba(10, 12, 16, 0.18)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Sun-baked gutter dust near curbs
  const topDust = ctx.createLinearGradient(0, 0, 0, h * 0.1);
  topDust.addColorStop(0, 'rgba(130, 120, 106, 0.3)');
  topDust.addColorStop(1, 'rgba(130, 120, 106, 0)');
  ctx.fillStyle = topDust;
  ctx.fillRect(0, 0, w, h * 0.1);

  const botDust = ctx.createLinearGradient(0, h * 0.9, 0, h);
  botDust.addColorStop(0, 'rgba(130, 120, 106, 0)');
  botDust.addColorStop(1, 'rgba(130, 120, 106, 0.3)');
  ctx.fillStyle = botDust;
  ctx.fillRect(0, h * 0.9, w, h * 0.1);

  // Dark tire-wear grooves down active lanes
  const tireStrips = [0.18, 0.32, 0.68, 0.82];
  for (const frac of tireStrips) {
    const grad = ctx.createLinearGradient(0, h * (frac - 0.045), 0, h * (frac + 0.045));
    grad.addColorStop(0, 'rgba(12, 14, 18, 0)');
    grad.addColorStop(0.5, 'rgba(12, 14, 18, 0.28)');
    grad.addColorStop(1, 'rgba(12, 14, 18, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, h * (frac - 0.045), w, h * 0.09);
  }

  // Deep tar-sealed branching cracks
  ctx.strokeStyle = 'rgba(10, 12, 16, 0.56)';
  ctx.lineWidth = 2.0;
  for (let c = 0; c < 18; c++) {
    let cx = (c * 193) % w;
    let cy = (c * 317) % h;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      cx += ((s * 53 + c * 17) % 58) - 20;
      cy += ((s * 37 + c * 29) % 44) - 22;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }
}

export function createWorldTextures(anisotropy: number): WorldTextureSet {
  const all: THREE.Texture[] = [];
  const texLoader = new THREE.TextureLoader();

  // Real Poly Haven 1K Weathered Asphalt Normal & Roughness maps for photorealistic GTA ground/road lighting
  const asphaltNormalMap = texLoader.load('/models/textures/asphalt_pit_lane_nor_gl_1k.jpg');
  asphaltNormalMap.wrapS = THREE.RepeatWrapping;
  asphaltNormalMap.wrapT = THREE.RepeatWrapping;
  asphaltNormalMap.repeat.set(1100, 1100);
  asphaltNormalMap.anisotropy = anisotropy;
  all.push(asphaltNormalMap);

  const asphaltRoughMap = texLoader.load('/models/textures/asphalt_pit_lane_rough_1k.jpg');
  asphaltRoughMap.wrapS = THREE.RepeatWrapping;
  asphaltRoughMap.wrapT = THREE.RepeatWrapping;
  asphaltRoughMap.repeat.set(1100, 1100);
  asphaltRoughMap.anisotropy = anisotropy;
  all.push(asphaltRoughMap);

  // 1. Grand 4-Lane Expressway Asphalt
  const hwCanvas = document.createElement('canvas');
  hwCanvas.width = 1024;
  hwCanvas.height = 1024;
  const hwCtx = hwCanvas.getContext('2d')!;
  paintRealisticAsphalt(hwCtx, 1024, 1024, '#3c3f45');

  hwCtx.fillStyle = '#ede8dc';
  hwCtx.fillRect(0, 26, 1024, 12);
  hwCtx.fillRect(0, 986, 1024, 12);

  hwCtx.fillStyle = '#eab308';
  hwCtx.fillRect(0, 492, 1024, 14);
  hwCtx.fillRect(0, 518, 1024, 14);

  hwCtx.fillStyle = '#f8fafc';
  for (let x = 20; x < 1024; x += 128) {
    hwCtx.fillRect(x, 256, 68, 10);
    hwCtx.fillRect(x, 758, 68, 10);
  }
  const highwayAsphalt = finalizeTexture(hwCanvas, anisotropy, 68, 1);
  all.push(highwayAsphalt);

  // 2. Los Santos Street Asphalt (double-yellow centerlines + manhole cover + cracked tar)
  const stCanvas = document.createElement('canvas');
  stCanvas.width = 512;
  stCanvas.height = 512;
  const stCtx = stCanvas.getContext('2d')!;
  paintRealisticAsphalt(stCtx, 512, 512, '#41454b');

  // Iron storm drain grate / manhole cover detail in outer lane
  stCtx.fillStyle = '#25282e';
  stCtx.beginPath();
  stCtx.arc(380, 385, 16, 0, Math.PI * 2);
  stCtx.fill();
  stCtx.strokeStyle = '#15181c';
  stCtx.lineWidth = 3;
  stCtx.stroke();

  stCtx.fillStyle = 'rgba(235, 228, 214, 0.72)';
  stCtx.fillRect(0, 18, 512, 6);
  stCtx.fillRect(0, 488, 512, 6);

  // Double gold-yellow center lines
  stCtx.fillStyle = '#eab308';
  stCtx.fillRect(0, 245, 512, 7);
  stCtx.fillRect(0, 260, 512, 7);

  // Subtle turn lane arrow on every repeat
  stCtx.fillStyle = 'rgba(234, 179, 8, 0.78)';
  stCtx.beginPath();
  stCtx.moveTo(160, 140);
  stCtx.lineTo(220, 140);
  stCtx.lineTo(220, 126);
  stCtx.lineTo(260, 150);
  stCtx.lineTo(220, 174);
  stCtx.lineTo(220, 160);
  stCtx.lineTo(160, 160);
  stCtx.closePath();
  stCtx.fill();

  const streetAsphalt = finalizeTexture(stCanvas, anisotropy, 18, 1);
  all.push(streetAsphalt);

  // 2b. Curved Boulevard Asphalt (V = longitudinal along curve, U = across road width)
  const cvCanvas = document.createElement('canvas');
  cvCanvas.width = 512;
  cvCanvas.height = 512;
  const cvCtx = cvCanvas.getContext('2d')!;
  cvCtx.save();
  cvCtx.translate(256, 256);
  cvCtx.rotate(Math.PI / 2);
  cvCtx.translate(-256, -256);
  cvCtx.drawImage(stCanvas, 0, 0);
  cvCtx.restore();
  const curvedStreetAsphalt = finalizeTexture(cvCanvas, anisotropy, 1, 1);
  all.push(curvedStreetAsphalt);

  // 3. Pedestrian Zebra Crosswalk
  const cwCanvas = document.createElement('canvas');
  cwCanvas.width = 256;
  cwCanvas.height = 256;
  const cwCtx = cwCanvas.getContext('2d')!;
  cwCtx.fillStyle = '#3f4348';
  cwCtx.fillRect(0, 0, 256, 256);
  cwCtx.fillStyle = '#ede8dc';
  for (let y = 12; y < 256; y += 42) {
    cwCtx.fillRect(24, y, 208, 22);
  }
  const crosswalk = finalizeTexture(cwCanvas, anisotropy, 1, 1);
  all.push(crosswalk);

  // 4. Sun-Baked California Concrete Sidewalk Paving Slabs
  const swCanvas = document.createElement('canvas');
  swCanvas.width = 512;
  swCanvas.height = 512;
  const swCtx = swCanvas.getContext('2d')!;
  swCtx.fillStyle = '#b9ad99';
  swCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 16000; i++) {
    swCtx.fillStyle =
      i % 3 === 0
        ? 'rgba(255, 248, 235, 0.08)'
        : i % 3 === 1
          ? 'rgba(92, 82, 68, 0.1)'
          : 'rgba(65, 58, 48, 0.08)';
    swCtx.fillRect((i * 4999) % 512, (i * 8821) % 512, 2, 2);
  }
  // Subtle sidewalk grime patches & cracks
  for (let p = 0; p < 16; p++) {
    const gx = (p * 173 + 30) % 480;
    const gy = (p * 257 + 25) % 480;
    swCtx.fillStyle = 'rgba(72, 64, 52, 0.14)';
    swCtx.fillRect(gx, gy, 24 + (p % 18), 16 + (p % 14));
  }
  swCtx.strokeStyle = 'rgba(56, 48, 38, 0.48)';
  swCtx.lineWidth = 3;
  for (let p = 0; p <= 512; p += 64) {
    swCtx.beginPath();
    swCtx.moveTo(p, 0);
    swCtx.lineTo(p, 512);
    swCtx.stroke();
    swCtx.beginPath();
    swCtx.moveTo(0, p);
    swCtx.lineTo(512, p);
    swCtx.stroke();
  }
  const sidewalkTile = finalizeTexture(swCanvas, anisotropy, 1, 1);
  all.push(sidewalkTile);

  // 5. Garage Cobblestone Yard Texture
  const cbCanvas = document.createElement('canvas');
  cbCanvas.width = 512;
  cbCanvas.height = 512;
  const cbCtx = cbCanvas.getContext('2d')!;
  cbCtx.fillStyle = '#5c554c';
  cbCtx.fillRect(0, 0, 512, 512);
  const stoneW = 32;
  const stoneH = 20;
  for (let row = 0; row < 512 / stoneH; row++) {
    const offset = (row % 2) * (stoneW * 0.5);
    for (let col = -1; col < 512 / stoneW + 1; col++) {
      const hash = Math.abs(Math.sin(row * 31.7 + col * 71.3) * 9137) % 1;
      const shade = Math.floor(118 + hash * 42);
      cbCtx.fillStyle = `rgb(${shade},${shade - 6},${shade - 16})`;
      cbCtx.fillRect(col * stoneW + offset + 2, row * stoneH + 2, stoneW - 4, stoneH - 4);
    }
  }
  for (let i = 0; i < 650; i++) {
    const lx = (i * 499) % 512;
    const ly = (i * 911) % 512;
    cbCtx.fillStyle = i % 5 === 0 ? 'rgba(138, 92, 42, 0.55)' : 'rgba(28, 25, 23, 0.16)';
    cbCtx.fillRect(lx, ly, i % 5 === 0 ? 5 : 8, i % 5 === 0 ? 3 : 6);
  }
  const cobblestoneYard = finalizeTexture(cbCanvas, anisotropy, 8, 8);
  all.push(cobblestoneYard);

  // 6. Deep Forest Pine Needle & Rocky Moss Soil (Zero polka dots! Sharp 24m tiling!)
  const grCanvas = document.createElement('canvas');
  grCanvas.width = 512;
  grCanvas.height = 512;
  const grCtx = grCanvas.getContext('2d')!;
  grCtx.fillStyle = '#333d28';
  grCtx.fillRect(0, 0, 512, 512);
  const forestSpecks = ['#3b472d', '#293121', '#455034', '#4d4434', '#2f3728'];
  for (let i = 0; i < 48000; i++) {
    grCtx.fillStyle = forestSpecks[i % forestSpecks.length];
    grCtx.fillRect((i * 7919) % 512, (i * 104729) % 512, 2, 3);
  }
  const grassTerrain = finalizeTexture(grCanvas, anisotropy, 1100, 1100);
  all.push(grassTerrain);

  // 6b. Real Photorealistic GTA V Cracked Tar Road / Tarmac Asphalt Ground Texture (floors cities & terrain!)
  const tarCanvas = document.createElement('canvas');
  tarCanvas.width = 512;
  tarCanvas.height = 512;
  const tarCtx = tarCanvas.getContext('2d')!;
  paintRealisticAsphalt(tarCtx, 512, 512, '#3a3e44');
  // Subtle storm grate & tarred crack cross-seams
  tarCtx.fillStyle = '#25282e';
  tarCtx.fillRect(110, 180, 26, 18);
  tarCtx.fillRect(360, 410, 22, 22);
  const urbanTarFloor = finalizeTexture(tarCanvas, anisotropy, 1100, 1100);
  all.push(urbanTarFloor);

  // Composite real Poly Haven 1K weathered cracked asphalt photo directly into urbanTarFloor when loaded!
  const asphaltPhotoImg = new Image();
  asphaltPhotoImg.onload = () => {
    tarCtx.globalAlpha = 0.86;
    tarCtx.drawImage(asphaltPhotoImg, 0, 0, 512, 512);
    tarCtx.globalAlpha = 0.32;
    tarCtx.fillStyle = '#2c3036';
    tarCtx.fillRect(0, 0, 512, 512);
    tarCtx.globalAlpha = 1;
    // Re-stamp sharp tar repair lines & storm grate so seams stay crisp
    tarCtx.strokeStyle = 'rgba(10, 12, 15, 0.52)';
    tarCtx.lineWidth = 2;
    for (let c = 0; c < 10; c++) {
      let cx = (c * 197) % 512;
      let cy = (c * 311) % 512;
      tarCtx.beginPath();
      tarCtx.moveTo(cx, cy);
      for (let s = 0; s < 5; s++) {
        cx += ((s * 47 + c * 19) % 54) - 22;
        cy += ((s * 31 + c * 23) % 42) - 21;
        tarCtx.lineTo(cx, cy);
      }
      tarCtx.stroke();
    }
    urbanTarFloor.needsUpdate = true;
  };
  asphaltPhotoImg.src = '/models/textures/asphalt_04_diff_1k.jpg';

  // Composite Poly Haven pit-lane asphalt detail into highway & street surfaces too
  const pitLaneImg = new Image();
  pitLaneImg.onload = () => {
    hwCtx.save();
    hwCtx.globalAlpha = 0.5;
    hwCtx.drawImage(pitLaneImg, 0, 0, 1024, 1024);
    hwCtx.restore();
    // Re-draw crisp highway lane stripes on top
    hwCtx.fillStyle = '#ede8dc';
    hwCtx.fillRect(0, 26, 1024, 12);
    hwCtx.fillRect(0, 986, 1024, 12);
    hwCtx.fillStyle = '#eab308';
    hwCtx.fillRect(0, 492, 1024, 14);
    hwCtx.fillRect(0, 518, 1024, 14);
    hwCtx.fillStyle = '#f8fafc';
    for (let x = 20; x < 1024; x += 128) {
      hwCtx.fillRect(x, 256, 68, 10);
      hwCtx.fillRect(x, 758, 68, 10);
    }
    highwayAsphalt.needsUpdate = true;

    stCtx.save();
    stCtx.globalAlpha = 0.48;
    stCtx.drawImage(pitLaneImg, 0, 0, 512, 512);
    stCtx.restore();
    stCtx.fillStyle = 'rgba(235, 228, 214, 0.72)';
    stCtx.fillRect(0, 18, 512, 6);
    stCtx.fillRect(0, 488, 512, 6);
    stCtx.fillStyle = '#eab308';
    stCtx.fillRect(0, 245, 512, 7);
    stCtx.fillRect(0, 260, 512, 7);
    streetAsphalt.needsUpdate = true;

    cvCtx.save();
    cvCtx.translate(256, 256);
    cvCtx.rotate(Math.PI / 2);
    cvCtx.translate(-256, -256);
    cvCtx.drawImage(stCanvas, 0, 0);
    cvCtx.restore();
    curvedStreetAsphalt.needsUpdate = true;
  };
  pitLaneImg.src = '/models/textures/asphalt_pit_lane_diff_1k.jpg';

  // 6c. Sun-Baked Dry Sand Terrain (Wind-rippled desert sand & warm ochre grit)
  const sdCanvas = document.createElement('canvas');
  sdCanvas.width = 512;
  sdCanvas.height = 512;
  const sdCtx = sdCanvas.getContext('2d')!;
  sdCtx.fillStyle = '#d8b778';
  sdCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 8) {
    const shade = (y / 8) % 2 === 0 ? 'rgba(246, 224, 178, 0.16)' : 'rgba(156, 122, 74, 0.14)';
    sdCtx.fillStyle = shade;
    sdCtx.fillRect(0, y, 512, 4);
  }
  for (let i = 0; i < 36000; i++) {
    const mod = (i * 23) % 5;
    sdCtx.fillStyle =
      mod === 0
        ? 'rgba(255, 240, 208, 0.18)'
        : mod === 1
          ? 'rgba(138, 102, 58, 0.14)'
          : 'rgba(196, 162, 106, 0.12)';
    sdCtx.fillRect((i * 7919) % 512, (i * 104729) % 512, 2, 2);
  }
  const drySandTerrain = finalizeTexture(sdCanvas, anisotropy, 1100, 1100);
  all.push(drySandTerrain);

  // 6d. Crisp Frostpeak Glacial Ice & Packed Snow Sheet
  const icCanvas = document.createElement('canvas');
  icCanvas.width = 512;
  icCanvas.height = 512;
  const icCtx = icCanvas.getContext('2d')!;
  icCtx.fillStyle = '#e4f0f8';
  icCtx.fillRect(0, 0, 512, 512);
  for (let p = 0; p < 110; p++) {
    const ix = (p * 179) % 512;
    const iy = (p * 307) % 512;
    icCtx.fillStyle = p % 2 === 0 ? 'rgba(186, 224, 248, 0.36)' : 'rgba(255, 255, 255, 0.5)';
    icCtx.beginPath();
    icCtx.ellipse(ix, iy, 28 + (p % 26), 14 + (p % 18), p * 0.4, 0, Math.PI * 2);
    icCtx.fill();
  }
  icCtx.strokeStyle = 'rgba(125, 185, 225, 0.42)';
  icCtx.lineWidth = 1.6;
  for (let c = 0; c < 14; c++) {
    let cx = (c * 149) % 512;
    let cy = (c * 263) % 512;
    icCtx.beginPath();
    icCtx.moveTo(cx, cy);
    for (let s = 0; s < 4; s++) {
      cx += ((s * 61 + c * 23) % 76) - 34;
      cy += ((s * 43 + c * 17) % 66) - 30;
      icCtx.lineTo(cx, cy);
    }
    icCtx.stroke();
  }
  const iceSnowTerrain = finalizeTexture(icCanvas, anisotropy, 1100, 1100);
  all.push(iceSnowTerrain);

  // 7. Rainy Season Mud & Wet Earth Texture
  const wvCanvas = document.createElement('canvas');
  wvCanvas.width = 512;
  wvCanvas.height = 512;
  const wvCtx = wvCanvas.getContext('2d')!;
  wvCtx.fillStyle = '#3c3125';
  wvCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 16000; i++) {
    wvCtx.fillStyle =
      i % 4 === 0 ? '#2b2219' : i % 4 === 1 ? '#4b3d2d' : 'rgba(54, 72, 44, 0.45)';
    wvCtx.fillRect((i * 5413) % 512, (i * 9377) % 512, 3, 3);
  }
  for (let p = 0; p < 14; p++) {
    const px = (p * 137 + 40) % 440;
    const py = (p * 223 + 40) % 440;
    wvCtx.fillStyle = 'rgba(72, 92, 110, 0.48)';
    wvCtx.beginPath();
    wvCtx.ellipse(px, py, 24 + (p % 18), 14 + (p % 12), p * 0.6, 0, Math.PI * 2);
    wvCtx.fill();
  }
  const wetVillageGround = finalizeTexture(wvCanvas, anisotropy, 14, 14);
  all.push(wetVillageGround);

  // 8. Regulation Football Stadium Turf
  const fbCanvas = document.createElement('canvas');
  fbCanvas.width = 1024;
  fbCanvas.height = 640;
  const fbCtx = fbCanvas.getContext('2d')!;
  for (let s = 0; s < 16; s++) {
    fbCtx.fillStyle = s % 2 === 0 ? '#24662a' : '#2c7532';
    fbCtx.fillRect(s * (1024 / 16), 0, 1024 / 16, 640);
  }
  fbCtx.strokeStyle = '#f8fafc';
  fbCtx.lineWidth = 6;
  fbCtx.strokeRect(36, 32, 952, 576);
  fbCtx.beginPath();
  fbCtx.moveTo(512, 32);
  fbCtx.lineTo(512, 608);
  fbCtx.stroke();
  fbCtx.beginPath();
  fbCtx.arc(512, 320, 74, 0, Math.PI * 2);
  fbCtx.stroke();
  fbCtx.strokeRect(36, 175, 132, 290);
  fbCtx.strokeRect(856, 175, 132, 290);
  fbCtx.strokeRect(36, 245, 52, 150);
  fbCtx.strokeRect(936, 245, 52, 150);
  const footballTurf = finalizeTexture(fbCanvas, anisotropy, 1, 1);
  footballTurf.wrapS = THREE.ClampToEdgeWrapping;
  footballTurf.wrapT = THREE.ClampToEdgeWrapping;
  all.push(footballTurf);

  // 9. Tree Bark & Ringed California Palm Trunk Bark (matching IMG_6043 foreground palm!)
  const bkCanvas = document.createElement('canvas');
  bkCanvas.width = 256;
  bkCanvas.height = 512;
  const bkCtx = bkCanvas.getContext('2d')!;
  bkCtx.fillStyle = '#3f2d20';
  bkCtx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 420; i++) {
    bkCtx.fillStyle = i % 3 === 0 ? '#271a11' : '#563e2c';
    bkCtx.fillRect((i * 37) % 256, (i * 71) % 512, 4 + (i % 4), 24 + (i % 38));
  }
  const bark = finalizeTexture(bkCanvas, anisotropy, 2, 3);
  all.push(bark);

  const pbCanvas = document.createElement('canvas');
  pbCanvas.width = 256;
  pbCanvas.height = 512;
  const pbCtx = pbCanvas.getContext('2d')!;
  pbCtx.fillStyle = '#8b7b6b';
  pbCtx.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 512; y += 16) {
    pbCtx.fillStyle = y % 32 === 0 ? '#655649' : '#9c8c7a';
    pbCtx.fillRect(0, y, 256, 10);
    pbCtx.fillStyle = '#3d332b';
    pbCtx.fillRect(0, y + 10, 256, 4);
  }
  for (let i = 0; i < 320; i++) {
    pbCtx.fillStyle = i % 2 === 0 ? 'rgba(42,35,29,0.3)' : 'rgba(220,210,195,0.22)';
    pbCtx.fillRect((i * 53) % 256, (i * 89) % 512, 8, 5);
  }
  const palmBark = finalizeTexture(pbCanvas, anisotropy, 1, 7);
  all.push(palmBark);

  // 10. Concrete Wall, Terracotta Lattice Retaining Wall & Weathered Mural Lower Wall (IMG_6044!)
  const ccCanvas = document.createElement('canvas');
  ccCanvas.width = 256;
  ccCanvas.height = 256;
  const ccCtx = ccCanvas.getContext('2d')!;
  ccCtx.fillStyle = '#c4baa8';
  ccCtx.fillRect(0, 0, 256, 256);
  ccCtx.strokeStyle = 'rgba(72,64,54,0.34)';
  ccCtx.lineWidth = 2;
  for (let y = 0; y <= 256; y += 64) {
    ccCtx.beginPath();
    ccCtx.moveTo(0, y);
    ccCtx.lineTo(256, y);
    ccCtx.stroke();
  }
  const concreteWall = finalizeTexture(ccCanvas, anisotropy, 2, 4);
  all.push(concreteWall);

  // Stamped Terracotta Concrete Lattice Retaining Wall (IMG_6044 upper wall!)
  const rlCanvas = document.createElement('canvas');
  rlCanvas.width = 256;
  rlCanvas.height = 256;
  const rlCtx = rlCanvas.getContext('2d')!;
  rlCtx.fillStyle = '#b98862';
  rlCtx.fillRect(0, 0, 256, 256);
  const cell = 32;
  for (let y = 0; y < 256; y += cell) {
    const off = ((y / cell) % 2) * (cell * 0.5);
    for (let x = -cell; x < 256 + cell; x += cell) {
      rlCtx.fillStyle = '#4e3222';
      rlCtx.beginPath();
      rlCtx.moveTo(x + off + cell * 0.5, y + 4);
      rlCtx.lineTo(x + off + cell - 4, y + cell * 0.5);
      rlCtx.lineTo(x + off + cell * 0.5, y + cell - 4);
      rlCtx.lineTo(x + off + 4, y + cell * 0.5);
      rlCtx.closePath();
      rlCtx.fill();
    }
  }
  const retainingLattice = finalizeTexture(rlCanvas, anisotropy, 16, 2);
  all.push(retainingLattice);

  // Lower Freeway Concrete Wall with weathered vertical streaks & urban poster/mural patches (IMG_6044!)
  const lwCanvas = document.createElement('canvas');
  lwCanvas.width = 512;
  lwCanvas.height = 256;
  const lwCtx = lwCanvas.getContext('2d')!;
  lwCtx.fillStyle = '#cfbfa7';
  lwCtx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 6500; i++) {
    lwCtx.fillStyle = i % 2 === 0 ? 'rgba(90,78,62,0.08)' : 'rgba(255,245,230,0.08)';
    lwCtx.fillRect((i * 4111) % 512, (i * 7333) % 256, 3, 2);
  }
  const posterCols = ['#2a2926', '#7c2d12', '#1e3a5f', '#3f3f46', '#713f12'];
  for (let p = 0; p < 5; p++) {
    const px = 28 + p * 98;
    const py = 54 + (p % 2) * 18;
    lwCtx.fillStyle = posterCols[p];
    lwCtx.fillRect(px, py, 56, 92);
    lwCtx.fillStyle = 'rgba(235, 224, 204, 0.72)';
    lwCtx.fillRect(px + 6, py + 8, 44, 18);
    lwCtx.fillRect(px + 10, py + 34, 36, 46);
  }
  const retainingLowerWall = finalizeTexture(lwCanvas, anisotropy, 12, 1);
  all.push(retainingLowerWall);

  // Coastal Stucco Plaster Wall (Neutral light warm plaster for vertex/material tinting)
  const stcCanvas = document.createElement('canvas');
  stcCanvas.width = 256;
  stcCanvas.height = 256;
  const stcCtx = stcCanvas.getContext('2d')!;
  stcCtx.fillStyle = '#f2ede4';
  stcCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 7500; i++) {
    stcCtx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)';
    stcCtx.fillRect((i * 3917) % 256, (i * 6823) % 256, 3, 2);
  }
  const stuccoWall = finalizeTexture(stcCanvas, anisotropy, 2, 2);
  all.push(stuccoWall);

  // Terracotta Clay Barrel Roof Tiles
  const rtCanvas = document.createElement('canvas');
  rtCanvas.width = 256;
  rtCanvas.height = 256;
  const rtCtx = rtCanvas.getContext('2d')!;
  rtCtx.fillStyle = '#a84b2c';
  rtCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 24) {
    rtCtx.fillStyle = 'rgba(42, 16, 8, 0.28)';
    rtCtx.fillRect(0, y + 20, 256, 4);
    for (let x = 0; x < 256; x += 20) {
      rtCtx.fillStyle = (x + y) % 40 === 0 ? '#bd5a38' : '#963f22';
      rtCtx.fillRect(x + 2, y + 2, 16, 18);
    }
  }
  const clayRoofTiles = finalizeTexture(rtCanvas, anisotropy, 3, 3);
  all.push(clayRoofTiles);

  // Bright Yellow ADA Tactile Curb Ramp Pad (IMG_6043 corner!)
  const tyCanvas = document.createElement('canvas');
  tyCanvas.width = 128;
  tyCanvas.height = 128;
  const tyCtx = tyCanvas.getContext('2d')!;
  tyCtx.fillStyle = '#eab308';
  tyCtx.fillRect(0, 0, 128, 128);
  tyCtx.fillStyle = '#ca8a04';
  for (let y = 8; y < 128; y += 16) {
    for (let x = 8; x < 128; x += 16) {
      tyCtx.beginPath();
      tyCtx.arc(x, y, 4, 0, Math.PI * 2);
      tyCtx.fill();
    }
  }
  const tactileYellowPad = finalizeTexture(tyCanvas, anisotropy, 1, 1);
  all.push(tactileYellowPad);

  const cmCanvas = document.createElement('canvas');
  cmCanvas.width = 256;
  cmCanvas.height = 256;
  const cmCtx = cmCanvas.getContext('2d')!;
  for (let x = 0; x < 256; x += 16) {
    cmCtx.fillStyle = '#7b848f';
    cmCtx.fillRect(x, 0, 8, 256);
    cmCtx.fillStyle = '#5a636e';
    cmCtx.fillRect(x + 8, 0, 8, 256);
  }
  for (let y = 0; y < 256; y += 64) {
    cmCtx.fillStyle = 'rgba(30, 35, 42, 0.25)';
    cmCtx.fillRect(0, y, 256, 4);
  }
  const corrugatedMetal = finalizeTexture(cmCanvas, anisotropy, 3, 2);
  all.push(corrugatedMetal);

  // 11. Skyscraper Glass Facade + Night Window Emissive Mask
  const twCanvas = document.createElement('canvas');
  twCanvas.width = 512;
  twCanvas.height = 512;
  const twCtx = twCanvas.getContext('2d')!;
  const emCanvas = document.createElement('canvas');
  emCanvas.width = 512;
  emCanvas.height = 512;
  const emCtx = emCanvas.getContext('2d')!;

  twCtx.fillStyle = '#182230';
  twCtx.fillRect(0, 0, 512, 512);
  emCtx.fillStyle = '#000000';
  emCtx.fillRect(0, 0, 512, 512);

  const cols = 8;
  const rows = 12;
  const cellW = 512 / cols;
  const cellH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const px = c * cellW + 7;
      const py = r * cellH + 6;
      const pw = cellW - 14;
      const ph = cellH - 12;
      twCtx.fillStyle = '#2d455e';
      twCtx.fillRect(px, py, pw, ph);
      twCtx.fillStyle = 'rgba(186, 230, 253, 0.24)';
      twCtx.fillRect(px + 2, py + 2, pw * 0.42, ph - 4);

      const litSeed = Math.abs(Math.sin(r * 19.3 + c * 47.1) * 43758.5) % 1;
      if (litSeed > 0.28) {
        emCtx.fillStyle =
          litSeed > 0.72 ? '#fde68a' : litSeed > 0.45 ? '#bae6fd' : '#fed7aa';
        emCtx.fillRect(px, py, pw, ph);
      }
    }
  }
  const towerFacadeMap = finalizeTexture(twCanvas, anisotropy, 1, 2);
  const towerWindowEmissive = finalizeTexture(emCanvas, anisotropy, 1, 2);
  all.push(towerFacadeMap, towerWindowEmissive);

  // 12. Filling Station Sign, Price Pylon & Pump Dashboard
  const fsCanvas = document.createElement('canvas');
  fsCanvas.width = 1024;
  fsCanvas.height = 192;
  const fsCtx = fsCanvas.getContext('2d')!;
  fsCtx.fillStyle = '#0f172a';
  fsCtx.fillRect(0, 0, 1024, 192);
  fsCtx.fillStyle = '#dc2626';
  fsCtx.fillRect(0, 0, 1024, 20);
  fsCtx.fillStyle = '#f59e0b';
  fsCtx.fillRect(0, 172, 1024, 20);
  fsCtx.fillStyle = '#ffffff';
  fsCtx.font = '700 72px "Chakra Petch", sans-serif';
  fsCtx.textAlign = 'center';
  fsCtx.textBaseline = 'middle';
  fsCtx.fillText('METRO TURBO FUEL · 24H', 512, 96);
  const stationSignMap = finalizeTexture(fsCanvas, anisotropy, 1, 1);
  stationSignMap.wrapS = THREE.ClampToEdgeWrapping;
  stationSignMap.wrapT = THREE.ClampToEdgeWrapping;
  all.push(stationSignMap);

  const prCanvas = document.createElement('canvas');
  prCanvas.width = 512;
  prCanvas.height = 768;
  const prCtx = prCanvas.getContext('2d')!;
  prCtx.fillStyle = '#0b1220';
  prCtx.fillRect(0, 0, 512, 768);
  prCtx.fillStyle = '#dc2626';
  prCtx.fillRect(0, 0, 512, 130);
  prCtx.fillStyle = '#ffffff';
  prCtx.font = '700 54px "Chakra Petch", sans-serif';
  prCtx.textAlign = 'center';
  prCtx.fillText('TURBO FUEL', 256, 86);
  const fuels = [
    { name: 'UNLEADED 87', price: '$3.49', color: '#34d399' },
    { name: 'SUPER 93', price: '$4.19', color: '#fbbf24' },
    { name: 'DIESEL PRO', price: '$3.79', color: '#38bdf8' },
  ];
  fuels.forEach((f, idx) => {
    const y = 175 + idx * 185;
    prCtx.fillStyle = '#162033';
    prCtx.fillRect(36, y, 440, 150);
    prCtx.fillStyle = '#94a3b8';
    prCtx.font = '600 30px "Chakra Petch", sans-serif';
    prCtx.textAlign = 'left';
    prCtx.fillText(f.name, 58, y + 52);
    prCtx.fillStyle = f.color;
    prCtx.font = '700 72px monospace';
    prCtx.textAlign = 'right';
    prCtx.fillText(f.price, 454, y + 122);
  });
  const stationPriceMap = finalizeTexture(prCanvas, anisotropy, 1, 1);
  stationPriceMap.wrapS = THREE.ClampToEdgeWrapping;
  stationPriceMap.wrapT = THREE.ClampToEdgeWrapping;
  all.push(stationPriceMap);

  const pdCanvas = document.createElement('canvas');
  pdCanvas.width = 512;
  pdCanvas.height = 512;
  const pdCtx = pdCanvas.getContext('2d')!;
  pdCtx.fillStyle = '#0f172a';
  pdCtx.fillRect(0, 0, 512, 512);
  pdCtx.fillStyle = '#1e293b';
  pdCtx.fillRect(24, 24, 464, 464);
  pdCtx.fillStyle = '#064e3b';
  pdCtx.fillRect(48, 48, 416, 110);
  pdCtx.fillStyle = '#34d399';
  pdCtx.font = '700 44px monospace';
  pdCtx.fillText('$42.80', 68, 108);
  pdCtx.font = '600 22px monospace';
  pdCtx.fillText('12.26 GAL  ·  READY', 68, 144);
  const grades = [
    { label: '87', col: '#16a34a' },
    { label: '91', col: '#d97706' },
    { label: '93', col: '#dc2626' },
    { label: 'DSL', col: '#0284c7' },
  ];
  grades.forEach((g, idx) => {
    const gx = 48 + idx * 108;
    pdCtx.fillStyle = g.col;
    pdCtx.fillRect(gx, 210, 92, 92);
    pdCtx.fillStyle = '#ffffff';
    pdCtx.font = '700 32px sans-serif';
    pdCtx.fillText(g.label, gx + 18, 268);
  });
  pdCtx.fillStyle = '#090d16';
  pdCtx.fillRect(48, 340, 220, 116);
  pdCtx.fillStyle = '#f59e0b';
  pdCtx.fillRect(292, 340, 172, 116);
  pdCtx.fillStyle = '#111827';
  pdCtx.font = '700 24px sans-serif';
  pdCtx.fillText('NO SMOKING', 302, 405);
  const pumpDashboardMap = finalizeTexture(pdCanvas, anisotropy, 1, 1);
  all.push(pumpDashboardMap);

  // 13. PlayStation Lounge & Garage Signs
  const psCanvas = document.createElement('canvas');
  psCanvas.width = 1024;
  psCanvas.height = 256;
  const psCtx = psCanvas.getContext('2d')!;
  psCtx.fillStyle = '#090f24';
  psCtx.fillRect(0, 0, 1024, 256);
  psCtx.strokeStyle = '#3b82f6';
  psCtx.lineWidth = 12;
  psCtx.strokeRect(10, 10, 1004, 236);
  psCtx.fillStyle = '#38bdf8';
  psCtx.font = '700 84px "Chakra Petch", sans-serif';
  psCtx.textAlign = 'center';
  psCtx.fillText('PLAYSTATION ARENA', 512, 118);
  psCtx.fillStyle = '#e2e8f0';
  psCtx.font = '600 34px "Chakra Petch", sans-serif';
  psCtx.fillText('PS5 PRO BOOTHS · ESPORTS · FIFA · RACING SIM', 512, 194);
  const playstationSignMap = finalizeTexture(psCanvas, anisotropy, 1, 1);
  playstationSignMap.wrapS = THREE.ClampToEdgeWrapping;
  playstationSignMap.wrapT = THREE.ClampToEdgeWrapping;
  all.push(playstationSignMap);

  const gsCanvas = document.createElement('canvas');
  gsCanvas.width = 1024;
  gsCanvas.height = 192;
  const gsCtx = gsCanvas.getContext('2d')!;
  gsCtx.fillStyle = '#1c1917';
  gsCtx.fillRect(0, 0, 1024, 192);
  gsCtx.fillStyle = '#b91c1c';
  gsCtx.fillRect(0, 0, 1024, 28);
  gsCtx.fillStyle = '#f8fafc';
  gsCtx.font = '700 72px "Chakra Petch", sans-serif';
  gsCtx.textAlign = 'center';
  gsCtx.fillText('CUSTOMS GARAGE & REPAIR', 512, 128);
  const garageSignMap = finalizeTexture(gsCanvas, anisotropy, 1, 1);
  all.push(garageSignMap);

  // 14. Race Circuit Kerbs & Banner
  const kbCanvas = document.createElement('canvas');
  kbCanvas.width = 512;
  kbCanvas.height = 128;
  const kbCtx = kbCanvas.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    kbCtx.fillStyle = i % 2 === 0 ? '#dc2626' : '#f8fafc';
    kbCtx.fillRect(i * 64, 0, 64, 128);
  }
  const raceKerbMap = finalizeTexture(kbCanvas, anisotropy, 22, 1);
  all.push(raceKerbMap);

  const fnCanvas = document.createElement('canvas');
  fnCanvas.width = 512;
  fnCanvas.height = 128;
  const fnCtx = fnCanvas.getContext('2d')!;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 16; c++) {
      fnCtx.fillStyle = (r + c) % 2 === 0 ? '#0f172a' : '#f8fafc';
      fnCtx.fillRect(c * 32, r * 32, 32, 32);
    }
  }
  const raceFinishMap = finalizeTexture(fnCanvas, anisotropy, 1, 1);
  all.push(raceFinishMap);

  // 15. Garage Spawn Pad
  const padCanvas = document.createElement('canvas');
  padCanvas.width = 512;
  padCanvas.height = 512;
  const padCtx = padCanvas.getContext('2d')!;
  padCtx.fillStyle = '#252b34';
  padCtx.fillRect(0, 0, 512, 512);
  padCtx.strokeStyle = '#f59e0b';
  padCtx.lineWidth = 10;
  padCtx.beginPath();
  padCtx.arc(256, 256, 210, 0, Math.PI * 2);
  padCtx.stroke();
  padCtx.strokeStyle = 'rgba(255,255,255,0.45)';
  padCtx.lineWidth = 4;
  padCtx.setLineDash([22, 16]);
  padCtx.beginPath();
  padCtx.arc(256, 256, 175, 0, Math.PI * 2);
  padCtx.stroke();
  padCtx.setLineDash([]);
  padCtx.fillStyle = 'rgba(248, 250, 252, 0.88)';
  padCtx.font = '700 32px "Chakra Petch", sans-serif';
  padCtx.textAlign = 'center';
  padCtx.fillText('CAR SPAWN BAY', 256, 266);
  const carPadMap = finalizeTexture(padCanvas, anisotropy, 1, 1);
  carPadMap.wrapS = THREE.ClampToEdgeWrapping;
  carPadMap.wrapT = THREE.ClampToEdgeWrapping;
  all.push(carPadMap);

  return {
    highwayAsphalt,
    streetAsphalt,
    curvedStreetAsphalt,
    crosswalk,
    sidewalkTile,
    cobblestoneYard,
    grassTerrain,
    urbanTarFloor,
    asphaltNormalMap,
    asphaltRoughMap,
    drySandTerrain,
    iceSnowTerrain,
    wetVillageGround,
    footballTurf,
    bark,
    palmBark,
    concreteWall,
    retainingLattice,
    retainingLowerWall,
    stuccoWall,
    clayRoofTiles,
    tactileYellowPad,
    corrugatedMetal,
    towerFacadeMap,
    towerWindowEmissive,
    stationSignMap,
    stationPriceMap,
    pumpDashboardMap,
    playstationSignMap,
    garageSignMap,
    raceKerbMap,
    raceFinishMap,
    carPadMap,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
