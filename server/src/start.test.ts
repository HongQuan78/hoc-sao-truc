import { describe, expect, it, vi } from 'vitest';
import { buildApp } from './app';
import type { Auth } from './auth';
import { ConfigError } from './config';
import { start, type StartDeps } from './start';

const env = {
  PUBLIC_ORIGIN: 'https://localhost:8443',
  DATABASE_URL: 'postgres://u:p@db:5432/app',
  AUTH_SECRET: 'unit-test-secret-0123456789-abcdef',
  SMTP_URL: 'smtp://mail:1025',
  MAIL_FROM: 'no-reply@example.com',
  PORT: '0',
  HOST: '127.0.0.1',
  LOG_LEVEL: 'silent',
};

type FakeDb = { name: 'fake-db' };

function fakes(overrides: Partial<StartDeps<FakeDb>> = {}) {
  const calls: string[] = [];
  const db: FakeDb = { name: 'fake-db' };
  const deps: StartDeps<FakeDb> = {
    env,
    migrationsFolder: '/migrations',
    connect: vi.fn((url: string) => {
      calls.push(`connect ${url}`);
      return {
        db,
        close: async () => {
          calls.push('close pool');
        },
      };
    }),
    migrate: vi.fn(async (_db: FakeDb, folder: string) => {
      calls.push(`migrate ${folder}`);
    }),
    seed: vi.fn(async () => {
      calls.push('seed');
    }),
    ping: vi.fn(async () => {}),
    createAuth: vi.fn((): Auth => ({
      call: async () => {
        throw new Error('not used');
      },
      close: async () => {
        calls.push('close auth');
      },
    })),
    buildApp: (appDeps) => {
      const app = buildApp(appDeps);
      const listen = app.listen.bind(app);
      app.listen = ((opts: Parameters<typeof listen>[0]) => {
        calls.push('listen');
        return listen(opts);
      }) as typeof app.listen;
      return app;
    },
    ...overrides,
  };
  return { calls, db, deps };
}

describe('start', () => {
  it('connects, migrates, then listens', async () => {
    const { calls, deps } = fakes();
    const started = await start(deps);
    expect(calls).toEqual(['connect postgres://u:p@db:5432/app', 'migrate /migrations', 'listen']);
    // The configured HOST and LOG_LEVEL reach the app.
    expect(started.app.server.address()).toMatchObject({ address: '127.0.0.1' });
    expect(started.app.log.level).toBe('silent');
    // Accounts run on the migrated pool with the configured origin.
    expect(deps.createAuth).toHaveBeenCalledWith({ name: 'fake-db' }, expect.objectContaining({ publicOrigin: 'https://localhost:8443' }), started.app.log);
    await started.close();
    expect(calls.slice(-2)).toEqual(['close auth', 'close pool']);
  });

  it('seeds after migrating and before listening when SEED_DEV_DATA=true', async () => {
    const { calls, deps } = fakes({ env: { ...env, SEED_DEV_DATA: 'true' } });
    const started = await start(deps);
    expect(calls).toEqual(['connect postgres://u:p@db:5432/app', 'migrate /migrations', 'seed', 'listen']);
    await started.close();
  });

  it('never listens when a migration fails, and closes the pool', async () => {
    const { calls, deps } = fakes({
      migrate: async () => {
        throw new Error('relation already exists');
      },
    });
    await expect(start(deps)).rejects.toThrow('relation already exists');
    expect(calls).toEqual(['connect postgres://u:p@db:5432/app', 'close pool']);
  });

  it('rejects with a ConfigError naming DATABASE_URL before connecting', async () => {
    const { deps } = fakes({ env: { ...env, DATABASE_URL: undefined } });
    await expect(start(deps)).rejects.toThrow(ConfigError);
    await expect(start(deps)).rejects.toThrow(/DATABASE_URL/);
    expect(deps.connect).not.toHaveBeenCalled();
  });

  it('wires the health route to the database ping', async () => {
    const { db, deps } = fakes();
    const started = await start(deps);
    const res = await started.app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.json()).toEqual({ status: 'ok' });
    expect(deps.ping).toHaveBeenCalledWith(db);
    await started.close();
  });
});
