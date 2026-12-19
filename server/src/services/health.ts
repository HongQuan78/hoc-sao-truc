import type { FastifyBaseLogger } from 'fastify';

export type HealthStatus = { readonly ok: true } | { readonly ok: false };

export type HealthService = {
  check(): Promise<HealthStatus>;
};

/** Health is "the database answers". The DB query itself lives in db/ (routes never touch the DB). */
export function createHealthService(deps: { pingDb: () => Promise<void>; log: FastifyBaseLogger }): HealthService {
  return {
    async check() {
      try {
        await deps.pingDb();
        return { ok: true };
      } catch (err) {
        deps.log.warn({ err }, 'health: database ping failed');
        return { ok: false };
      }
    },
  };
}
