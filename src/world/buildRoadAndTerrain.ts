import * as THREE from 'three';
import { isInsideAllWorldFootprint } from '../all_world/mountAllWorld';
import type { WorldTextureSet } from './proceduralTextures';
import {
  EMERALD_ISLAND_CENTER,
  EMERALD_ISLAND_RADIUS,
  SF_WORLD_BOUNDS,
  terrainHeightAt,
  WORLD_HALF_EXTENT,
} from './worldLayout';

export interface RoadAndTerrainHandle {
  root: THREE.Group;
  raceFloodMaterials: THREE.MeshStandardMaterial[];
  groundAt: (x: number, z: number, hintY?: number) => number | null;
  resolveCircle: (x: number, z: number, r: number) => [number, number];
  updateWater: (elapsed: number) => void;
  updateSunLighting: (
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    skyHorizon: THREE.Color,
    skyZenith: THREE.Color,
  ) => void;
  dispose: () => void;
}

export function buildRoadAndTerrain(
  textures: WorldTextureSet,
  isSoftwareGl: boolean,
  _maxAnisotropy = 4,
  isMobile = false,
): RoadAndTerrainHandle {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Clean Spotless Green Turf Terrain (hidden fallback beneath Garage and All-.git cities)
  const terrainSegs = isMobile || isSoftwareGl ? 16 : 48;
  const terrainGeo = new THREE.PlaneGeometry(
    WORLD_HALF_EXTENT * 2,
    WORLD_HALF_EXTENT * 2,
    terrainSegs,
    terrainSegs,
  );
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  const colorArray = new Float32Array(posAttr.count * 3);

  const cBase = new THREE.Color(0x9fb378);

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = isInsideAllWorldFootprint(x, z) ? -14.0 : terrainHeightAt(x, z);
    posAttr.setY(i, y >= 0 ? -0.06 : y);

    colorArray[i * 3] = cBase.r;
    colorArray[i * 3 + 1] = cBase.g;
    colorArray[i * 3 + 2] = cBase.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colorArray, 3));
  terrainGeo.computeVertexNormals();

  const terrainGrassTex = textures.grassTerrain.clone();
  terrainGrassTex.repeat.set(1400, 1400);
  if (terrainGrassTex.image) terrainGrassTex.needsUpdate = true;

  const terrainMat = new THREE.MeshStandardMaterial({
    map: terrainGrassTex,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.28,
  });

  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = !isMobile && !isSoftwareGl;
  root.add(terrain);
  disposables.push(terrainGeo, terrainMat, terrainGrassTex);

  // 2. Surrounding Ocean Water Shader (low subdivisions since cities provide their own ocean)
  const oceanSegs = isMobile || isSoftwareGl ? 12 : 24;
  const oceanGeo = new THREE.PlaneGeometry(
    WORLD_HALF_EXTENT * 2.4,
    WORLD_HALF_EXTENT * 2.4,
    oceanSegs,
    oceanSegs,
  );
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

      float eastCoastEdgeX(float z) {
        return 3680.0 + sin(z * 0.0017) * 95.0 + cos(z * 0.0033) * 55.0;
      }

      float emeraldIslandR(vec2 p) {
        vec2 d = p - vec2(${EMERALD_ISLAND_CENTER.x.toFixed(1)}, ${EMERALD_ISLAND_CENTER.z.toFixed(1)});
        float ang = atan(d.y, d.x);
        return ${EMERALD_ISLAND_RADIUS.toFixed(1)} + sin(ang * 3.0 + 0.4) * 75.0 + cos(ang * 4.0 - 0.8) * 52.0;
      }

      void main() {
        vec2 xz = vWorldPos.xz;
        if (xz.x > -3900.0 && xz.x < 3480.0 && xz.y > -3100.0 && xz.y < 3600.0) {
          discard;
        }
        float coastR = sanAndreasRadius(xz);
        float distMainOuter = length(xz) - coastR;
        float zFade = 1.0 - clamp((abs(xz.y) - 2900.0) / 1300.0, 0.0, 1.0);
        float distMainEast = (xz.x - eastCoastEdgeX(xz.y)) * zFade + (1.0 - zFade) * -900.0;
        float distMain = max(distMainOuter, distMainEast);

        float distIsland = length(xz - vec2(${EMERALD_ISLAND_CENTER.x.toFixed(1)}, ${EMERALD_ISLAND_CENTER.z.toFixed(1)})) - emeraldIslandR(xz);
        float distCoast = min(distMain, distIsland);
        float shallowMask = 1.0 - smoothstep(-95.0, 260.0, distCoast);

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

        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(n, H), 0.0), 140.0) * 1.45 + pow(max(dot(n, H), 0.0), 28.0) * 0.18;

        vec3 waterCol = mix(uDeep, uShallow, shallowMask);
        float waveCrest = smoothstep(0.35, 0.85, sin(ph1) * 0.5 + sin(ph2) * 0.5);
        waterCol += vec3(0.08, 0.16, 0.2) * waveCrest;

        vec3 col = mix(waterCol, skyRefl, fresnel * 0.86) + uSunColor * spec;

        float foam = smoothstep(75.0, -65.0, distCoast) * step(0.18, sin(distCoast * 0.55 - uTime * 2.4));
        col = mix(col, vec3(0.92, 0.97, 1.0), foam * 0.45);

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
    raceFloodMaterials: [],
    groundAt: () => null,
    resolveCircle: (x: number, z: number) => [x, z],
    updateWater: (elapsed: number) => {
      waterMat.uniforms.uTime.value = elapsed;
    },
    updateSunLighting: (sunDir, sunColor, skyHorizon, skyZenith) => {
      waterMat.uniforms.uSunDir.value.copy(sunDir);
      waterMat.uniforms.uSunColor.value.copy(sunColor);
      waterMat.uniforms.uSkyHorizon.value.copy(skyHorizon);
      waterMat.uniforms.uSkyZenith.value.copy(skyZenith);
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
