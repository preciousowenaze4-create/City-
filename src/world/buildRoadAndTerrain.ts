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

  // Natural grass only in outer forest mountain valley, mountain ridge & forest parkway
  const scenicGrassZones: Array<[number, number, number, number]> = [
    [-1050, 740, 155, 115], // Southwest Forest Valley
    [-840, -1420, 210, 210], // Northwest Mountain Ridge
    [-994, 1140, 260, 72], // Night Forest Parkway
  ];

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = terrainHeightAt(x, z);
    posAttr.setY(i, y);

    tmpCol.copy(cWhite);

    let groundMix = 0;
    if (y > 7.5) {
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
  const ewHwLength = 2700;
  const ewHwCenterX = 30; // spans [-1320, 1380]
  const ewHwGeo = new THREE.PlaneGeometry(ewHwLength, HIGHWAY_WIDTH);
  ewHwGeo.rotateX(-Math.PI / 2);
  const ewHw = new THREE.Mesh(ewHwGeo, highwayMatEW);
  ewHw.position.set(ewHwCenterX, 0.22, 0);
  ewHw.receiveShadow = true;
  root.add(ewHw);

  const nsHwLength = 2500;
  const nsHwCenterZ = 100; // spans [-1150, 1350]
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
    [-1290, -1000],
    [-950, -780],
    [-730, -375],
    [-330, -160],
    [-145, -35],
    [35, 130],
    [245, 340],
    [380, 530],
    [580, 810],
    [850, 1025],
    [1065, 1200],
    [1240, 1340],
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

  // NW Corridor (Diner, Garage, Cobalt Loft, Detective, Westside Row, Burger & Pizza, North Tower, Pine Garden, Asian City, SF, Ridge)
  addTarConnector(-110, -125, 250, STREET_WIDTH, 'ns', 0.19, true);
  addTarConnector(-215, -250, 210, STREET_WIDTH, 'ew', 0.19, true);
  addTarConnector(-320, -505, 510, STREET_WIDTH, 'ns', 0.19, true);
  addTarConnector(-246, -760, 148, STREET_WIDTH, 'ew', 0.2, true);
  addTarConnector(-506, -810, 668, STREET_WIDTH, 'ew', 0.2, true);
  addTarConnector(-435, -832, 50, STREET_WIDTH, 'ns', 0.2, false);
  addTarConnector(-800, -1030, 440, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(-1155, -872, 230, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(-980, -2, 110, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(-760, -22, 44, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(-685, 30, 60, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(-625, -24, 48, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(-495, -24, 48, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(-355, -20, 40, STREET_WIDTH, 'ns', 0.21, false);

  // SW Corridor (Courtyard Estate, Laundry Props, Loft, Russian Apt, Trailer Park, Forest Valley, Forest Road, Laundry Copy, NYC)
  addTarConnector(-1280, 25, 50, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(-580, 192, 385, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(-568, 385, 545, STREET_WIDTH, 'ew', 0.2, true);
  addTarConnector(-295, 570, 370, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(-133, 745, 325, STREET_WIDTH, 'ew', 0.21, true);
  addTarConnector(-870, 915, 370, STREET_WIDTH, 'ns', 0.19, true);
  addTarConnector(-895, 740, 60, STREET_WIDTH, 'ew', 0.19, false);
  addTarConnector(-384, 1145, 768, STREET_WIDTH, 'ew', 0.21, true);

  // NE Corridor (Art Gallery, East Detective, Warhammer, City 2 Laundry, Proc City 5, Cider House, Maple Estate, London City)
  addTarConnector(220, -25, 50, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(415, -30, 60, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(550, -24, 48, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(1045, -18, 36, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(205, -520, 480, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(205, -760, 76, STREET_WIDTH, 'ew', 0.21, true);
  addTarConnector(405, -290, 150, STREET_WIDTH, 'ew', 0.2, true);
  addTarConnector(483, -145, 290, STREET_WIDTH, 'ns', 0.2, true);
  addTarConnector(16, -1040, 36, STREET_WIDTH, 'ew', 0.21, false);
  addTarConnector(45, -1175, 270, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(60, -1310, 30, STREET_WIDTH, 'ew', 0.21, false);
  addTarConnector(365, -1205, 220, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(362, -1310, 120, STREET_WIDTH, 'ew', 0.21, true);

  // SE Corridor (Towers, Shard, Downtown, Emerald Metro, Tunnel -> Proc City 3 -> Grand Road -> Industrial -> Crossroads -> Hong Kong)
  addTarConnector(150, 45, 90, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(360, 66, 134, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(560, 26, 52, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(830, 21, 42, STREET_WIDTH, 'ns', 0.21, false);
  addTarConnector(1220, 40, 80, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(1018, 285, 570, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(1052, 220, 72, STREET_WIDTH, 'ew', 0.21, false);
  addTarConnector(908, 480, 220, STREET_WIDTH, 'ew', 0.21, true);
  addTarConnector(1194, 620, 70, STREET_WIDTH, 'ew', 0.21, false);
  addTarConnector(161, 480, 90, STREET_WIDTH, 'ew', 0.21, true);
  addTarConnector(378, 745, 240, STREET_WIDTH, 'ew', 0.21, true);
  addTarConnector(442, 752, 290, STREET_WIDTH, 'ns', 0.21, true);
  addTarConnector(742, 895, 154, STREET_WIDTH, 'ew', 0.21, true);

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
