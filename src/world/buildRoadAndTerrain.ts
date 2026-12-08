import * as THREE from 'three';
import type { WorldTextureSet } from './proceduralTextures';
import {
  ALL_CURVED_ROADS,
  BLUE_ISLAND,
  type CurvedRoadSample,
  DESERT_STATE,
  GLACIER_STATE,
  HARBOR_STATE,
  HIGHWAY_WIDTH,
  isInCustomDistrict,
  isInGlacierState,
  LA_PUERTA_CURVE_SAMPLES,
  sanAndreasCoastRadius,
  SIDEWALK_WIDTH,
  STREET_WIDTH,
  terrainHeightAt,
  WORLD_HALF_EXTENT,
} from './worldLayout';

export interface RoadAndTerrainHandle {
  root: THREE.Group;
  raceFloodMaterials: THREE.MeshStandardMaterial[];
  updateWater: (elapsed: number) => void;
  dispose: () => void;
}

function buildRibbonStripGeometry(
  samples: readonly CurvedRoadSample[],
  offsetLeft: number,
  offsetRight: number,
  yLeft: number,
  yRight: number,
  uvRepeatPerMeter: number,
): THREE.BufferGeometry {
  const count = samples.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let accumDist = 0;
  for (let i = 0; i < count; i++) {
    const s = samples[i];
    if (i > 0) {
      const prev = samples[i - 1];
      accumDist += Math.hypot(s.x - prev.x, s.z - prev.z);
    }
    const len = Math.hypot(s.tx, s.tz) || 1;
    const nx = -s.tz / len;
    const nz = s.tx / len;

    const lx = s.x + nx * offsetLeft;
    const lz = s.z + nz * offsetLeft;
    const rx = s.x + nx * offsetRight;
    const rz = s.z + nz * offsetRight;

    positions.push(lx, yLeft, lz, rx, yRight, rz);
    const v = accumDist * uvRepeatPerMeter;
    uvs.push(0, v, 1, v);

    if (i < count - 1) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildRoadAndTerrain(
  textures: WorldTextureSet,
  isSoftwareGl: boolean,
): RoadAndTerrainHandle {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const raceFloodMaterials: THREE.MeshStandardMaterial[] = [];

  // ============================================================================
  // 1. CONTINUOUS 8.8km x 8.8km MULTI-STATE TERRAIN (TAR, GRASS, DRY SAND, ICE)
  // ============================================================================
  const terrainGeo = new THREE.PlaneGeometry(
    WORLD_HALF_EXTENT * 2,
    WORLD_HALF_EXTENT * 2,
    280,
    280,
  );
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  const colorArray = new Float32Array(posAttr.count * 3);
  const groundMixArray = new Float32Array(posAttr.count);
  const sandMixArray = new Float32Array(posAttr.count);
  const iceMixArray = new Float32Array(posAttr.count);

  const cWhite = new THREE.Color(0xffffff);
  const cHillDry = new THREE.Color(0xd2bd88);
  const cSandTint = new THREE.Color(0xf6dfaa);
  const cIceTint = new THREE.Color(0xeef8ff);
  const tmpCol = new THREE.Color();

  // Natural grass kept only in scenic forest parks & mountains (NOT everywhere!)
  const scenicGrassZones: Array<[number, number, number, number]> = [
    [-1240, 920, 190, 140], // Southwest Forest Valley
    [-840, -1950, 230, 230], // Northwest Mountain Ridge
    [-1140, 1460, 320, 95], // Night Forest Parkway
  ];

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = terrainHeightAt(x, z);
    posAttr.setY(i, y);

    tmpCol.copy(cWhite);

    let groundMix = 0;
    let sandMix = 0;
    let iceMix = 0;

    // 1. Frostpeak North-East Giant Ice & Snow State
    const distGlacier = Math.hypot(x - GLACIER_STATE.centerX, z - GLACIER_STATE.centerZ);
    if (isInGlacierState(x, z)) {
      iceMix = THREE.MathUtils.clamp((GLACIER_STATE.radius - distGlacier) / 140, 0, 1);
      tmpCol.lerp(cIceTint, iceMix * 0.72);
    }

    // 2. Bone County West / Southwest Dry Real Sand State
    if (x < -1620 && z >= DESERT_STATE.minZ && z <= DESERT_STATE.maxZ && !isInCustomDistrict(x, z, 28)) {
      sandMix = THREE.MathUtils.clamp((-1620 - x) / 180, 0, 1);
      tmpCol.lerp(cSandTint, sandMix * 0.52);
    }

    // 3. Outer Hillside Grass (above urban ground level, outside desert & ice)
    if (y > 7.5 && sandMix < 0.5 && iceMix < 0.5) {
      groundMix = Math.max(groundMix, THREE.MathUtils.clamp((y - 7.5) / 14.0, 0, 1));
    }

    for (let s = 0; s < scenicGrassZones.length; s++) {
      const [sx, sz, rx, rz] = scenicGrassZones[s];
      const normDist = Math.hypot((x - sx) / rx, (z - sz) / rz);
      if (normDist < 1.25) {
        const parkMix = THREE.MathUtils.clamp(1 - (normDist - 0.8) / 0.45, 0, 1);
        groundMix = Math.max(groundMix, parkMix);
      }
    }

    if (y > 6 && iceMix < 0.3 && sandMix < 0.3) {
      const hillT = THREE.MathUtils.clamp((y - 6) / 38, 0, 0.65);
      tmpCol.lerp(cHillDry, hillT);
    }

    // 4. Sandy Beaches around outer continent, Blue Island & Harbor Island
    const radial = Math.hypot(x, z);
    const coastR = sanAndreasCoastRadius(x, z);
    if (radial > coastR - 145) {
      const beachT = THREE.MathUtils.clamp((radial - (coastR - 125)) / 70, 0, 1);
      if (iceMix > 0.35) {
        iceMix = Math.max(iceMix, beachT);
      } else {
        sandMix = Math.max(sandMix, beachT);
        tmpCol.lerp(cSandTint, beachT * 0.65);
      }
    }

    const distIsland = Math.hypot(x - BLUE_ISLAND.islandCenterX, z - BLUE_ISLAND.islandCenterZ);
    const distOcean = Math.hypot(x - BLUE_ISLAND.oceanCenterX, z - BLUE_ISLAND.oceanCenterZ);
    if (distIsland < BLUE_ISLAND.islandRadius + 18) {
      groundMix = 1;
    }
    if (
      (distIsland > BLUE_ISLAND.islandRadius - 36 && distIsland < BLUE_ISLAND.islandRadius + 15) ||
      (distOcean > BLUE_ISLAND.oceanRadius - 42 && distOcean < BLUE_ISLAND.oceanRadius + 12)
    ) {
      sandMix = 1;
    }

    const distHarborIsland = Math.hypot(x - HARBOR_STATE.islandCenterX, z - HARBOR_STATE.islandCenterZ);
    const distHarborOcean = Math.hypot(x - HARBOR_STATE.oceanCenterX, z - HARBOR_STATE.oceanCenterZ);
    if (distHarborIsland < HARBOR_STATE.islandRadius - 24) {
      groundMix = Math.max(groundMix, 0.72);
    }
    if (
      (distHarborIsland > HARBOR_STATE.islandRadius - 45 &&
        distHarborIsland < HARBOR_STATE.islandRadius + 18) ||
      (distHarborOcean > HARBOR_STATE.oceanRadius - 52 &&
        distHarborOcean < HARBOR_STATE.oceanRadius + 16)
    ) {
      sandMix = 1;
    }

    groundMixArray[i] = groundMix;
    sandMixArray[i] = sandMix;
    iceMixArray[i] = iceMix;
    colorArray[i * 3] = tmpCol.r;
    colorArray[i * 3 + 1] = tmpCol.g;
    colorArray[i * 3 + 2] = tmpCol.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colorArray, 3));
  terrainGeo.setAttribute('aGroundMix', new THREE.BufferAttribute(groundMixArray, 1));
  terrainGeo.setAttribute('aSandMix', new THREE.BufferAttribute(sandMixArray, 1));
  terrainGeo.setAttribute('aIceMix', new THREE.BufferAttribute(iceMixArray, 1));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.grassTerrain,
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.03,
    envMapIntensity: 0.18,
  });
  terrainMat.customProgramCacheKey = () => 'terrain-4biome-v2';
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTarMap = { value: textures.urbanTarFloor };
    shader.uniforms.uSandMap = { value: textures.drySandTerrain };
    shader.uniforms.uIceMap = { value: textures.iceSnowTerrain };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aGroundMix;
        attribute float aSandMix;
        attribute float aIceMix;
        varying float vGroundMix;
        varying float vSandMix;
        varying float vIceMix;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGroundMix = aGroundMix;
        vSandMix = aSandMix;
        vIceMix = aIceMix;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uTarMap;
        uniform sampler2D uSandMap;
        uniform sampler2D uIceMap;
        varying float vGroundMix;
        varying float vSandMix;
        varying float vIceMix;`,
      )
      .replace(
        'vec4 sampledDiffuseColor = texture2D( map, vMapUv );',
        `vec4 sampledTar = texture2D( uTarMap, vMapUv );
        vec4 sampledGrass = texture2D( map, vMapUv );
        vec4 sampledSand = texture2D( uSandMap, vMapUv );
        vec4 sampledIce = texture2D( uIceMap, vMapUv );
        vec4 baseCol = mix( sampledTar, sampledGrass, clamp( vGroundMix, 0.0, 1.0 ) );
        baseCol = mix( baseCol, sampledSand, clamp( vSandMix, 0.0, 1.0 ) );
        vec4 sampledDiffuseColor = mix( baseCol, sampledIce, clamp( vIceMix, 0.0, 1.0 ) );`,
      );
  };
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  root.add(terrain);
  disposables.push(terrainGeo, terrainMat);

  // ============================================================================
  // 2. SHARED REALISTIC ASPHALT, SIDEWALK & FREEWAY MATERIALS
  // ============================================================================
  const highwayTexEW = textures.highwayAsphalt.clone();
  highwayTexEW.repeat.set(130, 1);
  highwayTexEW.needsUpdate = true;
  const highwayMatEW = new THREE.MeshStandardMaterial({
    map: highwayTexEW,
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 0.24,
  });
  const highwayTexNS = textures.highwayAsphalt.clone();
  highwayTexNS.repeat.set(130, 1);
  highwayTexNS.needsUpdate = true;
  const highwayMatNS = new THREE.MeshStandardMaterial({
    map: highwayTexNS,
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 0.24,
  });

  const streetMatEW = new THREE.MeshStandardMaterial({
    map: textures.streetAsphalt,
    roughness: 0.8,
    metalness: 0.04,
    envMapIntensity: 0.22,
  });
  const streetTexNS = textures.streetAsphalt.clone();
  streetTexNS.needsUpdate = true;
  const streetMatNS = new THREE.MeshStandardMaterial({
    map: streetTexNS,
    roughness: 0.8,
    metalness: 0.04,
    envMapIntensity: 0.22,
  });

  const curvedRoadMat = new THREE.MeshStandardMaterial({
    map: textures.curvedStreetAsphalt,
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 0.24,
  });

  const sidewalkTex = textures.sidewalkTile.clone();
  sidewalkTex.repeat.set(72, 1);
  sidewalkTex.needsUpdate = true;
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: sidewalkTex,
    roughness: 0.86,
    metalness: 0.03,
    envMapIntensity: 0.2,
  });

  const curvedSidewalkMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalkTile,
    roughness: 0.86,
    metalness: 0.03,
    envMapIntensity: 0.2,
  });

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xc2b39a,
    roughness: 0.84,
    metalness: 0.04,
    envMapIntensity: 0.2,
  });

  const latticeWallMat = new THREE.MeshStandardMaterial({
    map: textures.retainingLattice,
    roughness: 0.86,
    metalness: 0.03,
    envMapIntensity: 0.16,
  });

  const lowerWallMat = new THREE.MeshStandardMaterial({
    map: textures.retainingLowerWall,
    roughness: 0.84,
    metalness: 0.03,
    envMapIntensity: 0.18,
  });

  const steelDarkMat = new THREE.MeshStandardMaterial({
    color: 0x28303b,
    roughness: 0.42,
    metalness: 0.72,
    envMapIntensity: 0.4,
  });

  const steelRedMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.46,
    metalness: 0.56,
    envMapIntensity: 0.35,
  });

  const medianGrassMat = new THREE.MeshStandardMaterial({
    map: textures.grassTerrain,
    color: 0x8ea44c,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.15,
  });

  disposables.push(
    highwayTexEW,
    highwayMatEW,
    highwayTexNS,
    highwayMatNS,
    streetMatEW,
    streetTexNS,
    streetMatNS,
    curvedRoadMat,
    sidewalkTex,
    sidewalkMat,
    curvedSidewalkMat,
    concreteMat,
    latticeWallMat,
    lowerWallMat,
    steelDarkMat,
    steelRedMat,
    medianGrassMat,
  );

  // ============================================================================
  // 3. WIDE CROSS-MAP EXPRESSWAYS (46m WIDE) + LA PUERTA ELEVATED FREEWAY OVERPASS
  // ============================================================================
  const ewHwLength = 5700; // spans [-2850, 2850]
  const ewHwGeo = new THREE.PlaneGeometry(ewHwLength, HIGHWAY_WIDTH);
  ewHwGeo.rotateX(-Math.PI / 2);
  const ewHw = new THREE.Mesh(ewHwGeo, highwayMatEW);
  ewHw.position.set(0, 0.22, 0);
  ewHw.receiveShadow = true;
  root.add(ewHw);

  const nsHwLength = 5700; // spans [-2850, 2850]
  const nsHwGeo = new THREE.PlaneGeometry(HIGHWAY_WIDTH, nsHwLength);
  nsHwGeo.rotateX(-Math.PI / 2);
  const nsUv = nsHwGeo.attributes.uv;
  for (let i = 0; i < nsUv.count; i++) {
    nsUv.setXY(i, nsUv.getY(i), nsUv.getX(i));
  }
  const nsHw = new THREE.Mesh(nsHwGeo, highwayMatNS);
  nsHw.position.set(0, 0.24, 0);
  nsHw.receiveShadow = true;
  root.add(nsHw);
  disposables.push(ewHwGeo, nsHwGeo);

  const hwSidewalkGeo = new THREE.BoxGeometry(ewHwLength, 0.34, SIDEWALK_WIDTH);
  [-1, 1].forEach((side) => {
    const sw = new THREE.Mesh(hwSidewalkGeo, sidewalkMat);
    sw.position.set(0, 0.17, side * (HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH * 0.5));
    sw.receiveShadow = true;
    root.add(sw);
  });
  disposables.push(hwSidewalkGeo);

  const jerseyGeo = new THREE.BoxGeometry(1, 0.85, 0.72);
  disposables.push(jerseyGeo);
  const ewBarriers: Array<[number, number]> = [
    [-2780, -2250],
    [-2150, -1500],
    [-1410, -1330],
    [-1250, -1020],
    [-935, -820],
    [-740, -640],
    [-560, -455],
    [-375, -185],
    [-110, -35],
    [35, 165],
    [285, 460],
    [560, 575],
    [655, 656],
    [735, 745],
    [825, 1080],
    [1160, 1230],
    [1310, 1500],
    [1580, 2750],
  ];
  for (const [x1, x2] of ewBarriers) {
    if (x2 - x1 < 4) continue;
    const bar = new THREE.Mesh(jerseyGeo, concreteMat);
    bar.scale.set(x2 - x1, 1, 1);
    bar.position.set((x1 + x2) * 0.5, 0.58, 0);
    bar.castShadow = !isSoftwareGl;
    bar.receiveShadow = true;
    root.add(bar);
  }

  // Elevated Concrete Freeway Overpass widened for 46m Expressway
  const overpassGroup = new THREE.Group();
  const deckGeo = new THREE.BoxGeometry(142, 1.5, 28);
  const rampGeo = new THREE.BoxGeometry(106, 1.35, 28);
  const pierGeo = new THREE.CylinderGeometry(1.55, 1.85, 10.5, 12);
  const ribGeo = new THREE.BoxGeometry(1.2, 3.4, 30.5);
  const railGeo = new THREE.BoxGeometry(142, 1.25, 0.7);
  disposables.push(deckGeo, rampGeo, pierGeo, ribGeo, railGeo);

  const mainDeck = new THREE.Mesh(deckGeo, highwayMatEW);
  mainDeck.position.set(0, 10.8, 0);
  mainDeck.castShadow = !isSoftwareGl;
  mainDeck.receiveShadow = true;
  overpassGroup.add(mainDeck);

  for (let rx = -60; rx <= 60; rx += 15) {
    const rib = new THREE.Mesh(ribGeo, concreteMat);
    rib.position.set(rx, 9.2, 0);
    rib.castShadow = !isSoftwareGl;
    overpassGroup.add(rib);
  }

  [-13.6, 13.6].forEach((rz) => {
    const r = new THREE.Mesh(railGeo, concreteMat);
    r.position.set(0, 12.0, rz);
    r.castShadow = !isSoftwareGl;
    overpassGroup.add(r);
  });

  const westRamp = new THREE.Mesh(rampGeo, highwayMatEW);
  westRamp.position.set(-120, 5.6, 0);
  westRamp.rotation.z = 0.105;
  westRamp.castShadow = !isSoftwareGl;
  westRamp.receiveShadow = true;

  const eastRamp = new THREE.Mesh(rampGeo, highwayMatEW);
  eastRamp.position.set(120, 5.6, 0);
  eastRamp.rotation.z = -0.105;
  eastRamp.castShadow = !isSoftwareGl;
  eastRamp.receiveShadow = true;
  overpassGroup.add(westRamp, eastRamp);

  [-56, -28, 28, 56].forEach((px) => {
    [-9.5, 9.5].forEach((pz) => {
      const pier = new THREE.Mesh(pierGeo, concreteMat);
      pier.position.set(px, 5.2, pz);
      pier.castShadow = !isSoftwareGl;
      pier.receiveShadow = true;
      overpassGroup.add(pier);
    });
  });

  const lowWallGeo = new THREE.BoxGeometry(118, 4.4, 2.2);
  const latticeWallGeo = new THREE.BoxGeometry(118, 4.8, 2.0);
  const wallCapGeo = new THREE.BoxGeometry(119, 0.45, 2.6);
  disposables.push(lowWallGeo, latticeWallGeo, wallCapGeo);

  [-31, 31].forEach((wz) => {
    const sign = Math.sign(wz);
    const lowW = new THREE.Mesh(lowWallGeo, lowerWallMat);
    lowW.position.set(-96, 2.2, wz);
    lowW.castShadow = !isSoftwareGl;
    lowW.receiveShadow = true;

    const capL = new THREE.Mesh(wallCapGeo, concreteMat);
    capL.position.set(-96, 4.5, wz);

    const upW = new THREE.Mesh(latticeWallGeo, latticeWallMat);
    upW.position.set(-96, 6.9, wz + sign * 2.2);
    upW.castShadow = !isSoftwareGl;
    upW.receiveShadow = true;

    overpassGroup.add(lowW, capL, upW);
  });

  root.add(overpassGroup);

  // ============================================================================
  // 4. SWEEPING CURVED LOS SANTOS BOULEVARDS & CLEAN CONCRETE CURBS
  // ============================================================================
  ALL_CURVED_ROADS.forEach((cr) => {
    const halfW = cr.width * 0.5;
    const swOuter = halfW + cr.sidewalk;

    const roadGeo = buildRibbonStripGeometry(
      cr.samples,
      -halfW,
      halfW,
      0.21,
      0.21,
      0.045,
    );
    const roadMesh = new THREE.Mesh(roadGeo, curvedRoadMat);
    roadMesh.receiveShadow = true;
    root.add(roadMesh);
    disposables.push(roadGeo);

    const leftSwGeo = buildRibbonStripGeometry(
      cr.samples,
      -swOuter,
      -halfW,
      0.44,
      0.44,
      0.16,
    );
    const rightSwGeo = buildRibbonStripGeometry(
      cr.samples,
      halfW,
      swOuter,
      0.44,
      0.44,
      0.16,
    );
    const leftSw = new THREE.Mesh(leftSwGeo, curvedSidewalkMat);
    leftSw.receiveShadow = true;
    const rightSw = new THREE.Mesh(rightSwGeo, curvedSidewalkMat);
    rightSw.receiveShadow = true;
    root.add(leftSw, rightSw);
    disposables.push(leftSwGeo, rightSwGeo);

    const leftCurbGeo = buildRibbonStripGeometry(
      cr.samples,
      -halfW - 0.35,
      -halfW,
      0.46,
      0.19,
      0.1,
    );
    const rightCurbGeo = buildRibbonStripGeometry(
      cr.samples,
      halfW,
      halfW + 0.35,
      0.19,
      0.46,
      0.1,
    );
    root.add(new THREE.Mesh(leftCurbGeo, concreteMat), new THREE.Mesh(rightCurbGeo, concreteMat));
    disposables.push(leftCurbGeo, rightCurbGeo);
  });

  const lpLowGeo = buildRibbonStripGeometry(
    LA_PUERTA_CURVE_SAMPLES,
    -23.0,
    -22.2,
    4.6,
    0.2,
    0.05,
  );
  const lpUpGeo = buildRibbonStripGeometry(
    LA_PUERTA_CURVE_SAMPLES,
    -25.5,
    -24.6,
    8.2,
    4.6,
    0.05,
  );
  const lpLow = new THREE.Mesh(lpLowGeo, lowerWallMat);
  lpLow.castShadow = !isSoftwareGl;
  lpLow.receiveShadow = true;
  const lpUp = new THREE.Mesh(lpUpGeo, latticeWallMat);
  lpUp.castShadow = !isSoftwareGl;
  lpUp.receiveShadow = true;
  root.add(lpLow, lpUp);
  disposables.push(lpLowGeo, lpUpGeo);

  // ============================================================================
  // 5. PACIFIC OCEAN + BLUE ISLAND BAY + EAST HARBOR BAY + GLACIAL BAY + 3 GRAND BRIDGES
  // ============================================================================
  const oceanGeo = new THREE.PlaneGeometry(WORLD_HALF_EXTENT * 2.25, WORLD_HALF_EXTENT * 2.25);
  oceanGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uShallow: { value: new THREE.Color(0x0ea5e9) },
      uDeep: { value: new THREE.Color(0x074b78) },
      uIslandPos: {
        value: new THREE.Vector2(BLUE_ISLAND.islandCenterX, BLUE_ISLAND.islandCenterZ),
      },
      uIslandRadius: { value: BLUE_ISLAND.islandRadius },
      uHarborPos: {
        value: new THREE.Vector2(HARBOR_STATE.islandCenterX, HARBOR_STATE.islandCenterZ),
      },
      uHarborRadius: { value: HARBOR_STATE.islandRadius },
      uGlacierBayPos: { value: new THREE.Vector2(1395, -1780) },
      uGlacierBayRadius: { value: 310 },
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
      uniform vec2 uIslandPos;
      uniform float uIslandRadius;
      uniform vec2 uHarborPos;
      uniform float uHarborRadius;
      uniform vec2 uGlacierBayPos;
      uniform float uGlacierBayRadius;
      varying vec3 vWorldPos;

      float sanAndreasRadius(vec2 p) {
        float ang = atan(p.y, p.x);
        return 3560.0 + sin(ang * 3.0 + 0.5) * 210.0 + cos(ang * 5.0 - 1.1) * 135.0 + sin(ang * 2.0 + 2.2) * 165.0;
      }

      void main() {
        float distBlue = length(vWorldPos.xz - uIslandPos);
        float shallowBlue = 1.0 - smoothstep(uIslandRadius - 20.0, uIslandRadius + 95.0, distBlue);

        float distHarbor = length(vWorldPos.xz - uHarborPos);
        float shallowHarbor = 1.0 - smoothstep(uHarborRadius - 24.0, uHarborRadius + 130.0, distHarbor);

        float distGlacierBay = length(vWorldPos.xz - uGlacierBayPos);
        float shallowGlacier = 1.0 - smoothstep(uGlacierBayRadius - 90.0, uGlacierBayRadius, distGlacierBay);

        float coastR = sanAndreasRadius(vWorldPos.xz);
        float distCoast = length(vWorldPos.xz) - coastR;
        float shallowMain = 1.0 - smoothstep(-60.0, 140.0, distCoast);

        float shallowMask = max(max(shallowBlue, shallowHarbor), max(shallowMain, shallowGlacier));

        float w1 = sin(vWorldPos.x * 0.11 + uTime * 1.45) * cos(vWorldPos.z * 0.10 - uTime * 1.15);
        float w2 = sin((vWorldPos.x + vWorldPos.z) * 0.24 + uTime * 2.1);
        float wave = (w1 + w2 * 0.5) * 0.5;
        vec3 col = mix(uDeep, uShallow, shallowMask);
        col += vec3(0.16, 0.24, 0.28) * smoothstep(0.4, 0.72, wave);

        float foamBlue = smoothstep(uIslandRadius + 8.0, uIslandRadius - 12.0, distBlue) *
                         step(0.18, sin(distBlue * 0.75 - uTime * 2.4));
        float foamHarbor = smoothstep(uHarborRadius + 10.0, uHarborRadius - 14.0, distHarbor) *
                           step(0.18, sin(distHarbor * 0.70 - uTime * 2.4));
        float foamMain = smoothstep(40.0, -55.0, distCoast) *
                         step(0.18, sin(distCoast * 0.65 - uTime * 2.4));
        float foam = max(max(foamBlue, foamHarbor), foamMain);
        col = mix(col, vec3(0.92, 0.97, 1.0), foam * 0.42);
        gl_FragColor = vec4(col, 0.94);
      }
    `,
    transparent: true,
  });
  const waterMesh = new THREE.Mesh(oceanGeo, waterMat);
  waterMesh.position.set(0, -0.45, 0);
  root.add(waterMesh);
  disposables.push(oceanGeo, waterMat);

  // 1) Blue Island Connector Highway & Steel Arch Bridge
  const approachGeo = new THREE.PlaneGeometry(390, 26);
  approachGeo.rotateX(-Math.PI / 2);
  const approachMesh = new THREE.Mesh(approachGeo, highwayMatEW);
  approachMesh.position.set(1165, 0.18, BLUE_ISLAND.bridgeZ);
  approachMesh.receiveShadow = true;
  root.add(approachMesh);

  const bridgeLen = 400;
  const bridgeDeckGeo = new THREE.BoxGeometry(bridgeLen, 1.2, 26);
  const bridgeDeck = new THREE.Mesh(bridgeDeckGeo, highwayMatEW);
  bridgeDeck.position.set((BLUE_ISLAND.bridgeStartX + BLUE_ISLAND.bridgeEndX) * 0.5, 3.1, BLUE_ISLAND.bridgeZ);
  bridgeDeck.castShadow = !isSoftwareGl;
  bridgeDeck.receiveShadow = true;
  root.add(bridgeDeck);

  const bPierGeo = new THREE.CylinderGeometry(1.2, 1.4, 12, 10);
  const archGeo = new THREE.TorusGeometry(42, 0.85, 8, 28, Math.PI);
  for (let bx = BLUE_ISLAND.bridgeStartX; bx <= BLUE_ISLAND.bridgeEndX; bx += 62) {
    [-10.5, 10.5].forEach((bz) => {
      const p = new THREE.Mesh(bPierGeo, concreteMat);
      p.position.set(bx, -2.5, BLUE_ISLAND.bridgeZ + bz);
      root.add(p);
    });
  }
  [-11.8, 11.8].forEach((az) => {
    const arch = new THREE.Mesh(archGeo, steelDarkMat);
    arch.position.set((BLUE_ISLAND.bridgeStartX + BLUE_ISLAND.bridgeEndX) * 0.5, 3.5, BLUE_ISLAND.bridgeZ + az);
    root.add(arch);
  });

  const islandRingShape = new THREE.Shape();
  islandRingShape.absellipse(0, 0, 118, 118, 0, Math.PI * 2, false, 0);
  const islandRingHole = new THREE.Path();
  islandRingHole.absellipse(0, 0, 102, 102, 0, Math.PI * 2, true, 0);
  islandRingShape.holes.push(islandRingHole);
  const islandRingGeo = new THREE.ShapeGeometry(islandRingShape, 48);
  islandRingGeo.rotateX(-Math.PI / 2);
  const islandRing = new THREE.Mesh(islandRingGeo, streetMatEW);
  islandRing.position.set(BLUE_ISLAND.islandCenterX, 2.38, BLUE_ISLAND.islandCenterZ);
  islandRing.receiveShadow = true;
  root.add(islandRing);

  // 2) East Harbor Grand Causeway Bridge & Harbor Ring Road
  const harborDeckGeo = new THREE.BoxGeometry(380, 1.4, 28);
  const harborDeck = new THREE.Mesh(harborDeckGeo, highwayMatEW);
  harborDeck.position.set((HARBOR_STATE.bridgeStartX + HARBOR_STATE.bridgeEndX) * 0.5, 3.2, HARBOR_STATE.bridgeZ);
  harborDeck.castShadow = !isSoftwareGl;
  harborDeck.receiveShadow = true;
  root.add(harborDeck);

  for (let bx = HARBOR_STATE.bridgeStartX; bx <= HARBOR_STATE.bridgeEndX; bx += 68) {
    [-11.5, 11.5].forEach((bz) => {
      const p = new THREE.Mesh(bPierGeo, concreteMat);
      p.position.set(bx, -2.8, HARBOR_STATE.bridgeZ + bz);
      root.add(p);
    });
  }

  const harborIslandRoadGeo = new THREE.PlaneGeometry(680, 28);
  harborIslandRoadGeo.rotateX(-Math.PI / 2);
  const harborIslandRoad = new THREE.Mesh(harborIslandRoadGeo, streetMatEW);
  harborIslandRoad.position.set(HARBOR_STATE.islandCenterX - 110, 1.92, HARBOR_STATE.bridgeZ);
  harborIslandRoad.receiveShadow = true;
  root.add(harborIslandRoad);

  // 3) Frostpeak Glacier Suspension Bridge Deck & Town Blvd
  const glacierDeckGeo = new THREE.BoxGeometry(500, 1.4, 28);
  const glacierDeck = new THREE.Mesh(glacierDeckGeo, highwayMatEW);
  glacierDeck.position.set((GLACIER_STATE.bridgeStartX + GLACIER_STATE.bridgeEndX) * 0.5, 3.2, GLACIER_STATE.bridgeZ);
  glacierDeck.castShadow = !isSoftwareGl;
  glacierDeck.receiveShadow = true;
  root.add(glacierDeck);

  for (let bx = GLACIER_STATE.bridgeStartX; bx <= GLACIER_STATE.bridgeEndX; bx += 75) {
    [-11.5, 11.5].forEach((bz) => {
      const p = new THREE.Mesh(bPierGeo, concreteMat);
      p.position.set(bx, -2.8, GLACIER_STATE.bridgeZ + bz);
      root.add(p);
    });
  }

  // Glacier Red Bridge Towers & Main Approach Boulevard
  const glacierTownRoadGeo = new THREE.PlaneGeometry(660, STREET_WIDTH);
  glacierTownRoadGeo.rotateX(-Math.PI / 2);
  const glacierTownRoad = new THREE.Mesh(glacierTownRoadGeo, streetMatEW);
  glacierTownRoad.position.set(1940, 0.21, GLACIER_STATE.bridgeZ);
  glacierTownRoad.receiveShadow = true;
  root.add(glacierTownRoad);

  const glacierNSGeo = new THREE.PlaneGeometry(STREET_WIDTH, 920);
  glacierNSGeo.rotateX(-Math.PI / 2);
  const glacierNsUv = glacierNSGeo.attributes.uv;
  for (let i = 0; i < glacierNsUv.count; i++) {
    glacierNsUv.setXY(i, glacierNsUv.getY(i), glacierNsUv.getX(i));
  }
  const glacierNSRoad = new THREE.Mesh(glacierNSGeo, streetMatNS);
  glacierNSRoad.position.set(GLACIER_STATE.centerX, 0.22, -2100);
  glacierNSRoad.receiveShadow = true;
  root.add(glacierNSRoad);

  disposables.push(
    approachGeo,
    bridgeDeckGeo,
    bPierGeo,
    archGeo,
    islandRingGeo,
    harborDeckGeo,
    harborIslandRoadGeo,
    glacierDeckGeo,
    glacierTownRoadGeo,
    glacierNSGeo,
  );

  // ============================================================================
  // 6. CONNECTED TAR ROAD SPURS LINKING ALL 46 GLB DISTRICTS & NEW STATES
  // ============================================================================
  const addTarConnector = (
    cx: number,
    cz: number,
    len: number,
    width: number,
    orientation: 'ew' | 'ns',
    y = 0.2,
    withSidewalks = false,
  ) => {
    const geo = new THREE.PlaneGeometry(
      orientation === 'ew' ? len : width,
      orientation === 'ew' ? width : len,
    );
    geo.rotateX(-Math.PI / 2);
    const uvAttr = geo.attributes.uv;
    const uvLenFactor = Math.max(0.15, len / 480);
    for (let i = 0; i < uvAttr.count; i++) {
      const u = uvAttr.getX(i);
      const v = uvAttr.getY(i);
      if (orientation === 'ew') {
        uvAttr.setXY(i, u * uvLenFactor, v);
      } else {
        uvAttr.setXY(i, v * uvLenFactor, u);
      }
    }
    const mesh = new THREE.Mesh(geo, orientation === 'ew' ? streetMatEW : streetMatNS);
    mesh.position.set(cx, y, cz);
    mesh.receiveShadow = true;
    root.add(mesh);
    disposables.push(geo);

    if (withSidewalks) {
      const swGeo = new THREE.BoxGeometry(
        orientation === 'ew' ? len : 3.4,
        0.34,
        orientation === 'ew' ? 3.4 : len,
      );
      disposables.push(swGeo);
      [-1, 1].forEach((side) => {
        const sw = new THREE.Mesh(swGeo, sidewalkMat);
        const offset = width * 0.5 + 1.7;
        sw.position.set(
          orientation === 'ew' ? cx : cx + side * offset,
          y - 0.02,
          orientation === 'ew' ? cz + side * offset : cz,
        );
        sw.receiveShadow = true;
        root.add(sw);
      });
    }
  };

  // Bone County Desert N-S Boulevard (-2200, z=-1050..1100)
  addTarConnector(-2200, 25, 2150, STREET_WIDTH, 'ns', 0.2, true);

  // NW Corridor
  addTarConnector(-145, -170, 340, STREET_WIDTH, 'ns', 0.19, true);
  addTarConnector(-277.5, -320, 265, STREET_WIDTH, 'ew', 0.19, true);
  addTarConnector(-400, -650, 660, STREET_WIDTH, 'ns', 0.19, true);
  addTarConnector(-312.5, -960, 195, STREET_WIDTH, 'ew', 0.2, true);
  addTarConnector(-637.5, -1000, 845, STREET_WIDTH, 'ew', 0.2, true);
  addTarConnector(-520, -1040, 80, STREET_WIDTH, 'ns', 0.2, false);
  addTarConnector(-965, -1280, 560, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(-1410, -1090, 300, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(-1290, -30, 60, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(-975, -30, 60, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(-780, 4, 128, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(-600, -30, 60, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(-415, -27.5, 55, STREET_WIDTH, 'ns', 0.21, false);

  // SW Corridor
  addTarConnector(-1450, 35, 70, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(-700, 250, 500, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(-740, 490, 760, STREET_WIDTH, 'ew', 0.2, true);
  addTarConnector(-365, 732.5, 485, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(122.5, 960, 995, STREET_WIDTH, 'ew', 0.21, true);
  addTarConnector(-1090, 1180, 560, STREET_WIDTH, 'ns', 0.19, true);
  addTarConnector(-532.5, 1460, 1115, STREET_WIDTH, 'ew', 0.21, true);

  // NE Corridor & Glacier State Mainland Connector
  addTarConnector(245, -30, 60, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(520, -32.5, 65, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(695, -30, 60, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(1180, -27.5, 55, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(255, -660, 640, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(255, -960, 90, STREET_WIDTH, 'ew', 0.21, true);
  addTarConnector(520, -380, 200, STREET_WIDTH, 'ew', 0.2, true);
  addTarConnector(615, -192.5, 385, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(50, -1555, 410, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(445, -1560, 400, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(1050, -1260, 1040, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(1090, -1780, 180, STREET_WIDTH, 'ew', 0.21, true);
  addTarConnector(1130, -740, 460, STREET_WIDTH, 'ew', 0.21, true);

  // SE Corridor & East Harbor Bridge Mainland Approach
  addTarConnector(205, 42.5, 85, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(500, 67.5, 135, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(785, 42.5, 85, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(1120, 37.5, 75, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(1540, 37.5, 75, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(1270, 380, 760, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(565, 970, 380, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(1610, 760, 680, STREET_WIDTH, 'ew', 0.21, true);

  return {
    root,
    raceFloodMaterials,
    updateWater: (elapsed: number) => {
      waterMat.uniforms.uTime.value = elapsed;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
