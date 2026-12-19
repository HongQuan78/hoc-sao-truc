/**
 * API entry point, bundled by esbuild to dist/main.js (AD-24). The only file
 * that connects to Postgres. `migrationsFolder` resolves to server/drizzle
 * from both src/ and dist/.
 */
import { fileURLToPath } from 'node:url';
import { buildApp } from './app';
import { ConfigError } from './config';
import { connect, ping } from './db/client';
import { runMigrations } from './db/migrate';
import { seedDevData } from './db/seed';
import { start, type Started } from './start';

/** A pino-shaped JSON line for failures before the Fastify logger exists. */
function logFatal(msg: string, extra: Record<string, unknown> = {}): void {
  process.stderr.write(`${JSON.stringify({ level: 60, time: Date.now(), msg, ...extra })}\n`);
}

/** Error name, message and cause chain (drizzle wraps the pg error as `cause`). Never a query's params. */
function describe(err: unknown): unknown {
  if (!(err instanceof Error)) return String(err);
  return { type: err.name, message: err.message.split('\nparams:')[0], ...(err.cause === undefined ? {} : { cause: describe(err.cause) }) };
}

let started: Started;
try {
  started = await start({
    env: process.env,
    migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)),
    connect,
    migrate: runMigrations,
    seed: seedDevData,
    ping,
    buildApp,
  });
} catch (err) {
  if (err instanceof ConfigError) {
    logFatal(`config: ${err.message}`, { variable: err.variable });
  } else {
    logFatal('startup failed (migrations or listen)', { err: describe(err) });
  }
  process.exit(1);
}

let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    if (stopping) return;
    stopping = true;
    started.app.log.info({ signal }, 'shutting down');
    started.close().then(
      () => process.exit(0),
      (err: unknown) => {
        started.app.log.error({ err }, 'shutdown failed');
        process.exit(1);
      },
    );
  });
}
