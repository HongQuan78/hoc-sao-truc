/**
 * The health endpoint contract (AD-22). `core/api` holds every `/api/v1` path
 * and payload type, shared by the server and (from story 42) `adapters/remote`.
 */
export const HEALTH_PATH = '/api/v1/health';

/** 200 body. When the database is unreachable the server answers 503 with `ApiErrorBody` (`db.unavailable`). */
export type HealthResponse = { readonly status: 'ok' };
