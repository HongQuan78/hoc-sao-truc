/**
 * API entry point, bundled by esbuild to dist/main.js (AD-24). The only file
 * that connects to Postgres. `migrationsFolder` resolves to server/drizzle
 * from both src/ and dist/.
 */
import { fileURLToPath } from 'node:url';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { buildApp } from './app';
import { createAuth } from './auth';
import { ConfigError } from './config';
import { connect, ping } from './db/client';
import { runMigrations } from './db/migrate';
import * as schema from './db/schema';
import { seedDevData } from './db/seed';
import { describeError } from './log';
import { createSmtpMailer } from './mail/smtp';
import { start, type Started } from './start';

/** A pino-shaped JSON line for failures before the Fastify logger exists. */
function logFatal(msg: string, extra: Record<string, unknown> = {}): void {
  process.stderr.write(`${JSON.stringify({ level: 60, time: Date.now(), msg, ...extra })}\n`);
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
    createAuth: (db, config, log) =>
      createAuth({
        // Sign-up writes the user and its credentials together, or neither.
        database: drizzleAdapter(db, { provider: 'pg', schema, transaction: true }),
        publicOrigin: config.publicOrigin,
        secret: config.authSecret,
        mailer: createSmtpMailer({ url: config.smtpUrl, from: config.mailFrom }),
        log,
      }),
    buildApp,
  });
} catch (err) {
  if (err instanceof ConfigError) {
    logFatal(`config: ${err.message}`, { variable: err.variable });
  } else {
    logFatal('startup failed (migrations or listen)', { err: describeError(err) });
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
