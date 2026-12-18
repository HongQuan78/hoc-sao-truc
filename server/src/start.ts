import type { FastifyInstance } from 'fastify';
import type { AppDeps } from './app';
import { loadConfig, type Config } from './config';

/** Everything `start` touches, injected so the ordering is testable without Postgres. */
export type StartDeps<D> = {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly migrationsFolder: string;
  connect(databaseUrl: string): { readonly db: D; close(): Promise<void> };
  migrate(db: D, migrationsFolder: string): Promise<void>;
  seed(db: D): Promise<void>;
  ping(db: D): Promise<void>;
  buildApp(deps: AppDeps): FastifyInstance;
};

export type Started = {
  readonly config: Config;
  readonly app: FastifyInstance;
  /** Stops accepting requests, waits for in-flight ones, then closes the pool. */
  close(): Promise<void>;
};

/**
 * config → pool → migrate → seed (if enabled) → app → listen (AD-23: the
 * schema is current before the first request). Any failure rejects after
 * closing the pool; main.ts then exits 1.
 */
export async function start<D>(deps: StartDeps<D>): Promise<Started> {
  const config = loadConfig(deps.env);
  const connection = deps.connect(config.databaseUrl);
  try {
    await deps.migrate(connection.db, deps.migrationsFolder);
    if (config.seedDevData) await deps.seed(connection.db);
    const app = deps.buildApp({ pingDb: () => deps.ping(connection.db), logger: { level: config.logLevel } });
    await app.listen({ host: config.host, port: config.port });
    return {
      config,
      app,
      async close() {
        await app.close();
        await connection.close();
      },
    };
  } catch (err) {
    await connection.close().catch(() => {});
    throw err;
  }
}
