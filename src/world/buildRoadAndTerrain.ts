import * as THREE from 'three';
import type { WorldTextureSet } from './proceduralTextures';
import {
  buildRaceTracksAndWalls,
  type RaceTracksAndWallsHandle,
} from './raceTracksAndWalls';
import {
  isInsideSanFranciscoBounds,
  sanAndreasCoastRadius,
  SF_WORLD_BOUNDS,
  STREET_WIDTH,
  terrainHeightAt,
  WORLD_HALF_EXTENT,
} from './worldLayout';

export interface RoadAndTerrainHandle {
  root: THREE.Group;
  raceFloodMaterials: THREE.MeshStandardMaterial[];
  groundAt: (x: number, z: number) => number | null;
  resolveCircle: (x: number, z: number, r: number) => [number, number];
  updateWater: (elapsed: number) => void;
  dispose: () => void;
}

export function buildRoadAndTerrain(
  textures: WorldTextureSet,
  isSoftwareGl: boolean,
  maxAnisotropy = 4,
): RoadAndTerrainHandle {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Clean Sunlit Green Earth Terrain + Sandy Shoreline (drops below SF basin so 4m terrain + Bay water show cleanly)
  const terrainGeo = new THREE.PlaneGeometry(
    WORLD_HALF_EXTENT * 2,
    WORLD_HALF_EXTENT * 2,
    120,
    120,
  );
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  const colorArray = new Float32Array(posAttr.count * 3);
  const sandMixArray = new Float32Array(posAttr.count);

  const cBase = new THREE.Color(0x9fb378);
  const cSand = new THREE.Color(0xe6cf9e);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = terrainHeightAt(x, z);
    posAttr.setY(i, y >= 0 ? -0.06 : y);

    tmpCol.copy(cBase);
    let sandMix = 0;
    if (!isInsideSanFranciscoBounds(x, z, 260)) {
      const radial = Math.hypot(x, z);
      const coastR = sanAndreasCoastRadius(x, z);
      if (radial > coastR - 210) {
        sandMix = THREE.MathUtils.clamp((radial - (coastR - 180)) / 95, 0, 1);
        tmpCol.lerp(cSand, sandMix * 0.78);
      }
    }

    sandMixArray[i] = sandMix;
    colorArray[i * 3] = tmpCol.r;
    colorArray[i * 3 + 1] = tmpCol.g;
    colorArray[i * 3 + 2] = tmpCol.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colorArray, 3));
  terrainGeo.setAttribute('aSandMix', new THREE.BufferAttribute(sandMixArray, 1));
  terrainGeo.computeVertexNormals();

  const terrainGrassTex = textures.grassTerrain.clone();
  terrainGrassTex.repeat.set(1400, 1400);
  if (terrainGrassTex.image) terrainGrassTex.needsUpdate = true;

  const terrainSandTex = textures.drySandTerrain.clone();
  terrainSandTex.repeat.set(1400, 1400);
  if (terrainSandTex.image) terrainSandTex.needsUpdate = true;

  const terrainMat = new THREE.MeshStandardMaterial({
    map: terrainGrassTex,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.28,
  });
  terrainMat.customProgramCacheKey = () => 'terrain-openworld-grass-v4';
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uSandMap = { value: terrainSandTex };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aSandMix;
        varying float vSandMix;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSandMix = aSandMix;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uSandMap;
        varying float vSandMix;`,
      )
      .replace(
        'vec4 sampledDiffuseColor = texture2D( map, vMapUv );',
        `vec4 sampledGrass = texture2D( map, vMapUv );
        vec4 sampledSand = texture2D( uSandMap, vMapUv );
        vec4 sampledDiffuseColor = mix( sampledGrass, sampledSand, clamp( vSandMix, 0.0, 1.0 ) );`,
      );
  };

  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  root.add(terrain);
  disposables.push(terrainGeo, terrainMat, terrainGrassTex, terrainSandTex);

  // 2. Clean GTA Boulevard Connectors linking Davis City, Districts, and OpenGeoWorld Hubs
  const roadNormalLoader = new THREE.TextureLoader();
  const roadNorTex = roadNormalLoader.load('/models/textures/asphalt_pit_lane_nor_gl_1k.jpg');
  roadNorTex.wrapS = THREE.RepeatWrapping;
  roadNorTex.wrapT = THREE.RepeatWrapping;
  roadNorTex.repeat.set(160, 2);
  roadNorTex.anisotropy = maxAnisotropy;

  const streetMat = new THREE.MeshStandardMaterial({
    map: textures.streetAsphalt,
    normalMap: roadNorTex,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 0.8,
    metalness: 0.05,
    envMapIntensity: 0.25,
  });
  disposables.push(roadNorTex, streetMat);

  const addConnectorRoad = (
    cx: number,
    cz: number,
    len: number,
    width: number,
    orientation: 'ew' | 'ns',
  ) => {
    const geo = new THREE.PlaneGeometry(
      orientation === 'ew' ? len : width,
      orientation === 'ew' ? width : len,
    );
    geo.rotateX(-Math.PI / 2);
    const uvAttr = geo.attributes.uv;
    const uvRepeat = Math.max(0.25, len / 320);
    for (let i = 0; i < uvAttr.count; i++) {
      const u = uvAttr.getX(i);
      const v = uvAttr.getY(i);
      if (orientation === 'ew') uvAttr.setXY(i, u * uvRepeat, v);
      else uvAttr.setXY(i, v * uvRepeat, u);
    }
    const mesh = new THREE.Mesh(geo, streetMat);
    mesh.position.set(cx, -0.02, cz);
    mesh.receiveShadow = true;
    root.add(mesh);
    disposables.push(geo);
  };

  addConnectorRoad(-2815, -40, 4270, STREET_WIDTH, 'ew');
  addConnectorRoad(2885, -40, 2930, STREET_WIDTH, 'ew');
  addConnectorRoad(275, -1850, 6150, STREET_WIDTH, 'ew');
  addConnectorRoad(675, 2250, 6150, STREET_WIDTH, 'ew');
  addConnectorRoad(-1250, 200, 4600, STREET_WIDTH, 'ns');
  addConnectorRoad(-3650, -1025, 4850, STREET_WIDTH, 'ns');
  addConnectorRoad(180, -2435, 3830, STREET_WIDTH, 'ns');
  addConnectorRoad(180, 2935, 2830, STREET_WIDTH, 'ns');
  addConnectorRoad(2250, 25, 4450, STREET_WIDTH, 'ns');
  addConnectorRoad(3350, -350, 5200, STREET_WIDTH, 'ns');
  addConnectorRoad(-2050, 3100, 1700, STREET_WIDTH, 'ns');
  // Spur linking Metro Grand Prix Speedway (2700, -1700) cleanly onto North Cross-Metro & East N-S Blvd
  addConnectorRoad(2700, -1200, 1180, STREET_WIDTH, 'ns');

  // 3. GTA/CPM Racing Circuit, Pacific Bay Expressway Bridge & Concrete Walls (zero cars/humans)
  const raceAndWalls: RaceTracksAndWallsHandle = buildRaceTracksAndWalls(
    textures,
    maxAnisotropy,
    isSoftwareGl,
  );
  root.add(raceAndWalls.root);

  // 4. Surrounding Pacific Ocean & Bay Water Shader (Fresnel sky reflections, Gerstner swells, GGX sun sparkle, coastal foam)
  const oceanGeo = new THREE.PlaneGeometry(WORLD_HALF_EXTENT * 2.4, WORLD_HALF_EXTENT * 2.4, 96, 96);
  oceanGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uShallow: { value: new THREE.Color(0x0ea5e9) },
      uDeep: { value: new THREE.Color(0x063f6b) },
      uSkyHorizon: { value: new THREE.Color(0xb8dcf5) },
      uSkyZenith: { value: new THREE.Color(0x286bd1) },
      uSunDir: { value: new THREE.Vector3(0.42, 0.86, 0.32).normalize() },
      uSunColor: { value: new THREE.Color(0xfff5db) },
      uSfMinX: { value: SF_WORLD_BOUNDS.minX - 600 },
      uSfMaxX: { value: SF_WORLD_BOUNDS.maxX + 600 },
    },
    vertexShader: `
      uniform float uSfMinX;
      uniform float uSfMaxX;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        // Raise water level smoothly to Bay sea-level (-0.25m) in San Francisco basin, -3.8m around main continent
        float inSfBand = smoothstep(uSfMaxX + 900.0, uSfMaxX - 200.0, wp.x)
                       * (1.0 - smoothstep(uSfMinX, uSfMinX - 1500.0, wp.x));
        wp.y = mix(-3.8, -0.25, inSfBand);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSkyZenith;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      varying vec3 vWorldPos;

      float sanAndreasRadius(vec2 p) {
        float ang = atan(p.y, p.x);
        return 6350.0 + sin(ang * 3.0 + 0.5) * 320.0 + cos(ang * 5.0 - 1.1) * 210.0 + sin(ang * 2.0 + 2.2) * 240.0;
      }

      void main() {
        vec2 xz = vWorldPos.xz;
        float coastR = sanAndreasRadius(xz);
        float distCoast = length(xz) - coastR;
        float shallowMask = 1.0 - smoothstep(-95.0, 240.0, distCoast);

        // Multi-directional Gerstner-style normal waves (ported from web-engine Water.js)
        float ph1 = xz.x * 0.095 + xz.y * 0.045 - uTime * 1.35;
        float ph2 = xz.x * -0.065 + xz.y * 0.12 - uTime * 1.85;
        float ph3 = (xz.x + xz.y) * 0.24 + uTime * 2.4;
        vec3 n = normalize(vec3(
          cos(ph1) * 0.055 + cos(ph2) * 0.04 + cos(ph3) * 0.025,
          1.0,
          sin(ph1) * 0.05 + sin(ph2) * 0.045 + sin(ph3) * 0.025
        ));

        vec3 V = normalize(cameraPosition - vWorldPos);
        float NoV = max(dot(n, V), 0.0);
        float fresnel = mix(0.04, 0.92, pow(1.0 - NoV, 4.5));

        vec3 R = reflect(-V, n);
        vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, pow(clamp(R.y, 0.0, 1.0), 0.58));

        // Crisp sun specular sparkle
        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(n, H), 0.0), 140.0) * 1.45 + pow(max(dot(n, H), 0.0), 28.0) * 0.18;

        vec3 waterCol = mix(uDeep, uShallow, shallowMask);
        float waveCrest = smoothstep(0.35, 0.85, sin(ph1) * 0.5 + sin(ph2) * 0.5);
        waterCol += vec3(0.08, 0.16, 0.2) * waveCrest;

        vec3 col = mix(waterCol, skyRefl, fresnel * 0.86) + uSunColor * spec;

        float foam = smoothstep(65.0, -75.0, distCoast) * step(0.18, sin(distCoast * 0.55 - uTime * 2.4));
        col = mix(col, vec3(0.92, 0.97, 1.0), foam * 0.42);

        gl_FragColor = vec4(col, 0.94);
      }
    `,
    transparent: true,
  });
  const waterMesh = new THREE.Mesh(oceanGeo, waterMat);
  waterMesh.position.y = 0;
  root.add(waterMesh);
  disposables.push(oceanGeo, waterMat);

  return {
    root,
    raceFloodMaterials: raceAndWalls.raceFloodMaterials,
    groundAt: raceAndWalls.groundAt,
    resolveCircle: raceAndWalls.resolveCircle,
    updateWater: (elapsed: number) => {
      waterMat.uniforms.uTime.value = elapsed;
    },
    dispose: () => {
      raceAndWalls.dispose();
      disposables.forEach((d) => d.dispose());
    },
  };
}
