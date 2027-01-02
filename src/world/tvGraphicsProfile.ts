import { isSmartTvEnvironment } from './tvRemoteProtocol';

export interface WebGLInitAttempt {
  label: string;
  options: {
    antialias: boolean;
    powerPreference?: 'default' | 'low-power' | 'high-performance';
    alpha?: boolean;
    depth?: boolean;
    stencil?: boolean;
    preserveDrawingBuffer?: boolean;
    failIfMajorPerformanceCaveat?: boolean;
    precision?: 'highp' | 'mediump';
  };
  contextAttributes?: WebGLContextAttributes;
  rawContext?: boolean;
  attachToDomFirst?: boolean;
  initialSize?: readonly [number, number];
}

export const SOFTWARE_GL_RENDERER_PATTERN =
  /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Subzero/i;

export function detectSoftwareGlRendererString(rendererName: string): boolean {
  if (!rendererName) return false;
  return SOFTWARE_GL_RENDERER_PATTERN.test(rendererName);
}

export const TV_MAX_TEXTURE_COLOR_DIM = 128;
export const TV_MAX_TEXTURE_DATA_DIM = 64;
export const TV_MAX_FRAMEBUFFER_WIDTH = 720;
export const TV_MAX_FRAMEBUFFER_HEIGHT = 405;
export const TV_BOOT_CANVAS_WIDTH = 480;
export const TV_BOOT_CANVAS_HEIGHT = 270;

let forcedSmartTvMode = false;

export function setForcedSmartTvMode(active: boolean): void {
  forcedSmartTvMode = Boolean(active);
}

export function isUltraLowMemoryTvMode(): boolean {
  if (forcedSmartTvMode) return true;
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (window.location.search) {
    try {
      if (new URLSearchParams(window.location.search).get('lowmem') === '1') {
        return true;
      }
    } catch {
      // Ignore malformed query strings
    }
  }
  return isSmartTvEnvironment(navigator.userAgent, window.location.search);
}

/**
 * Ordered WebGLRenderer creation configs so Smart TVs and older low-memory GPUs
 * gracefully step down instead of crashing with "Failed to initialize 3D graphics".
 */
export function getWebGLInitAttempts(params: {
  isSmartTv: boolean;
  isMobile: boolean;
  isIOS: boolean;
}): WebGLInitAttempt[] {
  const { isSmartTv, isMobile, isIOS } = params;
  const lowMem = isSmartTv || isMobile || isIOS;

  if (isSmartTv) {
    return [
      {
        label: 'tv_standard',
        initialSize: [TV_BOOT_CANVAS_WIDTH, TV_BOOT_CANVAS_HEIGHT],
        contextAttributes: {
          antialias: false,
          alpha: false,
          depth: true,
          stencil: false,
          preserveDrawingBuffer: false,
          failIfMajorPerformanceCaveat: false,
          powerPreference: 'default',
        },
        options: {
          antialias: false,
          powerPreference: 'default',
          alpha: false,
          depth: true,
          stencil: false,
          preserveDrawingBuffer: false,
          failIfMajorPerformanceCaveat: false,
        },
      },
      {
        label: 'tv_no_attrs',
        initialSize: [320, 180],
        rawContext: true,
        options: {
          antialias: false,
          powerPreference: 'default',
          alpha: false,
          depth: true,
          stencil: false,
          failIfMajorPerformanceCaveat: false,
        },
      },
      {
        label: 'tv_dom_320',
        initialSize: [320, 180],
        rawContext: true,
        attachToDomFirst: true,
        options: {
          antialias: false,
          powerPreference: 'default',
          failIfMajorPerformanceCaveat: false,
        },
      },
      {
        label: 'tv_dom_tiny',
        initialSize: [64, 64],
        attachToDomFirst: true,
        contextAttributes: {
          antialias: false,
          depth: true,
        },
        options: {
          antialias: false,
          powerPreference: 'default',
          alpha: false,
          depth: true,
          stencil: false,
          failIfMajorPerformanceCaveat: false,
        },
      },
      {
        label: 'tv_low_power',
        initialSize: [320, 180],
        contextAttributes: {
          antialias: false,
          powerPreference: 'low-power',
          depth: true,
        },
        options: {
          antialias: false,
          powerPreference: 'low-power',
          alpha: false,
          depth: true,
          stencil: false,
          preserveDrawingBuffer: false,
          failIfMajorPerformanceCaveat: false,
          precision: 'mediump',
        },
      },
      {
        label: 'tv_pure_canvas_fallback',
        initialSize: [320, 180],
        options: {
          antialias: false,
          powerPreference: 'default',
          failIfMajorPerformanceCaveat: false,
        },
      },
    ];
  }

  return [
    {
      label: lowMem ? 'mobile_primary' : 'desktop_primary',
      options: {
        antialias: !lowMem,
        powerPreference: lowMem ? 'default' : 'high-performance',
        alpha: false,
        depth: true,
        stencil: false,
        preserveDrawingBuffer: false,
        failIfMajorPerformanceCaveat: false,
        precision: 'highp',
      },
    },
    {
      label: 'safe_low_power',
      options: {
        antialias: false,
        powerPreference: 'low-power',
        alpha: false,
        depth: true,
        stencil: false,
        preserveDrawingBuffer: false,
        failIfMajorPerformanceCaveat: false,
        precision: 'mediump',
      },
    },
    {
      label: 'safe_minimal',
      options: {
        antialias: false,
        powerPreference: 'default',
        alpha: false,
        depth: true,
        stencil: false,
        preserveDrawingBuffer: false,
        failIfMajorPerformanceCaveat: false,
        precision: 'mediump',
      },
    },
    {
      label: 'safe_bare_defaults',
      contextAttributes: {},
      options: {
        antialias: false,
        powerPreference: 'default',
      },
    },
  ];
}

export function formatTvGraphicsError(params: {
  err: unknown;
  isSmartTv: boolean;
  hasWebGL2: boolean;
}): string {
  const { err, isSmartTv, hasWebGL2 } = params;
  if (!hasWebGL2) {
    return isSmartTv
      ? 'This Smart TV browser does not support WebGL2 3D graphics. You can still pair your phone or open the game on a newer TV browser, Chrome/Edge, or a TV stick.'
      : 'Your browser does not support WebGL2 3D graphics. Please update your browser or enable hardware acceleration.';
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (/context|memory|OOM|failed/i.test(msg)) {
    return isSmartTv
      ? 'Your TV ran low on graphics memory while starting 3D mode. Close other TV browser tabs or apps and tap Retry.'
      : 'Could not start 3D graphics because GPU memory is busy. Close other tabs and tap Retry.';
  }
  return isSmartTv
    ? 'Could not start 3D graphics on this TV browser. Close extra tabs and tap Retry.'
    : msg || 'Failed to initialize 3D graphics.';
}

/**
 * Checks whether the current environment exposes WebGL2 support WITHOUT creating
 * and wasting a permanent GPU context slot on memory-constrained Smart TVs.
 */
export function hasWebGL2Support(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof window.WebGL2RenderingContext !== 'undefined';
}
