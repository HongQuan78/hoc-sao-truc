/**
 * What may reach the logs (AD-17, AD-22). Errors and requests are reduced to
 * known-safe fields: drizzle puts a query's parameters (tokens, addresses,
 * password hashes) in the message, stack and own properties of its errors, and
 * verification links carry their token in the query string.
 */
export type SafeError = { type: string; message: string; code?: string; stack: string; cause?: SafeError };

/** Everything from drizzle's `params:` line on is a query's values. */
const PARAMS = /\n\s*params:[\s\S]*?(?=\n\s+at |$)/g;

/** Error name, message, code, stack and cause chain, without any query parameter. */
export function describeError(err: unknown, depth = 0): SafeError {
  if (!(err instanceof Error)) return { type: typeof err, message: 'non-error thrown', stack: '' };
  const code = (err as { code?: unknown }).code;
  return {
    type: err.name,
    message: err.message.replace(PARAMS, ''),
    ...(typeof code === 'string' ? { code } : {}),
    stack: (err.stack ?? '').replace(PARAMS, ''),
    ...(err.cause === undefined || depth >= 4 ? {} : { cause: describeError(err.cause, depth + 1) }),
  };
}

/** The request as logged: the path without its query string, and no headers. */
export function describeRequest(request: { method?: string; url?: string; host?: string; ip?: string }): Record<string, unknown> {
  return { method: request.method, url: request.url?.split('?')[0], host: request.host, remoteAddress: request.ip };
}
