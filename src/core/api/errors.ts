import type { ErrorCode } from '../errors';

/**
 * The `/api/v1` error body (AD-22): an error code only, never display text.
 * Route errors (e.g. health's 503) use it today; framework errors (404, 413, 415)
 * still carry Fastify's default shape until story 42 maps every error to it.
 */
export type ApiErrorBody = { readonly code: ErrorCode };
