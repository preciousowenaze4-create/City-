import * as THREE from 'three';
import type { WorldTextureSet } from './proceduralTextures';
import {
  ALL_CURVED_ROADS,
  BLUE_ISLAND,
  type CurvedRoadSample,
  HIGHWAY_WIDTH,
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
  closed = false,
): THREE.BufferGeometry {
  const count = samples.length;
  const ringCount = closed ? count : count;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let accumDist = 0;
  for (let i = 0; i < ringCount; i++) {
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

    if (i < ringCount - 1) {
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
  // 1. CONTINUOUS 5.6km x 5.6km SAN ANDREAS ISLAND TERRAIN & SANDY BEACHES
  // ============================================================================
  const terrainGeo = new THREE.PlaneGeometry(
    WORLD_HALF_EXTENT * 2,
    WORLD_HALF_EXTENT * 2,
    220,
    220,
  );
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  const colorArray = new Float32Array(posAttr.count * 3);
  const groundMixArray = new Float32Array(posAttr.count);
  const cWhite = new THREE.Color(0xffffff);
  const cHillDry = new THREE.Color(0xcab67f);
  const cSand = new THREE.Color(0xe6cf9a);
  const tmpCol = new THREE.Color();

  // Scenic parks & mountain zones that keep natural grass instead of urban tar floor
  const scenicGrassZones: Array<[number, number, number, number]> = [
    [-940, 740, 145, 110], // Southwest Forest Valley
    [-820, -1380, 195, 195], // Northwest Mountain Ridge
    [-380, -820, 62, 62], // Pine Garden Washitsu
    [-834, 1120, 260, 72], // Night Forest Parkway
    [120, -975, 85, 85], // Northside Cider House
    [165, -1165, 95, 95], // Vinewood Maple Estate
  ];

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = terrainHeightAt(x, z);
    posAttr.setY(i, y);

    tmpCol.copy(cWhite);

    let groundMix = 0;
    if (y > 2.2) {
      groundMix = Math.max(groundMix, THREE.MathUtils.clamp((y - 2.2) / 9.5, 0, 1));
    }

    for (let s = 0; s < scenicGrassZones.length; s++) {
      const [sx, sz, rx, rz] = scenicGrassZones[s];
      const normDist = Math.hypot((x - sx) / rx, (z - sz) / rz);
      if (normDist < 1.25) {
        const parkMix = THREE.MathUtils.clamp(1 - (normDist - 0.8) / 0.45, 0, 1);
        groundMix = Math.max(groundMix, parkMix);
      }
    }

    if (y > 6) {
      const hillT = THREE.MathUtils.clamp((y - 6) / 35, 0, 0.72);
      tmpCol.lerp(cHillDry, hillT);
    }

    const radial = Math.hypot(x, z);
    const coastR = sanAndreasCoastRadius(x, z);
    if (radial > coastR - 135) {
      groundMix = 1;
      const beachT = THREE.MathUtils.clamp((radial - (coastR - 115)) / 65, 0, 1);
      tmpCol.lerp(cSand, beachT * 0.94);
    }

    const distIsland = Math.hypot(
      x - BLUE_ISLAND.islandCenterX,
      z - BLUE_ISLAND.islandCenterZ,
    );
    const distOcean = Math.hypot(
      x - BLUE_ISLAND.oceanCenterX,
      z - BLUE_ISLAND.oceanCenterZ,
    );
    if (distIsland < BLUE_ISLAND.islandRadius + 18) {
      groundMix = 1;
    }
    if (
      (distIsland > BLUE_ISLAND.islandRadius - 36 && distIsland < BLUE_ISLAND.islandRadius + 15) ||
      (distOcean > BLUE_ISLAND.oceanRadius - 42 && distOcean < BLUE_ISLAND.oceanRadius + 12)
    ) {
      groundMix = 1;
      tmpCol.lerp(cSand, 0.88);
    }

    groundMixArray[i] = groundMix;
    colorArray[i * 3] = tmpCol.r;
    colorArray[i * 3 + 1] = tmpCol.g;
    colorArray[i * 3 + 2] = tmpCol.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colorArray, 3));
  terrainGeo.setAttribute('aGroundMix', new THREE.BufferAttribute(groundMixArray, 1));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.grassTerrain,
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.03,
    envMapIntensity: 0.18,
  });
  terrainMat.customProgramCacheKey = () => 'terrain-tar-grass-v1';
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTarMap = { value: textures.urbanTarFloor };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aGroundMix;
        varying float vGroundMix;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGroundMix = aGroundMix;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uTarMap;
        varying float vGroundMix;`,
      )
      .replace(
        'vec4 sampledDiffuseColor = texture2D( map, vMapUv );',
        `vec4 sampledTarColor = texture2D( uTarMap, vMapUv );
        vec4 sampledDiffuseColor = mix( sampledTarColor, texture2D( map, vMapUv ), clamp( vGroundMix, 0.0, 1.0 ) );`,
      );
  };
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  root.add(terrain);
  disposables.push(terrainGeo, terrainMat);

  // ============================================================================
  // 2. SHARED REALISTIC ASPHALT, SIDEWALK & FREEWAY MATERIALS
  // ============================================================================
  const highwayMatEW = new THREE.MeshStandardMaterial({
    map: textures.highwayAsphalt,
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 0.24,
  });
  const highwayTexNS = textures.highwayAsphalt.clone();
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
  sidewalkTex.repeat.set(36, 1);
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

  const medianGrassMat = new THREE.MeshStandardMaterial({
    map: textures.grassTerrain,
    color: 0x8ea44c,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.15,
  });

  disposables.push(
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
    medianGrassMat,
  );

  // ============================================================================
  // 3. TRIMMED CROSS-MAP EXPRESSWAYS + LA PUERTA ELEVATED FREEWAY OVERPASS
  // ============================================================================
  const ewHwLength = 2150;
  const ewHwCenterX = 75; // spans [-1000, 1150]
  const ewHwGeo = new THREE.PlaneGeometry(ewHwLength, HIGHWAY_WIDTH);
  ewHwGeo.rotateX(-Math.PI / 2);
  const ewHw = new THREE.Mesh(ewHwGeo, highwayMatEW);
  ewHw.position.set(ewHwCenterX, 0.22, 0);
  ewHw.receiveShadow = true;
  root.add(ewHw);

  const nsHwLength = 2060;
  const nsHwCenterZ = 10; // spans [-1020, 1040]
  const nsHwGeo = new THREE.PlaneGeometry(HIGHWAY_WIDTH, nsHwLength);
  nsHwGeo.rotateX(-Math.PI / 2);
  const nsUv = nsHwGeo.attributes.uv;
  for (let i = 0; i < nsUv.count; i++) {
    nsUv.setXY(i, nsUv.getY(i), nsUv.getX(i));
  }
  const nsHw = new THREE.Mesh(nsHwGeo, highwayMatNS);
  nsHw.position.set(0, 0.24, nsHwCenterZ);
  nsHw.receiveShadow = true;
  root.add(nsHw);
  disposables.push(ewHwGeo, nsHwGeo);

  const hwSidewalkGeo = new THREE.BoxGeometry(ewHwLength, 0.34, SIDEWALK_WIDTH);
  [-1, 1].forEach((side) => {
    const sw = new THREE.Mesh(hwSidewalkGeo, sidewalkMat);
    sw.position.set(ewHwCenterX, 0.17, side * (HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH * 0.5));
    sw.receiveShadow = true;
    root.add(sw);
  });
  disposables.push(hwSidewalkGeo);

  const jerseyGeo = new THREE.BoxGeometry(1, 0.85, 0.72);
  disposables.push(jerseyGeo);
  const ewBarriers: Array<[number, number]> = [
    [-980, -300],
    [-160, -35],
    [35, 160],
    [300, 1120],
  ];
  for (const [x1, x2] of ewBarriers) {
    const bar = new THREE.Mesh(jerseyGeo, concreteMat);
    bar.scale.set(x2 - x1, 1, 1);
    bar.position.set((x1 + x2) * 0.5, 0.58, 0);
    bar.castShadow = !isSoftwareGl;
    bar.receiveShadow = true;
    root.add(bar);
  }

  // Elevated Concrete Freeway Overpass with Support Ribs & Retaining Walls
  const overpassGroup = new THREE.Group();
  const deckGeo = new THREE.BoxGeometry(126, 1.5, 22);
  const rampGeo = new THREE.BoxGeometry(96, 1.35, 22);
  const pierGeo = new THREE.CylinderGeometry(1.4, 1.7, 10.5, 12);
  const ribGeo = new THREE.BoxGeometry(1.1, 3.4, 24.5);
  const railGeo = new THREE.BoxGeometry(126, 1.25, 0.6);
  disposables.push(deckGeo, rampGeo, pierGeo, ribGeo, railGeo);

  const mainDeck = new THREE.Mesh(deckGeo, highwayMatEW);
  mainDeck.position.set(0, 10.8, 0);
  mainDeck.castShadow = !isSoftwareGl;
  mainDeck.receiveShadow = true;
  overpassGroup.add(mainDeck);

  for (let rx = -54; rx <= 54; rx += 13.5) {
    const rib = new THREE.Mesh(ribGeo, concreteMat);
    rib.position.set(rx, 9.2, 0);
    rib.castShadow = !isSoftwareGl;
    overpassGroup.add(rib);
  }

  [-10.7, 10.7].forEach((rz) => {
    const r = new THREE.Mesh(railGeo, concreteMat);
    r.position.set(0, 12.0, rz);
    r.castShadow = !isSoftwareGl;
    overpassGroup.add(r);
  });

  const westRamp = new THREE.Mesh(rampGeo, highwayMatEW);
  westRamp.position.set(-108, 5.6, 0);
  westRamp.rotation.z = 0.112;
  westRamp.castShadow = !isSoftwareGl;
  westRamp.receiveShadow = true;

  const eastRamp = new THREE.Mesh(rampGeo, highwayMatEW);
  eastRamp.position.set(108, 5.6, 0);
  eastRamp.rotation.z = -0.112;
  eastRamp.castShadow = !isSoftwareGl;
  eastRamp.receiveShadow = true;
  overpassGroup.add(westRamp, eastRamp);

  [-50, -25, 25, 50].forEach((px) => {
    [-7.5, 7.5].forEach((pz) => {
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

  [-26, 26].forEach((wz) => {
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
  // 4. SWEEPING CURVED LOS SANTOS BOULEVARDS, CLEAN CONCRETE CURBS & MEDIANS
  // ============================================================================
  ALL_CURVED_ROADS.forEach((cr) => {
    const halfW = cr.width * 0.5;
    const swOuter = halfW + cr.sidewalk;
    const closed = cr.id === 'lapuerta';

    const roadGeo = buildRibbonStripGeometry(
      cr.samples,
      -halfW,
      halfW,
      0.21,
      0.21,
      0.045,
      closed,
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
      closed,
    );
    const rightSwGeo = buildRibbonStripGeometry(
      cr.samples,
      halfW,
      swOuter,
      0.44,
      0.44,
      0.16,
      closed,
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
      closed,
    );
    const rightCurbGeo = buildRibbonStripGeometry(
      cr.samples,
      halfW,
      halfW + 0.35,
      0.19,
      0.46,
      0.1,
      closed,
    );
    root.add(new THREE.Mesh(leftCurbGeo, concreteMat), new THREE.Mesh(rightCurbGeo, concreteMat));
    disposables.push(leftCurbGeo, rightCurbGeo);

    if (cr.hasMedian) {
      const medL = buildRibbonStripGeometry(
        cr.samples,
        -swOuter - 3.2,
        -swOuter,
        0.38,
        0.41,
        0.08,
        closed,
      );
      const medR = buildRibbonStripGeometry(
        cr.samples,
        swOuter,
        swOuter + 3.2,
        0.41,
        0.38,
        0.08,
        closed,
      );
      const mMeshL = new THREE.Mesh(medL, medianGrassMat);
      mMeshL.receiveShadow = true;
      const mMeshR = new THREE.Mesh(medR, medianGrassMat);
      mMeshR.receiveShadow = true;
      root.add(mMeshL, mMeshR);
      disposables.push(medL, medR);
    }
  });

  const lpLowGeo = buildRibbonStripGeometry(
    LA_PUERTA_CURVE_SAMPLES,
    -18.0,
    -17.2,
    4.6,
    0.2,
    0.05,
    true,
  );
  const lpUpGeo = buildRibbonStripGeometry(
    LA_PUERTA_CURVE_SAMPLES,
    -20.5,
    -19.6,
    8.2,
    4.6,
    0.05,
    true,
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
  // 5. FULL PACIFIC OCEAN SURROUNDING THE SAN ANDREAS ISLAND + BLUE ISLAND BAY
  // ============================================================================
  const oceanGeo = new THREE.PlaneGeometry(WORLD_HALF_EXTENT * 2.2, WORLD_HALF_EXTENT * 2.2);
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
      varying vec3 vWorldPos;

      float sanAndreasRadius(vec2 p) {
        float ang = atan(p.y, p.x);
        return 2320.0 + sin(ang * 3.0 + 0.5) * 140.0 + cos(ang * 5.0 - 1.1) * 85.0 + sin(ang * 2.0 + 2.2) * 110.0;
      }

      void main() {
        float distBlue = length(vWorldPos.xz - uIslandPos);
        float shallowBlue = 1.0 - smoothstep(uIslandRadius - 20.0, uIslandRadius + 95.0, distBlue);

        float coastR = sanAndreasRadius(vWorldPos.xz);
        float distCoast = length(vWorldPos.xz) - coastR;
        float shallowMain = 1.0 - smoothstep(-60.0, 140.0, distCoast);

        float shallowMask = max(shallowBlue, shallowMain);

        float w1 = sin(vWorldPos.x * 0.11 + uTime * 1.45) * cos(vWorldPos.z * 0.10 - uTime * 1.15);
        float w2 = sin((vWorldPos.x + vWorldPos.z) * 0.24 + uTime * 2.1);
        float wave = (w1 + w2 * 0.5) * 0.5;
        vec3 col = mix(uDeep, uShallow, shallowMask);
        col += vec3(0.16, 0.24, 0.28) * smoothstep(0.4, 0.72, wave);

        float foamBlue = smoothstep(uIslandRadius + 8.0, uIslandRadius - 12.0, distBlue) *
                         step(0.18, sin(distBlue * 0.75 - uTime * 2.4));
        float foamMain = smoothstep(40.0, -55.0, distCoast) *
                         step(0.18, sin(distCoast * 0.65 - uTime * 2.4));
        float foam = max(foamBlue, foamMain);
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

  // Blue Island Connector Highway & Steel Arch Causeway Bridge
  const approachGeo = new THREE.PlaneGeometry(390, 18);
  approachGeo.rotateX(-Math.PI / 2);
  const approachMesh = new THREE.Mesh(approachGeo, highwayMatEW);
  approachMesh.position.set(735, 0.16, BLUE_ISLAND.bridgeZ);
  approachMesh.receiveShadow = true;
  root.add(approachMesh);

  const bridgeLen = 235;
  const bridgeDeckGeo = new THREE.BoxGeometry(bridgeLen, 1.2, 18);
  const bridgeDeck = new THREE.Mesh(bridgeDeckGeo, highwayMatEW);
  bridgeDeck.position.set(1030, 3.1, BLUE_ISLAND.bridgeZ);
  bridgeDeck.castShadow = !isSoftwareGl;
  bridgeDeck.receiveShadow = true;
  root.add(bridgeDeck);

  const bPierGeo = new THREE.CylinderGeometry(1.1, 1.3, 11, 10);
  const archGeo = new THREE.TorusGeometry(32, 0.7, 8, 28, Math.PI);
  for (let bx = 935; bx <= 1125; bx += 46) {
    [-7.5, 7.5].forEach((bz) => {
      const p = new THREE.Mesh(bPierGeo, concreteMat);
      p.position.set(bx, -2.5, BLUE_ISLAND.bridgeZ + bz);
      root.add(p);
    });
  }
  [-8.6, 8.6].forEach((az) => {
    const arch = new THREE.Mesh(archGeo, steelDarkMat);
    arch.position.set(1030, 3.5, BLUE_ISLAND.bridgeZ + az);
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
  disposables.push(approachGeo, bridgeDeckGeo, bPierGeo, archGeo, islandRingGeo);

  // ============================================================================
  // 6. CONNECTED TAR ROAD SPURS LINKING ALL REAL SUPABASE GLB CITIES & ROADS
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
        orientation === 'ew' ? len : 3.2,
        0.34,
        orientation === 'ew' ? 3.2 : len,
      );
      disposables.push(swGeo);
      [-1, 1].forEach((side) => {
        const sw = new THREE.Mesh(swGeo, sidewalkMat);
        const offset = width * 0.5 + 1.6;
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

  // Westside & Northwest Corridor (Burger & Pizza -> Z=0 -> Street City 8 -> Russian Apt -> Trailer Park -> Tunnel Road)
  addTarConnector(-540, -330, 600, STREET_WIDTH, 'ns', 0.19, true);
  addTarConnector(-355, -600, 390, STREET_WIDTH, 'ew', 0.19, true);
  addTarConnector(-540, 290, 580, STREET_WIDTH, 'ns', 0.19, true);
  addTarConnector(-370, 540, 340, STREET_WIDTH, 'ew', 0.19, true);

  // Route 66 Diner (-885, -160), NFS Garage (-740, -120), Cobalt Loft (-660, -120), Detective Office (-580, -120)
  addTarConnector(-715, -90, 390, STREET_WIDTH, 'ew', 0.21, true);
  addTarConnector(-885, -45, 90, STREET_WIDTH, 'ns', 0.21, false);

  // Westside Modern Loft (-660, 120) & Northside Russian Apartments (-650, 315)
  addTarConnector(-650, 210, 220, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(-650, 60, 120, STREET_WIDTH, 'ns', 0.2, false);

  // East Midtown (Art Gallery 540,-160, Detective East 660,-120, Warhammer 675,-45, Laundry 895,-135, Downtown 785,135, Shard 480,215, American Hwy 710,-465)
  addTarConnector(710, -70, 420, STREET_WIDTH, 'ew', 0.21, true);
  addTarConnector(675, -35, 70, STREET_WIDTH, 'ns', 0.2, false);
  addTarConnector(895, -40, 80, STREET_WIDTH, 'ns', 0.2, false);
  addTarConnector(540, -70, 140, STREET_WIDTH, 'ns', 0.2, false);
  addTarConnector(480, 108, 215, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(785, 65, 130, STREET_WIDTH, 'ns', 0.2, false);
  addTarConnector(710, -230, 260, STREET_WIDTH, 'ns', 0.2, true);

  // North Metro Corridor (City Road Hub 0,-760, Procedural City 5 380,-775, Pine Garden -380,-820, Cider House 120,-975)
  addTarConnector(200, -760, 180, STREET_WIDTH, 'ew', 0.21, true);
  addTarConnector(-380, -700, 200, STREET_WIDTH, 'ns', 0.2, false);
  addTarConnector(380, -970, 220, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(120, -980, 220, STREET_WIDTH, 'ns', 0.2, true);

  // Southside Corridor (Tunnel Road 1&2 -> Procedural City 3 390,480 -> Laundry Copy -285,675 -> Grand Road 110,735 -> Tacos 140,920 -> Industrial 520,840)
  addTarConnector(205, 480, 180, STREET_WIDTH, 'ew', 0.21, true);
  addTarConnector(55, 735, 130, STREET_WIDTH, 'ew', 0.22, true);
  addTarConnector(-140, 715, 290, STREET_WIDTH, 'ew', 0.22, true);
  addTarConnector(140, 825, 190, STREET_WIDTH, 'ns', 0.22, true);
  addTarConnector(355, 840, 240, STREET_WIDTH, 'ew', 0.21, true);
  addTarConnector(440, 670, 220, STREET_WIDTH, 'ns', 0.2, true);

  // East Metro (Emerald Metro 1240,260, American Crossroads 955,640, Hong Kong 1270,580)
  addTarConnector(1050, 260, 220, STREET_WIDTH, 'ew', 0.21, true);
  addTarConnector(1080, 130, 260, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(1080, 410, 300, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(1010, 640, 150, STREET_WIDTH, 'ew', 0.21, true);
  addTarConnector(1160, 580, 240, STREET_WIDTH, 'ew', 0.21, true);

  // Outer Scenic Districts (Forest Mountains, Night Forest Parkway, Asian City, San Francisco, Scenic Terrain, Courtyard, NYC, London, Maple Estate)
  addTarConnector(-940, 960, 320, STREET_WIDTH, 'ns', 0.19, true);
  addTarConnector(-530, 1120, 220, STREET_WIDTH, 'ew', 0.2, true);
  addTarConnector(-345, 1215, 170, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(-970, -765, 95, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(-1380, -1040, 220, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(-820, -1200, 160, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(-1352, 60, 195, STREET_WIDTH, 'ew', 0.21, true);
  addTarConnector(480, -1140, 150, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(165, -1135, 90, STREET_WIDTH, 'ns', 0.21, true);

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
