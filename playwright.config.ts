/**
 * Playwright harness (spine Testing): Chromium with a fake mic that plays a
 * synthetic WAV once (`%noloop`), against the production build served by
 * `vite preview` (built with `--mode e2e`). Run with `npm run e2e` (which regenerates the WAV first).
 */
import { defineConfig, devices } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const PORT = 4173;
const wav = fileURLToPath(new URL('./src/test-fixtures/pitch/onset-tones.wav', import.meta.url));
const fakeMicArgs = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}%noloop`];

export default defineConfig({
  testDir: './e2e',
  // These need the compose stack: playwright.stack.config.ts.
  testIgnore: '**/e2e/stack/**',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    serviceWorkers: 'block',
    permissions: ['microphone'],
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium-fake-mic',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: { args: fakeMicArgs },
      },
    },
    {
      // Story 16: only the end-to-end success signal also runs on an emulated Android phone (touch, < 768 px).
      name: 'android-chrome',
      testMatch: 'success-signal.spec.ts',
      use: {
        ...devices['Pixel 7'],
        launchOptions: { args: fakeMicArgs },
      },
    },
  ],
  webServer: {
    // `--mode e2e` swaps Wait mode's mic for the scripted `window.__fakePitch` (app/practice/fake-mic.ts).
    command: `npx vite build --mode e2e && npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
