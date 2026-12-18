import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    assetsInclude: ['**/*.glb', '**/*.gltf', '**/*.fbx', '**/*.obj'],
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeManifestIcons: false,
        includeAssets: ['assets/aistudio/IMG_6001_062a0fc4.jpeg'],
        manifest: {
          id: '/',
          name: 'City Online',
          short_name: 'City Online',
          description:
            'City Online open-world 3D map with expansive cities, mountain highways, forested valleys, and walking citizens.',
          theme_color: '#0b101b',
          background_color: '#0b101b',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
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
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          ignoreURLParametersMatching: [/.*/],
          maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
          globPatterns: [
            'assets/*.{js,css,woff,woff2,svg,png,jpg,jpeg,webp,wasm}',
            'index.html',
            'manifest.webmanifest',
            'icon.svg',
            'pwa-*.png',
            'apple-touch-icon.png',
            'draco/*',
            'hud/*',
            'models/vehicles/*.glb',
            'models/districts/cpm_garage_v2.glb',
            'openworld/data/detail/index.json',
            'openworld/nature/*',
            'audio/engine-worklet.js',
            'audio/vehicles/**/*.wav',
          ],
          globIgnores: [
            'assets/aistudio/**',
            'sfmap/**',
            'opengeoworld/**',
            'nyc/**',
            'miami/**',
            'ocean-drive/**',
            'luts/**',
            'models/*.{glb,fbx,png,jpg}',
            'models/textures/**',
            'openworld/characters/**',
            'openworld/textures/**',
            'openworld/vehicles/**',
          ],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 12,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 12,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/(?:models|draco|assets|opengeoworld|audio|openworld|sfmap|hud|nyc|miami|ocean-drive|luts)\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'local-world-assets-cache',
                expiration: {
                  maxEntries: 320,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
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
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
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
