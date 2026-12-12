import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { WorldTextureSet } from './proceduralTextures';
import { METRO_GP_CIRCUIT } from './worldLayout';

export interface RaceTracksAndWallsHandle {
  root: THREE.Group;
  raceFloodMaterials: THREE.MeshStandardMaterial[];
  groundAt: (x: number, z: number) => number | null;
  resolveCircle: (x: number, z: number, r: number) => [number, number];
  dispose: () => void;
}

interface TrackSeg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  ay: number;
  by: number;
  hw: number;
  wallOffset: number;
}

function catmullClosed(ctrl: Array<[number, number]>, steps = 220): Array<[number, number]> {
  const curve = new THREE.CatmullRomCurve3(
    ctrl.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    true,
    'catmullrom',
    0.42,
  );
  return curve.getPoints(steps).map((v) => [v.x, v.z]);
}

function buildRibbonGeo(
  pts: Array<[number, number, number]>,
  halfWidth: number,
  uvWidthScale = 1,
  uvLengthScale = 0.05,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const cur = pts[i];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    if (i > 0) {
      s += Math.hypot(cur[0] - prev[0], cur[2] - prev[2]);
    }
    let dx = next[0] - prev[0];
    let dz = next[2] - prev[2];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const nx = -dz;
    const nz = dx;

    pos.push(
      cur[0] - nx * halfWidth,
      cur[1],
      cur[2] - nz * halfWidth,
      cur[0] + nx * halfWidth,
      cur[1],
      cur[2] + nz * halfWidth,
    );
    norm.push(0, 1, 0, 0, 1, 0);
    uv.push(0, s * uvLengthScale, uvWidthScale, s * uvLengthScale);

    if (i < pts.length - 1) {
      const base = i * 2;
      idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

function buildExtrudedWallGeo(
  pts: Array<[number, number, number]>,
  halfThick: number,
  height: number,
  baseOffset = -0.25,
  uvScale = 0.2,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let s = 0;
  let vBase = 0;

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.05) continue;
    const tx = dx / segLen;
    const tz = dz / segLen;
    const nx = -tz;
    const nz = tx;

    const axL = a[0] - nx * halfThick;
    const azL = a[2] - nz * halfThick;
    const axR = a[0] + nx * halfThick;
    const azR = a[2] + nz * halfThick;
    const bxL = b[0] - nx * halfThick;
    const bzL = b[2] - nz * halfThick;
    const bxR = b[0] + nx * halfThick;
    const bzR = b[2] + nz * halfThick;

    const ay0 = a[1] + baseOffset;
    const ay1 = a[1] + height;
    const by0 = b[1] + baseOffset;
    const by1 = b[1] + height;
    const u0 = s * uvScale;
    const u1 = (s + segLen) * uvScale;
    const vh = (height - baseOffset) * uvScale;

    // Left wall face
    pos.push(axL, ay0, azL, bxL, by0, bzL, bxL, by1, bzL, axL, ay1, azL);
    norm.push(-nx, 0, -nz, -nx, 0, -nz, -nx, 0, -nz, -nx, 0, -nz);
    uv.push(u0, 0, u1, 0, u1, vh, u0, vh);
    idx.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
    vBase += 4;

    // Right wall face
    pos.push(bxR, by0, bzR, axR, ay0, azR, axR, ay1, azR, bxR, by1, bzR);
    norm.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
    uv.push(u1, 0, u0, 0, u0, vh, u1, vh);
    idx.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
    vBase += 4;

    // Top cap
    pos.push(axL, ay1, azL, bxL, by1, bzL, bxR, by1, bzR, axR, ay1, azR);
    norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    uv.push(u0, 0, u1, 0, u1, 0.3, u0, 0.3);
    idx.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
    vBase += 4;

    s += segLen;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

function makeKerbTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < 8; y++) {
    ctx.fillStyle = y % 2 === 0 ? '#dc2626' : '#f8fafc';
    ctx.fillRect(0, y * 32, 64, 32);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(0, 0, 8, 256);
  ctx.fillRect(56, 0, 8, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function makeCheckerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  for (let x = 0; x < 16; x++) {
    for (let y = 0; y < 4; y++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#0f172a' : '#f8fafc';
      ctx.fillRect(x * 16, y * 16, 16, 16);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeHighwaySignTexture(topText: string, subText: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#065f46';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(topText, 256, 66);
  ctx.fillStyle = '#fde047';
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.fillText(subText, 256, 114);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildRaceTracksAndWalls(
  textures: WorldTextureSet,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
): RaceTracksAndWallsHandle {
  const root = new THREE.Group();
  root.name = 'RaceTracksAndWallsRoot';

  const disposables: Array<{ dispose: () => void }> = [];
  const raceFloodMaterials: THREE.MeshStandardMaterial[] = [];
  const deckSegs: TrackSeg[] = [];
  const wallColliders: Array<{ ax: number; az: number; bx: number; bz: number; r: number }> = [];

  const texLoader = new THREE.TextureLoader();
  const loadPbr = (url: string, isColor: boolean, rx = 1, ry = 1) => {
    const t = texLoader.load(url);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = Math.min(maxAnisotropy, 4);
    disposables.push(t);
    return t;
  };

  // Real PBR Concrete & Paving maps copied from hillbomb-sf
  const concreteColor = loadPbr('/sfmap/pbr/concrete_color.jpg', true, 1, 1);
  const concreteNormal = loadPbr('/sfmap/pbr/concrete_normal.jpg', false, 1, 1);
  const pavingColor = loadPbr('/sfmap/pbr/paving_color.jpg', true, 1, 1);
  const pavingNormal = loadPbr('/sfmap/pbr/paving_normal.jpg', false, 1, 1);

  const trackAsphaltTex = textures.streetAsphalt.clone();
  trackAsphaltTex.repeat.set(2, 1);
  trackAsphaltTex.needsUpdate = true;
  const trackNormalTex = textures.asphaltNormalMap.clone();
  trackNormalTex.repeat.set(2, 1);
  trackNormalTex.needsUpdate = true;
  disposables.push(trackAsphaltTex, trackNormalTex);

  const trackMat = new THREE.MeshStandardMaterial({
    map: trackAsphaltTex,
    normalMap: trackNormalTex,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: new THREE.Color('#272b33'),
    roughness: 0.78,
    metalness: 0.08,
    envMapIntensity: 0.35,
  });

  const concreteWallMat = new THREE.MeshStandardMaterial({
    map: concreteColor,
    normalMap: isSoftwareGl ? null : concreteNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    color: new THREE.Color('#d6d4ce'),
    roughness: 0.86,
    metalness: 0.04,
    envMapIntensity: 0.32,
  });

  const plazaPavingMat = new THREE.MeshStandardMaterial({
    map: pavingColor,
    normalMap: isSoftwareGl ? null : pavingNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: new THREE.Color('#cbd5e1'),
    roughness: 0.84,
    metalness: 0.05,
    envMapIntensity: 0.35,
  });

  const kerbTex = makeKerbTexture();
  const kerbMat = new THREE.MeshStandardMaterial({
    map: kerbTex,
    roughness: 0.72,
    metalness: 0.05,
    envMapIntensity: 0.25,
  });

  const checkerTex = makeCheckerTexture();
  const checkerMat = new THREE.MeshStandardMaterial({
    map: checkerTex,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#475569'),
    roughness: 0.38,
    metalness: 0.78,
    envMapIntensity: 0.85,
  });

  const bridgeOrangeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c2412a'),
    roughness: 0.52,
    metalness: 0.35,
    envMapIntensity: 0.65,
  });

  const checkpointGlowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#38bdf8'),
    emissive: new THREE.Color('#0ea5e9'),
    emissiveIntensity: 0.85,
    roughness: 0.3,
  });
  const floodGlowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff7ed'),
    emissive: new THREE.Color('#fde68a'),
    emissiveIntensity: 0.25,
    roughness: 0.25,
  });
  raceFloodMaterials.push(floodGlowMat, checkpointGlowMat);

  disposables.push(
    trackMat,
    concreteWallMat,
    plazaPavingMat,
    kerbTex,
    kerbMat,
    checkerTex,
    checkerMat,
    steelMat,
    bridgeOrangeMat,
    checkpointGlowMat,
    floodGlowMat,
  );

  // ============================================================================
  // 1. METRO GRAND PRIX SPEEDWAY & DRIFT CIRCUIT (x=2700, z=-1700, ZERO OVERLAP)
  // ============================================================================
  {
    const cx = METRO_GP_CIRCUIT.centerX;
    const cz = METRO_GP_CIRCUIT.centerZ;
    const ctrlOffsets: Array<[number, number]> = [
      [-235, -120],
      [-70, -250],
      [155, -240],
      [255, -90],
      [220, 75],
      [115, 45],
      [55, 165],
      [185, 240],
      [45, 275],
      [-155, 225],
      [-265, 95],
    ];
    const rawLoop = catmullClosed(
      ctrlOffsets.map(([dx, dz]) => [cx + dx, cz + dz]),
      180,
    );
    const loopPts3D: Array<[number, number, number]> = rawLoop.map(([x, z]) => [x, 0.08, z]);
    loopPts3D.push(loopPts3D[0]);

    const hw = 10.5; // 21m wide pro GT circuit track
    const wallOffset = hw + 3.2;

    const trackGeo = buildRibbonGeo(loopPts3D, hw, 1.5, 0.055);
    const trackMesh = new THREE.Mesh(trackGeo, trackMat);
    trackMesh.receiveShadow = true;
    root.add(trackMesh);
    disposables.push(trackGeo);

    // Paddock & Pit Apron Pad beside Main Straight
    const pitGeo = new THREE.BoxGeometry(150, 0.14, 34);
    const pitMesh = new THREE.Mesh(pitGeo, plazaPavingMat);
    pitMesh.position.set(cx + 35, 0.01, cz - 285);
    pitMesh.receiveShadow = true;
    root.add(pitMesh);
    disposables.push(pitGeo);

    // Outer & Inner Red-White Kerbs + Outer SAFER Concrete Walls
    const leftKerbPts: Array<[number, number, number]> = [];
    const rightKerbPts: Array<[number, number, number]> = [];
    const outerWallPts: Array<[number, number, number]> = [];
    const innerWallPts: Array<[number, number, number]> = [];

    for (let i = 0; i < loopPts3D.length; i++) {
      const prev = loopPts3D[(i - 1 + loopPts3D.length - 1) % (loopPts3D.length - 1)];
      const cur = loopPts3D[i];
      const next = loopPts3D[(i + 1) % (loopPts3D.length - 1)];
      let dx = next[0] - prev[0];
      let dz = next[2] - prev[2];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      const nx = -dz;
      const nz = dx;

      leftKerbPts.push([cur[0] - nx * (hw + 0.65), 0.12, cur[2] - nz * (hw + 0.65)]);
      rightKerbPts.push([cur[0] + nx * (hw + 0.65), 0.12, cur[2] + nz * (hw + 0.65)]);
      outerWallPts.push([cur[0] + nx * wallOffset, 0.0, cur[2] + nz * wallOffset]);
      innerWallPts.push([cur[0] - nx * wallOffset, 0.0, cur[2] - nz * wallOffset]);
    }

    const leftKerbGeo = buildRibbonGeo(leftKerbPts, 0.85, 1, 0.28);
    const rightKerbGeo = buildRibbonGeo(rightKerbPts, 0.85, 1, 0.28);
    const kerbGeo = mergeGeometries([leftKerbGeo, rightKerbGeo]);
    leftKerbGeo.dispose();
    rightKerbGeo.dispose();
    if (kerbGeo) {
      const kerbMesh = new THREE.Mesh(kerbGeo, kerbMat);
      kerbMesh.receiveShadow = true;
      root.add(kerbMesh);
      disposables.push(kerbGeo);
    }

    const outerWallGeo = buildExtrudedWallGeo(outerWallPts, 0.45, 1.35, -0.1, 0.22);
    const innerWallGeo = buildExtrudedWallGeo(innerWallPts, 0.45, 1.35, -0.1, 0.22);
    const wallsMerged = mergeGeometries([outerWallGeo, innerWallGeo]);
    outerWallGeo.dispose();
    innerWallGeo.dispose();
    if (wallsMerged) {
      const wallMesh = new THREE.Mesh(wallsMerged, concreteWallMat);
      wallMesh.castShadow = !isSoftwareGl;
      wallMesh.receiveShadow = true;
      root.add(wallMesh);
      disposables.push(wallsMerged);
    }

    for (let i = 0; i < outerWallPts.length - 1; i += 2) {
      const a = outerWallPts[i];
      const b = outerWallPts[Math.min(outerWallPts.length - 1, i + 2)];
      wallColliders.push({ ax: a[0], az: a[2], bx: b[0], bz: b[2], r: 0.7 });
      const ia = innerWallPts[i];
      const ib = innerWallPts[Math.min(innerWallPts.length - 1, i + 2)];
      wallColliders.push({ ax: ia[0], az: ia[2], bx: ib[0], bz: ib[2], r: 0.7 });
    }

    // Start/Finish Gantry + 5 GTA/CPM Checkpoint Arches + Floodlight Towers around the track
    const gantryIndices = [18, 48, 82, 114, 148];
    const pylonGeo = new THREE.BoxGeometry(0.9, 8.6, 0.9);
    const beamGeo = new THREE.BoxGeometry(hw * 2 + 4.4, 1.3, 1.2);
    const bannerGeo = new THREE.PlaneGeometry(hw * 2 + 2.4, 2.0);
    const lampHeadGeo = new THREE.BoxGeometry(1.8, 0.5, 0.9);
    const poleGeo = new THREE.CylinderGeometry(0.22, 0.34, 14, 6);
    disposables.push(pylonGeo, beamGeo, bannerGeo, lampHeadGeo, poleGeo);

    for (let gi = 0; gi < gantryIndices.length; gi++) {
      const idx = gantryIndices[gi];
      const a = loopPts3D[idx];
      const b = loopPts3D[(idx + 1) % (loopPts3D.length - 1)];
      const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);

      const gate = new THREE.Group();
      gate.position.set(a[0], 0.08, a[2]);
      gate.rotation.y = yaw;

      const pL = new THREE.Mesh(pylonGeo, gi === 0 ? steelMat : checkpointGlowMat);
      pL.position.set(-(hw + 1.8), 4.3, 0);
      pL.castShadow = !isSoftwareGl;
      const pR = new THREE.Mesh(pylonGeo, gi === 0 ? steelMat : checkpointGlowMat);
      pR.position.set(hw + 1.8, 4.3, 0);
      pR.castShadow = !isSoftwareGl;
      const top = new THREE.Mesh(beamGeo, gi === 0 ? steelMat : checkpointGlowMat);
      top.position.set(0, 8.4, 0);
      top.castShadow = !isSoftwareGl;
      gate.add(pL, pR, top);

      if (gi === 0) {
        const banner = new THREE.Mesh(bannerGeo, checkerMat);
        banner.position.set(0, 7.2, 0.66);
        const startStrip = new THREE.Mesh(bannerGeo, checkerMat);
        startStrip.rotation.x = -Math.PI / 2;
        startStrip.position.set(0, 0.05, 0);
        startStrip.scale.set(0.92, 1.6, 1);
        gate.add(banner, startStrip);
      }

      root.add(gate);
    }

    // Trackside Floodlight Towers
    for (let li = 0; li < loopPts3D.length - 1; li += 15) {
      const cur = loopPts3D[li];
      const next = loopPts3D[(li + 1) % (loopPts3D.length - 1)];
      let dx = next[0] - cur[0];
      let dz = next[2] - cur[2];
      const len = Math.hypot(dx, dz) || 1;
      dx /= len;
      dz /= len;
      const nx = -dz;
      const nz = dx;

      const tx = cur[0] + nx * (wallOffset + 2.2);
      const tz = cur[2] + nz * (wallOffset + 2.2);
      const pole = new THREE.Mesh(poleGeo, steelMat);
      pole.position.set(tx, 7.0, tz);
      pole.castShadow = !isSoftwareGl;
      const head = new THREE.Mesh(lampHeadGeo, floodGlowMat);
      head.position.set(cur[0] + nx * (wallOffset + 1.2), 14.0, cur[2] + nz * (wallOffset + 1.2));
      head.lookAt(cur[0], 0, cur[2]);
      root.add(pole, head);
    }
  }

  // ============================================================================
  // 2. PACIFIC BAY EXPRESSWAY BRIDGE (Links x=-5150 West Hwy -> x=-9900 SF)
  // ============================================================================
  {
    const bridgePts: Array<[number, number, number]> = [];
    const xStart = -5150;
    const xEnd = -9900;
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = xStart + (xEnd - xStart) * t;
      // Smooth arch rising cleanly 19m above Bay water and descending onto SF Market/Embarcadero (~4.2m)
      const ramp = Math.sin(t * Math.PI);
      const sfApproach = t > 0.85 ? ((t - 0.85) / 0.15) * 4.2 : 0;
      const y = Math.max(0.15, ramp * 19.0 + sfApproach * (1 - ramp * 0.4));
      bridgePts.push([x, y, -40]);
    }

    const bHw = 13.5; // 27m wide 6-lane divided expressway bridge
    const deckGeo = buildRibbonGeo(bridgePts, bHw, 2.2, 0.045);
    const deckMesh = new THREE.Mesh(deckGeo, trackMat);
    deckMesh.castShadow = !isSoftwareGl;
    deckMesh.receiveShadow = true;
    root.add(deckMesh);
    disposables.push(deckGeo);

    // Underside structural box-girder slab
    const underPts = bridgePts.map(([x, y, z]): [number, number, number] => [x, y - 0.7, z]);
    const girderGeo = buildExtrudedWallGeo(underPts, bHw + 0.4, 0.75, -0.9, 0.12);
    const girderMesh = new THREE.Mesh(girderGeo, concreteWallMat);
    girderMesh.castShadow = !isSoftwareGl;
    girderMesh.receiveShadow = true;
    root.add(girderMesh);
    disposables.push(girderGeo);

    // Outer Concrete Jersey Barriers + Center Median Wall
    const leftWallPts = bridgePts.map(([x, y, z]): [number, number, number] => [x, y, z - (bHw + 0.3)]);
    const rightWallPts = bridgePts.map(([x, y, z]): [number, number, number] => [x, y, z + (bHw + 0.3)]);
    const centerWallPts = bridgePts.map(([x, y, z]): [number, number, number] => [x, y, z]);
    const gL = buildExtrudedWallGeo(leftWallPts, 0.38, 1.25, 0, 0.25);
    const gR = buildExtrudedWallGeo(rightWallPts, 0.38, 1.25, 0, 0.25);
    const gM = buildExtrudedWallGeo(centerWallPts, 0.32, 0.95, 0, 0.25);
    const bridgeWallsGeo = mergeGeometries([gL, gR, gM]);
    gL.dispose();
    gR.dispose();
    gM.dispose();
    if (bridgeWallsGeo) {
      const bwMesh = new THREE.Mesh(bridgeWallsGeo, concreteWallMat);
      bwMesh.castShadow = !isSoftwareGl;
      bwMesh.receiveShadow = true;
      root.add(bwMesh);
      disposables.push(bridgeWallsGeo);
    }

    for (let i = 0; i < bridgePts.length - 1; i++) {
      const a = bridgePts[i];
      const b = bridgePts[i + 1];
      deckSegs.push({
        ax: a[0],
        az: a[2],
        bx: b[0],
        bz: b[2],
        ay: a[1],
        by: b[1],
        hw: bHw,
        wallOffset: bHw + 0.3,
      });
      wallColliders.push({
        ax: a[0],
        az: a[2] - (bHw + 0.3),
        bx: b[0],
        bz: b[2] - (bHw + 0.3),
        r: 0.55,
      });
      wallColliders.push({
        ax: a[0],
        az: a[2] + (bHw + 0.3),
        bx: b[0],
        bz: b[2] + (bHw + 0.3),
        r: 0.55,
      });
    }

    // Bridge Concrete Piers + 2 Cable-Stayed Pylon Towers
    const pierGeo = new THREE.BoxGeometry(4.2, 34, 18);
    const towerLegGeo = new THREE.BoxGeometry(2.6, 86, 2.6);
    const towerCrossGeo = new THREE.BoxGeometry(2.2, 3.2, bHw * 2 + 4);
    disposables.push(pierGeo, towerLegGeo, towerCrossGeo);

    for (let i = 5; i < bridgePts.length - 4; i += 6) {
      const [px, py, pz] = bridgePts[i];
      const pier = new THREE.Mesh(pierGeo, concreteWallMat);
      pier.position.set(px, py - 17.5, pz);
      pier.castShadow = !isSoftwareGl;
      pier.receiveShadow = true;
      root.add(pier);
    }

    const pylonXs = [-6850, -8250];
    for (const tx of pylonXs) {
      const tower = new THREE.Group();
      tower.position.set(tx, 0, -40);
      const legL = new THREE.Mesh(towerLegGeo, bridgeOrangeMat);
      legL.position.set(0, 38, -(bHw + 1.4));
      legL.castShadow = !isSoftwareGl;
      const legR = new THREE.Mesh(towerLegGeo, bridgeOrangeMat);
      legR.position.set(0, 38, bHw + 1.4);
      legR.castShadow = !isSoftwareGl;
      const crossTop = new THREE.Mesh(towerCrossGeo, bridgeOrangeMat);
      crossTop.position.set(0, 74, 0);
      const crossMid = new THREE.Mesh(towerCrossGeo, bridgeOrangeMat);
      crossMid.position.set(0, 48, 0);
      tower.add(legL, legR, crossTop, crossMid);
      root.add(tower);

      // Stay cables from tower top
      for (const side of [-1, 1]) {
        const z = side * (bHw + 1.2);
        for (const spanX of [-260, -180, -100, 100, 180, 260]) {
          const anchorY = 17.5;
          const topY = 74;
          const dx = spanX;
          const dy = anchorY - topY;
          const len = Math.hypot(dx, dy);
          const cableGeo = new THREE.CylinderGeometry(0.11, 0.11, len, 4);
          const cable = new THREE.Mesh(cableGeo, steelMat);
          cable.position.set(tx + spanX * 0.5, (anchorY + topY) * 0.5, -40 + z);
          cable.rotation.z = Math.atan2(dx, -dy);
          root.add(cable);
          disposables.push(cableGeo);
        }
      }
    }

    // Highway Overhead Direction Gantries
    const signTexEast = makeHighwaySignTexture('SAN FRANCISCO  WEST', 'GOLDEN GATE · MARKET ST · BAY BRIDGE');
    const signTexWest = makeHighwaySignTexture('DAVIS METRO  EAST', 'CPM GARAGE · GP SPEEDWAY · DISTRICTS');
    const signMatEast = new THREE.MeshStandardMaterial({ map: signTexEast, roughness: 0.45 });
    const signMatWest = new THREE.MeshStandardMaterial({ map: signTexWest, roughness: 0.45 });
    const signBoardGeo = new THREE.PlaneGeometry(14, 4.2);
    const gantrySpanGeo = new THREE.BoxGeometry(0.8, 0.8, bHw * 2 + 2);
    const gantryPostGeo = new THREE.BoxGeometry(0.7, 9.5, 0.7);
    disposables.push(signTexEast, signTexWest, signMatEast, signMatWest, signBoardGeo, gantrySpanGeo, gantryPostGeo);

    for (const [gx, mat] of [
      [-5550, signMatEast],
      [-9450, signMatWest],
    ] as const) {
      const t = (gx - xStart) / (xEnd - xStart);
      const idx = Math.max(0, Math.min(bridgePts.length - 1, Math.round(t * steps)));
      const gy = bridgePts[idx][1];
      const g = new THREE.Group();
      g.position.set(gx, gy, -40);
      const p1 = new THREE.Mesh(gantryPostGeo, steelMat);
      p1.position.set(0, 4.75, -(bHw + 0.6));
      const p2 = new THREE.Mesh(gantryPostGeo, steelMat);
      p2.position.set(0, 4.75, bHw + 0.6);
      const bar = new THREE.Mesh(gantrySpanGeo, steelMat);
      bar.position.set(0, 9.3, 0);
      const board = new THREE.Mesh(signBoardGeo, mat);
      board.position.set(0.5, 7.6, 0);
      board.rotation.y = Math.PI * 0.5;
      const boardBack = new THREE.Mesh(signBoardGeo, mat);
      boardBack.position.set(-0.5, 7.6, 0);
      boardBack.rotation.y = -Math.PI * 0.5;
      g.add(p1, p2, bar, board, boardBack);
      root.add(g);
    }
  }

  // ============================================================================
  // 3. CONCRETE GUARDRAIL WALLS BORDERING DAVIS / WEST BOULEVARD CORRIDOR
  // ============================================================================
  {
    const segPairs: Array<[Array<[number, number, number]>, Array<[number, number, number]>]> = [
      [
        [[-5140, 0, -54], [-4240, 0, -54]],
        [[-5140, 0, -26], [-4240, 0, -26]],
      ],
      [
        [[1460, 0, -54], [2680, 0, -54]],
        [[1460, 0, -26], [2680, 0, -26]],
      ],
    ];
    const wGeos: THREE.BufferGeometry[] = [];
    for (const [lPts, rPts] of segPairs) {
      wGeos.push(buildExtrudedWallGeo(lPts, 0.35, 0.95, -0.1, 0.25));
      wGeos.push(buildExtrudedWallGeo(rPts, 0.35, 0.95, -0.1, 0.25));
      wallColliders.push({ ax: lPts[0][0], az: lPts[0][2], bx: lPts[1][0], bz: lPts[1][2], r: 0.6 });
      wallColliders.push({ ax: rPts[0][0], az: rPts[0][2], bx: rPts[1][0], bz: rPts[1][2], r: 0.6 });
    }
    const mergedHwyWalls = mergeGeometries(wGeos);
    wGeos.forEach((g) => g.dispose());
    if (mergedHwyWalls) {
      const m = new THREE.Mesh(mergedHwyWalls, concreteWallMat);
      m.castShadow = !isSoftwareGl;
      m.receiveShadow = true;
      root.add(m);
      disposables.push(mergedHwyWalls);
    }
  }

  const groundAt = (x: number, z: number): number | null => {
    if (x < -9960 || x > -5120 || z < -62 || z > -18) return null;
    for (let i = 0; i < deckSegs.length; i++) {
      const s = deckSegs[i];
      if (x > Math.max(s.ax, s.bx) + 6 || x < Math.min(s.ax, s.bx) - 6) continue;
      const dx = s.bx - s.ax;
      const dz = s.bz - s.az;
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2));
      const px = s.ax + dx * t;
      const pz = s.az + dz * t;
      if (Math.hypot(x - px, z - pz) <= s.hw + 0.5) {
        return s.ay + (s.by - s.ay) * t + 0.04;
      }
    }
    return null;
  };

  const resolveCircle = (x: number, z: number, r: number): [number, number] => {
    let cx = x;
    let cz = z;
    // Fast spatial rejection outside speedway & bridge
    const nearBridge = cx >= -9950 && cx <= -4200 && Math.abs(cz + 40) <= 32;
    const nearGP =
      Math.abs(cx - METRO_GP_CIRCUIT.centerX) <= METRO_GP_CIRCUIT.halfSpan &&
      Math.abs(cz - METRO_GP_CIRCUIT.centerZ) <= METRO_GP_CIRCUIT.halfSpan;
    const nearEastHwy = cx >= 1440 && cx <= 2700 && Math.abs(cz + 40) <= 24;
    if (!nearBridge && !nearGP && !nearEastHwy) return [cx, cz];

    for (let i = 0; i < wallColliders.length; i++) {
      const w = wallColliders[i];
      const minX = Math.min(w.ax, w.bx) - (w.r + r);
      const maxX = Math.max(w.ax, w.bx) + (w.r + r);
      const minZ = Math.min(w.az, w.bz) - (w.r + r);
      const maxZ = Math.max(w.az, w.bz) + (w.r + r);
      if (cx < minX || cx > maxX || cz < minZ || cz > maxZ) continue;
      const dx = w.bx - w.ax;
      const dz = w.bz - w.az;
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((cx - w.ax) * dx + (cz - w.az) * dz) / l2));
      const px = w.ax + dx * t;
      const pz = w.az + dz * t;
      const ex = cx - px;
      const ez = cz - pz;
      const d = Math.hypot(ex, ez);
      const minD = w.r + r;
      if (d < minD) {
        const inv = 1 / (d || 1e-5);
        cx = px + ex * inv * minD;
        cz = pz + ez * inv * minD;
      }
    }
    return [cx, cz];
  };

  return {
    root,
    raceFloodMaterials,
    groundAt,
    resolveCircle,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
