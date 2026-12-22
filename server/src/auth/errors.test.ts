import { expect, it } from 'vitest';
import { mapAuthError } from './errors';

it.each([
  [401, 'INVALID_EMAIL_OR_PASSWORD', 401, 'auth.invalidCredentials'],
  [403, 'EMAIL_NOT_VERIFIED', 403, 'auth.unverified'],
  [400, 'INVALID_TOKEN', 400, 'auth.linkExpired'],
  [400, 'INVALID_PASSWORD', 400, 'auth.wrongPassword'],
  [429, null, 429, 'auth.rateLimited'],
  [401, null, 401, 'auth.required'],
  [403, null, 403, 'auth.foreignOrigin'],
  [422, 'SOMETHING_NEW', 400, 'auth.invalidInput'],
  [500, null, 500, 'api.failed'],
  [404, null, 400, 'auth.invalidInput'],
] as const)('%s %s → %s %s', (status, code, expectedStatus, expectedCode) => {
  expect(mapAuthError(status, code)).toEqual({ status: expectedStatus, code: expectedCode });
});
