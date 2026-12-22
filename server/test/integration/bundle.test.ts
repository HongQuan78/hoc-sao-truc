/**
 * The built API (dist/main.js) against a real Postgres (story 39 matrix):
 * fresh database, restart, missing env, database unreachable.
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  appliedMigrationCount,
  freePort,
  journalEntryCount,
  jsonLines,
  resetDatabase,
  runBundleToExit,
  startBundle,
  type RunningBundle,
} from './harness';

// Windows has no SIGTERM delivery: kill() terminates the child outright, so a
// graceful exit 0 can only be asserted on POSIX (CI runs on Linux).
const gracefulSignals = process.platform !== 'win32';

let running: RunningBundle | undefined;

afterEach(async () => {
  await running?.stop().catch(() => {});
  running = undefined;
});

async function expectHealthy(bundle: RunningBundle): Promise<void> {
  const response = await fetch(`${bundle.baseUrl}/api/v1/health`, { signal: AbortSignal.timeout(2_000) });
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.json()).toEqual({ status: 'ok' });
}

async function expectStops(bundle: RunningBundle): Promise<void> {
  const exit = await bundle.stop();
  if (gracefulSignals) expect(exit, bundle.stderr()).toEqual({ code: 0, signal: null });
}

describe('bundle against Postgres', () => {
  beforeAll(async () => {
    await resetDatabase();
  });

  it('applies the migrations on a fresh database and answers health', async () => {
    running = await startBundle();
    await expectHealthy(running);
    expect(await appliedMigrationCount()).toBe(journalEntryCount());
    await expectStops(running);
  });

  it('restarts on the same database without re-applying migrations', async () => {
    const first = await startBundle();
    running = first;
    await expectStops(first);

    running = await startBundle();
    await expectHealthy(running);
    expect(await appliedMigrationCount()).toBe(journalEntryCount());
    await expectStops(running);
  });
});

describe('bundle start-up failures', () => {
  it('exits 1 naming DATABASE_URL when it is missing', async () => {
    const port = await freePort();
    const exit = await runBundleToExit({
      PUBLIC_ORIGIN: `http://127.0.0.1:${port}`,
      HOST: '127.0.0.1',
      PORT: String(port),
      DATABASE_URL: undefined,
    });
    expect(exit.code).toBe(1);
    expect(exit.stderr).toContain('DATABASE_URL');
    expect(jsonLines(exit.stderr)).toContainEqual(expect.objectContaining({ level: 60, variable: 'DATABASE_URL' }));
  });

  it('exits 1 when the database is unreachable', async () => {
    const port = await freePort();
    const closedPort = await freePort();
    const exit = await runBundleToExit({
      PUBLIC_ORIGIN: `http://127.0.0.1:${port}`,
      HOST: '127.0.0.1',
      PORT: String(port),
      DATABASE_URL: `postgres://nobody:nothing@127.0.0.1:${closedPort}/nothing`,
    });
    expect(exit.code).toBe(1);
    expect(jsonLines(exit.stderr)).toContainEqual(expect.objectContaining({ level: 60, msg: 'startup failed (migrations or listen)' }));
  });
});
