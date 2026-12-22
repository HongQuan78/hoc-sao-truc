import Fastify, { errorCodes, type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import type { ApiErrorBody } from '../../src/core/api/errors';
import type { Auth } from './auth';
import type { LogLevel } from './config';
import { describeError, describeRequest } from './log';
import { authRoutes } from './routes/auth';
import { healthRoutes } from './routes/health';
import { createHealthService } from './services/health';

/** AD-22: every body is capped at 64 KB (score routes get 8 MB in story 42, per route). */
export const BODY_LIMIT_BYTES = 64 * 1024;

/**
 * Who may name the client IP in `X-Forwarded-For`: loopback and private ranges
 * only, i.e. Caddy in the compose network or the Vite proxy. Caddy replaces the
 * header with the address it saw, so a client cannot choose its own (AD-22).
 */
const TRUSTED_PROXIES = ['loopback', 'linklocal', 'uniquelocal'];

export type AppDeps = {
  /** The only `Origin` a non-GET request may carry (`PUBLIC_ORIGIN`). */
  readonly publicOrigin: string;
  /** Builds the accounts service on the app's logger; the app closes it. */
  readonly createAuth: (log: FastifyBaseLogger) => Auth;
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
        : {
            level: deps.logger.level,
            redact: { paths: REDACTED, censor: '[redacted]' },
            // No query strings (verification tokens) and no query parameters (drizzle errors) in the logs.
            serializers: { req: describeRequest, err: (err: unknown) => describeError(err) },
            ...(deps.logger.stream ? { stream: deps.logger.stream } : {}),
          },
    bodyLimit: BODY_LIMIT_BYTES,
    trustProxy: TRUSTED_PROXIES,
  });

  // AD-22: JSON is the only body type. Fastify also registers text/plain by default.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('application/json', { parseAs: 'string', bodyLimit: BODY_LIMIT_BYTES }, app.getDefaultJsonParser('error', 'error'));

  // AD-22 CSRF: GET never changes data; everything else must come from our own pages.
  // Before the body checks and before routing, so no route can forget it.
  app.addHook('onRequest', async (request, reply) => {
    if (request.method === 'GET' || request.headers.origin === deps.publicOrigin) return;
    const body: ApiErrorBody = { code: 'auth.foreignOrigin' };
    return reply.code(403).send(body);
  });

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

  const auth = deps.createAuth(app.log);
  authRoutes(app, auth, deps.publicOrigin);
  app.addHook('onClose', () => auth.close());

  return app;
}
