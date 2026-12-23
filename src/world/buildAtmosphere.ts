import * as THREE from 'three';
import { computeSolarState } from './cityLayoutMath';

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
      onAtmosphereUpdate?: (
        daylight: number,
        storm: number,
        sunDir: THREE.Vector3,
        sunColor: THREE.Color,
        skyHorizon: THREE.Color,
        skyZenith: THREE.Color,
      ) => void;
    },
  ) => void;
  applyGraphicsSettings: (opts: {
    shadows: 'off' | 'low' | 'medium' | 'high';
    shadowDistance: number;
    renderDistance: number;
    ambientOcclusion: boolean;
    vfx: boolean;
  }) => void;
  dispose: () => void;
}

const _zenithColor = new THREE.Color();
const _horizonColor = new THREE.Color();
const _sunColor = new THREE.Color();
const _hemiSky = new THREE.Color();
const _hemiGround = new THREE.Color();
const _sunDir = new THREE.Vector3(0.42, 0.86, 0.32).normalize();

const _cNightZenith = new THREE.Color(0x040914);
const _cDayZenith = new THREE.Color(0x1656c4);
const _cTwilightZenith = new THREE.Color(0x22437d);
const _cStormZenith = new THREE.Color(0x3a4b63);
const _cNightHorizon = new THREE.Color(0x162238);
const _cDayHorizon = new THREE.Color(0x7cb8f2);
const _cGoldenHorizon = new THREE.Color(0xf6b96d);
const _cTwilightHorizon = new THREE.Color(0xf47a38);
const _cStormHorizon = new THREE.Color(0x6d7f96);
const _cMoonLight = new THREE.Color(0x93c5fd);
const _cDaySun = new THREE.Color(0xfff7e6);
const _cGoldenSun = new THREE.Color(0xffcf7a);
const _cSunsetSun = new THREE.Color(0xfb8b38);
const _cHemiDaySky = new THREE.Color(0x7db7f2);
const _cHemiDayGround = new THREE.Color(0x353f34);
const _cHemiNightSky = new THREE.Color(0x334155);
const _cHemiNightGround = new THREE.Color(0x1e293b);

export function buildAtmosphere(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
): AtmosphereHandle {
  // 1. Dynamic 24h Sky Dome Shader (sized inside camera far=7500 so it is never clipped)
  const skyGeo = new THREE.SphereGeometry(5200, 32, 20);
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
        vec3 sky = mix(uHorizon, uZenith, pow(h, 0.58));
        float sunAmt = max(dot(normalize(vWorldDir), normalize(uSunDir)), 0.0);
        sky += uSunGlow * pow(sunAmt, 10.0) * (0.56 - 0.42 * uNightFactor);
        sky += uSunGlow * smoothstep(0.995, 0.9995, sunAmt) * (1.45 - 0.95 * uNightFactor);
        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -10;
  scene.add(skyDome);

  // 2. Crisp Night Starfield
  const starCount = 1000;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = (i * 2.39996) % (Math.PI * 2);
    const phi = Math.acos(0.15 + ((i * 0.6180339) % 0.85));
    const r = 4900;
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
  stars.frustumCulled = false;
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
  rainMesh.visible = false;
  rainMesh.position.set(FOREST_VALLEY_CENTER.x, 0, FOREST_VALLEY_CENTER.z);

  // 4. Crisp Dynamic Sunlight Rig + Cascaded Cast Shadows
  const hemiLight = new THREE.HemisphereLight(0x8ec5ff, 0x6d7a55, 1.05);
  scene.add(hemiLight);

  const isMobile =
    typeof navigator !== 'undefined' &&
    /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const sunLight = new THREE.DirectionalLight(0xfff5dc, 3.35);
  sunLight.position.set(140, 210, 95);
  sunLight.castShadow = !isSoftwareGl && !isMobile;
  const shadowSize = isSoftwareGl ? 512 : isMobile ? 512 : 1024;
  sunLight.shadow.mapSize.set(shadowSize, shadowSize);
  sunLight.shadow.camera.near = 18;
  sunLight.shadow.camera.far = isMobile ? 320 : 680;
  const nearBox = isSoftwareGl ? 64 : isMobile ? 34 : 48;
  sunLight.shadow.camera.left = -nearBox;
  sunLight.shadow.camera.right = nearBox;
  sunLight.shadow.camera.top = nearBox;
  sunLight.shadow.camera.bottom = -nearBox;
  sunLight.shadow.bias = -0.00022;
  sunLight.shadow.normalBias = 0.018;
  sunLight.shadow.radius = 2.0;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Far Cascade Shadow Light (desktop only on high quality to prevent mobile VRAM crashes & lag)
  let farSunLight: THREE.DirectionalLight | null = null;
  if (!isSoftwareGl && !isMobile) {
    farSunLight = new THREE.DirectionalLight(0x000000, 0);
    farSunLight.position.set(140, 210, 95);
    farSunLight.castShadow = false;
    farSunLight.shadow.mapSize.set(512, 512);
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

  const rimLight = new THREE.DirectionalLight(0x9bd0ff, 0.52);
  rimLight.position.set(-140, 95, -120);
  scene.add(rimLight);

  scene.background = _cDayHorizon.clone();
  scene.fog = new THREE.FogExp2(0x7cb8f2, 0.0000001);

  let vfxEnabled = true;
  let aoEnabled = false;
  let currentRenderDist = 1000;
  let lastAppliedShadowLevel: string = '';
  let lastAppliedShadowDist = -1;

  const applyGraphicsSettings = (opts: {
    shadows: 'off' | 'low' | 'medium' | 'high';
    shadowDistance: number;
    renderDistance: number;
    ambientOcclusion: boolean;
    vfx: boolean;
  }) => {
    vfxEnabled = opts.vfx;
    if (!vfxEnabled) {
      rainMesh.visible = false;
    }
    aoEnabled = opts.ambientOcclusion;
    currentRenderDist = Math.max(100, Math.min(2000, opts.renderDistance));

    const shadowsOn = opts.shadows !== 'off';
    sunLight.castShadow = shadowsOn;

    if (opts.shadows !== lastAppliedShadowLevel) {
      lastAppliedShadowLevel = opts.shadows;
      const targetNearSize = isSoftwareGl
        ? 512
        : opts.shadows === 'low'
          ? 512
          : opts.shadows === 'medium'
            ? (isMobile ? 512 : 1536)
            : (isMobile ? 768 : 2048);

      if (sunLight.shadow.mapSize.x !== targetNearSize) {
        sunLight.shadow.mapSize.set(targetNearSize, targetNearSize);
        if (sunLight.shadow.map) {
          sunLight.shadow.map.dispose();
          sunLight.shadow.map = null;
        }
      }

      if (farSunLight) {
        farSunLight.castShadow = shadowsOn && opts.shadows === 'high';
        const targetFarSize = opts.shadows === 'high' ? 1024 : 512;
        if (farSunLight.shadow.mapSize.x !== targetFarSize) {
          farSunLight.shadow.mapSize.set(targetFarSize, targetFarSize);
          if (farSunLight.shadow.map) {
            farSunLight.shadow.map.dispose();
            farSunLight.shadow.map = null;
          }
        }
      }
    } else if (farSunLight) {
      farSunLight.castShadow = shadowsOn && opts.shadows === 'high';
    }

    const clampedDist = Math.max(20, Math.min(200, opts.shadowDistance));
    if (Math.abs(clampedDist - lastAppliedShadowDist) > 0.5) {
      lastAppliedShadowDist = clampedDist;
      const nearScale = Math.max(30, (clampedDist / 72) * (isSoftwareGl ? 85 : 48));
      sunLight.shadow.camera.left = -nearScale;
      sunLight.shadow.camera.right = nearScale;
      sunLight.shadow.camera.top = nearScale;
      sunLight.shadow.camera.bottom = -nearScale;
      sunLight.shadow.camera.updateProjectionMatrix();

      if (farSunLight) {
        const farScale = Math.max(140, (clampedDist / 72) * 240);
        farSunLight.shadow.camera.left = -farScale;
        farSunLight.shadow.camera.right = farScale;
        farSunLight.shadow.camera.top = farScale;
        farSunLight.shadow.camera.bottom = -farScale;
        farSunLight.shadow.camera.updateProjectionMatrix();
      }
    }
  };

  const update = (
    hour: number,
    weather: WeatherMode,
    dt: number,
    cameraPos: THREE.Vector3,
    cityMaterials: {
      towerMaterial: THREE.MeshStandardMaterial;
      streetLampGlowMaterial: THREE.MeshStandardMaterial;
      stationGlowMaterial: THREE.MeshStandardMaterial;
      windowGlowMaterial?: THREE.MeshStandardMaterial;
      raceFloodMaterials: THREE.MeshStandardMaterial[];
      onAtmosphereUpdate?: (
        daylight: number,
        storm: number,
        sunDir: THREE.Vector3,
        sunColor: THREE.Color,
        skyHorizon: THREE.Color,
        skyZenith: THREE.Color,
      ) => void;
    },
  ) => {
    const solar = computeSolarState(hour);
    const storm = weather === 'rainy' ? 0.68 : 0;
    _sunDir.set(solar.sunX, solar.sunY, solar.sunZ).normalize();

    // Keep sky dome centered on camera
    skyDome.position.set(cameraPos.x, 0, cameraPos.z);
    stars.position.set(cameraPos.x, 0, cameraPos.z);

    // Snap near cascade shadow center every 2m so car & building shadows track crisply with zero shimmer
    const snapNearX = Math.round(cameraPos.x / 2) * 2;
    const snapNearZ = Math.round(cameraPos.z / 2) * 2;
    const baseY = Math.max(0, cameraPos.y * 0.25);
    sunLight.target.position.set(snapNearX, baseY, snapNearZ);
    sunLight.position.set(
      snapNearX + _sunDir.x * 260,
      baseY + _sunDir.y * 260,
      snapNearZ + _sunDir.z * 260,
    );

    if (farSunLight) {
      const snapFarX = Math.round(cameraPos.x / 24) * 24;
      const snapFarZ = Math.round(cameraPos.z / 24) * 24;
      farSunLight.target.position.set(snapFarX, baseY, snapFarZ);
      farSunLight.position.set(
        snapFarX + _sunDir.x * 420,
        baseY + _sunDir.y * 420,
        snapFarZ + _sunDir.z * 420,
      );
    }

    skyMat.uniforms.uSunDir.value.copy(_sunDir);

    // Blend sky & solar palette smoothly across Dawn -> Day -> Golden -> Sunset -> Night
    const sunsetDepth = solar.twilight * (1 - solar.daylight * 0.45);
    _zenithColor.copy(_cNightZenith).lerp(_cDayZenith, solar.daylight);
    _zenithColor.lerp(_cTwilightZenith, sunsetDepth * 0.72);

    _horizonColor.copy(_cNightHorizon).lerp(_cDayHorizon, solar.daylight);
    if (solar.twilight > 0.01) {
      _horizonColor.lerp(_cGoldenHorizon, Math.min(1, solar.twilight * 1.15));
      _horizonColor.lerp(_cTwilightHorizon, Math.pow(solar.twilight, 1.6) * 0.52);
    }

    _sunColor.copy(_cMoonLight).lerp(_cDaySun, solar.daylight);
    if (solar.twilight > 0.01) {
      _sunColor.lerp(_cGoldenSun, Math.min(1, solar.twilight * 1.05));
      _sunColor.lerp(_cSunsetSun, Math.pow(solar.twilight, 1.8) * 0.5);
    }

    if (storm > 0.01) {
      _zenithColor.lerp(_cStormZenith, storm * 0.55);
      _horizonColor.lerp(_cStormHorizon, storm * 0.55);
    }

    skyMat.uniforms.uZenith.value.copy(_zenithColor);
    skyMat.uniforms.uHorizon.value.copy(_horizonColor);
    skyMat.uniforms.uSunGlow.value.copy(_sunColor);
    skyMat.uniforms.uNightFactor.value = solar.nightFactor;

    (scene.background as THREE.Color).copy(_horizonColor);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(_horizonColor);
      const distNorm = Math.max(0, Math.min(1, (2000 - currentRenderDist) / 1900));
      scene.fog.density =
        storm > 0.05
          ? 0.00028 + Math.pow(distNorm, 1.8) * 0.00022
          : solar.daylight > 0.25
            ? 0.00032 + Math.pow(distNorm, 2.0) * 0.00024
            : 0.00018;
    }

    const starVis = Math.max(0, (solar.nightFactor - 0.18) / 0.82) * (1 - storm * 0.8);
    stars.visible = starVis > 0.02;
    starMat.opacity = starVis;

    void dt;
    void vfxEnabled;
    rainMesh.visible = false;

    sunLight.color.copy(_sunColor);
    sunLight.intensity = (0.85 + solar.daylight * 3.05) * (1 - storm * 0.28) * (aoEnabled ? 1.08 : 1);

    _hemiSky.copy(_cHemiNightSky).lerp(_cHemiDaySky, solar.daylight);
    _hemiGround.copy(_cHemiNightGround).lerp(_cHemiDayGround, solar.daylight);
    // Crisp dark underside bounce so cars & bridges look heavily grounded on concrete
    _hemiGround.multiplyScalar(aoEnabled ? 0.58 : 0.74);
    hemiLight.color.copy(_hemiSky);
    hemiLight.groundColor.copy(_hemiGround);
    hemiLight.intensity = (0.50 + solar.daylight * 0.18) * (aoEnabled ? 0.88 : 1);

    rimLight.intensity = (0.20 + solar.daylight * 0.20) * (aoEnabled ? 0.86 : 1);

    const nightGlow = 0.1 + solar.nightFactor * 1.15;
    cityMaterials.towerMaterial.emissiveIntensity = nightGlow * 0.72;
    cityMaterials.streetLampGlowMaterial.emissiveIntensity = 0.12 + solar.nightFactor * 1.65;
    cityMaterials.stationGlowMaterial.emissiveIntensity = 0.35 + solar.nightFactor * 0.85;
    if (cityMaterials.windowGlowMaterial) {
      cityMaterials.windowGlowMaterial.emissiveIntensity = 0.14 + solar.nightFactor * 0.95;
    }
    for (let i = 0; i < cityMaterials.raceFloodMaterials.length; i++) {
      cityMaterials.raceFloodMaterials[i].emissiveIntensity = 0.14 + solar.nightFactor * 1.35;
    }
    cityMaterials.onAtmosphereUpdate?.(
      solar.daylight,
      storm,
      _sunDir,
      _sunColor,
      _horizonColor,
      _zenithColor,
    );
  };

  return {
    update,
    applyGraphicsSettings,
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
