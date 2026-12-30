import * as THREE from 'three';
import { computeSolarState } from './cityLayoutMath';
import {
  computeAtmosphereFogDensity,
  computeEffectiveDrawDistance,
  getDeviceDrawDistanceProfile,
} from './renderClarity';
import { isUltraLowMemoryTvMode } from './tvGraphicsProfile';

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
const _cDayZenith = new THREE.Color(0x1a68e0);
const _cTwilightZenith = new THREE.Color(0x22437d);
const _cStormZenith = new THREE.Color(0x3a4b63);
const _cNightHorizon = new THREE.Color(0x162238);
const _cDayHorizon = new THREE.Color(0x90caf9);
const _cGoldenHorizon = new THREE.Color(0xf6b96d);
const _cTwilightHorizon = new THREE.Color(0xf47a38);
const _cStormHorizon = new THREE.Color(0x6d7f96);
const _cMoonLight = new THREE.Color(0x93c5fd);
const _cDaySun = new THREE.Color(0xfff9ec);
const _cGoldenSun = new THREE.Color(0xffcf7a);
const _cSunsetSun = new THREE.Color(0xfb8b38);
const _cHemiDaySky = new THREE.Color(0x8cc6ff);
const _cHemiDayGround = new THREE.Color(0x353f34);
const _cHemiNightSky = new THREE.Color(0x334155);
const _cHemiNightGround = new THREE.Color(0x1e293b);
const _cSunWhite = new THREE.Color(0xffffff);
const _cSunGlowTint = new THREE.Color(0xfff5d4);

export function buildAtmosphere(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
): AtmosphereHandle {
  // 1. Dynamic 24h Sky Dome (portable vertex-colored MeshBasicMaterial avoids iOS WebGL2 ShaderMaterial black-sky issues)
  const skyGeo = new THREE.SphereGeometry(5200, 32, 20);
  const skyPosAttr = skyGeo.attributes.position as THREE.BufferAttribute;
  const skyVertCount = skyPosAttr.count;
  const skyDirs = new Float32Array(skyVertCount * 3);
  const skyColors = new Float32Array(skyVertCount * 3);
  for (let i = 0; i < skyVertCount; i++) {
    const vx = skyPosAttr.getX(i);
    const vy = skyPosAttr.getY(i);
    const vz = skyPosAttr.getZ(i);
    const invLen = 1 / Math.max(1e-5, Math.hypot(vx, vy, vz));
    skyDirs[i * 3] = vx * invLen;
    skyDirs[i * 3 + 1] = vy * invLen;
    skyDirs[i * 3 + 2] = vz * invLen;
    skyColors[i * 3] = 0.49;
    skyColors[i * 3 + 1] = 0.72;
    skyColors[i * 3 + 2] = 0.95;
  }
  const skyColorAttr = new THREE.BufferAttribute(skyColors, 3);
  skyGeo.setAttribute('color', skyColorAttr);
  const skyMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -10;
  scene.add(skyDome);
  let lastSkySig = '';

  // 1b. Real Visible Shining Sun Disc + Additive Corona Halo
  const sunGlowCanvas = document.createElement('canvas');
  sunGlowCanvas.width = 256;
  sunGlowCanvas.height = 256;
  const sgCtx = sunGlowCanvas.getContext('2d');
  if (sgCtx) {
    const grad = sgCtx.createRadialGradient(128, 128, 4, 128, 128, 126);
    grad.addColorStop(0.0, 'rgba(255, 255, 246, 1.0)');
    grad.addColorStop(0.10, 'rgba(255, 248, 214, 0.96)');
    grad.addColorStop(0.24, 'rgba(255, 224, 148, 0.56)');
    grad.addColorStop(0.52, 'rgba(255, 206, 118, 0.18)');
    grad.addColorStop(1.0, 'rgba(255, 196, 98, 0.0)');
    sgCtx.fillStyle = grad;
    sgCtx.fillRect(0, 0, 256, 256);
  }
  const sunGlowTex = new THREE.CanvasTexture(sunGlowCanvas);
  sunGlowTex.colorSpace = THREE.SRGBColorSpace;
  const sunGlowMat = new THREE.SpriteMaterial({
    map: sunGlowTex,
    color: 0xfff6dc,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const sunHaloSprite = new THREE.Sprite(sunGlowMat);
  sunHaloSprite.frustumCulled = false;
  sunHaloSprite.renderOrder = -8;
  sunHaloSprite.scale.set(1650, 1650, 1);

  const sunCoreGeo = new THREE.SphereGeometry(140, 20, 14);
  const sunCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfffff2,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    transparent: true,
    opacity: 1,
  });
  const sunCoreMesh = new THREE.Mesh(sunCoreGeo, sunCoreMat);
  sunCoreMesh.frustumCulled = false;
  sunCoreMesh.renderOrder = -7;

  const sunVisualGroup = new THREE.Group();
  sunVisualGroup.name = 'RealShiningSun';
  sunVisualGroup.add(sunHaloSprite);
  sunVisualGroup.add(sunCoreMesh);
  scene.add(sunVisualGroup);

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
  const hemiLight = new THREE.HemisphereLight(0xa3d4ff, 0x4b5642, 0.88);
  scene.add(hemiLight);

  const isMobile =
    typeof navigator !== 'undefined' &&
    /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const sunLight = new THREE.DirectionalLight(0xfff9ea, 2.95);
  sunLight.position.set(140, 210, 95);
  sunLight.castShadow = !isSoftwareGl;
  const shadowSize = isSoftwareGl ? 512 : isMobile ? 512 : 2048;
  sunLight.shadow.mapSize.set(shadowSize, shadowSize);
  sunLight.shadow.camera.near = 18;
  sunLight.shadow.camera.far = isMobile ? 260 : 680;
  const nearBox = isSoftwareGl ? 64 : isMobile ? 32 : 48;
  sunLight.shadow.camera.left = -nearBox;
  sunLight.shadow.camera.right = nearBox;
  sunLight.shadow.camera.top = nearBox;
  sunLight.shadow.camera.bottom = -nearBox;
  sunLight.shadow.bias = -0.00022;
  sunLight.shadow.normalBias = 0.018;
  sunLight.shadow.radius = 1.6;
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

  const rimLight = new THREE.DirectionalLight(0xb6dcff, 0.46);
  rimLight.position.set(-140, 95, -120);
  scene.add(rimLight);

  const isTvAtmo = isUltraLowMemoryTvMode();
  const isIOSAtmo =
    typeof navigator !== 'undefined' &&
    (/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  const isAndroidAtmo = !isIOSAtmo && typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
  const drawProfile = getDeviceDrawDistanceProfile({
    isSmartTv: isTvAtmo,
    isIOS: isIOSAtmo,
    isAndroid: isAndroidAtmo,
  });

  if (isTvAtmo) {
    sunLight.castShadow = false;
  }

  scene.background = _cDayHorizon.clone();
  scene.fog = new THREE.Fog(0x90caf9, drawProfile.fogNear, drawProfile.fogFar);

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

    const shadowsOn = !isTvAtmo && opts.shadows !== 'off';
    sunLight.castShadow = shadowsOn;

    if (opts.shadows !== lastAppliedShadowLevel) {
      lastAppliedShadowLevel = opts.shadows;
      const targetNearSize = isSoftwareGl || isMobile
        ? 512
        : opts.shadows === 'low'
          ? 512
          : opts.shadows === 'medium'
            ? 1536
            : 2048;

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

    const effDraw = computeEffectiveDrawDistance({
      profile: drawProfile,
      renderDistanceSetting: currentRenderDist,
      garageLocked: false,
      storm,
    });
    const skyScale = Math.max(380, Math.min(4800, effDraw.cameraFar * 0.88)) / 5200;

    // Keep sky dome, stars & shining sun centered on camera and scaled safely inside camera.far
    skyDome.position.set(cameraPos.x, 0, cameraPos.z);
    skyDome.scale.setScalar(skyScale);
    stars.position.set(cameraPos.x, 0, cameraPos.z);
    stars.scale.setScalar(skyScale);
    const sunVis = Math.max(0, Math.min(1, solar.daylight * 1.15)) * (1 - storm * 0.65);
    sunVisualGroup.visible = sunVis > 0.03 && _sunDir.y > -0.05;
    if (sunVisualGroup.visible) {
      const sunDist = skyScale * 4400;
      sunVisualGroup.position.set(
        cameraPos.x + _sunDir.x * sunDist,
        Math.max(120 * skyScale, _sunDir.y * sunDist),
        cameraPos.z + _sunDir.z * sunDist,
      );
      sunVisualGroup.scale.setScalar(skyScale);
      sunCoreMat.color.copy(_sunColor).lerp(_cSunWhite, 0.55);
      sunCoreMat.opacity = Math.min(1, sunVis * 1.2);
      sunGlowMat.color.copy(_sunColor).lerp(_cSunGlowTint, 0.35);
      sunGlowMat.opacity = Math.min(1, sunVis * 0.98);
    }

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

    const skySig = `${Math.round(hour * 120)}:${weather}`;
    if (skySig !== lastSkySig) {
      lastSkySig = skySig;
      const glowScale = 0.56 - 0.42 * solar.nightFactor;
      const discScale = 1.1 - 0.75 * solar.nightFactor;
      const hr = _horizonColor.r;
      const hg = _horizonColor.g;
      const hb = _horizonColor.b;
      const zr = _zenithColor.r;
      const zg = _zenithColor.g;
      const zb = _zenithColor.b;
      const sr = _sunColor.r;
      const sg = _sunColor.g;
      const sb = _sunColor.b;
      const sx = _sunDir.x;
      const sy = _sunDir.y;
      const sz = _sunDir.z;

      for (let i = 0; i < skyVertCount; i++) {
        const dx = skyDirs[i * 3];
        const dy = skyDirs[i * 3 + 1];
        const dz = skyDirs[i * 3 + 2];
        const h = dy <= 0 ? 0 : Math.pow(Math.min(1, dy), 0.58);
        let r = hr + (zr - hr) * h;
        let g = hg + (zg - hg) * h;
        let b = hb + (zb - hb) * h;

        const sunAmt = Math.max(0, dx * sx + dy * sy + dz * sz);
        if (sunAmt > 0.35 && dy > -0.1) {
          const halo = Math.pow(sunAmt, 10) * glowScale;
          const disc =
            sunAmt > 0.992
              ? Math.min(1, (sunAmt - 0.992) / 0.0075) * discScale
              : 0;
          const boost = halo + disc;
          r = Math.min(1, r + sr * boost);
          g = Math.min(1, g + sg * boost);
          b = Math.min(1, b + sb * boost);
        }
        skyColors[i * 3] = r;
        skyColors[i * 3 + 1] = g;
        skyColors[i * 3 + 2] = b;
      }
      skyColorAttr.needsUpdate = true;
    }

    (scene.background as THREE.Color).copy(_horizonColor);
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.copy(_horizonColor);
      scene.fog.near = effDraw.fogNear;
      scene.fog.far = effDraw.fogFar;
    } else if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(_horizonColor);
      scene.fog.density = computeAtmosphereFogDensity({
        storm,
        daylight: solar.daylight,
        renderDistance: currentRenderDist,
      });
    }

    const starVis = Math.max(0, (solar.nightFactor - 0.18) / 0.82) * (1 - storm * 0.8);
    stars.visible = starVis > 0.02;
    starMat.opacity = starVis;

    void dt;
    void vfxEnabled;
    rainMesh.visible = false;

    sunLight.color.copy(_sunColor);
    sunLight.intensity = (0.95 + solar.daylight * 2.15) * (1 - storm * 0.2) * (aoEnabled ? 1.06 : 1);

    _hemiSky.copy(_cHemiNightSky).lerp(_cHemiDaySky, solar.daylight);
    _hemiGround.copy(_cHemiNightGround).lerp(_cHemiDayGround, solar.daylight);
    // Crisp natural ground bounce keeping vehicles bright and grounded
    _hemiGround.multiplyScalar(aoEnabled ? 0.62 : 0.72);
    hemiLight.color.copy(_hemiSky);
    hemiLight.groundColor.copy(_hemiGround);
    hemiLight.intensity = (0.52 + solar.daylight * 0.38) * (aoEnabled ? 0.94 : 1);

    rimLight.intensity = (0.24 + solar.daylight * 0.24) * (aoEnabled ? 0.92 : 1);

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
      sunCoreGeo.dispose();
      sunCoreMat.dispose();
      sunGlowMat.dispose();
      sunGlowTex.dispose();
      starGeo.dispose();
      starMat.dispose();
      rainGeo.dispose();
      rainMat.dispose();
    },
  };
}
