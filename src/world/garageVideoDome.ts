import * as THREE from 'three';
import { SAVED_GARAGE_CONFIG } from './worldLayout';

export const GARAGE_WALLPAPER_VIDEO_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Live%20wallpaper/7683928739062762774_live_5.mov';

export interface GarageVideoDomeHandle {
  root: THREE.Group;
  setActive: (active: boolean) => void;
  ensurePlaying: () => void;
  tick: (elapsedSec?: number) => void;
  isVideoReady: () => boolean;
  dispose: () => void;
}

/**
 * Computes seamless horizontal repeat count for wrapping a flat video around a 360°
 * inverted sphere dome without severe horizontal stretching.
 */
export function computeGarageVideoDomeRepeat(
  videoWidth: number,
  videoHeight: number,
): number {
  if (!Number.isFinite(videoWidth) || !Number.isFinite(videoHeight) || videoWidth <= 0 || videoHeight <= 0) {
    return 4;
  }
  const aspect = videoWidth / videoHeight;
  if (aspect < 0.75) return 4;
  if (aspect < 1.35) return 3;
  if (aspect < 2.2) return 2;
  return 1;
}

let sharedVideoEl: HTMLVideoElement | null = null;
let sharedVideoRefCount = 0;

function detectIsMobile(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const platform = (navigator as { platform?: string }).platform || '';
  const touchPts = navigator.maxTouchPoints || 0;
  return (
    /iPhone|iPad|iPod|Android|Mobile/i.test(ua) ||
    (/Macintosh|MacIntel/i.test(ua + ' ' + platform) && touchPts > 1)
  );
}

function getOrCreatePreloadedVideo(): HTMLVideoElement | null {
  // Never stream/decode the large remote .mov video on mobile/iOS:
  // it causes blurry 512x256 scaling, continuous GPU uploads, overheating, and Safari Jetsam reloads.
  if (detectIsMobile() || typeof document === 'undefined') return null;
  if (sharedVideoEl) return sharedVideoEl;
  const video = document.createElement('video');
  video.src = GARAGE_WALLPAPER_VIDEO_URL;
  video.crossOrigin = 'anonymous';
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;
  video.autoplay = true;
  video.controls = false;
  video.preload = 'metadata';
  video.disablePictureInPicture = true;
  video.disableRemotePlayback = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.setAttribute('muted', '');
  video.setAttribute('aria-hidden', 'true');
  video.style.position = 'fixed';
  video.style.width = '1px';
  video.style.height = '1px';
  video.style.opacity = '0';
  video.style.pointerEvents = 'none';
  video.style.left = '-9999px';
  video.style.top = '-9999px';
  if (document.body) {
    document.body.appendChild(video);
  }
  try {
    video.load();
    void video.play().catch(() => {});
  } catch {
    // Ignore restricted autoplay contexts
  }
  sharedVideoEl = video;
  return video;
}

/** Kick off downloading & buffering the live wallpaper on desktop only. */
export function startGarageVideoPreload(): void {
  if (typeof document === 'undefined' || detectIsMobile()) return;
  getOrCreatePreloadedVideo();
}

function createCrispSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    uniforms: {
      uZenith: { value: new THREE.Color('#2160c2') },
      uMidSky: { value: new THREE.Color('#5a9ae2') },
      uHorizon: { value: new THREE.Color('#cde3f8') },
      uGround: { value: new THREE.Color('#2c333d') },
      uSunDir: { value: new THREE.Vector3(0.42, 0.48, 0.76).normalize() },
      uSunColor: { value: new THREE.Color('#fff7e8') },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uZenith;
      uniform vec3 uMidSky;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;

      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col;
        if (h >= 0.0) {
          float t1 = smoothstep(0.0, 0.28, h);
          float t2 = smoothstep(0.22, 0.92, h);
          col = mix(uHorizon, uMidSky, t1);
          col = mix(col, uZenith, t2);
          float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunDot, 16.0) * 0.28;
          col += uSunColor * smoothstep(0.9965, 0.9996, sunDot) * 1.15;
          // Soft horizon sheen band for natural daylight realism without haze
          col += vec3(0.96, 0.98, 1.0) * (1.0 - smoothstep(0.0, 0.08, h)) * 0.14;
        } else {
          float g = smoothstep(0.0, -0.25, h);
          col = mix(uHorizon * 0.52, uGround, g);
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function buildGarageVideoDome(): GarageVideoDomeHandle {
  const root = new THREE.Group();
  root.name = 'GarageVideoSkyDome';

  const isMobile = detectIsMobile();
  const center = SAVED_GARAGE_CONFIG.center;
  const geo = new THREE.SphereGeometry(220, isMobile ? 24 : 32, isMobile ? 16 : 20);

  // Crisp zero-overhead procedural daylight sky dome (used permanently on mobile/iOS and as desktop fallback)
  const skyMat = createCrispSkyMaterial();
  const domeMesh = new THREE.Mesh<THREE.SphereGeometry, THREE.Material>(geo, skyMat);
  domeMesh.name = 'GarageVideoDomeMesh';
  domeMesh.position.set(center.x, 4, center.z);
  domeMesh.frustumCulled = false;
  domeMesh.renderOrder = -10;
  root.add(domeMesh);

  let videoEl: HTMLVideoElement | null = null;
  let videoMat: THREE.MeshBasicMaterial | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let canvasTex: THREE.CanvasTexture | null = null;
  let active = true;
  let disposed = false;
  let attached = false;
  let lastDrawMs = 0;
  let lastVideoTime = -1;
  const minDrawIntervalMs = 42; // ~24 FPS desktop only

  const applyRepeat = () => {
    if (!canvasTex || !videoEl) return;
    const repX = computeGarageVideoDomeRepeat(videoEl.videoWidth, videoEl.videoHeight);
    canvasTex.repeat.set(repX, 1);
    canvasTex.offset.set(0, 0);
  };

  const drawFrameIfNeeded = (force = false) => {
    if (isMobile || disposed || !active || !videoEl || !canvas || !ctx || !canvasTex) return;
    if (videoEl.readyState < 2 || videoEl.videoWidth <= 0) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!force) {
      if (videoEl.paused) return;
      if (nowMs - lastDrawMs < minDrawIntervalMs) return;
      if (videoEl.currentTime === lastVideoTime) return;
    }
    try {
      ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      canvasTex.needsUpdate = true;
      lastDrawMs = nowMs;
      lastVideoTime = videoEl.currentTime;
    } catch {
      // Ignore transient frame decode races
    }
  };

  const attachTextureIfReady = () => {
    if (isMobile || disposed || attached || !videoEl || !canvasTex) return;
    if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
      attached = true;
      applyRepeat();
      drawFrameIfNeeded(true);
      videoMat = new THREE.MeshBasicMaterial({
        map: canvasTex,
        color: 0xffffff,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      });
      domeMesh.material = videoMat;
    }
  };

  const onCanPlay = () => {
    attachTextureIfReady();
    if (active && videoEl && videoEl.paused) {
      void videoEl.play().catch(() => {});
    }
  };

  const onLoadedMeta = () => {
    applyRepeat();
    attachTextureIfReady();
  };

  if (!isMobile && typeof document !== 'undefined') {
    videoEl = getOrCreatePreloadedVideo();
    if (videoEl) {
      sharedVideoRefCount += 1;
      canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 640;
      ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });

      canvasTex = new THREE.CanvasTexture(canvas);
      canvasTex.colorSpace = THREE.SRGBColorSpace;
      canvasTex.minFilter = THREE.LinearFilter;
      canvasTex.magFilter = THREE.LinearFilter;
      canvasTex.generateMipmaps = false;
      canvasTex.wrapS = THREE.MirroredRepeatWrapping;
      canvasTex.wrapT = THREE.ClampToEdgeWrapping;
      applyRepeat();

      videoEl.addEventListener('loadedmetadata', onLoadedMeta);
      videoEl.addEventListener('canplay', onCanPlay);
      videoEl.addEventListener('loadeddata', onCanPlay);
      attachTextureIfReady();
    }
  }

  return {
    root,
    setActive: (nextActive: boolean) => {
      active = nextActive;
      root.visible = nextActive;
      if (!videoEl) return;
      if (nextActive) {
        attachTextureIfReady();
        if (videoEl.paused) {
          void videoEl.play().catch(() => {});
        }
      } else {
        try {
          videoEl.pause();
        } catch {
          // Ignore
        }
      }
    },
    ensurePlaying: () => {
      if (isMobile || !active || disposed || !videoEl) return;
      attachTextureIfReady();
      if (videoEl.paused) {
        void videoEl.play().catch(() => {});
      }
    },
    tick: () => {
      if (isMobile || !active || disposed) return;
      if (!attached) {
        attachTextureIfReady();
      } else {
        drawFrameIfNeeded(false);
      }
    },
    isVideoReady: () => isMobile || (attached && Boolean(videoEl && videoEl.readyState >= 2)),
    dispose: () => {
      disposed = true;
      if (videoEl) {
        videoEl.removeEventListener('loadedmetadata', onLoadedMeta);
        videoEl.removeEventListener('canplay', onCanPlay);
        videoEl.removeEventListener('loadeddata', onCanPlay);
      }
      canvasTex?.dispose();
      canvasTex = null;
      ctx = null;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
        canvas = null;
      }
      geo.dispose();
      skyMat.dispose();
      videoMat?.dispose();
      videoMat = null;
      root.clear();
      if (videoEl) {
        sharedVideoRefCount = Math.max(0, sharedVideoRefCount - 1);
        if (sharedVideoRefCount === 0 && sharedVideoEl === videoEl) {
          try {
            videoEl.pause();
            videoEl.removeAttribute('src');
            videoEl.load();
            videoEl.remove();
          } catch {
            // Ignore
          }
          sharedVideoEl = null;
        }
      }
    },
  };
}
