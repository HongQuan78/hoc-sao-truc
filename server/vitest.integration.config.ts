import { defineConfig } from 'vitest/config';

/**
 * Integration tests (story 39): the built bundle (dist/main.js) against a real
 * Postgres named by TEST_DATABASE_URL. Run with `npm run server:integration`.
 * `*.unit.test.ts` under test/ run in the unit suite (vitest.config.ts); the
 * rest of test/integration runs here. The root Vitest picks up neither.
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/integration/**/*.test.ts'],
    exclude: ['**/*.unit.test.ts'],
    globalSetup: ['test/integration/global-setup.ts'],
    // One database: files must not race on it.
    fileParallelism: false,
    // Each test starts the bundle as a child process (migrations, listen).
    testTimeout: 60_000,
    hookTimeout: 60_000,
    restoreMocks: true,
  },
});
