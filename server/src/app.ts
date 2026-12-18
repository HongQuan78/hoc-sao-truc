import Fastify, { errorCodes, type FastifyInstance } from 'fastify';
import type { LogLevel } from './config';
import { healthRoutes } from './routes/health';
import { createHealthService } from './services/health';

/** AD-22: every body is capped at 64 KB (score routes get 8 MB in story 42, per route). */
export const BODY_LIMIT_BYTES = 64 * 1024;

export type AppDeps = {
  /** Resolves when the database answers (`db/client.ts` → `ping`). */
  readonly pingDb: () => Promise<void>;
  /** JSON logs at this level (to stdout unless a stream is given), or no logs. */
  readonly logger: { readonly level: LogLevel; readonly stream?: { write(line: string): void } } | false;
};

/** Headers that carry credentials; never logged (the default req serializer omits headers, but a handler may log them). */
const REDACTED = [
  'req.headers.cookie',
  'req.headers.authorization',
  'headers.cookie',
  'headers.authorization',
  'res.headers["set-cookie"]',
];

function hasBody(headers: Record<string, string | string[] | undefined>): boolean {
  const length = headers['content-length'];
  return headers['transfer-encoding'] !== undefined || (length !== undefined && length !== '0');
}

function isJson(contentType: string | undefined): boolean {
  const mediaType = contentType?.split(';')[0]?.trim().toLowerCase();
  return mediaType === 'application/json';
}

/**
 * Builds the Fastify app without listening, so tests drive it with `inject`
 * and no Postgres. main.ts is the only caller that connects and listens.
 */
export function buildApp(deps: AppDeps): FastifyInstance {
  const app = Fastify({
    logger:
      deps.logger === false
        ? false
        : { level: deps.logger.level, redact: { paths: REDACTED, censor: '[redacted]' }, ...(deps.logger.stream ? { stream: deps.logger.stream } : {}) },
    bodyLimit: BODY_LIMIT_BYTES,
    // Caddy is the only client in the stack; it sets X-Forwarded-For.
    trustProxy: true,
  });

  // AD-22: JSON is the only body type. Fastify also registers text/plain by default.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('application/json', { parseAs: 'string', bodyLimit: BODY_LIMIT_BYTES }, app.getDefaultJsonParser('error', 'error'));

  // Reject a non-JSON or oversized body on every path, before routing decides 404 or 405,
  // so no route can forget it. The parser above stays the backstop for chunked bodies.
  // Same errors (and bodies) as the parser's own 415 and 413.
  app.addHook('onRequest', async (request) => {
    if (!hasBody(request.headers)) return;
    const contentType = request.headers['content-type'];
    if (!isJson(contentType)) throw new errorCodes.FST_ERR_CTP_INVALID_MEDIA_TYPE(contentType ?? '');
    const length = Number(request.headers['content-length']);
    if (Number.isFinite(length) && length > BODY_LIMIT_BYTES) throw new errorCodes.FST_ERR_CTP_BODY_TOO_LARGE();
  });

  // AD-22: no /api response is ever cached, errors included.
  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('cache-control', 'no-store');
    return payload;
  });

  healthRoutes(app, createHealthService({ pingDb: deps.pingDb, log: app.log }));

  return app;
}
