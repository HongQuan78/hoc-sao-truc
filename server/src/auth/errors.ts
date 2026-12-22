import type { ErrorCode } from '../../../src/core/errors';

export type AuthFailure = { readonly status: number; readonly code: ErrorCode };

/** Better Auth's error codes → ours (AD-22: a code, never display text). */
const BY_CODE: Record<string, AuthFailure> = {
  INVALID_EMAIL_OR_PASSWORD: { status: 401, code: 'auth.invalidCredentials' },
  EMAIL_NOT_VERIFIED: { status: 403, code: 'auth.unverified' },
  INVALID_TOKEN: { status: 400, code: 'auth.linkExpired' },
  TOKEN_EXPIRED: { status: 400, code: 'auth.linkExpired' },
  USER_NOT_FOUND: { status: 400, code: 'auth.linkExpired' },
  INVALID_PASSWORD: { status: 400, code: 'auth.wrongPassword' },
  CREDENTIAL_ACCOUNT_NOT_FOUND: { status: 400, code: 'auth.wrongPassword' },
  INVALID_ORIGIN: { status: 403, code: 'auth.foreignOrigin' },
  MISSING_OR_NULL_ORIGIN: { status: 403, code: 'auth.foreignOrigin' },
};

/** Any non-2xx Better Auth answer as one of our codes; an unknown one falls back on its status. */
export function mapAuthError(status: number, betterAuthCode: string | null): AuthFailure {
  const known = betterAuthCode === null ? undefined : BY_CODE[betterAuthCode];
  if (known) return known;
  if (status === 429) return { status, code: 'auth.rateLimited' };
  if (status === 401) return { status, code: 'auth.required' };
  if (status === 403) return { status, code: 'auth.foreignOrigin' };
  if (status >= 400 && status < 500) return { status: 400, code: 'auth.invalidInput' };
  return { status: 500, code: 'api.failed' };
}
