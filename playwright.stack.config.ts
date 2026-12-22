/**
 * Playwright against the running compose stack (story 40): `docker compose up --wait`
 * first, then `npm run e2e:stack`. Caddy's certificate is self-signed, hence `ignoreHTTPSErrors`.
 */
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e/stack',
  timeout: 90_000,
  // A retry signs up a new address, so it never meets the first try's account.
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.STACK_URL ?? 'https://localhost:8443',
    ignoreHTTPSErrors: true,
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
});
