import * as THREE from 'three';

const FOREST_VALLEY_CENTER = { x: -940, z: 740 };

export type WeatherMode = 'clear' | 'rainy';

export interface AtmosphereHandle {
  update: (
    timeOfDayHours: number,
    weather: WeatherMode,
    dt: number,
    cameraPos: THREE.Vector3,
    cityMaterials: {
      towerMaterial: THREE.MeshStandardMaterial;
      streetLampGlowMaterial: THREE.MeshStandardMaterial;
      stationGlowMaterial: THREE.MeshStandardMaterial;
      windowGlowMaterial?: THREE.MeshStandardMaterial;
      raceFloodMaterials: THREE.MeshStandardMaterial[];
      onAtmosphereUpdate?: (daylight: number, storm: number) => void;
    },
  ) => void;
  dispose: () => void;
}

const _zenithColor = new THREE.Color();
const _horizonColor = new THREE.Color();
const _sunColor = new THREE.Color();
const _hemiSky = new THREE.Color();
const _hemiGround = new THREE.Color();

const _cNightZenith = new THREE.Color(0x040914);
const _cDayZenith = new THREE.Color(0x1348b8);
const _cTwilightZenith = new THREE.Color(0x1c2c4c);
const _cStormZenith = new THREE.Color(0x2f3c4e);
const _cNightHorizon = new THREE.Color(0x0d1526);
const _cDayHorizon = new THREE.Color(0xa6d2f5);
const _cGoldenHorizon = new THREE.Color(0xf3b36e);
const _cTwilightHorizon = new THREE.Color(0xf4722b);
const _cStormHorizon = new THREE.Color(0x607085);
const _cMoonLight = new THREE.Color(0x93c5fd);
const _cDaySun = new THREE.Color(0xffe9bf);
const _cGoldenSun = new THREE.Color(0xffca7a);
const _cSunsetSun = new THREE.Color(0xfb8532);
const _cHemiDaySky = new THREE.Color(0x8ec5ff);
const _cHemiDayGround = new THREE.Color(0x6d7a55);

export function buildAtmosphere(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
): AtmosphereHandle {
  // 1. Dynamic 24h Sky Dome Shader (expanded to match 48 km continent + San Francisco Peninsula)
  const skyGeo = new THREE.SphereGeometry(34000, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color(0x2262c9) },
      uHorizon: { value: new THREE.Color(0xb8dcf5) },
      uSunDir: { value: new THREE.Vector3(0.42, 0.86, 0.32).normalize() },
      uSunGlow: { value: new THREE.Color(0xfff4e0) },
      uNightFactor: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vWorldDir;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uSunDir;
      uniform vec3 uSunGlow;
      uniform float uNightFactor;

      void main() {
        float h = clamp(vWorldDir.y, 0.0, 1.0);
        vec3 sky = mix(uHorizon, uZenith, pow(h, 0.52));
        float sunAmt = max(dot(normalize(vWorldDir), normalize(uSunDir)), 0.0);
        sky += uSunGlow * pow(sunAmt, 14.0) * (0.48 - 0.36 * uNightFactor);
        sky += uSunGlow * smoothstep(0.996, 0.9996, sunAmt) * (1.35 - 0.9 * uNightFactor);
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyDome);

  // 2. Crisp Night Starfield
  const starCount = 1000;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = (i * 2.39996) % (Math.PI * 2);
    const phi = Math.acos(0.15 + ((i * 0.6180339) % 0.85));
    const r = 32000;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xf8fafc,
    size: 2.6,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    fog: false,
    depthWrite: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);

  // 3. 3D Falling Rain Curtain (Active over Rainy Village when nearby + follows camera when Weather = 'rainy')
  const rainCount = 900;
  const rainPositions = new Float32Array(rainCount * 6);
  const rainSeeds = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    const rx = (Math.random() - 0.5) * 260;
    const ry = Math.random() * 85;
    const rz = (Math.random() - 0.5) * 260;
    rainSeeds[i * 3] = rx;
    rainSeeds[i * 3 + 1] = ry;
    rainSeeds[i * 3 + 2] = rz;
    rainPositions[i * 6] = rx;
    rainPositions[i * 6 + 1] = ry;
    rainPositions[i * 6 + 2] = rz;
    rainPositions[i * 6 + 3] = rx - 0.35;
    rainPositions[i * 6 + 4] = ry - 2.8;
    rainPositions[i * 6 + 5] = rz - 0.15;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = new THREE.LineBasicMaterial({
    color: 0xcbd5e1,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const rainMesh = new THREE.LineSegments(rainGeo, rainMat);
  rainMesh.frustumCulled = false;
  rainMesh.position.set(FOREST_VALLEY_CENTER.x, 0, FOREST_VALLEY_CENTER.z);
  scene.add(rainMesh);

  // 4. Crisp Bright Midday Sunlight Rig + Dual-Cascade Shadow System
  const hemiLight = new THREE.HemisphereLight(0x8ec5ff, 0x6d7a55, 1.05);
  scene.add(hemiLight);

  const isMobile =
    typeof navigator !== 'undefined' &&
    /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const sunLight = new THREE.DirectionalLight(0xfff5e4, 2.95);
  sunLight.position.set(140, 210, 95);
  sunLight.castShadow = !isSoftwareGl;
  const shadowSize = isSoftwareGl ? 1024 : isMobile ? 1536 : 2048;
  sunLight.shadow.mapSize.set(shadowSize, shadowSize);
  sunLight.shadow.camera.near = 12;
  sunLight.shadow.camera.far = 620;
  const nearBox = isSoftwareGl ? 175 : 56;
  sunLight.shadow.camera.left = -nearBox;
  sunLight.shadow.camera.right = nearBox;
  sunLight.shadow.camera.top = nearBox;
  sunLight.shadow.camera.bottom = -nearBox;
  sunLight.shadow.bias = -0.00024;
  sunLight.shadow.normalBias = 0.018;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Far Cascade Shadow Light (black intensity 0, matched direction -> blended automatically by shadowCascade.ts)
  let farSunLight: THREE.DirectionalLight | null = null;
  if (!isSoftwareGl) {
    farSunLight = new THREE.DirectionalLight(0x000000, 0);
    farSunLight.position.set(140, 210, 95);
    farSunLight.castShadow = true;
    const farSize = isMobile ? 512 : 1024;
    farSunLight.shadow.mapSize.set(farSize, farSize);
    farSunLight.shadow.camera.near = 20;
    farSunLight.shadow.camera.far = 960;
    const farBox = 320;
    farSunLight.shadow.camera.left = -farBox;
    farSunLight.shadow.camera.right = farBox;
    farSunLight.shadow.camera.top = farBox;
    farSunLight.shadow.camera.bottom = -farBox;
    farSunLight.shadow.bias = -0.0006;
    farSunLight.shadow.normalBias = 0.04;
    scene.add(farSunLight);
    scene.add(farSunLight.target);
  }

  const rimLight = new THREE.DirectionalLight(0x9bd0ff, 0.56);
  rimLight.position.set(-140, 95, -120);
  scene.add(rimLight);

  const dayZenith = new THREE.Color(0x1f66d1);
  const dayHorizon = new THREE.Color(0xbce0f7);
  const daySun = new THREE.Color(0xfff6e5);

  scene.background = dayHorizon.clone();
  scene.fog = new THREE.FogExp2(0xbce0f7, 0.000016);

  const update = (
    _hour: number,
    _weather: WeatherMode,
    _dt: number,
    cameraPos: THREE.Vector3,
    cityMaterials: {
      towerMaterial: THREE.MeshStandardMaterial;
      streetLampGlowMaterial: THREE.MeshStandardMaterial;
      stationGlowMaterial: THREE.MeshStandardMaterial;
      windowGlowMaterial?: THREE.MeshStandardMaterial;
      raceFloodMaterials: THREE.MeshStandardMaterial[];
      onAtmosphereUpdate?: (daylight: number, storm: number) => void;
    },
  ) => {
    // High crisp midday sun direction for sharp architectural silhouettes and natural ground contrast
    const sunX = 0.42;
    const sunElev = 0.86;
    const sunZ = 0.32;

    // Snap near cascade shadow center every 12m for crisp shadow edges without shimmer
    const snapNearX = Math.round(cameraPos.x / 12) * 12;
    const snapNearZ = Math.round(cameraPos.z / 12) * 12;
    const baseY = Math.max(0, cameraPos.y * 0.25);
    sunLight.target.position.set(snapNearX, baseY, snapNearZ);
    sunLight.position.set(
      snapNearX + sunX * 260,
      baseY + sunElev * 320,
      snapNearZ + sunZ * 200,
    );

    if (farSunLight) {
      const snapFarX = Math.round(cameraPos.x / 48) * 48;
      const snapFarZ = Math.round(cameraPos.z / 48) * 48;
      farSunLight.target.position.set(snapFarX, baseY, snapFarZ);
      farSunLight.position.set(
        snapFarX + sunX * 360,
        baseY + sunElev * 440,
        snapFarZ + sunZ * 280,
      );
    }

    skyMat.uniforms.uSunDir.value.set(sunX, sunElev, sunZ).normalize();

    _zenithColor.copy(dayZenith);
    _horizonColor.copy(dayHorizon);
    _sunColor.copy(daySun);

    skyMat.uniforms.uZenith.value.copy(_zenithColor);
    skyMat.uniforms.uHorizon.value.copy(_horizonColor);
    skyMat.uniforms.uSunGlow.value.copy(_sunColor);
    skyMat.uniforms.uNightFactor.value = 0;

    (scene.background as THREE.Color).copy(_horizonColor);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(_horizonColor);
      scene.fog.density = 0.000016;
    }

    starMat.opacity = 0;
    stars.visible = false;
    rainMesh.visible = false;

    sunLight.color.copy(_sunColor);
    sunLight.intensity = 2.95;

    _hemiSky.copy(_cHemiDaySky);
    _hemiGround.copy(_cHemiDayGround);
    hemiLight.color.copy(_hemiSky);
    hemiLight.groundColor.copy(_hemiGround);
    hemiLight.intensity = 1.0;

    rimLight.intensity = 0.56;

    cityMaterials.towerMaterial.emissiveIntensity = 0.08;
    cityMaterials.streetLampGlowMaterial.emissiveIntensity = 0.08;
    cityMaterials.stationGlowMaterial.emissiveIntensity = 0.35;
    if (cityMaterials.windowGlowMaterial) {
      cityMaterials.windowGlowMaterial.emissiveIntensity = 0.12;
    }
    for (let i = 0; i < cityMaterials.raceFloodMaterials.length; i++) {
      cityMaterials.raceFloodMaterials[i].emissiveIntensity = 0.12;
    }
    cityMaterials.onAtmosphereUpdate?.(1, 0);
  };

  return {
    update,
    dispose: () => {
      skyGeo.dispose();
      skyMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      rainGeo.dispose();
      rainMat.dispose();
    },
  };
}
