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
  isInClearedCity1Section,
  isInClearedCity2Section,
  RACE_ARENA_BOUNDS,
  RAINY_VILLAGE,
  SIDEWALK_WIDTH,
  STATE4_X_ROADS,
  STATE4_Z_ROADS,
  STATION2_BOUNDS,
  STATION_BOUNDS,
  STREET_WIDTH,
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
  // 1. CONTINUOUS 6.0km x 6.0km TERRAIN (Earthy Grass + Blue Island Sandy Shore)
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
  // 2. SHARED MATERIALS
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
  sidewalkTex.repeat.set(36, 1);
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
  const cobbleMat = new THREE.MeshStandardMaterial({
    map: textures.cobblestoneYard,
    roughness: 0.88,
    metalness: 0.04,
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
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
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
    cobbleMat,
    steelDarkMat,
    interPatchMat,
    crosswalkMat,
  );

  // ============================================================================
  // 3. GRAND CROSS-MAP EXPRESSWAYS + ELEVATED OVERPASS
  // ============================================================================
  const ewHwLength = 3200;
  const ewHwGeo = new THREE.PlaneGeometry(ewHwLength, HIGHWAY_WIDTH);
  ewHwGeo.rotateX(-Math.PI / 2);
  const ewHw = new THREE.Mesh(ewHwGeo, highwayMatEW);
  ewHw.position.set(-320, 0.22, 0);
  ewHw.receiveShadow = true;
  root.add(ewHw);

  const nsHwLength = 4700;
  const nsHwGeo = new THREE.PlaneGeometry(HIGHWAY_WIDTH, nsHwLength);
  nsHwGeo.rotateX(-Math.PI / 2);
  const nsUv = nsHwGeo.attributes.uv;
  for (let i = 0; i < nsUv.count; i++) {
    nsUv.setXY(i, nsUv.getY(i), nsUv.getX(i));
  }
  const nsHw = new THREE.Mesh(nsHwGeo, highwayMatNS);
  nsHw.position.set(0, 0.24, -460);
  nsHw.receiveShadow = true;
  root.add(nsHw);
  disposables.push(ewHwGeo, nsHwGeo);

  const hwSidewalkGeo = new THREE.BoxGeometry(ewHwLength, 0.32, SIDEWALK_WIDTH);
  [-1, 1].forEach((side) => {
    const sw = new THREE.Mesh(hwSidewalkGeo, sidewalkMat);
    sw.position.set(-320, 0.16, side * (HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH * 0.5));
    sw.receiveShadow = true;
    root.add(sw);
  });
  disposables.push(hwSidewalkGeo);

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
  // 4. ALL 4 CITY STREET GRIDS, SIDEWALKS & CROSSWALKS
  // ============================================================================
  const interGeo = new THREE.PlaneGeometry(STREET_WIDTH + 3, STREET_WIDTH + 3);
  interGeo.rotateX(-Math.PI / 2);
  const cwGeo = new THREE.PlaneGeometry(STREET_WIDTH - 1.5, 5.2);
  cwGeo.rotateX(-Math.PI / 2);
  disposables.push(interGeo, cwGeo);

  const buildCityRoadGrid = (
    xRoads: readonly number[],
    zRoads: readonly number[],
    skipMode: 'city1' | 'city2' | 'none' = 'none',
  ) => {
    const minX = xRoads[0] - STREET_WIDTH * 0.5;
    const maxX = xRoads[xRoads.length - 1] + STREET_WIDTH * 0.5;
    const minZ = zRoads[0] - STREET_WIDTH * 0.5;
    const maxZ = zRoads[zRoads.length - 1] + STREET_WIDTH * 0.5;
    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;
    const midX = (minX + maxX) * 0.5;
    const midZ = (minZ + maxZ) * 0.5;

    const swGeoEW = new THREE.BoxGeometry(spanX + SIDEWALK_WIDTH * 2, 0.3, spanZ + SIDEWALK_WIDTH * 2);
    const swBase = new THREE.Mesh(swGeoEW, sidewalkMat);
    swBase.position.set(midX, 0.08, midZ);
    swBase.receiveShadow = true;
    root.add(swBase);
    disposables.push(swGeoEW);

    for (const rz of zRoads) {
      if (rz === 0) continue;
      if (skipMode === 'city2' && rz > 16) {
        // West half of City 2 SE street leading to Seattle Circuit
        const subLen = 540 - minX;
        const g = new THREE.PlaneGeometry(subLen, STREET_WIDTH);
        g.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(g, streetMatEW);
        m.position.set(minX + subLen * 0.5, 0.25, rz);
        m.receiveShadow = true;
        root.add(m);
        disposables.push(g);
        continue;
      }
      if (skipMode === 'city1' && rz < 45) {
        const subLen = maxX - -765;
        const g = new THREE.PlaneGeometry(subLen, STREET_WIDTH);
        g.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(g, streetMatEW);
        m.position.set(-765 + subLen * 0.5, 0.25, rz);
        m.receiveShadow = true;
        root.add(m);
        disposables.push(g);
        continue;
      }
      const g = new THREE.PlaneGeometry(spanX, STREET_WIDTH);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, streetMatEW);
      m.position.set(midX, 0.25, rz);
      m.receiveShadow = true;
      root.add(m);
      disposables.push(g);
    }

    for (const rx of xRoads) {
      if (rx === 0) continue;
      if (skipMode === 'city2' && rx >= 540) {
        const subLen = 20 - minZ;
        const g = new THREE.PlaneGeometry(STREET_WIDTH, subLen);
        g.rotateX(-Math.PI / 2);
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
        const m = new THREE.Mesh(g, streetMatNS);
        m.position.set(rx, 0.27, minZ + subLen * 0.5);
        m.receiveShadow = true;
        root.add(m);
        disposables.push(g);
        continue;
      }
      if (skipMode === 'city1' && rx < -765) {
        const subLen = maxZ - 45;
        const g = new THREE.PlaneGeometry(STREET_WIDTH, subLen);
        g.rotateX(-Math.PI / 2);
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
        const m = new THREE.Mesh(g, streetMatNS);
        m.position.set(rx, 0.27, 45 + subLen * 0.5);
        m.receiveShadow = true;
        root.add(m);
        disposables.push(g);
        continue;
      }
      const g = new THREE.PlaneGeometry(STREET_WIDTH, spanZ);
      g.rotateX(-Math.PI / 2);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
      const m = new THREE.Mesh(g, streetMatNS);
      m.position.set(rx, 0.27, midZ);
      m.receiveShadow = true;
      root.add(m);
      disposables.push(g);
    }

    for (const rx of xRoads) {
      for (const rz of zRoads) {
        if (skipMode === 'city1' && isInClearedCity1Section(rx, rz)) continue;
        if (skipMode === 'city2' && isInClearedCity2Section(rx, rz)) continue;
        const patch = new THREE.Mesh(interGeo, interPatchMat);
        patch.position.set(rx, 0.29, rz);
        root.add(patch);
        const cw = new THREE.Mesh(cwGeo, crosswalkMat);
        cw.position.set(rx, 0.3, rz - STREET_WIDTH * 0.5 - 3.2);
        root.add(cw);
      }
    }
  };

  buildCityRoadGrid(CITY1_X_ROADS, CITY1_Z_ROADS, 'city1');
  buildCityRoadGrid(CITY2_X_ROADS, CITY2_Z_ROADS, 'city2');
  buildCityRoadGrid(CITY3_X_ROADS, CITY3_Z_ROADS, 'none');
  buildCityRoadGrid(STATE4_X_ROADS, STATE4_Z_ROADS, 'none');

  // ============================================================================
  // 5. CIRCUIT TIE-ROAD CORRIDORS & SEAMLESS HIGHWAY JUNCTION PATCHES
  // ============================================================================
  const junctionPatchGeo = new THREE.PlaneGeometry(HIGHWAY_WIDTH + 6, HIGHWAY_WIDTH + 6);
  junctionPatchGeo.rotateX(-Math.PI / 2);
  disposables.push(junctionPatchGeo);

  TIE_ROAD_CORRIDORS.forEach((c) => {
    if (c.w >= 3000 || c.d >= 3000) return;

    const isEW = c.w >= c.d;
    const roadGeo = new THREE.PlaneGeometry(c.w, c.d);
    roadGeo.rotateX(-Math.PI / 2);
    if (!isEW) {
      const uv = roadGeo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
    }
    const road = new THREE.Mesh(roadGeo, isEW ? highwayMatEW : highwayMatNS);
    road.position.set(c.cx, isEW ? 0.23 : 0.25, c.cz);
    road.receiveShadow = true;
    root.add(road);
    disposables.push(roadGeo);

    const shoulderGeo = new THREE.BoxGeometry(c.w + 4, 0.24, c.d + 4);
    const shoulder = new THREE.Mesh(shoulderGeo, concreteMat);
    shoulder.position.set(c.cx, 0.1, c.cz);
    shoulder.receiveShadow = true;
    root.add(shoulder);
    disposables.push(shoulderGeo);

    if (Math.abs(c.cx - c.w * 0.5) < 30 || Math.abs(c.cx + c.w * 0.5) < 30) {
      const patch = new THREE.Mesh(junctionPatchGeo, interPatchMat);
      patch.position.set(0, 0.26, c.cz);
      root.add(patch);
    }
    if (Math.abs(c.cz - c.d * 0.5) < 30 || Math.abs(c.cz + c.d * 0.5) < 30) {
      const patch = new THREE.Mesh(junctionPatchGeo, interPatchMat);
      patch.position.set(c.cx, 0.26, 0);
      root.add(patch);
    }
  });

  // ============================================================================
  // 6. TWO 24/7 FILLING STATIONS & FOUR REPAIR GARAGE YARD APRONS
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
    const apron = new THREE.Mesh(garageApronGeo, cobbleMat);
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
  // 7. REGULATION FOOTBALL STADIUM (East of City 3)
  // ============================================================================
  const fbGroup = new THREE.Group();
  fbGroup.position.set(FOOTBALL_STADIUM_BOUNDS.centerX, 0, FOOTBALL_STADIUM_BOUNDS.centerZ);
  const pitchGeo = new THREE.PlaneGeometry(118, 76);
  pitchGeo.rotateX(-Math.PI / 2);
  const pitchMat = new THREE.MeshStandardMaterial({ map: textures.footballTurf, roughness: 0.88 });
  const pitch = new THREE.Mesh(pitchGeo, pitchMat);
  pitch.position.y = 0.26;
  pitch.receiveShadow = true;
  fbGroup.add(pitch);

  const standMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.65 });
  const standLongGeo = new THREE.BoxGeometry(128, 12, 18);
  const standShortGeo = new THREE.BoxGeometry(18, 10, 82);
  [-52, 52].forEach((sz) => {
    const s = new THREE.Mesh(standLongGeo, standMat);
    s.position.set(0, 6, sz);
    s.castShadow = !isSoftwareGl;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(120, 4, 10), seatMat);
    seat.position.set(0, 9.5, sz * 0.9);
    fbGroup.add(s, seat);
    disposables.push(seat.geometry);
  });
  [-72, 72].forEach((sx) => {
    const s = new THREE.Mesh(standShortGeo, standMat);
    s.position.set(sx, 5, 0);
    s.castShadow = !isSoftwareGl;
    fbGroup.add(s);
  });
  const linkFbGeo = new THREE.PlaneGeometry(110, 16);
  linkFbGeo.rotateX(-Math.PI / 2);
  const linkFb = new THREE.Mesh(linkFbGeo, streetMatEW);
  linkFb.position.set(-100, 0.24, 0);
  fbGroup.add(linkFb);
  root.add(fbGroup);
  disposables.push(pitchGeo, pitchMat, standMat, seatMat, standLongGeo, standShortGeo, linkFbGeo);

  // ============================================================================
  // 8. RACE ARENA OVAL & DRAG STRIP (East of State 4)
  // ============================================================================
  const raGroup = new THREE.Group();
  raGroup.position.set(RACE_ARENA_BOUNDS.centerX, 0.22, RACE_ARENA_BOUNDS.centerZ);
  const raShape = new THREE.Shape();
  raShape.absellipse(0, 0, 105, 118, 0, Math.PI * 2, false, 0);
  const raHole = new THREE.Path();
  raHole.absellipse(0, 0, 74, 86, 0, Math.PI * 2, true, 0);
  raShape.holes.push(raHole);
  const raGeo = new THREE.ShapeGeometry(raShape, 48);
  raGeo.rotateX(-Math.PI / 2);
  const raMesh = new THREE.Mesh(raGeo, highwayMatEW);
  raMesh.receiveShadow = true;
  raGroup.add(raMesh);

  const linkRaGeo = new THREE.PlaneGeometry(110, 16);
  linkRaGeo.rotateX(-Math.PI / 2);
  const linkRa = new THREE.Mesh(linkRaGeo, streetMatEW);
  linkRa.position.set(-105, 0.02, 0);
  raGroup.add(linkRa);
  root.add(raGroup);
  disposables.push(raGeo, linkRaGeo);

  // ============================================================================
  // 9. RAINY VILLAGE WET MUD PLAZA & CROSSROADS
  // ============================================================================
  const rvGroundGeo = new THREE.CircleGeometry(RAINY_VILLAGE.radius, 36);
  rvGroundGeo.rotateX(-Math.PI / 2);
  const rvGroundMat = new THREE.MeshStandardMaterial({
    map: textures.wetVillageGround,
    roughness: 0.72,
    metalness: 0.08,
  });
  const rvGround = new THREE.Mesh(rvGroundGeo, rvGroundMat);
  rvGround.position.set(RAINY_VILLAGE.centerX, 0.14, RAINY_VILLAGE.centerZ);
  rvGround.receiveShadow = true;
  root.add(rvGround);

  const rvLinkGeo = new THREE.PlaneGeometry(340, 14);
  rvLinkGeo.rotateX(-Math.PI / 2);
  const rvLink = new THREE.Mesh(rvLinkGeo, streetMatEW);
  rvLink.position.set(-1010, 0.22, RAINY_VILLAGE.centerZ);
  root.add(rvLink);
  disposables.push(rvGroundGeo, rvGroundMat, rvLinkGeo);

  // ============================================================================
  // 10. BLUE ISLAND OCEAN WATER SHADER + CAUSEWAY BRIDGE + RING ROAD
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

  const approachGeo = new THREE.PlaneGeometry(320, 18);
  approachGeo.rotateX(-Math.PI / 2);
  const approachMesh = new THREE.Mesh(approachGeo, highwayMatEW);
  approachMesh.position.set(1030, 0.23, BLUE_ISLAND.bridgeZ);
  approachMesh.receiveShadow = true;
  root.add(approachMesh);

  const bridgeLen = 215;
  const bridgeCenterX = 1255;
  const bridgeDeckGeo = new THREE.BoxGeometry(bridgeLen, 1.2, 18);
  const bridgeDeck = new THREE.Mesh(bridgeDeckGeo, highwayMatEW);
  bridgeDeck.position.set(bridgeCenterX, 3.1, BLUE_ISLAND.bridgeZ);
  bridgeDeck.castShadow = !isSoftwareGl;
  bridgeDeck.receiveShadow = true;
  root.add(bridgeDeck);

  const bPierGeo = new THREE.CylinderGeometry(1.1, 1.3, 11, 10);
  const archGeo = new THREE.TorusGeometry(32, 0.7, 8, 28, Math.PI);
  for (let bx = 1170; bx <= 1340; bx += 42) {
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

  const islandRingShape = new THREE.Shape();
  islandRingShape.absellipse(0, 0, 115, 115, 0, Math.PI * 2, false, 0);
  const islandRingHole = new THREE.Path();
  islandRingHole.absellipse(0, 0, 99, 99, 0, Math.PI * 2, true, 0);
  islandRingShape.holes.push(islandRingHole);
  const islandRingGeo = new THREE.ShapeGeometry(islandRingShape, 48);
  islandRingGeo.rotateX(-Math.PI / 2);
  const islandRing = new THREE.Mesh(islandRingGeo, streetMatEW);
  islandRing.position.set(BLUE_ISLAND.islandCenterX, 2.38, BLUE_ISLAND.islandCenterZ);
  islandRing.receiveShadow = true;
  root.add(islandRing);
  disposables.push(approachGeo, bridgeDeckGeo, bPierGeo, archGeo, islandRingGeo);

  // Floodlight Masts around Stadium, Race Arena, and Expansion Zone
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
    [FOOTBALL_STADIUM_BOUNDS.centerX - 72, FOOTBALL_STADIUM_BOUNDS.centerZ - 48, FOOTBALL_STADIUM_BOUNDS.centerX, FOOTBALL_STADIUM_BOUNDS.centerZ],
    [FOOTBALL_STADIUM_BOUNDS.centerX + 72, FOOTBALL_STADIUM_BOUNDS.centerZ - 48, FOOTBALL_STADIUM_BOUNDS.centerX, FOOTBALL_STADIUM_BOUNDS.centerZ],
    [RACE_ARENA_BOUNDS.centerX - 102, RACE_ARENA_BOUNDS.centerZ - 108, RACE_ARENA_BOUNDS.centerX, RACE_ARENA_BOUNDS.centerZ],
    [RACE_ARENA_BOUNDS.centerX + 102, RACE_ARENA_BOUNDS.centerZ + 108, RACE_ARENA_BOUNDS.centerX, RACE_ARENA_BOUNDS.centerZ],
    [-520, -2740, 0, -2220],
    [520, -2740, 0, -2220],
    [-520, -1700, 0, -2220],
    [520, -1700, 0, -2220],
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
