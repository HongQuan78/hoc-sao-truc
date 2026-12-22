/**
 * The account API over fetch (AD-17, AD-22): every call returns a `Result`,
 * nothing throws. The session cookie is httpOnly, so nothing here sees a token.
 * A request that never got an answer is `network.offline`; an answer that is not
 * ours (static hosting without an API, a proxy error page) is `api.failed`.
 */
import {
  AUTH_PATHS,
  parseAuthUser,
  type AuthUser,
  type ChangePasswordRequest,
  type EmailRequest,
  type ResetPasswordRequest,
  type SignInRequest,
  type SignUpRequest,
  type UpdateProfileRequest,
} from '../../core/api/auth';
import { appError, isErrorCode, type AppError } from '../../core/errors';
import { err, ok, type Result } from '../../core/result';

type Answer<T> = Promise<Result<T, AppError>>;

export type AuthClient = {
  /** The signed-in learner, or null when the server says there is no session. */
  session(): Answer<AuthUser | null>;
  signUp(input: SignUpRequest): Answer<void>;
  signIn(input: SignInRequest): Answer<AuthUser>;
  signOut(): Answer<void>;
  resendVerification(input: EmailRequest): Answer<void>;
  requestReset(input: EmailRequest): Answer<void>;
  /** Sets the password and signs in. */
  resetPassword(input: ResetPasswordRequest): Answer<AuthUser>;
  updateProfile(input: UpdateProfileRequest): Answer<void>;
  changePassword(input: ChangePasswordRequest): Answer<void>;
};

const TIMEOUT_MS = 20_000;

const field = (body: unknown, name: string): unknown => (typeof body === 'object' && body !== null ? (body as Record<string, unknown>)[name] : undefined);

export function createAuthClient(fetchFn: typeof fetch = (input, init) => fetch(input, init)): AuthClient {
  async function call(method: 'GET' | 'POST', path: string, payload: object = {}): Answer<unknown> {
    let response: Response;
    let text: string;
    try {
      response = await fetchFn(path, {
        method,
        credentials: 'same-origin',
        cache: 'no-store',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        ...(method === 'POST' ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) } : {}),
      });
      text = await response.text();
    } catch (e) {
      return err(appError('network.offline', e instanceof Error ? e.name : undefined));
    }
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      body = undefined;
    }
    if (response.ok) return typeof body === 'object' && body !== null ? ok(body) : err(appError('api.failed', `${response.status} not JSON`));
    const code = field(body, 'code');
    if (isErrorCode(code)) return err(appError(code));
    return err(appError(response.status === 429 ? 'auth.rateLimited' : 'api.failed', String(response.status)));
  }

  async function post(path: string, payload?: object): Answer<void> {
    const r = await call('POST', path, payload);
    return r.ok ? ok(undefined) : r;
  }

  async function postForUser(path: string, payload: object): Answer<AuthUser> {
    const r = await call('POST', path, payload);
    if (!r.ok) return r;
    const user = parseAuthUser(field(r.value, 'user'));
    return user ? ok(user) : err(appError('api.failed', 'no user in the answer'));
  }

  return {
    async session() {
      const r = await call('GET', AUTH_PATHS.session);
      if (!r.ok) return r;
      const value = field(r.value, 'user');
      if (value === null) return ok(null);
      const user = parseAuthUser(value);
      // Anything but a clear "no session" is a failed check, never a sign-out.
      return user ? ok(user) : err(appError('api.failed', 'unexpected session answer'));
    },
    signUp: (input) => post(AUTH_PATHS.signUp, input),
    signIn: (input) => postForUser(AUTH_PATHS.signIn, input),
    signOut: () => post(AUTH_PATHS.signOut),
    resendVerification: (input) => post(AUTH_PATHS.resendVerification, input),
    requestReset: (input) => post(AUTH_PATHS.requestReset, input),
    resetPassword: (input) => postForUser(AUTH_PATHS.resetPassword, input),
    updateProfile: (input) => post(AUTH_PATHS.updateProfile, input),
    changePassword: (input) => post(AUTH_PATHS.changePassword, input),
  };
}
