import * as THREE from 'three';
import type { WorldTextureSet } from './proceduralTextures';
import {
  BLUE_ISLAND,
  GARAGE_LOCATIONS,
  HIGHWAY_WIDTH,
  SIDEWALK_WIDTH,
  STATION2_BOUNDS,
  STATION_BOUNDS,
  terrainHeightAt,
  TIE_ROAD_CORRIDORS,
  WORLD_HALF_EXTENT,
} from './worldLayout';

export interface RoadAndTerrainHandle {
  root: THREE.Group;
  raceFloodMaterials: THREE.MeshStandardMaterial[];
  updateWater: (elapsed: number) => void;
  dispose: () => void;
}

export function buildRoadAndTerrain(
  textures: WorldTextureSet,
  isSoftwareGl: boolean,
): RoadAndTerrainHandle {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const raceFloodMaterials: THREE.MeshStandardMaterial[] = [];

  // ============================================================================
  // 1. CONTINUOUS 5.6km x 5.6km TERRAIN (Earthy Grass + Blue Island Sandy Shore)
  // ============================================================================
  const terrainGeo = new THREE.PlaneGeometry(
    WORLD_HALF_EXTENT * 2,
    WORLD_HALF_EXTENT * 2,
    180,
    180,
  );
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  const colorArray = new Float32Array(posAttr.count * 3);
  const cGrass = new THREE.Color(0xffffff);
  const cSand = new THREE.Color(0xdcc38e);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = terrainHeightAt(x, z);
    posAttr.setY(i, y);

    tmpCol.copy(cGrass);
    // Golden sandy coastline around Blue Island & ocean perimeter
    const distIsland = Math.hypot(
      x - BLUE_ISLAND.islandCenterX,
      z - BLUE_ISLAND.islandCenterZ,
    );
    const distOcean = Math.hypot(
      x - BLUE_ISLAND.oceanCenterX,
      z - BLUE_ISLAND.oceanCenterZ,
    );
    if (
      (distIsland > BLUE_ISLAND.islandRadius - 36 &&
        distIsland < BLUE_ISLAND.islandRadius + 15) ||
      (distOcean > BLUE_ISLAND.oceanRadius - 42 &&
        distOcean < BLUE_ISLAND.oceanRadius + 12)
    ) {
      tmpCol.lerp(cSand, 0.85);
    }

    colorArray[i * 3] = tmpCol.r;
    colorArray[i * 3 + 1] = tmpCol.g;
    colorArray[i * 3 + 2] = tmpCol.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colorArray, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.grassTerrain,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.14,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  root.add(terrain);
  disposables.push(terrainGeo, terrainMat);

  // ============================================================================
  // 2. SHARED CRISP MATERIALS (Strict vertical gap + polygonOffset -> ZERO Z-FIGHTING)
  // ============================================================================
  const highwayMatEW = new THREE.MeshStandardMaterial({
    map: textures.highwayAsphalt,
    roughness: 0.78,
    metalness: 0.05,
    envMapIntensity: 0.22,
  });
  const highwayTexNS = textures.highwayAsphalt.clone();
  highwayTexNS.needsUpdate = true;
  const highwayMatNS = new THREE.MeshStandardMaterial({
    map: highwayTexNS,
    roughness: 0.78,
    metalness: 0.05,
    envMapIntensity: 0.22,
  });

  const streetMatEW = new THREE.MeshStandardMaterial({
    map: textures.streetAsphalt,
    roughness: 0.8,
    metalness: 0.05,
    envMapIntensity: 0.2,
  });
  const streetTexNS = textures.streetAsphalt.clone();
  streetTexNS.needsUpdate = true;
  const streetMatNS = new THREE.MeshStandardMaterial({
    map: streetTexNS,
    roughness: 0.8,
    metalness: 0.05,
    envMapIntensity: 0.2,
  });

  const sidewalkTex = textures.sidewalkTile.clone();
  sidewalkTex.repeat.set(60, 1);
  sidewalkTex.needsUpdate = true;
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: sidewalkTex,
    roughness: 0.86,
    metalness: 0.04,
    envMapIntensity: 0.18,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x717882,
    roughness: 0.85,
    metalness: 0.06,
    envMapIntensity: 0.18,
  });
  const steelDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.42,
    metalness: 0.76,
    envMapIntensity: 0.38,
  });
  const interPatchMat = new THREE.MeshStandardMaterial({
    color: 0x353b43,
    roughness: 0.82,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  disposables.push(
    highwayMatEW,
    highwayTexNS,
    highwayMatNS,
    streetMatEW,
    streetTexNS,
    streetMatNS,
    sidewalkTex,
    sidewalkMat,
    concreteMat,
    steelDarkMat,
    interPatchMat,
  );

  // ============================================================================
  // 3. GRAND CROSS-MAP EXPRESSWAYS (4.8km E-W + 4.8km N-S + ELEVATED OVERPASS)
  // ============================================================================
  const ewHwLength = 4800;
  const ewHwGeo = new THREE.PlaneGeometry(ewHwLength, HIGHWAY_WIDTH);
  ewHwGeo.rotateX(-Math.PI / 2);
  const ewHw = new THREE.Mesh(ewHwGeo, highwayMatEW);
  ewHw.position.set(0, 0.22, 0);
  ewHw.receiveShadow = true;
  root.add(ewHw);

  const nsHwLength = 4800;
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

  // Raised concrete sidewalks along Grand E-W Expressway
  const hwSidewalkGeo = new THREE.BoxGeometry(ewHwLength, 0.32, SIDEWALK_WIDTH);
  [-1, 1].forEach((side) => {
    const sw = new THREE.Mesh(hwSidewalkGeo, sidewalkMat);
    sw.position.set(0, 0.16, side * (HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH * 0.5));
    sw.receiveShadow = true;
    root.add(sw);
  });
  disposables.push(hwSidewalkGeo);

  const jerseyGeo = new THREE.BoxGeometry(1, 0.85, 0.72);
  disposables.push(jerseyGeo);
  const ewBarriers: Array<[number, number]> = [
    [-2200, -1080],
    [-1020, -280],
    [-140, -35],
    [35, 140],
    [280, 1020],
    [1080, 2200],
  ];
  for (const [x1, x2] of ewBarriers) {
    const bar = new THREE.Mesh(jerseyGeo, concreteMat);
    bar.scale.set(x2 - x1, 1, 1);
    bar.position.set((x1 + x2) * 0.5, 0.58, 0);
    bar.castShadow = !isSoftwareGl;
    bar.receiveShadow = true;
    root.add(bar);
  }

  // Elevated Concrete Highway Overpass & Steel Truss Bridge at X=0, Z=0
  const overpassGroup = new THREE.Group();
  const deckGeo = new THREE.BoxGeometry(110, 1.4, 22);
  const rampGeo = new THREE.BoxGeometry(92, 1.3, 22);
  const pierGeo = new THREE.CylinderGeometry(1.4, 1.7, 10.5, 12);
  const trussChordGeo = new THREE.BoxGeometry(72, 0.9, 0.9);
  const trussPostGeo = new THREE.BoxGeometry(0.7, 6.2, 0.7);
  const railGeo = new THREE.BoxGeometry(110, 1.1, 0.45);
  disposables.push(deckGeo, rampGeo, pierGeo, trussChordGeo, trussPostGeo, railGeo);

  const mainDeck = new THREE.Mesh(deckGeo, highwayMatEW);
  mainDeck.position.set(0, 10.8, 0);
  mainDeck.castShadow = !isSoftwareGl;
  mainDeck.receiveShadow = true;
  overpassGroup.add(mainDeck);

  [-10.6, 10.6].forEach((rz) => {
    const r = new THREE.Mesh(railGeo, concreteMat);
    r.position.set(0, 11.9, rz);
    overpassGroup.add(r);
  });

  const westRamp = new THREE.Mesh(rampGeo, highwayMatEW);
  westRamp.position.set(-99, 5.65, 0);
  westRamp.rotation.z = 0.114;
  westRamp.castShadow = !isSoftwareGl;
  westRamp.receiveShadow = true;

  const eastRamp = new THREE.Mesh(rampGeo, highwayMatEW);
  eastRamp.position.set(99, 5.65, 0);
  eastRamp.rotation.z = -0.114;
  eastRamp.castShadow = !isSoftwareGl;
  eastRamp.receiveShadow = true;
  overpassGroup.add(westRamp, eastRamp);

  [-46, -24, 24, 46].forEach((px) => {
    [-7.5, 7.5].forEach((pz) => {
      const pier = new THREE.Mesh(pierGeo, concreteMat);
      pier.position.set(px, 5.2, pz);
      pier.castShadow = !isSoftwareGl;
      pier.receiveShadow = true;
      overpassGroup.add(pier);
    });
  });

  [-10.4, 10.4].forEach((tz) => {
    const topChord = new THREE.Mesh(trussChordGeo, steelDarkMat);
    topChord.position.set(0, 17.5, tz);
    overpassGroup.add(topChord);
    for (let tx = -32; tx <= 32; tx += 16) {
      const post = new THREE.Mesh(trussPostGeo, steelDarkMat);
      post.position.set(tx, 14.3, tz);
      overpassGroup.add(post);
    }
  });
  root.add(overpassGroup);

  // ============================================================================
  // 4. CIRCUIT CONNECTOR TIE-ROADS & EXPANSION ZONE FEEDERS (Seamless Patches)
  // ============================================================================
  const junctionPatchGeo = new THREE.PlaneGeometry(HIGHWAY_WIDTH + 6, HIGHWAY_WIDTH + 6);
  junctionPatchGeo.rotateX(-Math.PI / 2);
  disposables.push(junctionPatchGeo);

  TIE_ROAD_CORRIDORS.forEach((c) => {
    // Grand highways and Blue Island causeway bridge are built specifically above/below
    if (c.w >= 4000 || c.d >= 4000) return;
    if (c.cx === 1825 && c.cz === BLUE_ISLAND.bridgeZ) return;

    const isEW = c.w >= c.d;
    const roadGeo = new THREE.PlaneGeometry(c.w, c.d);
    roadGeo.rotateX(-Math.PI / 2);
    if (!isEW) {
      const uv = roadGeo.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getY(i), uv.getX(i));
      }
    }
    const road = new THREE.Mesh(roadGeo, isEW ? highwayMatEW : highwayMatNS);
    road.position.set(c.cx, isEW ? 0.21 : 0.23, c.cz);
    road.receiveShadow = true;
    root.add(road);
    disposables.push(roadGeo);

    // Asphalt shoulder curb strips joining tie-road edges naturally to terrain
    const shoulderGeo = new THREE.BoxGeometry(c.w + 4, 0.24, c.d + 4);
    const shoulder = new THREE.Mesh(shoulderGeo, concreteMat);
    shoulder.position.set(c.cx, 0.1, c.cz);
    shoulder.receiveShadow = true;
    root.add(shoulder);
    disposables.push(shoulderGeo);

    // Clean junction patch where tie-road meets X=0 or Z=0 Grand Highway
    if (Math.abs(c.cx - c.w * 0.5) < 30 || Math.abs(c.cx + c.w * 0.5) < 30) {
      const patch = new THREE.Mesh(junctionPatchGeo, interPatchMat);
      patch.position.set(0, 0.25, c.cz);
      root.add(patch);
    }
    if (Math.abs(c.cz - c.d * 0.5) < 30 || Math.abs(c.cz + c.d * 0.5) < 30) {
      const patch = new THREE.Mesh(junctionPatchGeo, interPatchMat);
      patch.position.set(c.cx, 0.25, 0);
      root.add(patch);
    }
  });

  // ============================================================================
  // 5. TWO 24/7 FILLING STATION FORECOURT APRONS & TARRED DRIVEWAYS
  // ============================================================================
  [STATION_BOUNDS, STATION2_BOUNDS].forEach((st) => {
    const stW = st.maxX - st.minX;
    const stD = st.maxZ - st.minZ;
    const apronGeo = new THREE.BoxGeometry(stW, 0.26, stD);
    const apron = new THREE.Mesh(apronGeo, concreteMat);
    apron.position.set(st.centerX, 0.13, st.centerZ);
    apron.receiveShadow = true;
    root.add(apron);

    const driveGeo = new THREE.PlaneGeometry(stW - 10, 26);
    driveGeo.rotateX(-Math.PI / 2);
    const drive = new THREE.Mesh(driveGeo, streetMatEW);
    drive.position.set(
      st.centerX,
      0.27,
      st.centerZ > 0 ? st.centerZ - 14 : st.centerZ + 14,
    );
    drive.receiveShadow = true;
    root.add(drive);
    disposables.push(apronGeo, driveGeo);
  });

  // ============================================================================
  // 6. REPAIR GARAGE YARD APRONS & BAY STRIPES
  // ============================================================================
  const garageApronGeo = new THREE.BoxGeometry(56, 0.26, 48);
  const stripeGeo = new THREE.PlaneGeometry(24, 0.55);
  stripeGeo.rotateX(-Math.PI / 2);
  const stripeMat = new THREE.MeshStandardMaterial({
    map: textures.raceKerbMap,
    roughness: 0.7,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  GARAGE_LOCATIONS.forEach((g) => {
    const apron = new THREE.Mesh(garageApronGeo, concreteMat);
    apron.position.set(g.x, 0.14, g.z);
    apron.rotation.y = g.rotY;
    apron.receiveShadow = true;
    root.add(apron);

    const gGroup = new THREE.Group();
    gGroup.position.set(g.x, 0.355, g.z);
    gGroup.rotation.y = g.rotY;
    const s1 = new THREE.Mesh(stripeGeo, stripeMat);
    s1.position.set(0, 0, 11);
    const s2 = new THREE.Mesh(stripeGeo, stripeMat);
    s2.position.set(0, 0, -11);
    gGroup.add(s1, s2);
    root.add(gGroup);
  });
  disposables.push(garageApronGeo, stripeGeo, stripeMat);

  // ============================================================================
  // 7. BLUE ISLAND OCEAN WATER SHADER + CAUSEWAY BRIDGE + ISLAND RING ROAD
  // ============================================================================
  const waterGeo = new THREE.CircleGeometry(BLUE_ISLAND.oceanRadius - 8, 64);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uShallow: { value: new THREE.Color(0x06b6d4) },
      uDeep: { value: new THREE.Color(0x0369a1) },
      uIslandPos: {
        value: new THREE.Vector2(
          BLUE_ISLAND.islandCenterX,
          BLUE_ISLAND.islandCenterZ,
        ),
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

      void main() {
        float dist = length(vWorldPos.xz - uIslandPos);
        float shallowMask = 1.0 - smoothstep(uIslandRadius - 20.0, uIslandRadius + 95.0, dist);
        float w1 = sin(vWorldPos.x * 0.14 + uTime * 1.4) * cos(vWorldPos.z * 0.13 - uTime * 1.1);
        float w2 = sin((vWorldPos.x + vWorldPos.z) * 0.28 + uTime * 2.1);
        float wave = (w1 + w2 * 0.5) * 0.5;
        vec3 col = mix(uDeep, uShallow, shallowMask);
        col += vec3(0.14, 0.22, 0.25) * smoothstep(0.42, 0.72, wave);
        float foam = smoothstep(uIslandRadius + 6.0, uIslandRadius - 12.0, dist) *
                     step(0.15, sin(dist * 0.8 - uTime * 2.5));
        col = mix(col, vec3(0.88, 0.97, 1.0), foam * 0.45);
        gl_FragColor = vec4(col, 0.92);
      }
    `,
    transparent: true,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(
    BLUE_ISLAND.oceanCenterX,
    -0.35,
    BLUE_ISLAND.oceanCenterZ,
  );
  root.add(waterMesh);
  disposables.push(waterGeo, waterMat);

  // Approach road from Shanghai East (x=1630..1800) + Causeway Bridge (x=1800..2020)
  const approachGeo = new THREE.PlaneGeometry(175, 18);
  approachGeo.rotateX(-Math.PI / 2);
  const approachMesh = new THREE.Mesh(approachGeo, highwayMatEW);
  approachMesh.position.set(1715, 0.16, BLUE_ISLAND.bridgeZ);
  approachMesh.receiveShadow = true;
  root.add(approachMesh);

  const bridgeLen = 235;
  const bridgeCenterX = 1915;
  const bridgeDeckGeo = new THREE.BoxGeometry(bridgeLen, 1.2, 18);
  const bridgeDeck = new THREE.Mesh(bridgeDeckGeo, highwayMatEW);
  bridgeDeck.position.set(bridgeCenterX, 3.1, BLUE_ISLAND.bridgeZ);
  bridgeDeck.castShadow = !isSoftwareGl;
  bridgeDeck.receiveShadow = true;
  root.add(bridgeDeck);

  const bPierGeo = new THREE.CylinderGeometry(1.1, 1.3, 11, 10);
  const archGeo = new THREE.TorusGeometry(32, 0.7, 8, 28, Math.PI);
  for (let bx = 1820; bx <= 2010; bx += 46) {
    [-7.5, 7.5].forEach((bz) => {
      const p = new THREE.Mesh(bPierGeo, concreteMat);
      p.position.set(bx, -2.5, BLUE_ISLAND.bridgeZ + bz);
      root.add(p);
    });
  }
  [-8.6, 8.6].forEach((az) => {
    const arch = new THREE.Mesh(archGeo, steelDarkMat);
    arch.position.set(bridgeCenterX, 3.5, BLUE_ISLAND.bridgeZ + az);
    root.add(arch);
  });

  // Island Ring Road at y = 2.38
  const islandRingShape = new THREE.Shape();
  islandRingShape.absellipse(0, 0, 118, 118, 0, Math.PI * 2, false, 0);
  const islandRingHole = new THREE.Path();
  islandRingHole.absellipse(0, 0, 102, 102, 0, Math.PI * 2, true, 0);
  islandRingShape.holes.push(islandRingHole);
  const islandRingGeo = new THREE.ShapeGeometry(islandRingShape, 48);
  islandRingGeo.rotateX(-Math.PI / 2);
  const islandRing = new THREE.Mesh(islandRingGeo, streetMatEW);
  islandRing.position.set(
    BLUE_ISLAND.islandCenterX,
    2.38,
    BLUE_ISLAND.islandCenterZ,
  );
  islandRing.receiveShadow = true;
  root.add(islandRing);
  disposables.push(
    approachGeo,
    bridgeDeckGeo,
    bPierGeo,
    archGeo,
    islandRingGeo,
  );

  // Floodlight Masts around Expansion Zone & Stations for night visibility
  const mastGeo = new THREE.CylinderGeometry(0.28, 0.45, 20, 8);
  const floodHeadGeo = new THREE.BoxGeometry(4.2, 1.4, 0.7);
  const floodMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfff3c4,
    emissiveIntensity: 0.15,
    roughness: 0.3,
  });
  raceFloodMaterials.push(floodMat);
  disposables.push(mastGeo, floodHeadGeo, floodMat);

  const floodSites: Array<[number, number, number, number]> = [
    [-1480, -2010, -1050, -1580],
    [-620, -2010, -1050, -1580],
    [-1480, -1150, -1050, -1580],
    [-620, -1150, -1050, -1580],
  ];
  floodSites.forEach(([fx, fz, tx, tz]) => {
    const tower = new THREE.Group();
    tower.position.set(fx, 0, fz);
    const mast = new THREE.Mesh(mastGeo, steelDarkMat);
    mast.position.y = 10;
    const head = new THREE.Mesh(floodHeadGeo, floodMat);
    head.position.y = 20.2;
    head.lookAt(tx, 0, tz);
    tower.add(mast, head);
    root.add(tower);
  });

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
