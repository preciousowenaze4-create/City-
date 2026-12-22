import * as THREE from 'three';
import { SAVED_GARAGE_CONFIG } from './worldLayout';

export const GARAGE_WALLPAPER_VIDEO_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Live%20wallpaper/7683928739062762774_live_5.mov';

export interface GarageVideoDomeHandle {
  root: THREE.Group;
  setActive: (active: boolean) => void;
  ensurePlaying: () => void;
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

// Module-level preloaded hidden <video> singleton so downloading/decoding begins on first frame
let sharedVideoEl: HTMLVideoElement | null = null;
let sharedVideoRefCount = 0;

function getOrCreatePreloadedVideo(): HTMLVideoElement {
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
  video.preload = 'auto';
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
  if (typeof document !== 'undefined' && document.body) {
    document.body.appendChild(video);
  }
  try {
    video.load();
    void video.play().catch(() => {
      // Autoplay may wait for the first user gesture on strict mobile Safari; retried cleanly in ensurePlaying()
    });
  } catch {
    // Ignore restricted autoplay contexts
  }
  sharedVideoEl = video;
  return video;
}

/** Kick off downloading & buffering the live wallpaper immediately on app boot. */
export function startGarageVideoPreload(): void {
  if (typeof document === 'undefined') return;
  getOrCreatePreloadedVideo();
}

export function buildGarageVideoDome(): GarageVideoDomeHandle {
  const root = new THREE.Group();
  root.name = 'GarageVideoSkyDome';

  const center = SAVED_GARAGE_CONFIG.center;
  const geo = new THREE.SphereGeometry(240, 40, 26);

  // Subtle dark slate backdrop shown only until the first live video frame decodes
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

  let videoTex: THREE.VideoTexture | null = null;
  let videoEl: HTMLVideoElement | null = null;
  let active = true;
  let disposed = false;
  let attached = false;

  const applyRepeat = () => {
    if (!videoTex || !videoEl) return;
    const repX = computeGarageVideoDomeRepeat(videoEl.videoWidth, videoEl.videoHeight);
    videoTex.repeat.set(repX, 1);
    videoTex.offset.set(0, 0);
    videoTex.needsUpdate = true;
  };

  const attachTextureIfReady = () => {
    if (disposed || attached || !videoEl || !videoTex) return;
    if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
      attached = true;
      applyRepeat();
      mat.map = videoTex;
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
    sharedVideoRefCount += 1;

    videoTex = new THREE.VideoTexture(videoEl);
    videoTex.colorSpace = THREE.SRGBColorSpace;
    videoTex.minFilter = THREE.LinearFilter;
    videoTex.magFilter = THREE.LinearFilter;
    videoTex.generateMipmaps = false;
    videoTex.wrapS = THREE.MirroredRepeatWrapping;
    videoTex.wrapT = THREE.ClampToEdgeWrapping;
    applyRepeat();

    videoEl.addEventListener('loadedmetadata', onLoadedMeta);
    videoEl.addEventListener('canplay', onCanPlay);
    videoEl.addEventListener('loadeddata', onCanPlay);
    attachTextureIfReady();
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
        // Pause decoding when driving inside cities to save mobile battery, RAM, and GPU bandwidth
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
    isVideoReady: () => attached && Boolean(videoEl && videoEl.readyState >= 2),
    dispose: () => {
      disposed = true;
      if (videoEl) {
        videoEl.removeEventListener('loadedmetadata', onLoadedMeta);
        videoEl.removeEventListener('canplay', onCanPlay);
        videoEl.removeEventListener('loadeddata', onCanPlay);
      }
      videoTex?.dispose();
      videoTex = null;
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
