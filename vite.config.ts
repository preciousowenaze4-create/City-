import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';

import { VitePWA } from 'vite-plugin-pwa';
import { transformCssForLegacySmartTv } from './src/lib/legacyTvCss';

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
    build: {
      target: ['chrome87', 'safari14', 'edge88', 'firefox88'],
    },
    assetsInclude: ['**/*.glb', '**/*.gltf', '**/*.fbx', '**/*.obj'],
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'legacy-smart-tv-css',
        apply: 'build',
        generateBundle(_options, bundle) {
          for (const item of Object.values(bundle)) {
            if (
              item.type === 'asset' &&
              item.fileName.endsWith('.css') &&
              typeof item.source === 'string'
            ) {
              item.source = transformCssForLegacySmartTv(item.source);
            }
          }
        },
      },
      VitePWA({
        registerType: 'autoUpdate',
        devOptions: {
          enabled: false,
          type: 'module',
        },
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-192x192.png',
          'pwa-maskable-512x512.png',
          'wallpapers/*.jpg',
          'world-map/atlas.json',
        ],
        manifest: {
          id: '/',
          name: 'City Online',
          short_name: 'City Online',
          description: 'City Online Multiplayer — 3D open-world driving, car customization, and online multiplayer.',
          start_url: '/',
          scope: '/',
          display: 'fullscreen',
          display_override: ['fullscreen', 'standalone'],
          orientation: 'landscape',
          background_color: '#121212',
          theme_color: '#121212',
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
            'wallpapers/*.jpg',
            'world-map/atlas.json',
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
              urlPattern: ({ url }) => /^\/audio\//.test(url.pathname),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'garage-audio-assets-v2',
                networkTimeoutSeconds: 2,
                expiration: {
                  maxEntries: 250,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: ({ url }) =>
                /^\/(wallpapers|models|draco|hud|luts|assets|nyc|miami|ocean-drive|opengeoworld|openworld|sfmap|world-map)\//.test(
                  url.pathname,
                ),
              handler: 'CacheFirst',
              options: {
                cacheName: 'garage-static-assets-v2',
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
      {
        name: 'dev-tv-pairing-relay',
        apply: 'serve',
        configureServer(server) {
          type RelayClient = {
            clientId: string;
            res: import('http').ServerResponse;
          };
          const rooms = new Map<string, Set<RelayClient>>();

          server.middlewares.use('/__tv_relay', (req, res, next) => {
            const url = new URL(req.url || '/', 'http://localhost');
            const code = (url.searchParams.get('code') || '')
              .toUpperCase()
              .replace(/[^A-Z0-9]/g, '')
              .slice(0, 6);

            if (!code) {
              res.statusCode = 400;
              res.end('Missing code');
              return;
            }

            if (req.method === 'GET') {
              const clientId = url.searchParams.get('clientId') || `c_${Date.now()}`;
              res.writeHead(200, {
                'Content-Type': 'text/event-stream',
                'Cache-Control': 'no-cache, no-transform',
                Connection: 'keep-alive',
              });
              res.write(': connected\n\n');

              const client: RelayClient = { clientId, res };
              let set = rooms.get(code);
              if (!set) {
                set = new Set();
                rooms.set(code, set);
              }
              set.add(client);

              const keepAlive = setInterval(() => {
                try {
                  res.write(': ping\n\n');
                } catch {
                  // Ignore closed stream
                }
              }, 15_000);

              req.on('close', () => {
                clearInterval(keepAlive);
                set?.delete(client);
                if (set && set.size === 0) {
                  rooms.delete(code);
                }
              });
              return;
            }

            if (req.method === 'POST') {
              let body = '';
              req.on('data', (chunk) => {
                body += chunk;
                if (body.length > 131_072) {
                  res.statusCode = 413;
                  res.end('Payload too large');
                }
              });
              req.on('end', () => {
                try {
                  const parsed = JSON.parse(body || '{}') as {
                    senderId?: string;
                    event?: string;
                    payload?: unknown;
                  };
                  const set = rooms.get(code);
                  if (set) {
                    const frame = `data: ${JSON.stringify({
                      event: parsed.event || 'msg',
                      payload: parsed.payload ?? null,
                    })}\n\n`;
                    for (const peer of set) {
                      if (parsed.senderId && peer.clientId === parsed.senderId) continue;
                      try {
                        peer.res.write(frame);
                      } catch {
                        // Ignore broken peer
                      }
                    }
                  }
                  res.statusCode = 200;
                  res.setHeader('Content-Type', 'application/json');
                  res.end('{"ok":true}');
                } catch {
                  res.statusCode = 400;
                  res.end('Invalid JSON');
                }
              });
              return;
            }

            next();
          });
        },
      },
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
