import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';

import { VitePWA } from 'vite-plugin-pwa';

function cleanEnvValue(raw: string | undefined): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/^['"`]+|['"`]+$/g, '').trim();
}

function normalizeSupabaseUrl(raw: string | undefined): string {
  const cleaned = cleanEnvValue(raw);
  if (!cleaned) return '';
  const candidate =
    !/^[a-z]+:\/\//i.test(cleaned) && /^[a-z0-9.-]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(cleaned)
      ? `https://${cleaned}`
      : cleaned;
  try {
    const parsed = new URL(candidate);
    const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
      return '';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

function cleanSupabaseKey(raw: string | undefined): string {
  const cleaned = cleanEnvValue(raw).replace(/^bearer\s+/i, '');
  return cleaned.replace(/\s+/g, '');
}

function isSafePublicSupabaseKey(key: string): boolean {
  if (key.length < 16 || key.startsWith('sb_secret_')) return false;
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
        role?: unknown;
      };
      if (payload.role === 'service_role' || payload.role === 'supabase_admin') {
        return false;
      }
    } catch {
      // Ignore non-JWT
    }
  }
  return true;
}

export default defineConfig(({ mode }) => {
  const fileEnv = loadEnv(mode, process.cwd(), '');
  const pickEnv = (...names: string[]): string => {
    for (const name of names) {
      const fromFile = cleanEnvValue(fileEnv[name]);
      if (fromFile) return fromFile;
      const fromProc = cleanEnvValue(process.env[name]);
      if (fromProc) return fromProc;
    }
    return '';
  };

  const resolvedSupabaseUrl = normalizeSupabaseUrl(
    pickEnv(
      'VITE_SUPABASE_URL',
      'SUPABASE_URL',
      'NEXT_PUBLIC_SUPABASE_URL',
      'PUBLIC_SUPABASE_URL',
    ),
  );
  const rawSupabaseAnonKey = cleanSupabaseKey(
    pickEnv(
      'VITE_SUPABASE_ANON_KEY',
      'SUPABASE_ANON_KEY',
      'NEXT_PUBLIC_SUPABASE_ANON_KEY',
      'PUBLIC_SUPABASE_ANON_KEY',
      'VITE_SUPABASE_PUBLISHABLE_KEY',
      'SUPABASE_PUBLISHABLE_KEY',
      'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
      'VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY',
      'SUPABASE_PUBLISHABLE_DEFAULT_KEY',
    ),
  );
  const resolvedSupabaseAnonKey = isSafePublicSupabaseKey(rawSupabaseAnonKey)
    ? rawSupabaseAnonKey
    : '';

  return {
    define: {
      __SUPABASE_URL__: JSON.stringify(resolvedSupabaseUrl),
      __SUPABASE_ANON_KEY__: JSON.stringify(resolvedSupabaseAnonKey),
    },
    assetsInclude: ['**/*.glb', '**/*.gltf', '**/*.fbx', '**/*.obj'],
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        devOptions: {
          enabled: true,
          type: 'module',
        },
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-192x192.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'Garage',
          short_name: 'Garage',
          description: '3D car garage and workshop.',
          start_url: '/',
          scope: '/',
          display: 'fullscreen',
          display_override: ['fullscreen', 'standalone'],
          orientation: 'landscape',
          background_color: '#0b101b',
          theme_color: '#0b101b',
          prefer_related_applications: false,
          categories: ['games', 'racing'],
          launch_handler: {
            client_mode: 'focus-existing',
          },
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
          globPatterns: [
            '**/*.{js,css,html,ico,svg,woff,woff2}',
            'pwa-*.png',
            'apple-touch-icon.png',
            'draco/*',
            'models/districts/cpm_garage_v2.glb',
            'models/vehicles/bmw_m2_cs.glb',
            'models/vehicles/honda_civic_type_r.glb',
            'models/vehicles/dodge_challenger_srt_demon.glb',
            'models/vehicles/*.jpg',
            'models/avatars/*.jpg',
            'models/avatars/driver_m1.glb',
            'audio/vehicles/bmw_m2_cs/*.wav',
            'audio/vehicles/honda_civic_type_r/*.wav',
            'audio/vehicles/dodge_challenger_srt_demon/*.wav',
            'assets/aistudio/IMG_6001_062a0fc4.jpeg',
            'assets/previews/*.jpg',
          ],
          runtimeCaching: [
            {
              urlPattern: ({ request }) => request.mode === 'navigate',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'garage-pages-cache',
                networkTimeoutSeconds: 3,
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
              },
            },
            {
              urlPattern: ({ url }) =>
                /^\/(models|audio|draco|hud|luts|assets|nyc|miami|ocean-drive|opengeoworld|openworld|sfmap)\//.test(
                  url.pathname,
                ),
              handler: 'CacheFirst',
              options: {
                cacheName: 'garage-static-assets',
                expiration: {
                  maxEntries: 600,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/lyslhrbdfqgghgpwfmth\.supabase\.co\/storage\/v1\/object\/public\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'garage-remote-models',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 180,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'google-fonts-stylesheets',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-webfonts',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(process.cwd(), 'dist');
          const srcAssets = path.resolve(process.cwd(), 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
        '@vibe/engine': path.resolve(__dirname, 'src/all_world/engine'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
