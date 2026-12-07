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
const _cHemiDaySky = new THREE.Color(0x6db3f2);
const _cHemiDayGround = new THREE.Color(0x6b553b);

export function buildAtmosphere(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
): AtmosphereHandle {
  // 1. Dynamic 24h Sky Dome Shader (expanded to match 5.6km San Andreas island + ocean horizon)
  const skyGeo = new THREE.SphereGeometry(4200, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color(0x1348b8) },
      uHorizon: { value: new THREE.Color(0xa6d2f5) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.45, 0.3).normalize() },
      uSunGlow: { value: new THREE.Color(0xffca7a) },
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
    const r = 3900;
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

  // 4. Aggressive GTA V Golden-Hour / Outdoor Sun Lighting Rig
  const hemiLight = new THREE.HemisphereLight(0x6db3f2, 0x6b553b, 0.72);
  scene.add(hemiLight);

  const isMobile =
    typeof navigator !== 'undefined' &&
    /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const sunLight = new THREE.DirectionalLight(0xffca7a, 2.65);
  sunLight.position.set(140, 130, 90);
  sunLight.castShadow = !isSoftwareGl;
  const shadowSize = isSoftwareGl || isMobile ? 1024 : 2048;
  sunLight.shadow.mapSize.set(shadowSize, shadowSize);
  sunLight.shadow.camera.near = 15;
  sunLight.shadow.camera.far = 650;
  const d = 160;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.03;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const rimLight = new THREE.DirectionalLight(0x7fb8f5, 0.44);
  rimLight.position.set(-140, 75, -120);
  scene.add(rimLight);

  scene.background = new THREE.Color(0xa6d2f5);
  scene.fog = new THREE.FogExp2(0xa6d2f5, 0.00024);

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
      onAtmosphereUpdate?: (daylight: number, storm: number) => void;
    },
  ) => {
    const hNorm = ((hour % 24) + 24) % 24;
    const sunAngle = ((hNorm - 6) / 24) * Math.PI * 2;
    const sunElev = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);
    const sunZ = 0.34;

    const isDaySide = sunElev >= -0.08;
    const activeElev = isDaySide ? Math.max(sunElev, 0.08) : Math.max(-sunElev, 0.25);
    const activeX = isDaySide ? sunX : -sunX;

    // Snap shadow camera center every 24m around the active viewport
    const snapX = Math.round(cameraPos.x / 24) * 24;
    const snapZ = Math.round(cameraPos.z / 24) * 24;
    sunLight.target.position.set(snapX, 0, snapZ);
    sunLight.position.set(
      snapX + activeX * 195,
      activeElev * 235,
      snapZ + sunZ * 145,
    );
    skyMat.uniforms.uSunDir.value.set(sunX, sunElev, sunZ).normalize();

    const daylight = THREE.MathUtils.smoothstep(sunElev, -0.15, 0.26);
    const twilight = Math.max(0, 1 - Math.abs(sunElev) * 4.2);
    // Aggressive California golden hour peaks when sun is low-to-mid afternoon (15:45 - 17:45) or morning
    const goldenHour =
      THREE.MathUtils.smoothstep(sunElev, 0.04, 0.24) *
      (1 - THREE.MathUtils.smoothstep(sunElev, 0.38, 0.72));
    const night = 1 - daylight;

    const distValley = Math.hypot(
      cameraPos.x - FOREST_VALLEY_CENTER.x,
      cameraPos.z - FOREST_VALLEY_CENTER.z,
    );
    const nearValley = distValley < 360;
    const storm = weather === 'rainy' ? 1 : nearValley ? 0.55 : 0;

    _zenithColor.copy(_cNightZenith).lerp(_cDayZenith, daylight);
    if (twilight > 0.05) {
      _zenithColor.lerp(_cTwilightZenith, twilight * 0.42);
    }

    _horizonColor.copy(_cNightHorizon).lerp(_cDayHorizon, daylight);
    if (goldenHour > 0.02) {
      _horizonColor.lerp(_cGoldenHorizon, goldenHour * 0.55);
    }
    if (twilight > 0.05) {
      _horizonColor.lerp(_cTwilightHorizon, twilight * 0.65);
    }
    if (storm > 0) {
      _zenithColor.lerp(_cStormZenith, storm * 0.72);
      _horizonColor.lerp(_cStormHorizon, storm * 0.75);
    }

    _sunColor.copy(_cMoonLight).lerp(_cDaySun, daylight);
    if (goldenHour > 0.02) {
      _sunColor.lerp(_cGoldenSun, goldenHour * 0.88);
    }
    if (twilight > 0.05) {
      _sunColor.lerp(_cSunsetSun, twilight * 0.8);
    }

    skyMat.uniforms.uZenith.value.copy(_zenithColor);
    skyMat.uniforms.uHorizon.value.copy(_horizonColor);
    skyMat.uniforms.uSunGlow.value.copy(_sunColor);
    skyMat.uniforms.uNightFactor.value = Math.max(night, storm * 0.65);

    (scene.background as THREE.Color).copy(_horizonColor);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(_horizonColor);
      const clearFog = THREE.MathUtils.lerp(0.00072, 0.00024, daylight);
      scene.fog.density = clearFog + storm * 0.00075;
    }

    const nextStarOpacity = Math.max(0, (night - 0.35) / 0.65) * 0.92 * (1 - storm);
    starMat.opacity = nextStarOpacity;
    stars.visible = nextStarOpacity > 0.02;

    sunLight.color.copy(_sunColor);
    const peakSun = 2.45 + goldenHour * 0.32;
    sunLight.intensity = THREE.MathUtils.lerp(0.45, peakSun, daylight) * (1 - storm * 0.45);

    _hemiSky.copy(_cTwilightZenith).lerp(_cHemiDaySky, daylight);
    _hemiGround.copy(_cNightHorizon).lerp(_cHemiDayGround, daylight);
    hemiLight.color.copy(_hemiSky);
    hemiLight.groundColor.copy(_hemiGround);
    hemiLight.intensity = THREE.MathUtils.lerp(0.36, 0.72, daylight);

    rimLight.intensity = THREE.MathUtils.lerp(0.32, 0.48, daylight);

    // Animate Rain Streaks ONLY when Weather is rainy or camera is near Southwest Forest Valley
    const rainActive = weather === 'rainy' || distValley < 460;
    rainMesh.visible = rainActive;
    if (rainActive) {
      if (weather === 'rainy') {
        rainMesh.position.set(cameraPos.x, 0, cameraPos.z);
      } else {
        rainMesh.position.set(FOREST_VALLEY_CENTER.x, 0, FOREST_VALLEY_CENTER.z);
      }
      const pos = rainGeo.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      const dropSpeed = 58 * dt;
      for (let i = 0; i < rainCount; i++) {
        let y = rainSeeds[i * 3 + 1] - dropSpeed;
        if (y < 0) y += 85;
        rainSeeds[i * 3 + 1] = y;
        const rx = rainSeeds[i * 3];
        const rz = rainSeeds[i * 3 + 2];
        const o = i * 6;
        arr[o] = rx;
        arr[o + 1] = y;
        arr[o + 2] = rz;
        arr[o + 3] = rx - 0.35;
        arr[o + 4] = y - 2.8;
        arr[o + 5] = rz - 0.15;
      }
      pos.needsUpdate = true;
    }

    // Automatic Night & Dusk Lighting
    const nightLights = THREE.MathUtils.smoothstep(Math.max(night, storm * 0.6), 0.25, 0.75);
    cityMaterials.towerMaterial.emissiveIntensity = 0.08 + nightLights * 1.15;
    cityMaterials.streetLampGlowMaterial.emissiveIntensity =
      0.08 + nightLights * 1.9;
    cityMaterials.stationGlowMaterial.emissiveIntensity =
      0.35 + nightLights * 1.45;
    if (cityMaterials.windowGlowMaterial) {
      cityMaterials.windowGlowMaterial.emissiveIntensity = 0.12 + nightLights * 1.15;
    }
    for (let i = 0; i < cityMaterials.raceFloodMaterials.length; i++) {
      cityMaterials.raceFloodMaterials[i].emissiveIntensity = 0.12 + nightLights * 1.85;
    }
    cityMaterials.onAtmosphereUpdate?.(daylight, storm);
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
