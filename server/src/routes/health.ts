import type { FastifyInstance } from 'fastify';
import type { ApiErrorBody } from '../../../src/core/api/errors';
import { HEALTH_PATH, type HealthResponse } from '../../../src/core/api/health';
import type { HealthService } from '../services/health';

/** `GET /api/v1/health`: 200 `{ status: 'ok' }`, or 503 `{ code: 'db.unavailable' }`. */
export function healthRoutes(app: FastifyInstance, service: HealthService): void {
  app.get(HEALTH_PATH, async (_request, reply) => {
    const status = await service.check();
    if (status.ok) {
      const body: HealthResponse = { status: 'ok' };
      return reply.code(200).send(body);
    }
    const body: ApiErrorBody = { code: 'db.unavailable' };
    return reply.code(503).send(body);
  });
}
