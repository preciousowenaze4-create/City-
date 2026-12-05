import * as THREE from 'three';
import type { WorldTextureSet } from './proceduralTextures';
import {
  BLUE_ISLAND,
  CITY1_X_ROADS,
  CITY1_Z_ROADS,
  CITY2_X_ROADS,
  CITY2_Z_ROADS,
  CITY3_X_ROADS,
  CITY3_Z_ROADS,
  FOOTBALL_STADIUM_BOUNDS,
  GARAGE_LOCATIONS,
  HIGHWAY_WIDTH,
  isInClearedCity2Section,
  isLondonSkyscraperBlock,
  PLAYSTATION_BOUNDS,
  RACE_ARENA_BOUNDS,
  RAINY_VILLAGE,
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

export function buildRoadAndTerrain(
  textures: WorldTextureSet,
  isSoftwareGl: boolean,
): RoadAndTerrainHandle {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const raceFloodMaterials: THREE.MeshStandardMaterial[] = [];

  // ============================================================================
  // 1. CONTINUOUS 3.6km x 3.6km TERRAIN (Earthy Grass + Blue Island Sandy Shore)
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
  const cWetVillage = new THREE.Color(0x7c715c);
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
      (distIsland > BLUE_ISLAND.islandRadius - 36 && distIsland < BLUE_ISLAND.islandRadius + 15) ||
      (distOcean > BLUE_ISLAND.oceanRadius - 42 && distOcean < BLUE_ISLAND.oceanRadius + 12)
    ) {
      tmpCol.lerp(cSand, 0.85);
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
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.14,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  root.add(terrain);
  disposables.push(terrainGeo, terrainMat);

  // ============================================================================
  // 2. SHARED CRISP MATERIALS (Strict vertical gap + polygonOffset -> ZERO BLINKING)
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
  sidewalkTex.repeat.set(45, 1);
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
    crosswalkMat,
    cobbleMat,
  );

  // ============================================================================
  // 3. GRAND CROSS-MAP EXPRESSWAYS (3.3km E-W + 3.1km N-S + ELEVATED OVERPASS!)
  // ============================================================================
  const ewHwLength = 3300;
  const ewHwGeo = new THREE.PlaneGeometry(ewHwLength, HIGHWAY_WIDTH);
  ewHwGeo.rotateX(-Math.PI / 2);
  const ewHw = new THREE.Mesh(ewHwGeo, highwayMatEW);
  ewHw.position.set(0, 0.22, 0);
  ewHw.receiveShadow = true;
  root.add(ewHw);

  const nsHwLength = 3100;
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

  // Raised concrete sidewalks & jersey barriers along Expressways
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

  // Massive Elevated Concrete Highway Overpass & Steel Truss Bridge (Over X=0, Z=0 like IMG_5980!)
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

  // Guardrails on bridge deck
  [-10.6, 10.6].forEach((rz) => {
    const r = new THREE.Mesh(railGeo, concreteMat);
    r.position.set(0, 11.9, rz);
    overpassGroup.add(r);
  });

  // East & West Sloped Approach Ramps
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

  // Heavy Concrete Support Piers flanking the North-South Avenue below
  [-46, -24, 24, 46].forEach((px) => {
    [-7.5, 7.5].forEach((pz) => {
      const pier = new THREE.Mesh(pierGeo, concreteMat);
      pier.position.set(px, 5.2, pz);
      pier.castShadow = !isSoftwareGl;
      pier.receiveShadow = true;
      overpassGroup.add(pier);
    });
  });

  // Steel Overhead Truss Frame on the Overpass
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
  // 4. BUILD ALL 4 CITY ROAD GRIDS (Zero Z-Fighting Raised Block Curbs)
  // ============================================================================
  const blockCurbMat = new THREE.MeshStandardMaterial({
    color: 0x7c838d,
    roughness: 0.88,
    metalness: 0.03,
    envMapIntensity: 0.14,
  });
  const blockLawnMat = new THREE.MeshStandardMaterial({
    map: textures.grassTerrain,
    color: 0xaab598,
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.12,
  });
  disposables.push(blockCurbMat, blockLawnMat);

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
    const midX = (minX + maxX) * 0.5;
    const midZ = (minZ + maxZ) * 0.5;

    // Raised block sidewalks & inner lawns (top at y = 0.36, well above street y = 0.14..0.18)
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

        if (isInClearedCity2Section(bcx, bcz)) {
          continue;
        }

        // Skip block lawns where garages, PlayStation Hub, or London Skyscrapers sit
        const isGarageOrPS =
          GARAGE_LOCATIONS.some((g) => Math.hypot(bcx - g.x, bcz - g.z) < 28) ||
          Math.hypot(bcx - PLAYSTATION_BOUNDS.centerX, bcz - PLAYSTATION_BOUNDS.centerZ) < 28;
        const isSkyscraperPlaza = isLondonSkyscraperBlock(bcx, bcz);

        const curbGeo = new THREE.BoxGeometry(bw, 0.34, bd);
        const curb = new THREE.Mesh(
          curbGeo,
          isGarageOrPS ? cobbleMat : isSkyscraperPlaza ? concreteMat : blockCurbMat,
        );
        curb.position.set(bcx, 0.17, bcz);
        curb.receiveShadow = true;
        root.add(curb);
        disposables.push(curbGeo);

        if (isSkyscraperPlaza) {
          const innerW = bw - SIDEWALK_WIDTH * 1.4;
          const innerD = bd - SIDEWALK_WIDTH * 1.4;
          const plazaGeo = new THREE.PlaneGeometry(innerW, innerD);
          plazaGeo.rotateX(-Math.PI / 2);
          const plaza = new THREE.Mesh(plazaGeo, sidewalkMat);
          plaza.position.set(bcx, 0.352, bcz);
          plaza.receiveShadow = true;
          root.add(plaza);
          disposables.push(plazaGeo);
        } else if (!isGarageOrPS) {
          const innerW = bw - SIDEWALK_WIDTH * 2;
          const innerD = bd - SIDEWALK_WIDTH * 2;
          if (innerW > 4 && innerD > 4) {
            const lawnGeo = new THREE.PlaneGeometry(innerW, innerD);
            lawnGeo.rotateX(-Math.PI / 2);
            const lawn = new THREE.Mesh(lawnGeo, blockLawnMat);
            lawn.position.set(bcx, 0.365, bcz);
            lawn.receiveShadow = true;
            root.add(lawn);
            disposables.push(lawnGeo);
          }
        }
      }
    }

    // E-W & N-S Streets (trim segments inside cleared Seattle Circuit zone cleanly)
    const isCity2 = xRoads === CITY2_X_ROADS;
    const ewGeo = new THREE.PlaneGeometry(spanX, STREET_WIDTH);
    ewGeo.rotateX(-Math.PI / 2);
    disposables.push(ewGeo);
    for (const rz of zRoads) {
      if (rz === 0) continue;
      if (isCity2 && rz > 16) {
        // Connect only remaining West City 2 blocks (x=460..540) up to Seattle Circuit border (x=568)
        const trimSpan = 568 - minX;
        const trimGeo = new THREE.PlaneGeometry(trimSpan, STREET_WIDTH);
        trimGeo.rotateX(-Math.PI / 2);
        disposables.push(trimGeo);
        const road = new THREE.Mesh(trimGeo, streetMatEW);
        road.position.set(minX + trimSpan * 0.5, 0.12, rz);
        road.receiveShadow = true;
        root.add(road);
        continue;
      }
      const road = new THREE.Mesh(ewGeo, streetMatEW);
      road.position.set(midX, 0.12, rz);
      road.receiveShadow = true;
      root.add(road);
    }

    const nsGeo = new THREE.PlaneGeometry(STREET_WIDTH, spanZ);
    nsGeo.rotateX(-Math.PI / 2);
    const uv = nsGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
    disposables.push(nsGeo);
    for (const rx of xRoads) {
      if (rx === 0) continue;
      if (isCity2 && rx > 548) {
        // Keep only the North City 2 section (z = -240..0) intact north of Seattle Circuit
        const trimSpan = 0 - minZ;
        const trimGeo = new THREE.PlaneGeometry(STREET_WIDTH, trimSpan);
        trimGeo.rotateX(-Math.PI / 2);
        const tUv = trimGeo.attributes.uv;
        for (let i = 0; i < tUv.count; i++) tUv.setXY(i, tUv.getY(i), tUv.getX(i));
        disposables.push(trimGeo);
        const road = new THREE.Mesh(trimGeo, streetMatNS);
        road.position.set(rx, 0.14, minZ + trimSpan * 0.5);
        road.receiveShadow = true;
        root.add(road);
        continue;
      }
      const road = new THREE.Mesh(nsGeo, streetMatNS);
      road.position.set(rx, 0.14, midZ);
      road.receiveShadow = true;
      root.add(road);
    }

    // Clean intersection patches & zebra crosswalks
    const interGeo = new THREE.PlaneGeometry(STREET_WIDTH, STREET_WIDTH);
    interGeo.rotateX(-Math.PI / 2);
    const cwGeo = new THREE.PlaneGeometry(STREET_WIDTH - 1.5, 3.4);
    cwGeo.rotateX(-Math.PI / 2);
    disposables.push(interGeo, cwGeo);

    for (const rx of xRoads) {
      for (const rz of zRoads) {
        if (isInClearedCity2Section(rx, rz)) continue;
        const isHwZ = rz === 0;
        const isHwX = rx === 0;
        const patchW = isHwX ? HIGHWAY_WIDTH : STREET_WIDTH;
        const patchD = isHwZ ? HIGHWAY_WIDTH : STREET_WIDTH;
        const patch = new THREE.Mesh(interGeo, interPatchMat);
        patch.scale.set(patchW / STREET_WIDTH, 1, patchD / STREET_WIDTH);
        patch.position.set(rx, isHwZ || isHwX ? 0.255 : 0.16, rz);
        patch.receiveShadow = true;
        root.add(patch);

        if (!isHwZ && !isHwX) {
          const offset = STREET_WIDTH * 0.5 + 1.8;
          const cwN = new THREE.Mesh(cwGeo, crosswalkMat);
          cwN.position.set(rx, 0.18, rz - offset);
          const cwS = new THREE.Mesh(cwGeo, crosswalkMat);
          cwS.position.set(rx, 0.18, rz + offset);
          const cwE = new THREE.Mesh(cwGeo, crosswalkMat);
          cwE.rotation.y = Math.PI / 2;
          cwE.position.set(rx + offset, 0.18, rz);
          const cwW = new THREE.Mesh(cwGeo, crosswalkMat);
          cwW.rotation.y = Math.PI / 2;
          cwW.position.set(rx - offset, 0.18, rz);
          root.add(cwN, cwS, cwE, cwW);
        }
      }
    }
  };

  buildCityGrid(CITY1_X_ROADS, CITY1_Z_ROADS);
  buildCityGrid(CITY2_X_ROADS, CITY2_Z_ROADS);
  buildCityGrid(CITY3_X_ROADS, CITY3_Z_ROADS);
  buildCityGrid(STATE4_X_ROADS, STATE4_Z_ROADS);

  // ============================================================================
  // 5. EMPTY CAR SPAWN SHOWCASE PAD (City 1 Center Plaza, Ready for Future Car GLB)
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
  // 6. TWO 24/7 FILLING STATION FORECOURT APRONS & TARRED DRIVEWAYS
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
  // 7. AGGRESSIVE RACE & DRIFT ARENA ("RAID CIRCUIT") — ZERO Z-FIGHTING!
  // ============================================================================
  const raW = RACE_ARENA_BOUNDS.maxX - RACE_ARENA_BOUNDS.minX;
  const raD = RACE_ARENA_BOUNDS.maxZ - RACE_ARENA_BOUNDS.minZ;
  const raX = RACE_ARENA_BOUNDS.centerX;
  const raZ = RACE_ARENA_BOUNDS.centerZ;

  const infieldGeo = new THREE.PlaneGeometry(raW, raD);
  infieldGeo.rotateX(-Math.PI / 2);
  const infieldMat = new THREE.MeshStandardMaterial({
    map: textures.grassTerrain,
    color: 0x9aa688,
    roughness: 0.92,
    metalness: 0.02,
  });
  const infield = new THREE.Mesh(infieldGeo, infieldMat);
  infield.position.set(raX, 0.08, raZ);
  infield.receiveShadow = true;
  root.add(infield);
  disposables.push(infieldGeo, infieldMat);

  // Connecting road from State 4 avenue into Race Arena
  const raLinkGeo = new THREE.PlaneGeometry(46, 18);
  raLinkGeo.rotateX(-Math.PI / 2);
  const raLink = new THREE.Mesh(raLinkGeo, streetMatEW);
  raLink.position.set(245, 0.15, 540);
  raLink.receiveShadow = true;
  root.add(raLink);
  disposables.push(raLinkGeo);

  // Sweeping Wide Oval Asphalt Circuit (Outer 106x118, Inner 80x92 -> 26m wide track!)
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

  // Red & white FIA rumble kerbs (cleanly offset at y = 0.24 + polygonOffset)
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

  // Inner Drag Strip & Drift Skidpad (spaced apart inside infield -> zero overlap!)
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

  // Start/Finish Gantry + Spectator Grandstand + 4 Floodlight Towers at Race Arena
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

  // Race Bleachers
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
  // 8. FULL 3D FOOTBALL STADIUM & PITCH (City 3 East)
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

  // Connecting road from City 3 (x=240, z=-760) to Football Stadium
  const fbRoadGeo = new THREE.PlaneGeometry(66, 16);
  fbRoadGeo.rotateX(-Math.PI / 2);
  const fbRoad = new THREE.Mesh(fbRoadGeo, streetMatEW);
  fbRoad.position.set(270, 0.15, fbZ);
  root.add(fbRoad);

  // 3D Football Goalposts & Nets at both ends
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

  // 4-sided Football Stadium Stands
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

  // Floodlight Masts (for both Race Arena & Football Stadium)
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
  // 9. BLUE ISLAND OCEAN WATER SHADER + CAUSEWAY BRIDGE + ISLAND RING ROAD
  // ============================================================================
  const waterGeo = new THREE.CircleGeometry(BLUE_ISLAND.oceanRadius - 8, 64);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uShallow: { value: new THREE.Color(0x06b6d4) },
      uDeep: { value: new THREE.Color(0x0369a1) },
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

      void main() {
        float dist = length(vWorldPos.xz - uIslandPos);
        float shallowMask = 1.0 - smoothstep(uIslandRadius - 20.0, uIslandRadius + 95.0, dist);
        float w1 = sin(vWorldPos.x * 0.14 + uTime * 1.4) * cos(vWorldPos.z * 0.13 - uTime * 1.1);
        float w2 = sin((vWorldPos.x + vWorldPos.z) * 0.28 + uTime * 2.1);
        float wave = (w1 + w2 * 0.5) * 0.5;
        vec3 col = mix(uDeep, uShallow, shallowMask);
        col += vec3(0.14, 0.22, 0.25) * smoothstep(0.42, 0.72, wave);
        // Subtle foam near shore
        float foam = smoothstep(uIslandRadius + 6.0, uIslandRadius - 12.0, dist) *
                     step(0.15, sin(dist * 0.8 - uTime * 2.5));
        col = mix(col, vec3(0.88, 0.97, 1.0), foam * 0.45);
        gl_FragColor = vec4(col, 0.92);
      }
    `,
    transparent: true,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(BLUE_ISLAND.oceanCenterX, -0.35, BLUE_ISLAND.oceanCenterZ);
  root.add(waterMesh);
  disposables.push(waterGeo, waterMat);

  // Connector Highway + Steel Arch Causeway Bridge from City 3 East (240, -760) to Blue Island
  const approachGeo = new THREE.PlaneGeometry(590, 18);
  approachGeo.rotateX(-Math.PI / 2);
  const approachMesh = new THREE.Mesh(approachGeo, highwayMatEW);
  approachMesh.position.set(535, 0.16, BLUE_ISLAND.bridgeZ);
  approachMesh.receiveShadow = true;
  root.add(approachMesh);

  // Causeway Bridge Deck spanning ocean gap (x = 815 .. 1045)
  const bridgeLen = 235;
  const bridgeDeckGeo = new THREE.BoxGeometry(bridgeLen, 1.2, 18);
  const bridgeDeck = new THREE.Mesh(bridgeDeckGeo, highwayMatEW);
  bridgeDeck.position.set(930, 3.1, BLUE_ISLAND.bridgeZ);
  bridgeDeck.castShadow = !isSoftwareGl;
  bridgeDeck.receiveShadow = true;
  root.add(bridgeDeck);

  // Bridge piers & blue steel arches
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

  // Island Ring Road at y = 2.45 (above island core y=2.2)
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
  disposables.push(
    approachGeo,
    bridgeDeckGeo,
    bPierGeo,
    archGeo,
    islandRingGeo,
  );

  // ============================================================================
  // 10. RAINY SEASON VILLAGE GROUND & WET MUDDY ROADS (-940, +740)
  // ============================================================================
  const vilPadGeo = new THREE.CircleGeometry(RAINY_VILLAGE.radius, 48);
  vilPadGeo.rotateX(-Math.PI / 2);
  const vilPadMat = new THREE.MeshStandardMaterial({
    map: textures.wetVillageGround,
    roughness: 0.24, // Wet rain-soaked glistening puddles!
    metalness: 0.14,
    envMapIntensity: 0.42,
  });
  const vilPad = new THREE.Mesh(vilPadGeo, vilPadMat);
  vilPad.position.set(RAINY_VILLAGE.centerX, 0.09, RAINY_VILLAGE.centerZ);
  vilPad.receiveShadow = true;
  root.add(vilPad);

  // Village Road connecting from City 1 south (-700, 240) to Rainy Village (-940, 740)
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
  // 11. PAINTED RED/WHITE GARAGE BAY STRIPES ON EACH OF THE 4 GARAGE YARDS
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
    gGroup.position.set(g.x, 0.355, g.z);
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
  // 12. SEATTLE CIRCUIT GROUND PAD & PAVED CONNECTORS TO CITY 2 & GRAND HIGHWAY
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

  // Paved connector links between Grand Expressway (Z=0) / City 2 West (X=540) and Seattle Circuit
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
