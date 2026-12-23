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
 * inverted sphere dome without severe horizontal stretching (e.g. portrait 9:16 video
 * tiles 4× smoothly with MirroredRepeatWrapping so edges meet invisibly).
 */
export function computeGarageVideoDomeRepeat(
  videoWidth: number,
  videoHeight: number,
): number {
  if (!Number.isFinite(videoWidth) || !Number.isFinite(videoHeight) || videoWidth <= 0 || videoHeight <= 0) {
    return 4;
  }
  const aspect = videoWidth / videoHeight;
  if (aspect < 0.75) return 4; // Portrait clip (e.g. 9:16)
  if (aspect < 1.35) return 3; // Square-ish clip
  if (aspect < 2.2) return 2; // Standard 16:9 clip
  return 1; // Already wide/equirectangular 360° clip
}

// Module-level preloaded hidden <video> singleton so downloading/decoding happens once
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
  if (typeof document === 'undefined') return null;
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
    void video.play().catch(() => {
      // Autoplay may wait for first user gesture on mobile Safari; retried in ensurePlaying()
    });
  } catch {
    // Ignore restricted autoplay contexts
  }
  sharedVideoEl = video;
  return video;
}

/** Kick off downloading & buffering the live wallpaper immediately on boot. */
export function startGarageVideoPreload(): void {
  if (typeof document === 'undefined') return;
  getOrCreatePreloadedVideo();
}

export function buildGarageVideoDome(): GarageVideoDomeHandle {
  const root = new THREE.Group();
  root.name = 'GarageVideoSkyDome';

  const isMobile = detectIsMobile();
  const center = SAVED_GARAGE_CONFIG.center;
  const geo = new THREE.SphereGeometry(220, isMobile ? 20 : 28, isMobile ? 14 : 18);

  // Clean dark slate backdrop shown only until the first live wallpaper frame decodes
  // (ensures outside world geometry is always hidden behind the garage).
  const mat = new THREE.MeshBasicMaterial({
    color: 0x16202e,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });

  const domeMesh = new THREE.Mesh(geo, mat);
  domeMesh.name = 'GarageVideoDomeMesh';
  domeMesh.position.set(center.x, 4, center.z);
  domeMesh.frustumCulled = false;
  domeMesh.renderOrder = -10;
  root.add(domeMesh);

  let videoEl: HTMLVideoElement | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let canvasTex: THREE.CanvasTexture | null = null;
  let active = true;
  let disposed = false;
  let attached = false;
  let lastDrawMs = 0;
  let lastVideoTime = -1;
  // Compressed upload cadence: ~10 FPS on mobile (~0.5 MB VRAM, cool & smooth) / ~20 FPS desktop
  const minDrawIntervalMs = isMobile ? 100 : 50;

  const applyRepeat = () => {
    if (!canvasTex || !videoEl) return;
    const repX = computeGarageVideoDomeRepeat(videoEl.videoWidth, videoEl.videoHeight);
    canvasTex.repeat.set(repX, 1);
    canvasTex.offset.set(0, 0);
  };

  const drawFrameIfNeeded = (force = false) => {
    if (disposed || !active || !videoEl || !canvas || !ctx || !canvasTex) return;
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
      // Ignore transient frame decode races on mobile Safari
    }
  };

  const attachTextureIfReady = () => {
    if (disposed || attached || !videoEl || !canvasTex) return;
    if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
      attached = true;
      applyRepeat();
      drawFrameIfNeeded(true);
      mat.map = canvasTex;
      mat.color.setHex(0xffffff);
      mat.needsUpdate = true;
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

  if (typeof document !== 'undefined') {
    videoEl = getOrCreatePreloadedVideo();
    if (videoEl) {
      sharedVideoRefCount += 1;

      canvas = document.createElement('canvas');
      // Compressed low-VRAM buffer on mobile (512x256 = ~0.5 MB) and crisp 960x480 on desktop
      canvas.width = isMobile ? 512 : 960;
      canvas.height = isMobile ? 256 : 480;
      ctx = canvas.getContext('2d', { alpha: false });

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
        // Pause immediately when leaving the garage or opening workshop to free mobile battery & GPU
        try {
          videoEl.pause();
        } catch {
          // Ignore
        }
      }
    },
    ensurePlaying: () => {
      if (!active || disposed || !videoEl) return;
      attachTextureIfReady();
      if (videoEl.paused) {
        void videoEl.play().catch(() => {});
      }
    },
    tick: () => {
      if (!active || disposed) return;
      if (!attached) {
        attachTextureIfReady();
      } else {
        drawFrameIfNeeded(false);
      }
    },
    isVideoReady: () => attached && Boolean(videoEl && videoEl.readyState >= 2),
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
      mat.dispose();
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
