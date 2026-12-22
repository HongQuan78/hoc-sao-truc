/**
 * Integration harness (story 39, AD-23, AD-24): runs the built bundle
 * `dist/main.js` (the image's entry point) as a child process against the
 * Postgres named by TEST_DATABASE_URL. Stories 40–48 add their API tests on top
 * of `startBundle`, `withDb` and `resetDatabase`.
 *
 * The test database is wiped by `resetDatabase`: never point
 * TEST_DATABASE_URL at a database you want to keep.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

export const BUNDLE_PATH = fileURLToPath(new URL('../../dist/main.js', import.meta.url));
const JOURNAL_PATH = fileURLToPath(new URL('../../drizzle/meta/_journal.json', import.meta.url));

const STARTUP_TIMEOUT_MS = 30_000;
const EXIT_TIMEOUT_MS = 15_000;

/** The test database URL; throws naming TEST_DATABASE_URL when it is unset (never skip). */
export function requireTestDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      'TEST_DATABASE_URL is not set. Integration tests need a throwaway Postgres (the tests wipe it), e.g. the README recipe: ' +
        'TEST_DATABASE_URL=postgres://flutepractice:flutepractice-ci-only@127.0.0.1:55432/flutepractice_test npm run server:integration',
    );
  }
  return url;
}

/** Number of migrations drizzle-kit generated (server/drizzle/meta/_journal.json). */
export function journalEntryCount(): number {
  const journal = JSON.parse(readFileSync(JOURNAL_PATH, 'utf8')) as { entries: unknown[] };
  return journal.entries.length;
}

/** A TCP port that was free a moment ago (bound to port 0, then released). */
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

/** Variables the bundle reads (server/src/config.ts); stripped from the inherited env so only the test's values apply. */
const CONFIG_VARIABLES = ['PUBLIC_ORIGIN', 'DATABASE_URL', 'HOST', 'PORT', 'LOG_LEVEL', 'SEED_DEV_DATA', 'AUTH_SECRET', 'SMTP_URL', 'MAIL_FROM', 'NODE_ENV'] as const;

/** `undefined` removes a variable. */
export type BundleEnv = Readonly<Record<string, string | undefined>>;

function childEnv(overrides: BundleEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of CONFIG_VARIABLES) delete env[name];
  delete env.TEST_DATABASE_URL;
  for (const [name, value] of Object.entries(overrides)) {
    if (value === undefined) delete env[name];
    else env[name] = value;
  }
  return env;
}

/** The env of a healthy start on `port`: the test database, loopback only, quiet logs. */
export function defaultBundleEnv(port: number): Record<string, string> {
  return {
    PUBLIC_ORIGIN: `http://127.0.0.1:${port}`,
    DATABASE_URL: requireTestDatabaseUrl(),
    HOST: '127.0.0.1',
    PORT: String(port),
    LOG_LEVEL: 'warn',
    SEED_DEV_DATA: 'false',
    AUTH_SECRET: 'integration-test-secret-0123456789-abcdef',
    // Nothing listens there: tests that read mail pass their sink's URL.
    SMTP_URL: 'smtp://127.0.0.1:9',
    MAIL_FROM: 'Gió Trúc <no-reply@example.com>',
  };
}

export type Exit = { readonly code: number | null; readonly signal: NodeJS.Signals | null };

export type BundleProcess = {
  readonly child: ChildProcess;
  readonly baseUrl: string;
  /** Everything written to stdout and stderr so far. */
  stdout(): string;
  stderr(): string;
  /** Resolves when the process exits (immediately if it already has). */
  exited: Promise<Exit>;
};

function spawnBundle(env: BundleEnv, port: number): BundleProcess {
  const child = spawn(process.execPath, [BUNDLE_PATH], { env: childEnv(env), stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  let err = '';
  child.stdout?.setEncoding('utf8').on('data', (chunk: string) => (out += chunk));
  child.stderr?.setEncoding('utf8').on('data', (chunk: string) => (err += chunk));
  const exited = new Promise<Exit>((resolve, reject) => {
    child.once('error', reject);
    // 'close', not 'exit': stdout/stderr have drained by then.
    child.once('close', (code, signal) => resolve({ code, signal }));
  });
  return { child, baseUrl: `http://127.0.0.1:${port}`, stdout: () => out, stderr: () => err, exited };
}

function timeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} did not happen within ${ms} ms`)), ms);
  });
  return Promise.race([promise, expired]).finally(() => clearTimeout(timer));
}

/** Runs the bundle with exactly `env` (merged over the inherited env) and waits for it to exit by itself. */
export async function runBundleToExit(env: BundleEnv): Promise<Exit & { stderr: string; stdout: string }> {
  const bundle = spawnBundle(env, 0);
  try {
    const exit = await timeout(bundle.exited, EXIT_TIMEOUT_MS, 'bundle exit');
    return { ...exit, stderr: bundle.stderr(), stdout: bundle.stdout() };
  } finally {
    if (bundle.child.exitCode === null && bundle.child.signalCode === null) bundle.child.kill('SIGKILL');
  }
}

export type RunningBundle = BundleProcess & {
  /** SIGTERM, then the exit. Fails if the process does not stop in time. */
  stop(): Promise<Exit>;
};

/**
 * Starts the bundle on a free port with `defaultBundleEnv` (plus `overrides`)
 * and resolves once `GET /api/v1/health` answers 200. Rejects with the
 * process output if it exits or never gets healthy.
 */
export async function startBundle(overrides: BundleEnv = {}): Promise<RunningBundle> {
  const port = await freePort();
  const bundle = spawnBundle({ ...defaultBundleEnv(port), ...overrides }, port);
  let exitedEarly: Exit | undefined;
  void bundle.exited.then((exit) => (exitedEarly = exit), () => {});

  const stop = async (): Promise<Exit> => {
    if (bundle.child.exitCode !== null || bundle.child.signalCode !== null) return bundle.exited;
    bundle.child.kill('SIGTERM');
    try {
      return await timeout(bundle.exited, EXIT_TIMEOUT_MS, 'bundle shutdown after SIGTERM');
    } catch (err) {
      bundle.child.kill('SIGKILL');
      throw err;
    }
  };

  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  for (;;) {
    if (exitedEarly) {
      throw new Error(`bundle exited during start-up (code ${exitedEarly.code}, signal ${exitedEarly.signal}):\n${bundle.stderr()}${bundle.stdout()}`);
    }
    try {
      const response = await fetch(`${bundle.baseUrl}/api/v1/health`, { signal: AbortSignal.timeout(2_000) });
      if (response.status === 200) return { ...bundle, stop };
    } catch {
      // Not listening yet.
    }
    if (Date.now() > deadline) {
      await stop().catch(() => {});
      throw new Error(`bundle was not healthy within ${STARTUP_TIMEOUT_MS} ms:\n${bundle.stderr()}${bundle.stdout()}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

/** Runs `fn` with a client connected to the test database, then disconnects. */
export async function withDb<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: requireTestDatabaseUrl() });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** Drops everything the API created (the `drizzle` and `public` schemas), leaving an empty database. */
export async function resetDatabase(): Promise<void> {
  await withDb(async (client) => {
    await client.query('DROP SCHEMA IF EXISTS drizzle CASCADE');
    await client.query('DROP SCHEMA IF EXISTS public CASCADE');
    await client.query('CREATE SCHEMA public');
  });
}

/** Rows in `drizzle.__drizzle_migrations`, the migrations the API has applied. */
export async function appliedMigrationCount(): Promise<number> {
  return withDb(async (client) => {
    const result = await client.query<{ count: string }>('SELECT count(*)::text AS count FROM drizzle.__drizzle_migrations');
    return Number(result.rows[0]?.count);
  });
}

/** The JSON log lines in `output`; other lines are ignored. */
export function jsonLines(output: string): Record<string, unknown>[] {
  return output
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('{'))
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as Record<string, unknown>];
      } catch {
        return [];
      }
    });
}
