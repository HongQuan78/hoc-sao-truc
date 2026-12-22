/**
 * `/api/auth/*` (AD-17, AD-22). An allowlist in front of Better Auth: only
 * these endpoints exist, each passes on only the fields it names, and each
 * answers with a `core/api/auth` payload. Better Auth's own bodies carry the
 * session token, so they are never forwarded; its errors become `{ code }`.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  AUTH_PATHS,
  AUTH_RESULT_PARAM,
  isValidDisplayName,
  isValidEmail,
  isValidPassword,
  parseAuthUser,
  PASSWORD_MAX,
  safeCallback,
  type AuthLinkResult,
  type AuthOkResponse,
  type AuthUserResponse,
  type SessionResponse,
} from '../../../src/core/api/auth';
import type { ApiErrorBody } from '../../../src/core/api/errors';
import type { ErrorCode } from '../../../src/core/errors';
import type { Language } from '../../../src/core/schemas';
import type { Auth, AuthCall, AuthReply } from '../auth';
import { mapAuthError } from '../auth/errors';
import { describeError } from '../log';

type Fields = Readonly<Record<string, unknown>>;

const fieldsOf = (body: unknown): Fields => (typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Fields) : {});
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const emailOf = (fields: Fields): string => text(fields.email).trim().toLowerCase();
const langOf = (fields: Fields): Language => (fields.lang === 'en' ? 'en' : 'vi');

function fail(reply: FastifyReply, status: number, code: ErrorCode): FastifyReply {
  const body: ApiErrorBody = { code };
  return reply.code(status).send(body);
}

const invalid = (reply: FastifyReply) => fail(reply, 400, 'auth.invalidInput');

export function authRoutes(app: FastifyInstance, auth: Auth, publicOrigin: string): void {
  // Its own scope, so the error handler covers these routes only (story 42 maps the rest).
  void app.register(async (scope) => {
    scope.setErrorHandler((err, request, reply) => {
      const status = (err as { statusCode?: number }).statusCode ?? 500;
      if (status >= 500) request.log.error({ err: describeError(err) }, 'auth route failed');
      const failure = mapAuthError(status, null);
      // Fastify's own refusals (413, 415, bad JSON) keep their status.
      return fail(reply, status, failure.code);
    });

    /** Calls Better Auth and forwards its cookies. Pre-session endpoints leave the cookie out, so an old session never changes their answer. */
    async function call(request: FastifyRequest, reply: FastifyReply, input: Pick<AuthCall, 'method' | 'path' | 'query' | 'body' | 'lang'>, withSession = false): Promise<AuthReply> {
      const result = await auth.call({
        ...input,
        ip: request.ip,
        userAgent: request.headers['user-agent'],
        ...(withSession ? { cookie: request.headers.cookie } : {}),
      });
      if (result.setCookie.length > 0) reply.header('set-cookie', result.setCookie);
      return result;
    }

    /** The mapped error when Better Auth refused, else null. */
    function refusal(reply: FastifyReply, result: AuthReply): FastifyReply | null {
      if (result.status >= 200 && result.status < 300) return null;
      const { status, code } = mapAuthError(result.status, text(fieldsOf(result.body).code) || null);
      if (status === 429 && result.retryAfter !== null) reply.header('retry-after', result.retryAfter);
      return fail(reply, status, code);
    }

    const done = (reply: FastifyReply) => {
      const body: AuthOkResponse = { ok: true };
      return reply.code(200).send(body);
    };

    const signedIn = (reply: FastifyReply, value: unknown) => {
      const user = parseAuthUser(value);
      if (!user) return fail(reply, 500, 'api.failed');
      const body: AuthUserResponse = { user };
      return reply.code(200).send(body);
    };

    scope.post(AUTH_PATHS.signUp, async (request, reply) => {
      const fields = fieldsOf(request.body);
      const [name, email, password] = [text(fields.name).trim(), emailOf(fields), text(fields.password)];
      if (!isValidDisplayName(name) || !isValidEmail(email) || !isValidPassword(password)) return invalid(reply);
      const result = await call(request, reply, { method: 'POST', path: AUTH_PATHS.signUp, body: { name, email, password }, lang: langOf(fields) });
      return refusal(reply, result) ?? done(reply);
    });

    scope.post(AUTH_PATHS.signIn, async (request, reply) => {
      const fields = fieldsOf(request.body);
      const [email, password] = [emailOf(fields), text(fields.password)];
      if (email === '' || password === '') return invalid(reply);
      // Can't belong to any account: the same answer as a wrong password.
      if (!isValidEmail(email) || password.length > PASSWORD_MAX) return fail(reply, 401, 'auth.invalidCredentials');
      const result = await call(request, reply, { method: 'POST', path: AUTH_PATHS.signIn, body: { email, password } });
      return refusal(reply, result) ?? signedIn(reply, fieldsOf(result.body).user);
    });

    scope.post(AUTH_PATHS.signOut, async (request, reply) => {
      const result = await call(request, reply, { method: 'POST', path: AUTH_PATHS.signOut, body: {} }, true);
      return refusal(reply, result) ?? done(reply);
    });

    scope.get(AUTH_PATHS.session, async (request, reply) => {
      const result = await call(request, reply, { method: 'GET', path: AUTH_PATHS.session }, true);
      // The session vanished between the read and its refresh: that is "no session", not an error.
      if (result.status !== 401) {
        const refused = refusal(reply, result);
        if (refused) return refused;
      }
      const body: SessionResponse = { user: result.status === 401 ? null : parseAuthUser(fieldsOf(result.body).user) };
      return reply.code(200).send(body);
    });

    for (const path of [AUTH_PATHS.resendVerification, AUTH_PATHS.requestReset]) {
      scope.post(path, async (request, reply) => {
        const fields = fieldsOf(request.body);
        const email = emailOf(fields);
        if (!isValidEmail(email)) return invalid(reply);
        const result = await call(request, reply, { method: 'POST', path, body: { email }, lang: langOf(fields) });
        return refusal(reply, result) ?? done(reply);
      });
    }

    scope.post(AUTH_PATHS.resetPassword, async (request, reply) => {
      const fields = fieldsOf(request.body);
      const [token, newPassword] = [text(fields.token), text(fields.newPassword)];
      if (!isValidPassword(newPassword)) return invalid(reply);
      if (token === '') return fail(reply, 400, 'auth.linkExpired');
      const result = await call(request, reply, { method: 'POST', path: AUTH_PATHS.resetPassword, body: { token, newPassword } });
      return refusal(reply, result) ?? signedIn(reply, result.resetUser);
    });

    scope.post(AUTH_PATHS.updateProfile, async (request, reply) => {
      const name = text(fieldsOf(request.body).name).trim();
      if (!isValidDisplayName(name)) return invalid(reply);
      const result = await call(request, reply, { method: 'POST', path: AUTH_PATHS.updateProfile, body: { name } }, true);
      return refusal(reply, result) ?? done(reply);
    });

    scope.post(AUTH_PATHS.changePassword, async (request, reply) => {
      const fields = fieldsOf(request.body);
      const [currentPassword, newPassword] = [text(fields.currentPassword), text(fields.newPassword)];
      if (currentPassword === '' || !isValidPassword(newPassword)) return invalid(reply);
      if (currentPassword.length > PASSWORD_MAX) return fail(reply, 400, 'auth.wrongPassword');
      // Other devices are signed out: a changed password is often a leaked one.
      const body = { currentPassword, newPassword, revokeOtherSessions: true };
      const result = await call(request, reply, { method: 'POST', path: AUTH_PATHS.changePassword, body }, true);
      return refusal(reply, result) ?? done(reply);
    });

    /**
     * The mail link. Always lands in the app, as `/?auth=<result>#/…`: the
     * result sits before the hash, where the app reads and then clears it.
     */
    scope.get(AUTH_PATHS.verifyEmail, async (request, reply) => {
      const query = fieldsOf(request.query);
      const callback = safeCallback(query.callbackURL);
      const land = (result: AuthLinkResult) => {
        // Failures always open sign-in, where "Gửi link mới" is.
        const hash = (result === 'verified' ? callback : '/#/signin').slice(1);
        return reply.redirect(`${publicOrigin}/?${AUTH_RESULT_PARAM}=${result}${hash}`, 302);
      };
      const token = text(query.token);
      if (token === '') return land('expired');
      try {
        const result = await call(request, reply, {
          method: 'GET',
          path: AUTH_PATHS.verifyEmail,
          // Better Auth refuses a relative callback with a hash: hand it the absolute one.
          query: { token, callbackURL: `${publicOrigin}${callback}` },
        });
        if (result.status === 429) return land('rateLimited');
        if (result.status !== 302 || result.location === null) return land('failed');
        return land(new URL(result.location, publicOrigin).searchParams.has('error') ? 'expired' : 'verified');
      } catch (err) {
        request.log.error({ err: describeError(err) }, 'email verification failed');
        return land('failed');
      }
    });
  });
}
