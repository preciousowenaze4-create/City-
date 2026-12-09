import * as THREE from 'three';
import type { WorldTextureSet } from './proceduralTextures';
import {
  ALL_CURVED_ROADS,
  BLUE_ISLAND,
  type CurvedRoadSample,
  DEEP_FOREST_STATE,
  DESERT_STATE,
  distanceToRiver,
  GLACIER_STATE,
  HARBOR_STATE,
  HIGHWAY_WIDTH,
  isInCustomDistrict,
  isInDeepForestState,
  isInDesertState,
  isInGlacierState,
  isInOilRefineryState,
  LA_PUERTA_CURVE_SAMPLES,
  OIL_REFINERY_STATE,
  RIVER_CURVE_SAMPLES,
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
  // 1. CONTINUOUS 26.4km x 26.4km MULTI-STATE TERRAIN (TAR, FOREST, SAND, ICE)
  // ============================================================================
  const terrainGeo = new THREE.PlaneGeometry(
    WORLD_HALF_EXTENT * 2,
    WORLD_HALF_EXTENT * 2,
    360,
    360,
  );
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  const colorArray = new Float32Array(posAttr.count * 3);
  const groundMixArray = new Float32Array(posAttr.count);
  const sandMixArray = new Float32Array(posAttr.count);
  const iceMixArray = new Float32Array(posAttr.count);

  const cWhite = new THREE.Color(0xd8dde4);
  const cHillDry = new THREE.Color(0x6d675c); // Weathered dry grey-brown hillside rock & earth (NO bright green floor!)
  const cForestMoss = new THREE.Color(0x889476);
  const cRefineryConcrete = new THREE.Color(0xc5c2bc);
  const cSandTint = new THREE.Color(0xf2d9a0);
  const cIceTint = new THREE.Color(0xeef8ff);
  const tmpCol = new THREE.Color();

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
      iceMix = THREE.MathUtils.clamp((GLACIER_STATE.radius - distGlacier) / 220, 0, 1);
      tmpCol.lerp(cIceTint, iceMix * 0.72);
    }

    // 2. Bone County West Dry Real Sand Desert State
    if (isInDesertState(x, z) && !isInCustomDistrict(x, z, 36)) {
      const edgeX = THREE.MathUtils.clamp((DESERT_STATE.maxX - x) / 360, 0, 1);
      const edgeZTop = THREE.MathUtils.clamp((z - DESERT_STATE.minZ) / 320, 0, 1);
      const edgeZBot = THREE.MathUtils.clamp((DESERT_STATE.maxZ - z) / 320, 0, 1);
      sandMix = Math.min(edgeX, edgeZTop, edgeZBot);
      tmpCol.lerp(cSandTint, sandMix * 0.56);
    }

    // 3. Redwood Walkable Deep Forest State ONLY (keep all cities & open hills dark weathered tarmac/stone!)
    const distDeepForest = Math.hypot(
      x - DEEP_FOREST_STATE.centerX,
      z - DEEP_FOREST_STATE.centerZ,
    );
    if (isInDeepForestState(x, z)) {
      const fMix = THREE.MathUtils.clamp((DEEP_FOREST_STATE.radius * 0.8 - distDeepForest) / 260, 0, 1);
      groundMix = Math.max(groundMix, fMix);
      tmpCol.lerp(cForestMoss, fMix * 0.45);
    }

    // 4. San Andreas Oil Company & Refinery State (Heavy industrial concrete/tar pad)
    if (isInOilRefineryState(x, z)) {
      groundMix = 0;
      sandMix = 0;
      iceMix = 0;
      tmpCol.lerp(cRefineryConcrete, 0.3);
    }

    // 5. Outer Hills use weathered rocky chaparral slate-stone + tar aggregate (ZERO green polka-dot grass!)
    if (y > 6.5 && iceMix < 0.3 && sandMix < 0.3 && !isInDeepForestState(x, z)) {
      const hillT = THREE.MathUtils.clamp((y - 6.5) / 42, 0, 0.58);
      tmpCol.lerp(cHillDry, hillT);
    }

    // 6. San Andreas Winding River Sand / Pebble Banks
    const dRiver = distanceToRiver(x, z);
    if (dRiver < 165) {
      const bankSand = THREE.MathUtils.clamp((165 - dRiver) / 52, 0, 1);
      if (iceMix > 0.35) {
        iceMix = Math.max(iceMix, bankSand);
      } else {
        sandMix = Math.max(sandMix, bankSand);
        tmpCol.lerp(cSandTint, bankSand * 0.5);
      }
    }

    // 7. Sandy Beaches around outer continent, Blue Island & Harbor Island
    const radial = Math.hypot(x, z);
    const coastR = sanAndreasCoastRadius(x, z);
    if (radial > coastR - 210) {
      const beachT = THREE.MathUtils.clamp((radial - (coastR - 180)) / 95, 0, 1);
      if (iceMix > 0.35) {
        iceMix = Math.max(iceMix, beachT);
      } else {
        sandMix = Math.max(sandMix, beachT);
        tmpCol.lerp(cSandTint, beachT * 0.65);
      }
    }

    const distIsland = Math.hypot(x - BLUE_ISLAND.islandCenterX, z - BLUE_ISLAND.islandCenterZ);
    const distOcean = Math.hypot(x - BLUE_ISLAND.oceanCenterX, z - BLUE_ISLAND.oceanCenterZ);
    if (
      (distIsland > BLUE_ISLAND.islandRadius - 42 && distIsland < BLUE_ISLAND.islandRadius + 15) ||
      (distOcean > BLUE_ISLAND.oceanRadius - 55 && distOcean < BLUE_ISLAND.oceanRadius + 24)
    ) {
      sandMix = 1;
    }

    const distHarborIsland = Math.hypot(x - HARBOR_STATE.islandCenterX, z - HARBOR_STATE.islandCenterZ);
    const distHarborOcean = Math.hypot(x - HARBOR_STATE.oceanCenterX, z - HARBOR_STATE.oceanCenterZ);
    if (
      (distHarborIsland > HARBOR_STATE.islandRadius - 60 &&
        distHarborIsland < HARBOR_STATE.islandRadius + 24) ||
      (distHarborOcean > HARBOR_STATE.oceanRadius - 75 &&
        distHarborOcean < HARBOR_STATE.oceanRadius + 28)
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
    normalMap: textures.asphaltNormalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: textures.asphaltRoughMap,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.04,
    envMapIntensity: 0.16,
  });
  terrainMat.customProgramCacheKey = () => 'terrain-gta-tar-v4';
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
        varying float vIceMix;
        varying vec3 vWorldPosGta;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGroundMix = aGroundMix;
        vSandMix = aSandMix;
        vIceMix = aIceMix;
        vWorldPosGta = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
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
        varying float vIceMix;
        varying vec3 vWorldPosGta;`,
      )
      .replace(
        'vec4 sampledDiffuseColor = texture2D( map, vMapUv );',
        `vec4 sampledTar = texture2D( uTarMap, vMapUv );
        // Anti-tiling macro asphalt patches + gritty GTA tar variation
        float patchA = sin(vWorldPosGta.x * 0.055) * cos(vWorldPosGta.z * 0.062);
        float patchB = sin((vWorldPosGta.x + vWorldPosGta.z) * 0.019);
        float grit = fract(sin(dot(floor(vWorldPosGta.xz * 3.2), vec2(12.9898, 78.233))) * 43758.5453);
        sampledTar.rgb *= 0.88 + 0.12 * patchA + 0.08 * patchB + (grit - 0.5) * 0.08;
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
  // 2. SHARED REALISTIC ASPHALT, SIDEWALK & FREEWAY MATERIALS (WITH NORMAL MAPS!)
  // ============================================================================
  const roadNorTexEW = textures.asphaltNormalMap.clone();
  roadNorTexEW.repeat.set(520, 3);
  roadNorTexEW.needsUpdate = true;

  const highwayTexEW = textures.highwayAsphalt.clone();
  highwayTexEW.repeat.set(420, 1);
  highwayTexEW.needsUpdate = true;
  const highwayMatEW = new THREE.MeshStandardMaterial({
    map: highwayTexEW,
    normalMap: roadNorTexEW,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 0.78,
    metalness: 0.05,
    envMapIntensity: 0.24,
  });
  const highwayTexNS = textures.highwayAsphalt.clone();
  highwayTexNS.repeat.set(420, 1);
  highwayTexNS.needsUpdate = true;
  const highwayMatNS = new THREE.MeshStandardMaterial({
    map: highwayTexNS,
    normalMap: roadNorTexEW,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 0.78,
    metalness: 0.05,
    envMapIntensity: 0.24,
  });

  const ringTexEW = textures.highwayAsphalt.clone();
  ringTexEW.repeat.set(320, 1);
  ringTexEW.needsUpdate = true;
  const ringMatEW = new THREE.MeshStandardMaterial({
    map: ringTexEW,
    normalMap: roadNorTexEW,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughness: 0.78,
    metalness: 0.05,
    envMapIntensity: 0.24,
  });

  const streetNorTex = textures.asphaltNormalMap.clone();
  streetNorTex.repeat.set(24, 2);
  streetNorTex.needsUpdate = true;

  const streetMatEW = new THREE.MeshStandardMaterial({
    map: textures.streetAsphalt,
    normalMap: streetNorTex,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 0.8,
    metalness: 0.04,
    envMapIntensity: 0.22,
  });
  const streetTexNS = textures.streetAsphalt.clone();
  streetTexNS.needsUpdate = true;
  const streetMatNS = new THREE.MeshStandardMaterial({
    map: streetTexNS,
    normalMap: streetNorTex,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 0.8,
    metalness: 0.04,
    envMapIntensity: 0.22,
  });

  const curvedRoadMat = new THREE.MeshStandardMaterial({
    map: textures.curvedStreetAsphalt,
    normalMap: streetNorTex,
    normalScale: new THREE.Vector2(0.38, 0.38),
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 0.24,
  });

  const sidewalkTex = textures.sidewalkTile.clone();
  sidewalkTex.repeat.set(260, 1);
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
    color: 0xb0a798,
    roughness: 0.84,
    metalness: 0.04,
    envMapIntensity: 0.2,
  });

  const curbMat = new THREE.MeshStandardMaterial({
    color: 0x9c9589,
    roughness: 0.82,
    metalness: 0.04,
    envMapIntensity: 0.22,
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

  const dirtTrailMat = new THREE.MeshStandardMaterial({
    color: 0x5c4732,
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.12,
  });

  disposables.push(
    roadNorTexEW,
    streetNorTex,
    highwayTexEW,
    highwayMatEW,
    highwayTexNS,
    highwayMatNS,
    ringTexEW,
    ringMatEW,
    streetMatEW,
    streetTexNS,
    streetMatNS,
    curvedRoadMat,
    sidewalkTex,
    sidewalkMat,
    curvedSidewalkMat,
    concreteMat,
    curbMat,
    latticeWallMat,
    lowerWallMat,
    steelDarkMat,
    dirtTrailMat,
  );

  // ============================================================================
  // 3. 20 KM CROSS-CONTINENT EXPRESSWAYS + 4 REGIONAL RING HIGHWAYS + OVERPASS
  // ============================================================================
  const ewHwLength = 20000; // spans [-10000, 10000]
  const ewHwGeo = new THREE.PlaneGeometry(ewHwLength, HIGHWAY_WIDTH);
  ewHwGeo.rotateX(-Math.PI / 2);
  const ewHw = new THREE.Mesh(ewHwGeo, highwayMatEW);
  ewHw.position.set(0, 0.22, 0);
  ewHw.receiveShadow = true;
  root.add(ewHw);

  const nsHwLength = 20000; // spans [-10000, 10000]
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

  const hwSidewalkGeo = new THREE.BoxGeometry(ewHwLength, 0.42, SIDEWALK_WIDTH);
  const hwCurbGeo = new THREE.BoxGeometry(ewHwLength, 0.46, 0.55);
  [-1, 1].forEach((side) => {
    const sw = new THREE.Mesh(hwSidewalkGeo, sidewalkMat);
    sw.position.set(0, 0.21, side * (HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH * 0.5));
    sw.receiveShadow = true;
    const cb = new THREE.Mesh(hwCurbGeo, curbMat);
    cb.position.set(0, 0.23, side * (HIGHWAY_WIDTH * 0.5 + 0.28));
    cb.receiveShadow = true;
    root.add(sw, cb);
  });
  // N-S Expressway Raised Sidewalks + Curbs along the central urban corridor
  const nsSidewalkGeo = new THREE.BoxGeometry(SIDEWALK_WIDTH, 0.42, 6200);
  const nsCurbGeo = new THREE.BoxGeometry(0.55, 0.46, 6200);
  [-1, 1].forEach((side) => {
    const sw = new THREE.Mesh(nsSidewalkGeo, sidewalkMat);
    sw.position.set(side * (HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH * 0.5), 0.21, 0);
    sw.receiveShadow = true;
    const cb = new THREE.Mesh(nsCurbGeo, curbMat);
    cb.position.set(side * (HIGHWAY_WIDTH * 0.5 + 0.28), 0.23, 0);
    cb.receiveShadow = true;
    root.add(sw, cb);
  });
  disposables.push(hwSidewalkGeo, hwCurbGeo, nsSidewalkGeo, nsCurbGeo);

  // 4 Regional Loop Highways (x = ±5200, z = ±5200 spanning [-7800, 7800])
  const ringSpan = 15600;
  const ringEWGeo = new THREE.PlaneGeometry(ringSpan, HIGHWAY_WIDTH);
  ringEWGeo.rotateX(-Math.PI / 2);
  const ringNSGeo = new THREE.PlaneGeometry(HIGHWAY_WIDTH, ringSpan);
  ringNSGeo.rotateX(-Math.PI / 2);
  const rUv = ringNSGeo.attributes.uv;
  for (let i = 0; i < rUv.count; i++) {
    rUv.setXY(i, rUv.getY(i), rUv.getX(i));
  }
  [-5200, 5200].forEach((coord) => {
    const rEW = new THREE.Mesh(ringEWGeo, ringMatEW);
    rEW.position.set(0, 0.21, coord);
    rEW.receiveShadow = true;
    root.add(rEW);

    const rNS = new THREE.Mesh(ringNSGeo, ringMatEW);
    rNS.position.set(coord, 0.22, 0);
    rNS.receiveShadow = true;
    root.add(rNS);
  });
  disposables.push(ringEWGeo, ringNSGeo);

  // Median Jersey Barriers along clear highway stretches (preserving cross street junctions)
  const jerseyGeo = new THREE.BoxGeometry(1, 0.85, 0.72);
  disposables.push(jerseyGeo);
  const ewBarriers: Array<[number, number]> = [
    [-9800, -5300],
    [-5100, -2900],
    [-2780, -2100],
    [-1980, -1520],
    [-1390, -1200],
    [-1080, -960],
    [-820, -680],
    [-540, -200],
    [-120, -40],
    [40, 290],
    [440, 680],
    [840, 1080],
    [1220, 1650],
    [1860, 2560], // Stop before E-W River Bridge
    [3120, 5100],
    [5300, 9600],
  ];
  for (const [x1, x2] of ewBarriers) {
    if (x2 - x1 < 8) continue;
    const bar = new THREE.Mesh(jerseyGeo, concreteMat);
    bar.scale.set(x2 - x1, 1, 1);
    bar.position.set((x1 + x2) * 0.5, 0.58, 0);
    bar.castShadow = !isSoftwareGl;
    bar.receiveShadow = true;
    root.add(bar);
  }

  // Elevated Concrete Freeway Overpass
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
  // 4. SWEEPING CURVED LOS SANTOS BOULEVARDS & ANIMATED SAN ANDREAS RIVER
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

  // Flowing San Andreas Winding River Water Ribbon
  const riverWaterGeo = buildRibbonStripGeometry(
    RIVER_CURVE_SAMPLES,
    -96,
    96,
    -0.42,
    -0.42,
    0.015,
  );
  const riverWaterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRiverShallow: { value: new THREE.Color(0x22d3ee) },
      uRiverDeep: { value: new THREE.Color(0x0369a1) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uRiverShallow;
      uniform vec3 uRiverDeep;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        float centerMask = 1.0 - abs(vUv.x * 2.0 - 1.0);
        float flow1 = sin((vUv.y * 40.0) - uTime * 2.4 + sin(vUv.x * 8.0) * 1.4);
        float flow2 = cos((vWorldPos.x * 0.08 + vWorldPos.z * 0.08) - uTime * 1.9);
        float ripple = (flow1 + flow2 * 0.6) * 0.5;
        vec3 col = mix(uRiverShallow, uRiverDeep, smoothstep(0.08, 0.72, centerMask));
        col += vec3(0.14, 0.24, 0.28) * smoothstep(0.32, 0.78, ripple);
        float shoreFoam = (1.0 - smoothstep(0.0, 0.14, centerMask)) *
                          step(0.25, sin(vUv.y * 75.0 - uTime * 3.0));
        col = mix(col, vec3(0.92, 0.98, 1.0), shoreFoam * 0.5);
        gl_FragColor = vec4(col, 0.92);
      }
    `,
    transparent: true,
  });
  const riverMesh = new THREE.Mesh(riverWaterGeo, riverWaterMat);
  root.add(riverMesh);
  disposables.push(riverWaterGeo, riverWaterMat);

  // ============================================================================
  // 5. PACIFIC OCEAN + ISLAND BAYS + 5 GRAND BRIDGES (INCLUDING 2 RIVER BRIDGES)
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
      uGlacierBayPos: {
        value: new THREE.Vector2(GLACIER_STATE.channelCenterX, GLACIER_STATE.channelCenterZ),
      },
      uGlacierBayRadius: { value: 640 },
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
        return 10850.0 + sin(ang * 3.0 + 0.5) * 620.0 + cos(ang * 5.0 - 1.1) * 410.0 + sin(ang * 2.0 + 2.2) * 480.0;
      }

      void main() {
        float distBlue = length(vWorldPos.xz - uIslandPos);
        float shallowBlue = 1.0 - smoothstep(uIslandRadius - 25.0, uIslandRadius + 140.0, distBlue);

        float distHarbor = length(vWorldPos.xz - uHarborPos);
        float shallowHarbor = 1.0 - smoothstep(uHarborRadius - 35.0, uHarborRadius + 210.0, distHarbor);

        float distGlacierBay = length(vWorldPos.xz - uGlacierBayPos);
        float shallowGlacier = 1.0 - smoothstep(uGlacierBayRadius - 140.0, uGlacierBayRadius, distGlacierBay);

        float coastR = sanAndreasRadius(vWorldPos.xz);
        float distCoast = length(vWorldPos.xz) - coastR;
        float shallowMain = 1.0 - smoothstep(-95.0, 220.0, distCoast);

        float shallowMask = max(max(shallowBlue, shallowHarbor), max(shallowMain, shallowGlacier));

        float w1 = sin(vWorldPos.x * 0.085 + uTime * 1.45) * cos(vWorldPos.z * 0.08 - uTime * 1.15);
        float w2 = sin((vWorldPos.x + vWorldPos.z) * 0.21 + uTime * 2.1);
        float wave = (w1 + w2 * 0.5) * 0.5;
        vec3 col = mix(uDeep, uShallow, shallowMask);
        col += vec3(0.16, 0.24, 0.28) * smoothstep(0.4, 0.72, wave);

        float foamBlue = smoothstep(uIslandRadius + 14.0, uIslandRadius - 16.0, distBlue) *
                         step(0.18, sin(distBlue * 0.6 - uTime * 2.4));
        float foamHarbor = smoothstep(uHarborRadius + 16.0, uHarborRadius - 20.0, distHarbor) *
                           step(0.18, sin(distHarbor * 0.55 - uTime * 2.4));
        float foamMain = smoothstep(65.0, -75.0, distCoast) *
                         step(0.18, sin(distCoast * 0.55 - uTime * 2.4));
        float foam = max(max(foamBlue, foamHarbor), foamMain);
        col = mix(col, vec3(0.92, 0.97, 1.0), foam * 0.42);
        gl_FragColor = vec4(col, 0.94);
      }
    `,
    transparent: true,
  });
  const waterMesh = new THREE.Mesh(oceanGeo, waterMat);
  waterMesh.position.set(0, -0.52, 0);
  root.add(waterMesh);
  disposables.push(oceanGeo, waterMat);

  const bPierGeo = new THREE.CylinderGeometry(1.4, 1.7, 13, 10);
  const archGeo = new THREE.TorusGeometry(64, 1.15, 8, 30, Math.PI);
  disposables.push(bPierGeo, archGeo);

  const addGrandHighwayBridge = (startX: number, endX: number, z: number, width: number) => {
    const len = endX - startX;
    const midX = (startX + endX) * 0.5;
    const deckG = new THREE.BoxGeometry(len, 1.4, width);
    const deck = new THREE.Mesh(deckG, highwayMatEW);
    deck.position.set(midX, 3.3, z);
    deck.castShadow = !isSoftwareGl;
    deck.receiveShadow = true;
    root.add(deck);
    disposables.push(deckG);

    const stepP = Math.max(70, len / 6);
    for (let bx = startX + 35; bx <= endX - 35; bx += stepP) {
      [-width * 0.42, width * 0.42].forEach((bz) => {
        const p = new THREE.Mesh(bPierGeo, concreteMat);
        p.position.set(bx, -2.5, z + bz);
        root.add(p);
      });
    }
    [-width * 0.48, width * 0.48].forEach((az) => {
      const arch = new THREE.Mesh(archGeo, steelDarkMat);
      arch.position.set(midX, 3.6, z + az);
      root.add(arch);
    });
  };

  // 1) Blue Island Connector Road + Steel Arch Bridge
  const blueApproachGeo = new THREE.PlaneGeometry(1480, STREET_WIDTH);
  blueApproachGeo.rotateX(-Math.PI / 2);
  const blueApproach = new THREE.Mesh(blueApproachGeo, streetMatEW);
  blueApproach.position.set(2450, 0.21, BLUE_ISLAND.bridgeZ);
  blueApproach.receiveShadow = true;
  root.add(blueApproach);
  disposables.push(blueApproachGeo);
  addGrandHighwayBridge(BLUE_ISLAND.bridgeStartX, BLUE_ISLAND.bridgeEndX, BLUE_ISLAND.bridgeZ, 32);

  const islandRingShape = new THREE.Shape();
  islandRingShape.absellipse(0, 0, 236, 236, 0, Math.PI * 2, false, 0);
  const islandRingHole = new THREE.Path();
  islandRingHole.absellipse(0, 0, 204, 204, 0, Math.PI * 2, true, 0);
  islandRingShape.holes.push(islandRingHole);
  const islandRingGeo = new THREE.ShapeGeometry(islandRingShape, 48);
  islandRingGeo.rotateX(-Math.PI / 2);
  const islandRing = new THREE.Mesh(islandRingGeo, streetMatEW);
  islandRing.position.set(BLUE_ISLAND.islandCenterX, 2.38, BLUE_ISLAND.islandCenterZ);
  islandRing.receiveShadow = true;
  root.add(islandRing);
  disposables.push(islandRingGeo);

  // 2) East Harbor Grand Causeway Bridge & Harbor Island Road
  const harborApproachGeo = new THREE.PlaneGeometry(1020, STREET_WIDTH);
  harborApproachGeo.rotateX(-Math.PI / 2);
  const harborApproach = new THREE.Mesh(harborApproachGeo, streetMatEW);
  harborApproach.position.set(5690, 0.21, HARBOR_STATE.bridgeZ);
  harborApproach.receiveShadow = true;
  root.add(harborApproach);
  addGrandHighwayBridge(HARBOR_STATE.bridgeStartX, HARBOR_STATE.bridgeEndX, HARBOR_STATE.bridgeZ, 34);

  const harborIslandRoadGeo = new THREE.PlaneGeometry(1760, STREET_WIDTH);
  harborIslandRoadGeo.rotateX(-Math.PI / 2);
  const harborIslandRoad = new THREE.Mesh(harborIslandRoadGeo, streetMatEW);
  harborIslandRoad.position.set(HARBOR_STATE.islandCenterX - 180, 2.08, HARBOR_STATE.bridgeZ);
  harborIslandRoad.receiveShadow = true;
  root.add(harborIslandRoad);
  disposables.push(harborApproachGeo, harborIslandRoadGeo);

  // 3) Frostpeak Glacier Suspension Bridge Deck & Town Blvd
  addGrandHighwayBridge(GLACIER_STATE.bridgeStartX, GLACIER_STATE.bridgeEndX, GLACIER_STATE.bridgeZ, 38);

  const glacierNSGeo = new THREE.PlaneGeometry(STREET_WIDTH, 3000);
  glacierNSGeo.rotateX(-Math.PI / 2);
  const glacierNsUv = glacierNSGeo.attributes.uv;
  for (let i = 0; i < glacierNsUv.count; i++) {
    glacierNsUv.setXY(i, glacierNsUv.getY(i), glacierNsUv.getX(i));
  }
  const glacierNSRoad = new THREE.Mesh(glacierNSGeo, streetMatNS);
  glacierNSRoad.position.set(GLACIER_STATE.centerX, 0.22, -6300);
  glacierNSRoad.receiveShadow = true;
  root.add(glacierNSRoad);
  disposables.push(glacierNSGeo);

  // 4 & 5) Grand San Andreas River Highway Bridges (Main E-W z=0 & Oil Refinery Loop z=5200)
  addGrandHighwayBridge(2610, 3070, 0, 52);
  addGrandHighwayBridge(4550, 5010, 5200, 52);

  // ============================================================================
  // 6. CONNECTED TAR ROAD SPURS LINKING ALL DISTRICTS, SATELLITE CITIES,
  //    OIL REFINERY GRID & DEEP FOREST WALKABLE TRAILS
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
        orientation === 'ew' ? len : 3.8,
        0.38,
        orientation === 'ew' ? 3.8 : len,
      );
      const cbGeo = new THREE.BoxGeometry(
        orientation === 'ew' ? len : 0.48,
        0.44,
        orientation === 'ew' ? 0.48 : len,
      );
      disposables.push(swGeo, cbGeo);
      [-1, 1].forEach((side) => {
        const sw = new THREE.Mesh(swGeo, sidewalkMat);
        const offset = width * 0.5 + 1.9;
        sw.position.set(
          orientation === 'ew' ? cx : cx + side * offset,
          y - 0.01,
          orientation === 'ew' ? cz + side * offset : cz,
        );
        sw.receiveShadow = true;

        const cb = new THREE.Mesh(cbGeo, curbMat);
        const curbOffset = width * 0.5 + 0.24;
        cb.position.set(
          orientation === 'ew' ? cx : cx + side * curbOffset,
          y + 0.02,
          orientation === 'ew' ? cz + side * curbOffset : cz,
        );
        cb.receiveShadow = true;
        root.add(sw, cb);
      });
    }
  };

  // Bone County Desert N-S Boulevard (x = -6800, z = -2400..3600)
  addTarConnector(-6800, 600, 6000, STREET_WIDTH, 'ns', 0.2, true);

  // Oil Refinery Internal Heavy Industrial Streets & Yards
  addTarConnector(OIL_REFINERY_STATE.centerX, OIL_REFINERY_STATE.centerZ, 2550, STREET_WIDTH, 'ew', 0.21, true);
  addTarConnector(OIL_REFINERY_STATE.centerX, OIL_REFINERY_STATE.centerZ, 2300, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(OIL_REFINERY_STATE.centerX - 650, OIL_REFINERY_STATE.centerZ, 2100, 24, 'ns', 0.2, false);
  addTarConnector(OIL_REFINERY_STATE.centerX + 650, OIL_REFINERY_STATE.centerZ, 2100, 24, 'ns', 0.2, false);

  // Redwood Deep Forest Earthen/Compact Forest Trails so players can walk right into the forest!
  const nsTrailGeo = new THREE.PlaneGeometry(24, 3300);
  nsTrailGeo.rotateX(-Math.PI / 2);
  const nsTrail = new THREE.Mesh(nsTrailGeo, dirtTrailMat);
  nsTrail.position.set(DEEP_FOREST_STATE.centerX, 0.16, DEEP_FOREST_STATE.centerZ);
  nsTrail.receiveShadow = true;
  const ewTrailGeo = new THREE.PlaneGeometry(3000, 24);
  ewTrailGeo.rotateX(-Math.PI / 2);
  const ewTrail = new THREE.Mesh(ewTrailGeo, dirtTrailMat);
  ewTrail.position.set(DEEP_FOREST_STATE.centerX, 0.16, DEEP_FOREST_STATE.centerZ);
  ewTrail.receiveShadow = true;
  root.add(nsTrail, ewTrail);
  disposables.push(nsTrailGeo, ewTrailGeo);

  // Satellite City Boulevard Grids linking to Regional Ring Highways
  addTarConnector(-2550, -6800, 3200, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(-2550, -6950, 3900, STREET_WIDTH, 'ew', 0.2, true);
  addTarConnector(7250, -1750, 3800, STREET_WIDTH, 'ew', 0.2, true);
  addTarConnector(7250, -1750, 3500, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(1950, 6850, 3300, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(-100, 6950, 7400, STREET_WIDTH, 'ew', 0.2, true);
  addTarConnector(-2150, 6850, 3300, STREET_WIDTH, 'ns', 0.2, true);

  // Scaled Central Primary District Tar Spurs (* 1.48 coordinate expansion)
  const K = 1.48;
  const addScaledSpur = (
    cx: number,
    cz: number,
    len: number,
    width: number,
    orientation: 'ew' | 'ns',
    y = 0.2,
    withSidewalks = false,
  ) => addTarConnector(cx * K, cz * K, len * K, width, orientation, y, withSidewalks);

  // NW Corridor
  addScaledSpur(-145, -170, 340, STREET_WIDTH, 'ns', 0.19, true);
  addScaledSpur(-277.5, -320, 265, STREET_WIDTH, 'ew', 0.19, true);
  addScaledSpur(-400, -650, 660, STREET_WIDTH, 'ns', 0.19, true);
  addScaledSpur(-312.5, -960, 195, STREET_WIDTH, 'ew', 0.2, true);
  addScaledSpur(-637.5, -1000, 845, STREET_WIDTH, 'ew', 0.2, true);
  addScaledSpur(-520, -1040, 80, STREET_WIDTH, 'ns', 0.2, false);
  addScaledSpur(-965, -1280, 560, STREET_WIDTH, 'ns', 0.2, true);
  addScaledSpur(-1410, -1090, 300, STREET_WIDTH, 'ns', 0.2, true);
  addScaledSpur(-1290, -30, 60, STREET_WIDTH, 'ns', 0.21, true);
  addScaledSpur(-975, -30, 60, STREET_WIDTH, 'ns', 0.21, true);
  addScaledSpur(-780, 4, 128, STREET_WIDTH, 'ns', 0.21, false);
  addScaledSpur(-600, -30, 60, STREET_WIDTH, 'ns', 0.21, false);
  addScaledSpur(-415, -27.5, 55, STREET_WIDTH, 'ns', 0.21, false);

  // SW Corridor
  addScaledSpur(-1450, 35, 70, STREET_WIDTH, 'ns', 0.21, true);
  addScaledSpur(-700, 250, 500, STREET_WIDTH, 'ns', 0.2, true);
  addScaledSpur(-740, 490, 760, STREET_WIDTH, 'ew', 0.2, true);
  addScaledSpur(-365, 732.5, 485, STREET_WIDTH, 'ns', 0.2, true);
  addScaledSpur(122.5, 960, 995, STREET_WIDTH, 'ew', 0.21, true);
  addScaledSpur(-1090, 1180, 560, STREET_WIDTH, 'ns', 0.19, true);
  addScaledSpur(-532.5, 1460, 1115, STREET_WIDTH, 'ew', 0.21, true);

  // NE Corridor
  addScaledSpur(245, -30, 60, STREET_WIDTH, 'ns', 0.21, false);
  addScaledSpur(520, -32.5, 65, STREET_WIDTH, 'ns', 0.21, false);
  addScaledSpur(695, -30, 60, STREET_WIDTH, 'ns', 0.21, false);
  addScaledSpur(1180, -27.5, 55, STREET_WIDTH, 'ns', 0.21, false);
  addScaledSpur(255, -660, 640, STREET_WIDTH, 'ns', 0.2, true);
  addScaledSpur(255, -960, 90, STREET_WIDTH, 'ew', 0.21, true);
  addScaledSpur(520, -380, 200, STREET_WIDTH, 'ew', 0.2, true);
  addScaledSpur(615, -192.5, 385, STREET_WIDTH, 'ns', 0.2, true);
  addScaledSpur(50, -1555, 410, STREET_WIDTH, 'ns', 0.21, true);
  addScaledSpur(445, -1560, 400, STREET_WIDTH, 'ns', 0.21, true);
  addScaledSpur(1050, -1260, 1040, STREET_WIDTH, 'ns', 0.21, true);
  addScaledSpur(1090, -1780, 180, STREET_WIDTH, 'ew', 0.21, true);
  addScaledSpur(1130, -740, 460, STREET_WIDTH, 'ew', 0.21, true);

  // SE Corridor
  addScaledSpur(205, 42.5, 85, STREET_WIDTH, 'ns', 0.21, true);
  addScaledSpur(500, 67.5, 135, STREET_WIDTH, 'ns', 0.21, true);
  addScaledSpur(785, 42.5, 85, STREET_WIDTH, 'ns', 0.21, false);
  addScaledSpur(1120, 37.5, 75, STREET_WIDTH, 'ns', 0.21, false);
  addScaledSpur(1540, 37.5, 75, STREET_WIDTH, 'ns', 0.21, false);
  addScaledSpur(1270, 380, 760, STREET_WIDTH, 'ns', 0.21, true);
  addScaledSpur(565, 970, 380, STREET_WIDTH, 'ns', 0.21, true);
  addScaledSpur(1610, 760, 680, STREET_WIDTH, 'ew', 0.21, true);

  // Tar road connectors linking all 17 newly integrated districts cleanly into the road network
  addTarConnector(-2650, -190, 900, STREET_WIDTH, 'ew', 0.2, true);
  addTarConnector(-3040, 25, 3050, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(-4250, -540, 1160, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(-1275, 1650, 650, STREET_WIDTH, 'ew', 0.2, true);
  addTarConnector(1620, -2025, 1250, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(2200, 2280, 900, STREET_WIDTH, 'ew', 0.2, true);
  addTarConnector(-3925, 2250, 750, STREET_WIDTH, 'ew', 0.2, true);

  return {
    root,
    raceFloodMaterials,
    updateWater: (elapsed: number) => {
      waterMat.uniforms.uTime.value = elapsed;
      riverWaterMat.uniforms.uTime.value = elapsed;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
