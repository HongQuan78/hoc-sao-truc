/// <reference types="vitest/config" />
import basicSsl from '@vitejs/plugin-basic-ssl';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { apiProxy } from './scripts/dev-proxy.ts';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/** AD-10 precache budget: total precache ≤ 15 MB (checked by scripts/check-bundle.mjs), per file ≤ 5 MB. */
export const MAX_PRECACHE_FILE_BYTES = 5 * 1024 * 1024;

/**
 * Explicit precache globs (AD-10). Fonts ship as woff2 only — the woff
 * fallbacks that @fontsource also emits are never precached.
 * The flute samples (story 7) are matched by extension. Later stories add
 * songs and lessons here.
 */
export const PRECACHE_GLOBS = ['**/*.{js,css,html}', 'assets/*.woff2', 'icons/*.png', 'favicon.svg', 'samples/flute/*.wav'];

export default defineConfig(({ isPreview }) => {
  const isTest = Boolean(process.env.VITEST);
  return {
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
    },
    plugins: [
      react(),
      // HTTPS on `vite --host` so phones and tablets on the LAN get a secure context for the mic.
      !isPreview && !isTest && basicSsl(),
      !isTest &&
        VitePWA({
          registerType: 'prompt',
          injectRegister: false, // registered by app/pwa/register.ts
          includeAssets: [],
          includeManifestIcons: false, // icons are already matched by PRECACHE_GLOBS
          manifest: {
            name: 'Gió Trúc',
            short_name: 'Gió Trúc',
            description: 'Phòng luyện sáo trúc miễn phí, chạy ngay trên trình duyệt.',
            lang: 'vi',
            dir: 'ltr',
            start_url: '/',
            scope: '/',
            display: 'standalone',
            orientation: 'any',
            background_color: '#FFFFFF',
            theme_color: '#FFFFFF',
            icons: [
              { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
              { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
              { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ],
          },
          workbox: {
            globPatterns: PRECACHE_GLOBS,
            maximumFileSizeToCacheInBytes: MAX_PRECACHE_FILE_BYTES,
            navigateFallback: '/index.html',
            // AD-24: /api navigations (auth callbacks, mail links) must reach the server, never the app shell.
            navigateFallbackDenylist: [/^\/api\//],
            cleanupOutdatedCaches: true,
            // No runtime caching: the app makes no cross-origin requests (AD-10).
            runtimeCaching: [],
          },
          devOptions: { enabled: false },
        }),
    ],
    server: {
      host: true,
      // AD-24: one origin in dev too. `npm run dev` proxies /api to the compose API (published on 127.0.0.1:3000).
      proxy: { '/api': apiProxy(process.env) },
    },
    build: {
      target: 'es2022',
      sourcemap: false,
      rolldownOptions: {
        output: {
          // Lazy chunk rules (AD-10): heavy libraries stay in their own chunks so
          // they load only with /song/* and /lesson/* (each screen is React.lazy).
          codeSplitting: {
            groups: [
              { name: 'osmd', test: /[\\/]node_modules[\\/]opensheetmusicdisplay[\\/]/ },
              // Tone.js and its @tonejs helpers, but not @tonejs/midi: that loads only with the Import dialog.
              { name: 'tone', test: /[\\/]node_modules[\\/](tone[\\/]|@tonejs[\\/](?!midi[\\/]))/ },
            ],
          },
        },
      },
    },
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
      setupFiles: ['src/test-setup.ts'],
      alias: { 'virtual:pwa-register': fileURLToPath(new URL('./src/test-pwa-register-stub.ts', import.meta.url)) },
      restoreMocks: true,
    },
  };
});
