import * as THREE from 'three';
import type { WorldTextureSet } from './proceduralTextures';
import {
  ALL_CURVED_ROADS,
  BLUE_ISLAND,
  CITY1_X_ROADS,
  CITY1_Z_ROADS,
  CITY2_X_ROADS,
  CITY2_Z_ROADS,
  CITY3_X_ROADS,
  CITY3_Z_ROADS,
  type CurvedRoadSample,
  FOOTBALL_STADIUM_BOUNDS,
  GARAGE_LOCATIONS,
  HIGHWAY_WIDTH,
  isInClearedCity2Section,
  isInCustomDistrict,
  isLondonSkyscraperBlock,
  LA_PUERTA_CURVE_SAMPLES,
  PLAYSTATION_BOUNDS,
  RACE_ARENA_BOUNDS,
  RAINY_VILLAGE,
  sanAndreasCoastRadius,
  SEATTLE_CIRCUIT_BOUNDS,
  SIDEWALK_WIDTH,
  STATE4_X_ROADS,
  STATE4_Z_ROADS,
  STATION2_BOUNDS,
  STATION_BOUNDS,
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

function buildRoundedBlockGeometry(
  w: number,
  d: number,
  radius: number,
  height: number,
): THREE.BufferGeometry {
  const r = Math.min(radius, w * 0.35, d * 0.35);
  const hw = w * 0.5;
  const hd = d * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.absarc(hw - r, -hd + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(hw, hd - r);
  shape.absarc(hw - r, hd - r, r, 0, Math.PI / 2, false);
  shape.lineTo(-hw + r, hd);
  shape.absarc(-hw + r, hd - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(-hw, -hd + r);
  shape.absarc(-hw + r, -hd + r, r, Math.PI, Math.PI * 1.5, false);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 6,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function buildRoundedInnerPlaneGeometry(
  w: number,
  d: number,
  radius: number,
): THREE.BufferGeometry {
  const r = Math.min(radius, w * 0.35, d * 0.35);
  const hw = w * 0.5;
  const hd = d * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.absarc(hw - r, -hd + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(hw, hd - r);
  shape.absarc(hw - r, hd - r, r, 0, Math.PI / 2, false);
  shape.lineTo(-hw + r, hd);
  shape.absarc(-hw + r, hd - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(-hw, -hd + r);
  shape.absarc(-hw + r, -hd + r, r, Math.PI, Math.PI * 1.5, false);

  const geo = new THREE.ShapeGeometry(shape, 6);
  geo.rotateX(-Math.PI / 2);
  return geo;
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
    // Right normal in XZ plane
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
  const cGrass = new THREE.Color(0xffffff);
  const cHillDry = new THREE.Color(0xcab67f);
  const cSand = new THREE.Color(0xe6cf9a);
  const cWetVillage = new THREE.Color(0x7c715c);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = terrainHeightAt(x, z);
    posAttr.setY(i, y);

    tmpCol.copy(cGrass);

    // Golden California chaparral hillsides on elevated Vinewood ridges
    if (y > 6) {
      const hillT = THREE.MathUtils.clamp((y - 6) / 35, 0, 0.72);
      tmpCol.lerp(cHillDry, hillT);
    }

    // Golden sandy coastline around entire San Andreas Island & Blue Island
    const radial = Math.hypot(x, z);
    const coastR = sanAndreasCoastRadius(x, z);
    if (radial > coastR - 115) {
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
    if (
      (distIsland > BLUE_ISLAND.islandRadius - 36 && distIsland < BLUE_ISLAND.islandRadius + 15) ||
      (distOcean > BLUE_ISLAND.oceanRadius - 42 && distOcean < BLUE_ISLAND.oceanRadius + 12)
    ) {
      tmpCol.lerp(cSand, 0.88);
    }

    // Damp earthy mud tint in Rainy Season Village
    const distVillage = Math.hypot(x - RAINY_VILLAGE.centerX, z - RAINY_VILLAGE.centerZ);
    if (distVillage < RAINY_VILLAGE.radius) {
      const vt = 1 - distVillage / RAINY_VILLAGE.radius;
      tmpCol.lerp(cWetVillage, vt * 0.65);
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
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.16,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  root.add(terrain);
  disposables.push(terrainGeo, terrainMat);

  // ============================================================================
  // 2. SHARED GTA LOS SANTOS MATERIALS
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

  const redCurbMat = new THREE.MeshStandardMaterial({
    color: 0xb92b27,
    roughness: 0.76,
    metalness: 0.04,
    envMapIntensity: 0.16,
  });

  const tactilePadMat = new THREE.MeshStandardMaterial({
    map: textures.tactileYellowPad,
    roughness: 0.68,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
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

  const interPatchMat = new THREE.MeshStandardMaterial({
    color: 0x45484e,
    roughness: 0.82,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const crosswalkMat = new THREE.MeshStandardMaterial({
    map: textures.crosswalk,
    roughness: 0.76,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  const cobbleMat = new THREE.MeshStandardMaterial({
    map: textures.cobblestoneYard,
    roughness: 0.84,
    metalness: 0.05,
    envMapIntensity: 0.2,
  });

  const blockCurbMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalkTile,
    color: 0xd6c6ad,
    roughness: 0.86,
    metalness: 0.03,
    envMapIntensity: 0.18,
  });

  const blockLawnMat = new THREE.MeshStandardMaterial({
    map: textures.grassTerrain,
    color: 0x99ab64,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.14,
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
    redCurbMat,
    tactilePadMat,
    latticeWallMat,
    lowerWallMat,
    steelDarkMat,
    interPatchMat,
    crosswalkMat,
    cobbleMat,
    blockCurbMat,
    blockLawnMat,
    medianGrassMat,
  );

  // ============================================================================
  // 3. GRAND CROSS-MAP EXPRESSWAYS + LA PUERTA ELEVATED FREEWAY & RETAINING WALLS
  // ============================================================================
  const ewHwLength = 3400;
  const ewHwGeo = new THREE.PlaneGeometry(ewHwLength, HIGHWAY_WIDTH);
  ewHwGeo.rotateX(-Math.PI / 2);
  const ewHw = new THREE.Mesh(ewHwGeo, highwayMatEW);
  ewHw.position.set(0, 0.22, 0);
  ewHw.receiveShadow = true;
  root.add(ewHw);

  const nsHwLength = 3200;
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

  // Warm Tan Concrete Sidewalks + Grass Verge Strips along Expressways
  const hwSidewalkGeo = new THREE.BoxGeometry(ewHwLength, 0.34, SIDEWALK_WIDTH);
  const hwGrassStripGeo = new THREE.BoxGeometry(ewHwLength, 0.28, 3.2);
  [-1, 1].forEach((side) => {
    const sw = new THREE.Mesh(hwSidewalkGeo, sidewalkMat);
    sw.position.set(0, 0.17, side * (HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH * 0.5));
    sw.receiveShadow = true;
    root.add(sw);

    const gs = new THREE.Mesh(hwGrassStripGeo, medianGrassMat);
    gs.position.set(0, 0.14, side * (HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH + 1.6));
    gs.receiveShadow = true;
    root.add(gs);
  });
  disposables.push(hwSidewalkGeo, hwGrassStripGeo);

  const jerseyGeo = new THREE.BoxGeometry(1, 0.85, 0.72);
  disposables.push(jerseyGeo);
  const ewBarriers: Array<[number, number]> = [
    [-1600, -960],
    [-440, -280],
    [-160, -35],
    [35, 160],
    [280, 440],
    [960, 1600],
  ];
  for (const [x1, x2] of ewBarriers) {
    const bar = new THREE.Mesh(jerseyGeo, concreteMat);
    bar.scale.set(x2 - x1, 1, 1);
    bar.position.set((x1 + x2) * 0.5, 0.58, 0);
    bar.castShadow = !isSoftwareGl;
    bar.receiveShadow = true;
    root.add(bar);
  }

  // Elevated Concrete Freeway Overpass with Angled Support Ribs & Terraced Retaining Walls (IMG_6044!)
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

  // Angled concrete bridge ribs beneath elevated freeway deck (just like IMG_6044!)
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

  // Two-Tier Concrete + Terracotta Lattice Retaining Walls flanking the Central Freeway Approach (IMG_6044!)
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
  // 4. SWEEPING CURVED LOS SANTOS BOULEVARDS, RED CURBS, MEDIANS & RETAINING WALLS
  // ============================================================================
  ALL_CURVED_ROADS.forEach((cr) => {
    const halfW = cr.width * 0.5;
    const swOuter = halfW + cr.sidewalk;
    const closed = cr.id === 'lapuerta';

    // Curved Road Asphalt Ribbon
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

    // Raised Warm-Tan Concrete Sidewalk Ribbons (Left & Right)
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

    // Vertical Concrete or Red-Painted Curb Edges
    const curbMatUsed = cr.hasRedCurb ? redCurbMat : concreteMat;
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
    root.add(new THREE.Mesh(leftCurbGeo, curbMatUsed), new THREE.Mesh(rightCurbGeo, curbMatUsed));
    disposables.push(leftCurbGeo, rightCurbGeo);

    // Green Roadside Grass Median Strips (exact match to IMG_6044 foreground!)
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

  // Curved Concrete Retaining Walls & Upper Lattice Walls along La Puerta Freeway Loop (IMG_6044!)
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
  // 5. ROUNDED-CORNER CITY BLOCKS, RED CORNER CURBS & YELLOW TACTILE PADS (IMG_6043!)
  // ============================================================================
  const tactilePadGeo = new THREE.PlaneGeometry(3.2, 2.2);
  tactilePadGeo.rotateX(-Math.PI / 2);
  const cornerRedRingGeo = new THREE.RingGeometry(7.2, 7.9, 10, 1, 0, Math.PI / 2);
  cornerRedRingGeo.rotateX(-Math.PI / 2);
  disposables.push(tactilePadGeo, cornerRedRingGeo);

  const tactileMatrices: THREE.Matrix4[] = [];
  const redCornerMatrices: THREE.Matrix4[] = [];
  const _dummy = new THREE.Object3D();

  const buildCityGrid = (
    xRoads: readonly number[],
    zRoads: readonly number[],
  ) => {
    const minX = xRoads[0] - STREET_WIDTH * 0.5;
    const maxX = xRoads[xRoads.length - 1] + STREET_WIDTH * 0.5;
    const minZ = zRoads[0] - STREET_WIDTH * 0.5;
    const maxZ = zRoads[zRoads.length - 1] + STREET_WIDTH * 0.5;
    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;

    for (let xi = 0; xi < xRoads.length - 1; xi++) {
      for (let zi = 0; zi < zRoads.length - 1; zi++) {
        const bx1 = xRoads[xi] + STREET_WIDTH * 0.5;
        const bx2 = xRoads[xi + 1] - STREET_WIDTH * 0.5;
        const bz1 = zRoads[zi] + STREET_WIDTH * 0.5;
        const bz2 = zRoads[zi + 1] - STREET_WIDTH * 0.5;
        const bw = bx2 - bx1;
        const bd = bz2 - bz1;
        const bcx = (bx1 + bx2) * 0.5;
        const bcz = (bz1 + bz2) * 0.5;

        if (isInClearedCity2Section(bcx, bcz) || isInCustomDistrict(bcx, bcz)) {
          continue;
        }

        const isGarageOrPS =
          GARAGE_LOCATIONS.some((g) => Math.hypot(bcx - g.x, bcz - g.z) < 28) ||
          Math.hypot(bcx - PLAYSTATION_BOUNDS.centerX, bcz - PLAYSTATION_BOUNDS.centerZ) < 28;
        const isSkyscraperPlaza = isLondonSkyscraperBlock(bcx, bcz);

        // Rounded-corner extruded sidewalk block (radius 7.5m — no harsh sharp corners!)
        const cornerR = 7.5;
        const curbGeo = buildRoundedBlockGeometry(bw, bd, cornerR, 0.36);
        const curb = new THREE.Mesh(
          curbGeo,
          isGarageOrPS ? cobbleMat : isSkyscraperPlaza ? concreteMat : blockCurbMat,
        );
        curb.position.set(bcx, 0.0, bcz);
        curb.receiveShadow = true;
        root.add(curb);
        disposables.push(curbGeo);

        // Rounded inner lawn or plaza
        if (isSkyscraperPlaza) {
          const innerW = bw - SIDEWALK_WIDTH * 1.4;
          const innerD = bd - SIDEWALK_WIDTH * 1.4;
          const plazaGeo = buildRoundedInnerPlaneGeometry(innerW, innerD, 5.2);
          const plaza = new THREE.Mesh(plazaGeo, sidewalkMat);
          plaza.position.set(bcx, 0.37, bcz);
          plaza.receiveShadow = true;
          root.add(plaza);
          disposables.push(plazaGeo);
        } else if (!isGarageOrPS) {
          const innerW = bw - SIDEWALK_WIDTH * 2;
          const innerD = bd - SIDEWALK_WIDTH * 2;
          if (innerW > 4 && innerD > 4) {
            const lawnGeo = buildRoundedInnerPlaneGeometry(innerW, innerD, 4.5);
            const lawn = new THREE.Mesh(lawnGeo, blockLawnMat);
            lawn.position.set(bcx, 0.375, bcz);
            lawn.receiveShadow = true;
            root.add(lawn);
            disposables.push(lawnGeo);
          }
        }

        // Red-painted rounded corner curbs & bright yellow ADA tactile pads (IMG_6043!)
        const corners: Array<{ cx: number; cz: number; rot: number; padOx: number; padOz: number }> = [
          { cx: bx1 + cornerR, cz: bz1 + cornerR, rot: Math.PI, padOx: -4.2, padOz: -4.2 },
          { cx: bx2 - cornerR, cz: bz1 + cornerR, rot: Math.PI / 2, padOx: 4.2, padOz: -4.2 },
          { cx: bx2 - cornerR, cz: bz2 - cornerR, rot: 0, padOx: 4.2, padOz: 4.2 },
          { cx: bx1 + cornerR, cz: bz2 - cornerR, rot: -Math.PI / 2, padOx: -4.2, padOz: 4.2 },
        ];
        corners.forEach((c) => {
          _dummy.position.set(c.cx, 0.378, c.cz);
          _dummy.rotation.set(0, c.rot, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          redCornerMatrices.push(_dummy.matrix.clone());

          _dummy.position.set(c.cx + c.padOx, 0.382, c.cz + c.padOz);
          _dummy.rotation.set(0, c.rot + Math.PI / 4, 0);
          _dummy.updateMatrix();
          tactileMatrices.push(_dummy.matrix.clone());
        });
      }
    }

    // E-W & N-S Street Segments (skip segments passing strictly inside custom GLB districts)
    const isCity2 = xRoads === CITY2_X_ROADS;
    const ewSegLen = Math.abs(xRoads[1] - xRoads[0]) + STREET_WIDTH;
    const ewSegGeo = new THREE.PlaneGeometry(ewSegLen, STREET_WIDTH);
    ewSegGeo.rotateX(-Math.PI / 2);
    const ewUv = ewSegGeo.attributes.uv;
    for (let i = 0; i < ewUv.count; i++) {
      ewUv.setX(i, ewUv.getX(i) * (ewSegLen / spanX));
    }
    disposables.push(ewSegGeo);

    for (const rz of zRoads) {
      if (rz === 0) continue;
      for (let xi = 0; xi < xRoads.length - 1; xi++) {
        const mx = (xRoads[xi] + xRoads[xi + 1]) * 0.5;
        if (isCity2 && rz > 16 && mx > 568) continue;
        if (isInClearedCity2Section(mx, rz, -4)) continue;
        if (isInCustomDistrict(mx, rz, -12)) continue;
        const road = new THREE.Mesh(ewSegGeo, streetMatEW);
        road.position.set(mx, 0.14, rz);
        road.receiveShadow = true;
        root.add(road);
      }
    }

    const nsSegLen = Math.abs(zRoads[1] - zRoads[0]) + STREET_WIDTH;
    const nsSegGeo = new THREE.PlaneGeometry(STREET_WIDTH, nsSegLen);
    nsSegGeo.rotateX(-Math.PI / 2);
    const uv = nsSegGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getY(i) * (nsSegLen / spanZ), uv.getX(i));
    }
    disposables.push(nsSegGeo);

    for (const rx of xRoads) {
      if (rx === 0) continue;
      for (let zi = 0; zi < zRoads.length - 1; zi++) {
        const mz = (zRoads[zi] + zRoads[zi + 1]) * 0.5;
        if (isCity2 && rx > 548 && mz > 0) continue;
        if (isInClearedCity2Section(rx, mz, -4)) continue;
        if (isInCustomDistrict(rx, mz, -12)) continue;
        const road = new THREE.Mesh(nsSegGeo, streetMatNS);
        road.position.set(rx, 0.16, mz);
        road.receiveShadow = true;
        root.add(road);
      }
    }

    // Intersection patches & zebra crosswalks
    const interGeo = new THREE.PlaneGeometry(STREET_WIDTH + 4, STREET_WIDTH + 4);
    interGeo.rotateX(-Math.PI / 2);
    const cwGeo = new THREE.PlaneGeometry(STREET_WIDTH - 1.5, 3.4);
    cwGeo.rotateX(-Math.PI / 2);
    disposables.push(interGeo, cwGeo);

    for (const rx of xRoads) {
      for (const rz of zRoads) {
        if (isInClearedCity2Section(rx, rz)) continue;
        if (isInCustomDistrict(rx, rz, -12)) continue;
        const isHwZ = rz === 0;
        const isHwX = rx === 0;
        const patchW = isHwX ? HIGHWAY_WIDTH : STREET_WIDTH + 4;
        const patchD = isHwZ ? HIGHWAY_WIDTH : STREET_WIDTH + 4;
        const patch = new THREE.Mesh(interGeo, interPatchMat);
        patch.scale.set(patchW / (STREET_WIDTH + 4), 1, patchD / (STREET_WIDTH + 4));
        patch.position.set(rx, isHwZ || isHwX ? 0.255 : 0.175, rz);
        patch.receiveShadow = true;
        root.add(patch);

        if (!isHwZ && !isHwX) {
          const offset = STREET_WIDTH * 0.5 + 3.2;
          const cwN = new THREE.Mesh(cwGeo, crosswalkMat);
          cwN.position.set(rx, 0.19, rz - offset);
          const cwS = new THREE.Mesh(cwGeo, crosswalkMat);
          cwS.position.set(rx, 0.19, rz + offset);
          const cwE = new THREE.Mesh(cwGeo, crosswalkMat);
          cwE.rotation.y = Math.PI / 2;
          cwE.position.set(rx + offset, 0.19, rz);
          const cwW = new THREE.Mesh(cwGeo, crosswalkMat);
          cwW.rotation.y = Math.PI / 2;
          cwW.position.set(rx - offset, 0.19, rz);
          root.add(cwN, cwS, cwE, cwW);
        }
      }
    }
  };

  buildCityGrid(CITY1_X_ROADS, CITY1_Z_ROADS);
  buildCityGrid(CITY2_X_ROADS, CITY2_Z_ROADS);
  buildCityGrid(CITY3_X_ROADS, CITY3_Z_ROADS);
  buildCityGrid(STATE4_X_ROADS, STATE4_Z_ROADS);

  if (redCornerMatrices.length > 0) {
    const redInst = new THREE.InstancedMesh(cornerRedRingGeo, redCurbMat, redCornerMatrices.length);
    redCornerMatrices.forEach((m, i) => redInst.setMatrixAt(i, m));
    redInst.instanceMatrix.needsUpdate = true;
    redInst.computeBoundingSphere();
    root.add(redInst);
    disposables.push(redInst);
  }
  if (tactileMatrices.length > 0) {
    const tacInst = new THREE.InstancedMesh(tactilePadGeo, tactilePadMat, tactileMatrices.length);
    tactileMatrices.forEach((m, i) => tacInst.setMatrixAt(i, m));
    tacInst.instanceMatrix.needsUpdate = true;
    tacInst.computeBoundingSphere();
    root.add(tacInst);
    disposables.push(tacInst);
  }

  // ============================================================================
  // 6. EMPTY CAR SPAWN SHOWCASE PAD (Ready when user requests a car later)
  // ============================================================================
  const padGeo = new THREE.CircleGeometry(8.5, 40);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshStandardMaterial({
    map: textures.carPadMap,
    roughness: 0.72,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const padMesh = new THREE.Mesh(padGeo, padMat);
  padMesh.position.set(-700, 0.27, 0);
  padMesh.receiveShadow = true;
  root.add(padMesh);
  disposables.push(padGeo, padMat);

  // ============================================================================
  // 7. TWO 24/7 FILLING STATION FORECOURT APRONS & TARRED DRIVEWAYS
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
  // 8. RACE & DRIFT ARENA ("RAID CIRCUIT")
  // ============================================================================
  const raW = RACE_ARENA_BOUNDS.maxX - RACE_ARENA_BOUNDS.minX;
  const raD = RACE_ARENA_BOUNDS.maxZ - RACE_ARENA_BOUNDS.minZ;
  const raX = RACE_ARENA_BOUNDS.centerX;
  const raZ = RACE_ARENA_BOUNDS.centerZ;

  const infieldGeo = new THREE.PlaneGeometry(raW, raD);
  infieldGeo.rotateX(-Math.PI / 2);
  const infieldMat = new THREE.MeshStandardMaterial({
    map: textures.grassTerrain,
    color: 0x9aa668,
    roughness: 0.92,
    metalness: 0.02,
  });
  const infield = new THREE.Mesh(infieldGeo, infieldMat);
  infield.position.set(raX, 0.08, raZ);
  infield.receiveShadow = true;
  root.add(infield);
  disposables.push(infieldGeo, infieldMat);

  const raLinkGeo = new THREE.PlaneGeometry(46, 18);
  raLinkGeo.rotateX(-Math.PI / 2);
  const raLink = new THREE.Mesh(raLinkGeo, streetMatEW);
  raLink.position.set(245, 0.15, 540);
  raLink.receiveShadow = true;
  root.add(raLink);
  disposables.push(raLinkGeo);

  const trackShape = new THREE.Shape();
  trackShape.absellipse(0, 0, 108, 120, 0, Math.PI * 2, false, 0);
  const trackHole = new THREE.Path();
  trackHole.absellipse(0, 0, 82, 94, 0, Math.PI * 2, true, 0);
  trackShape.holes.push(trackHole);
  const trackGeo = new THREE.ShapeGeometry(trackShape, 64);
  trackGeo.rotateX(-Math.PI / 2);
  const trackMesh = new THREE.Mesh(trackGeo, highwayMatEW);
  trackMesh.position.set(raX, 0.18, raZ);
  trackMesh.receiveShadow = true;
  root.add(trackMesh);

  const kerbShape = new THREE.Shape();
  kerbShape.absellipse(0, 0, 82.6, 94.6, 0, Math.PI * 2, false, 0);
  const kerbHole = new THREE.Path();
  kerbHole.absellipse(0, 0, 79.4, 91.4, 0, Math.PI * 2, true, 0);
  kerbShape.holes.push(kerbHole);
  const kerbGeo = new THREE.ShapeGeometry(kerbShape, 64);
  kerbGeo.rotateX(-Math.PI / 2);
  const kerbMat = new THREE.MeshStandardMaterial({
    map: textures.raceKerbMap,
    roughness: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const kerbMesh = new THREE.Mesh(kerbGeo, kerbMat);
  kerbMesh.position.set(raX, 0.24, raZ);
  root.add(kerbMesh);

  const dragGeo = new THREE.PlaneGeometry(132, 18);
  dragGeo.rotateX(-Math.PI / 2);
  const dragMesh = new THREE.Mesh(dragGeo, highwayMatEW);
  dragMesh.position.set(raX, 0.16, raZ - 42);
  dragMesh.receiveShadow = true;
  root.add(dragMesh);

  const driftGeo = new THREE.CircleGeometry(30, 40);
  driftGeo.rotateX(-Math.PI / 2);
  const driftMesh = new THREE.Mesh(driftGeo, streetMatEW);
  driftMesh.position.set(raX, 0.21, raZ + 32);
  driftMesh.receiveShadow = true;
  root.add(driftMesh);
  disposables.push(trackGeo, kerbGeo, kerbMat, dragGeo, driftGeo);

  const raPillarGeo = new THREE.BoxGeometry(1.1, 10, 1.1);
  const raBannerGeo = new THREE.BoxGeometry(1.6, 2.6, 28);
  const raBannerMat = new THREE.MeshStandardMaterial({
    map: textures.raceFinishMap,
    roughness: 0.45,
  });
  const raGantry = new THREE.Group();
  raGantry.position.set(raX, 0, raZ - 107);
  const p1 = new THREE.Mesh(raPillarGeo, steelDarkMat);
  p1.position.set(0, 5, -14);
  const p2 = new THREE.Mesh(raPillarGeo, steelDarkMat);
  p2.position.set(0, 5, 14);
  const sp = new THREE.Mesh(raBannerGeo, raBannerMat);
  sp.position.set(0, 9.2, 0);
  raGantry.add(p1, p2, sp);
  root.add(raGantry);

  const standStepMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.72,
    metalness: 0.25,
  });
  const standRoofMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.48,
    metalness: 0.3,
  });
  const raceStand = new THREE.Group();
  raceStand.position.set(raX, 0, raZ - 134);
  for (let row = 0; row < 7; row++) {
    const sGeo = new THREE.BoxGeometry(84, 0.9, 2.0);
    const s = new THREE.Mesh(sGeo, standStepMat);
    s.position.set(0, 0.45 + row * 0.85, -row * 1.8);
    s.castShadow = !isSoftwareGl;
    s.receiveShadow = true;
    raceStand.add(s);
    disposables.push(sGeo);
  }
  const rRoofGeo = new THREE.BoxGeometry(86, 0.45, 14);
  const rRoof = new THREE.Mesh(rRoofGeo, standRoofMat);
  rRoof.position.set(0, 8.8, -5.5);
  rRoof.rotation.x = 0.14;
  raceStand.add(rRoof);
  root.add(raceStand);
  disposables.push(raPillarGeo, raBannerGeo, raBannerMat, standStepMat, standRoofMat, rRoofGeo);

  // ============================================================================
  // 9. FOOTBALL STADIUM & PITCH
  // ============================================================================
  const fbX = FOOTBALL_STADIUM_BOUNDS.centerX;
  const fbZ = FOOTBALL_STADIUM_BOUNDS.centerZ;
  const fbApronGeo = new THREE.BoxGeometry(176, 0.2, 186);
  const fbApron = new THREE.Mesh(fbApronGeo, concreteMat);
  fbApron.position.set(fbX, 0.1, fbZ);
  fbApron.receiveShadow = true;
  root.add(fbApron);

  const pitchGeo = new THREE.PlaneGeometry(118, 76);
  pitchGeo.rotateX(-Math.PI / 2);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: textures.footballTurf,
    roughness: 0.88,
    metalness: 0.02,
  });
  const pitch = new THREE.Mesh(pitchGeo, pitchMat);
  pitch.position.set(fbX, 0.24, fbZ);
  pitch.receiveShadow = true;
  root.add(pitch);

  const fbRoadGeo = new THREE.PlaneGeometry(66, 16);
  fbRoadGeo.rotateX(-Math.PI / 2);
  const fbRoad = new THREE.Mesh(fbRoadGeo, streetMatEW);
  fbRoad.position.set(270, 0.15, fbZ);
  root.add(fbRoad);

  const postMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.3,
    metalness: 0.5,
  });
  const netMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    wireframe: true,
    transparent: true,
    opacity: 0.55,
  });
  const postGeo = new THREE.CylinderGeometry(0.11, 0.11, 2.8, 8);
  const barGeo = new THREE.CylinderGeometry(0.11, 0.11, 8.2, 8);
  barGeo.rotateX(Math.PI / 2);
  const netGeo = new THREE.BoxGeometry(2.2, 2.7, 8.0);
  [-1, 1].forEach((side) => {
    const gx = fbX + side * 54.5;
    const goal = new THREE.Group();
    goal.position.set(gx, 0.24, fbZ);
    const lPost = new THREE.Mesh(postGeo, postMat);
    lPost.position.set(0, 1.4, -4.1);
    const rPost = new THREE.Mesh(postGeo, postMat);
    rPost.position.set(0, 1.4, 4.1);
    const xBar = new THREE.Mesh(barGeo, postMat);
    xBar.position.set(0, 2.8, 0);
    const net = new THREE.Mesh(netGeo, netMat);
    net.position.set(side * 1.1, 1.35, 0);
    goal.add(lPost, rPost, xBar, net);
    root.add(goal);
  });

  const fbStandSides = [
    { x: 0, z: -56, w: 120, ry: 0 },
    { x: 0, z: 56, w: 120, ry: Math.PI },
    { x: -72, z: 0, w: 78, ry: Math.PI / 2 },
    { x: 72, z: 0, w: 78, ry: -Math.PI / 2 },
  ];
  fbStandSides.forEach((st) => {
    const grp = new THREE.Group();
    grp.position.set(fbX + st.x, 0.2, fbZ + st.z);
    grp.rotation.y = st.ry;
    for (let r = 0; r < 6; r++) {
      const tierGeo = new THREE.BoxGeometry(st.w, 0.85, 2.0);
      const tier = new THREE.Mesh(tierGeo, standStepMat);
      tier.position.set(0, 0.42 + r * 0.8, -r * 1.8);
      tier.castShadow = !isSoftwareGl;
      tier.receiveShadow = true;
      grp.add(tier);
      disposables.push(tierGeo);
    }
    const roofG = new THREE.BoxGeometry(st.w + 4, 0.4, 13);
    const rf = new THREE.Mesh(roofG, standRoofMat);
    rf.position.set(0, 8.2, -5);
    rf.rotation.x = 0.12;
    grp.add(rf);
    root.add(grp);
    disposables.push(roofG);
  });
  disposables.push(
    fbApronGeo,
    pitchGeo,
    pitchMat,
    fbRoadGeo,
    postMat,
    netMat,
    postGeo,
    barGeo,
    netGeo,
  );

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
    [raX - 110, raZ - 115, raX, raZ],
    [raX + 110, raZ - 115, raX, raZ],
    [raX - 110, raZ + 115, raX, raZ],
    [raX + 110, raZ + 115, raX, raZ],
    [fbX - 78, fbZ - 58, fbX, fbZ],
    [fbX + 78, fbZ - 58, fbX, fbZ],
    [fbX - 78, fbZ + 58, fbX, fbZ],
    [fbX + 78, fbZ + 58, fbX, fbZ],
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

  // ============================================================================
  // 10. FULL PACIFIC OCEAN SURROUNDING THE SAN ANDREAS ISLAND + BLUE ISLAND BAY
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
        return 1840.0 + sin(ang * 3.0 + 0.5) * 140.0 + cos(ang * 5.0 - 1.1) * 85.0 + sin(ang * 2.0 + 2.2) * 110.0;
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
  const approachGeo = new THREE.PlaneGeometry(590, 18);
  approachGeo.rotateX(-Math.PI / 2);
  const approachMesh = new THREE.Mesh(approachGeo, highwayMatEW);
  approachMesh.position.set(535, 0.16, BLUE_ISLAND.bridgeZ);
  approachMesh.receiveShadow = true;
  root.add(approachMesh);

  const bridgeLen = 235;
  const bridgeDeckGeo = new THREE.BoxGeometry(bridgeLen, 1.2, 18);
  const bridgeDeck = new THREE.Mesh(bridgeDeckGeo, highwayMatEW);
  bridgeDeck.position.set(930, 3.1, BLUE_ISLAND.bridgeZ);
  bridgeDeck.castShadow = !isSoftwareGl;
  bridgeDeck.receiveShadow = true;
  root.add(bridgeDeck);

  const bPierGeo = new THREE.CylinderGeometry(1.1, 1.3, 11, 10);
  const archGeo = new THREE.TorusGeometry(32, 0.7, 8, 28, Math.PI);
  for (let bx = 835; bx <= 1025; bx += 46) {
    [-7.5, 7.5].forEach((bz) => {
      const p = new THREE.Mesh(bPierGeo, concreteMat);
      p.position.set(bx, -2.5, BLUE_ISLAND.bridgeZ + bz);
      root.add(p);
    });
  }
  [-8.6, 8.6].forEach((az) => {
    const arch = new THREE.Mesh(archGeo, steelDarkMat);
    arch.position.set(930, 3.5, BLUE_ISLAND.bridgeZ + az);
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
  // 11. RAINY SEASON VILLAGE GROUND & WET MUDDY ROADS
  // ============================================================================
  const vilPadGeo = new THREE.CircleGeometry(RAINY_VILLAGE.radius, 48);
  vilPadGeo.rotateX(-Math.PI / 2);
  const vilPadMat = new THREE.MeshStandardMaterial({
    map: textures.wetVillageGround,
    roughness: 0.24,
    metalness: 0.14,
    envMapIntensity: 0.42,
  });
  const vilPad = new THREE.Mesh(vilPadGeo, vilPadMat);
  vilPad.position.set(RAINY_VILLAGE.centerX, 0.09, RAINY_VILLAGE.centerZ);
  vilPad.receiveShadow = true;
  root.add(vilPad);

  const vilRoadNSGeo = new THREE.PlaneGeometry(14, 680);
  vilRoadNSGeo.rotateX(-Math.PI / 2);
  const vilRoadNS = new THREE.Mesh(vilRoadNSGeo, streetMatNS);
  vilRoadNS.position.set(-940, 0.15, 580);
  const vilRoadEWGeo = new THREE.PlaneGeometry(460, 14);
  vilRoadEWGeo.rotateX(-Math.PI / 2);
  const vilRoadEW = new THREE.Mesh(vilRoadEWGeo, streetMatEW);
  vilRoadEW.position.set(-940, 0.16, 740);
  root.add(vilRoadNS, vilRoadEW);
  disposables.push(vilPadGeo, vilPadMat, vilRoadNSGeo, vilRoadEWGeo);

  // ============================================================================
  // 12. PAINTED RED/WHITE GARAGE BAY STRIPES
  // ============================================================================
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
    const gGroup = new THREE.Group();
    gGroup.position.set(g.x, 0.375, g.z);
    gGroup.rotation.y = g.rotY;
    const s1 = new THREE.Mesh(stripeGeo, stripeMat);
    s1.position.set(0, 0, 11);
    const s2 = new THREE.Mesh(stripeGeo, stripeMat);
    s2.position.set(0, 0, -11);
    gGroup.add(s1, s2);
    root.add(gGroup);
  });
  disposables.push(stripeGeo, stripeMat);

  // ============================================================================
  // 13. SEATTLE CIRCUIT GROUND PAD & PAVED CONNECTORS
  // ============================================================================
  const scW = SEATTLE_CIRCUIT_BOUNDS.maxX - SEATTLE_CIRCUIT_BOUNDS.minX + 28;
  const scD = SEATTLE_CIRCUIT_BOUNDS.maxZ - SEATTLE_CIRCUIT_BOUNDS.minZ + 28;
  const scPadGeo = new THREE.PlaneGeometry(scW, scD);
  scPadGeo.rotateX(-Math.PI / 2);
  const scPadMat = new THREE.MeshStandardMaterial({
    color: 0x2c3138,
    roughness: 0.88,
    metalness: 0.04,
  });
  const scPad = new THREE.Mesh(scPadGeo, scPadMat);
  scPad.position.set(SEATTLE_CIRCUIT_BOUNDS.centerX, 0.08, SEATTLE_CIRCUIT_BOUNDS.centerZ);
  scPad.receiveShadow = true;
  root.add(scPad);

  const scNorthLinkGeo = new THREE.PlaneGeometry(24, 52);
  scNorthLinkGeo.rotateX(-Math.PI / 2);
  [740, 1140].forEach((lx) => {
    const link = new THREE.Mesh(scNorthLinkGeo, streetMatNS);
    link.position.set(lx, 0.16, 28);
    link.receiveShadow = true;
    root.add(link);
  });

  const scWestLinkGeo = new THREE.PlaneGeometry(42, STREET_WIDTH);
  scWestLinkGeo.rotateX(-Math.PI / 2);
  [80, 160, 240, 480].forEach((lz) => {
    const link = new THREE.Mesh(scWestLinkGeo, streetMatEW);
    link.position.set(548, 0.16, lz);
    link.receiveShadow = true;
    root.add(link);
  });
  disposables.push(scPadGeo, scPadMat, scNorthLinkGeo, scWestLinkGeo);

  // ============================================================================
  // 14. MATURE TAR ROAD CONNECTORS & WIDENED BOULEVARDS FOR CUSTOM DISTRICTS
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

  // Burger & Pizza Plaza (-560, -620): south avenue to City 1 + east avenue to City 3
  addTarConnector(-540, -430, 380, STREET_WIDTH, 'ns', 0.18, true);
  addTarConnector(-400, -600, 320, STREET_WIDTH, 'ew', 0.17, true);

  // Route 66 Diner (-860, -160): widen narrow 5.2m front road to full 16m boulevard + south link
  addTarConnector(-860, -134, 160, STREET_WIDTH, 'ew', 0.24, true);
  addTarConnector(-860, -107, 56, STREET_WIDTH, 'ns', 0.22, false);

  // Trailer Park (-500, 560): full 16m entrance tar road north to City 1 + east to State 4
  addTarConnector(-540, 400, 320, STREET_WIDTH, 'ns', 0.18, true);
  addTarConnector(-370, 540, 260, STREET_WIDTH, 'ew', 0.19, true);

  // State 4 Laundromat (-215, 675): bridge road gap east into X=0 Grand Expressway
  addTarConnector(-48, 679, 112, STREET_WIDTH, 'ew', 0.24, true);

  // City 2 Laundromat (850, -135): connect west driveway cleanly into X=700 City 2 avenue
  addTarConnector(732, -130, 72, STREET_WIDTH, 'ew', 0.24, false);

  // Taco Crossroads (128, 912): connect internal 2x2 crossroads into X=0 and Z=780
  addTarConnector(18, 895, 46, STREET_WIDTH, 'ew', 0.24, false);
  addTarConnector(148, 795, 40, STREET_WIDTH, 'ns', 0.24, false);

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
