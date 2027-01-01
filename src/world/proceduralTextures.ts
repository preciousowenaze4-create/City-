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
  lowMem = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = lowMem ? 1 : Math.min(4, anisotropy);
  if (lowMem) {
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
  }
  tex.needsUpdate = true;
  return tex;
}

function makeSolidTexture(
  hex: string,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  isColor = true,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 4;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = hex;
    ctx.fillRect(0, 0, 4, 4);
  }
  const tex = finalizeTexture(canvas, anisotropy, repeatX, repeatY, isColor, true);
  return tex;
}

function makeAsphaltTexture(
  size: number,
  baseHex: string,
  anisotropy: number,
  repeatX: number,
  repeatY: number,
  withLines: boolean,
  lowMem = false,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);
    const specks = Math.min(400, size * 3);
    for (let i = 0; i < specks; i++) {
      ctx.fillStyle =
        i % 3 === 0 ? 'rgba(214,218,226,0.045)' : 'rgba(10,12,16,0.075)';
      ctx.fillRect((i * 7919) % size, (i * 104729) % size, 2, 2);
    }
    if (withLines) {
      ctx.fillStyle = 'rgba(235,228,214,0.72)';
      ctx.fillRect(0, 4, size, 2);
      ctx.fillRect(0, size - 6, size, 2);
      ctx.fillStyle = '#eab308';
      const mid = Math.floor(size * 0.5);
      ctx.fillRect(0, mid - 3, size, 2);
      ctx.fillRect(0, mid + 1, size, 2);
    }
  }
  return finalizeTexture(canvas, anisotropy, repeatX, repeatY, true, lowMem);
}

/**
 * Lightweight procedural texture set: generates only the few maps actually referenced
 * by the base terrain, fallback skyline/garage LOD kit, and legacy track helpers,
 * sharing tiny 4x4 textures for unused slots and skipping eager 1K JPG fetches.
 */
export function createWorldTextures(anisotropy: number, lowMem = false): WorldTextureSet {
  const all = new Set<THREE.Texture>();
  const track = <T extends THREE.Texture>(tex: T): T => {
    all.add(tex);
    return tex;
  };
  const dim = lowMem ? 64 : 128;

  // Base green ground turf
  const grCanvas = document.createElement('canvas');
  grCanvas.width = dim;
  grCanvas.height = dim;
  const grCtx = grCanvas.getContext('2d');
  if (grCtx) {
    grCtx.fillStyle = '#4c6b3b';
    grCtx.fillRect(0, 0, dim, dim);
    const tones = ['#517240', '#486638', '#4f6e3e'];
    const specks = lowMem ? 180 : 600;
    for (let i = 0; i < specks; i++) {
      grCtx.fillStyle = tones[i % tones.length];
      grCtx.fillRect((i * 7919) % dim, (i * 104729) % dim, 2, 2);
    }
  }
  const grassTerrain = track(finalizeTexture(grCanvas, anisotropy, 1100, 1100, true, lowMem));

  const streetAsphalt = track(makeAsphaltTexture(dim, '#41454b', anisotropy, 18, 1, true, lowMem));
  const urbanTarFloor = track(makeAsphaltTexture(dim, '#3a3e44', anisotropy, 1100, 1100, false, lowMem));

  // Neutral flat normal & roughness stubs (zero network fetch)
  const asphaltNormalMap = track(makeSolidTexture('#8080ff', anisotropy, 1, 1, false));
  const asphaltRoughMap = track(makeSolidTexture('#d4d4d4', anisotropy, 1, 1, false));

  // Lightweight fallback LOD facade & emissive
  const twCanvas = document.createElement('canvas');
  twCanvas.width = dim;
  twCanvas.height = dim;
  const twCtx = twCanvas.getContext('2d');
  const emCanvas = document.createElement('canvas');
  emCanvas.width = dim;
  emCanvas.height = dim;
  const emCtx = emCanvas.getContext('2d');
  if (twCtx && emCtx) {
    twCtx.fillStyle = '#182230';
    twCtx.fillRect(0, 0, dim, dim);
    emCtx.fillStyle = '#000000';
    emCtx.fillRect(0, 0, dim, dim);
    const cellW = dim / 4;
    const cellH = dim / 8;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 4; c++) {
        const px = c * cellW + (lowMem ? 2 : 4);
        const py = r * cellH + (lowMem ? 1.5 : 3);
        const pw = Math.max(4, cellW - (lowMem ? 4 : 8));
        const ph = Math.max(3, cellH - (lowMem ? 3 : 6));
        twCtx.fillStyle = '#2d455e';
        twCtx.fillRect(px, py, pw, ph);
        const seed = Math.abs(Math.sin(r * 19.3 + c * 47.1) * 43758.5) % 1;
        if (seed > 0.35) {
          emCtx.fillStyle = seed > 0.72 ? '#fde68a' : '#bae6fd';
          emCtx.fillRect(px, py, pw, ph);
        }
      }
    }
  }
  const towerFacadeMap = track(finalizeTexture(twCanvas, anisotropy, 1, 2, true, lowMem));
  const towerWindowEmissive = track(finalizeTexture(emCanvas, anisotropy, 1, 2, true, lowMem));

  // Tiny 4x4 tint stubs for fallback LOD materials & unused legacy slots
  const stuccoWall = track(makeSolidTexture('#f2ede4', anisotropy, 2, 2, true));
  const clayRoofTiles = track(makeSolidTexture('#a84b2c', anisotropy, 3, 3, true));
  const corrugatedMetal = track(makeSolidTexture('#6b7480', anisotropy, 3, 2, true));
  const neutralConcrete = track(makeSolidTexture('#b9ad99', anisotropy, 1, 1, true));
  const neutralDark = track(makeSolidTexture('#1e293b', anisotropy, 1, 1, true));
  const neutralWood = track(makeSolidTexture('#5c4636', anisotropy, 1, 1, true));
  const neutralYellow = track(makeSolidTexture('#eab308', anisotropy, 1, 1, true));
  const neutralSnow = track(makeSolidTexture('#e4f0f8', anisotropy, 1, 1, true));
  const neutralTurf = track(makeSolidTexture('#24662a', anisotropy, 1, 1, true));

  return {
    highwayAsphalt: streetAsphalt,
    streetAsphalt,
    curvedStreetAsphalt: streetAsphalt,
    crosswalk: streetAsphalt,
    sidewalkTile: neutralConcrete,
    cobblestoneYard: neutralConcrete,
    grassTerrain,
    urbanTarFloor,
    asphaltNormalMap,
    asphaltRoughMap,
    drySandTerrain: grassTerrain,
    iceSnowTerrain: neutralSnow,
    wetVillageGround: urbanTarFloor,
    footballTurf: neutralTurf,
    bark: neutralWood,
    palmBark: neutralWood,
    concreteWall: neutralConcrete,
    retainingLattice: neutralWood,
    retainingLowerWall: neutralConcrete,
    stuccoWall,
    clayRoofTiles,
    tactileYellowPad: neutralYellow,
    corrugatedMetal,
    towerFacadeMap,
    towerWindowEmissive,
    stationSignMap: neutralDark,
    stationPriceMap: neutralDark,
    pumpDashboardMap: neutralDark,
    playstationSignMap: neutralDark,
    garageSignMap: neutralDark,
    raceKerbMap: neutralConcrete,
    raceFinishMap: neutralConcrete,
    carPadMap: neutralDark,
    dispose: () => {
      all.forEach((t) => {
        const img = t.image as HTMLCanvasElement | undefined;
        t.dispose();
        if (img && typeof img.width === 'number') {
          img.width = 0;
          img.height = 0;
        }
      });
      all.clear();
    },
  };
}
