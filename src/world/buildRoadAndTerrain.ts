import * as THREE from 'three';
import type { WorldTextureSet } from './proceduralTextures';
import {
  sanAndreasCoastRadius,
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
  _isSoftwareGl: boolean,
): RoadAndTerrainHandle {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const raceFloodMaterials: THREE.MeshStandardMaterial[] = [];

  // 1. Clean 14.4 km x 14.4 km Sunlit Green Earth Terrain + Sandy Shoreline
  const terrainGeo = new THREE.PlaneGeometry(
    WORLD_HALF_EXTENT * 2,
    WORLD_HALF_EXTENT * 2,
    72,
    72,
  );
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  const colorArray = new Float32Array(posAttr.count * 3);
  const sandMixArray = new Float32Array(posAttr.count);

  const cBase = new THREE.Color(0x8fa86b);
  const cSand = new THREE.Color(0xe6cf9e);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = terrainHeightAt(x, z);
    // Keep surrounding continent slightly below city decks/roads (0.0) so paved roads and aprons sit cleanly above turf
    posAttr.setY(i, y >= 0 ? -0.05 : y);

    tmpCol.copy(cBase);
    let sandMix = 0;
    const radial = Math.hypot(x, z);
    const coastR = sanAndreasCoastRadius(x, z);
    if (radial > coastR - 210) {
      sandMix = THREE.MathUtils.clamp((radial - (coastR - 180)) / 95, 0, 1);
      tmpCol.lerp(cSand, sandMix * 0.78);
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
  terrainGrassTex.repeat.set(540, 540);
  terrainGrassTex.needsUpdate = true;

  const terrainSandTex = textures.drySandTerrain.clone();
  terrainSandTex.repeat.set(540, 540);
  terrainSandTex.needsUpdate = true;

  const terrainMat = new THREE.MeshStandardMaterial({
    map: terrainGrassTex,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.01,
    envMapIntensity: 0.25,
  });
  terrainMat.customProgramCacheKey = () => 'terrain-openworld-grass-v3';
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

  // 2. Clean GTA Boulevard Connectors linking Davis City, Districts, and OpenGeoWorld Hubs (US + Nigeria + Global)
  const roadNorTex = textures.asphaltNormalMap.clone();
  roadNorTex.repeat.set(160, 2);
  roadNorTex.needsUpdate = true;

  const streetMat = new THREE.MeshStandardMaterial({
    map: textures.streetAsphalt,
    normalMap: roadNorTex,
    normalScale: new THREE.Vector2(0.38, 0.38),
    roughness: 0.82,
    metalness: 0.04,
    envMapIntensity: 0.2,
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

  // West / East / North / South GTA Arteries outside Davis City (-680..1420, -520..1520)
  addConnectorRoad(-2815, -40, 4270, STREET_WIDTH, 'ew'); // Davis West (-680) -> West districts & Desert Proving Ground (-4950)
  addConnectorRoad(2885, -40, 2930, STREET_WIDTH, 'ew'); // Davis East (1420) -> East Skyline & Sacramento Downtown (4350)
  addConnectorRoad(275, -1850, 6150, STREET_WIDTH, 'ew'); // North Cross-Metro: SF Bay (-2800) <-> London <-> London Westminster (3350)
  addConnectorRoad(675, 2250, 6150, STREET_WIDTH, 'ew'); // South Cross-Metro: West (-2400) <-> NYC / Spa <-> Lagos Victoria Island (3750)
  addConnectorRoad(-1250, 200, 4600, STREET_WIDTH, 'ns'); // West N-S Boulevard (-2100..2500)
  addConnectorRoad(-3650, -1025, 4850, STREET_WIDTH, 'ns'); // Outer West N-S Artery: New York Midtown NW (-3450) <-> Bahrain (1400)
  addConnectorRoad(180, -2435, 3830, STREET_WIDTH, 'ns'); // Central North N-S Artery: Davis North (-520) -> Paris Central (-4350)
  addConnectorRoad(180, 2935, 2830, STREET_WIDTH, 'ns'); // Central South N-S Artery: Davis South (1520) -> Tokyo Shinjuku (4350)
  addConnectorRoad(2250, 25, 4450, STREET_WIDTH, 'ns'); // East N-S Boulevard (-2200..2250)
  addConnectorRoad(3350, -350, 5200, STREET_WIDTH, 'ns'); // Outer East N-S Artery: London Westminster (-2950) <-> Lagos Link (2250)
  addConnectorRoad(-2050, 3100, 1700, STREET_WIDTH, 'ns'); // Southwest Boulevard Spur -> Abuja Central Nigeria (3950)

  // 3. Surrounding Pacific Ocean Horizon Plane
  const oceanGeo = new THREE.PlaneGeometry(WORLD_HALF_EXTENT * 2.3, WORLD_HALF_EXTENT * 2.3);
  oceanGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uShallow: { value: new THREE.Color(0x0ea5e9) },
      uDeep: { value: new THREE.Color(0x074b78) },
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
      varying vec3 vWorldPos;

      float sanAndreasRadius(vec2 p) {
        float ang = atan(p.y, p.x);
        return 6350.0 + sin(ang * 3.0 + 0.5) * 320.0 + cos(ang * 5.0 - 1.1) * 210.0 + sin(ang * 2.0 + 2.2) * 240.0;
      }

      void main() {
        float coastR = sanAndreasRadius(vWorldPos.xz);
        float distCoast = length(vWorldPos.xz) - coastR;
        float shallowMask = 1.0 - smoothstep(-95.0, 220.0, distCoast);
        float w1 = sin(vWorldPos.x * 0.085 + uTime * 1.45) * cos(vWorldPos.z * 0.08 - uTime * 1.15);
        float w2 = sin((vWorldPos.x + vWorldPos.z) * 0.21 + uTime * 2.1);
        float wave = (w1 + w2 * 0.5) * 0.5;
        vec3 col = mix(uDeep, uShallow, shallowMask);
        col += vec3(0.14, 0.22, 0.26) * smoothstep(0.4, 0.72, wave);
        float foam = smoothstep(65.0, -75.0, distCoast) * step(0.18, sin(distCoast * 0.55 - uTime * 2.4));
        col = mix(col, vec3(0.92, 0.97, 1.0), foam * 0.42);
        gl_FragColor = vec4(col, 0.94);
      }
    `,
    transparent: true,
  });
  const waterMesh = new THREE.Mesh(oceanGeo, waterMat);
  waterMesh.position.y = -3.8;
  root.add(waterMesh);
  disposables.push(oceanGeo, waterMat);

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
