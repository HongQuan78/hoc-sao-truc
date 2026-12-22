/**
 * Accounts (AD-17): Better Auth with email + password, configured once here.
 * `routes/auth.ts` is the only caller; it decides which endpoints exist and
 * what they answer. Better Auth 1.7 specifics handled here:
 *
 * - it awaits the mail callbacks, which would reveal by timing whether an
 *   account exists, so mails are sent in the background;
 * - `resetPassword` neither verifies the email nor signs in: `onPasswordReset`
 *   and the after-hook do;
 * - its rate limiter is off outside production and reads the IP from a header:
 *   it is always on here, and the header is one only we set, from `request.ip`;
 * - its own logger and error messages can hold addresses, URLs and query
 *   parameters, so it is off and failures are logged through `describeError`.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { createAuthMiddleware, isAPIError } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { betterAuth, type BetterAuthOptions } from 'better-auth/minimal';
import { AUTH_BASE_PATH, AUTH_PATHS, PASSWORD_MAX, PASSWORD_MIN } from '../../../src/core/api/auth';
import type { Language } from '../../../src/core/schemas';
import { describeError } from '../log';
import type { Mail, Mailer } from '../mail/mailer';
import { alreadyRegisteredMail, resetMail, verifyMail } from '../mail/templates';

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const SESSION_SECONDS = 30 * DAY;

/** Set from `request.ip` on every call; a client's own header of this name is never forwarded. */
const CLIENT_IP_HEADER = 'x-client-ip';
const LANGUAGE_HEADER = 'x-app-language';

/**
 * Per client IP and path (AD-22). The window restarts at each allowed request,
 * so "ít phút" in the message is at most these five minutes.
 */
export const RATE_LIMITS = {
  '/sign-in/email': { window: 5 * MINUTE, max: 10 },
  '/sign-up/email': { window: 5 * MINUTE, max: 10 },
  '/send-verification-email': { window: 5 * MINUTE, max: 5 },
  '/request-password-reset': { window: 5 * MINUTE, max: 5 },
  '/reset-password': { window: 5 * MINUTE, max: 10 },
  '/change-password': { window: 5 * MINUTE, max: 10 },
  '/verify-email': { window: 5 * MINUTE, max: 30 },
} as const;

/** The part of the Fastify logger this module uses. */
export type AuthLog = { error(obj: object, msg: string): void };

export type AuthOptions = {
  readonly database: BetterAuthOptions['database'];
  readonly publicOrigin: string;
  readonly secret: string;
  readonly mailer: Mailer;
  readonly log: AuthLog;
};

export type AuthCall = {
  readonly method: 'GET' | 'POST';
  /** One of `AUTH_PATHS`. */
  readonly path: string;
  readonly query?: Readonly<Record<string, string>>;
  readonly body?: Readonly<Record<string, unknown>>;
  /** `request.ip`: already resolved through the trusted proxies. */
  readonly ip: string;
  readonly cookie?: string;
  readonly userAgent?: string;
  readonly lang?: Language;
};

export type AuthReply = {
  readonly status: number;
  /** The parsed JSON body, or null. May hold a session token: never forward it whole. */
  readonly body: unknown;
  readonly setCookie: readonly string[];
  readonly location: string | null;
  readonly retryAfter: string | null;
  /** After a successful password reset: who is now signed in. */
  readonly resetUser: unknown;
};

export type Auth = {
  call(call: AuthCall): Promise<AuthReply>;
  /** Waits for mails still being sent, then closes the mailer. */
  close(): Promise<void>;
};

type ResetUser = { id: string; email: string; name: string };

export function createAuth({ database, publicOrigin, secret, mailer, log }: AuthOptions): Auth {
  const sending = new Set<Promise<void>>();

  /** Sends without awaiting: the response time must not depend on whether a mail goes out. */
  function sendLater(kind: string, mail: Mail): Promise<void> {
    const job = mailer
      .send(mail)
      .catch((err: unknown) => {
        // Only the code: SMTP replies and nodemailer messages can quote the address or the content.
        const code = (err as { code?: unknown } | null)?.code;
        log.error({ mail: kind, code: typeof code === 'string' ? code : 'unknown' }, 'mail not sent');
      })
      .finally(() => sending.delete(job));
    sending.add(job);
    return Promise.resolve();
  }

  const languageOf = (request: Request | undefined): Language => (request?.headers.get(LANGUAGE_HEADER) === 'en' ? 'en' : 'vi');

  /** Carries the user from `onPasswordReset` to the after-hook and to `call`. */
  const resetScope = new AsyncLocalStorage<{ user: ResetUser | null }>();

  const auth = betterAuth({
    appName: 'Gió Trúc',
    baseURL: publicOrigin,
    basePath: AUTH_BASE_PATH,
    secret,
    trustedOrigins: [publicOrigin],
    database,
    telemetry: { enabled: false },
    logger: { disabled: true },
    onAPIError: {
      onError: (err) => {
        // Expected refusals (wrong password, expired link) are answers, not failures.
        if (isAPIError(err) && err.statusCode < 500) return;
        log.error({ err: describeError(err) }, 'auth request failed');
      },
    },
    session: { expiresIn: SESSION_SECONDS, updateAge: DAY },
    rateLimit: { enabled: true, storage: 'memory', window: MINUTE, max: 100, customRules: RATE_LIMITS },
    advanced: {
      cookiePrefix: 'giotruc',
      // Secure whatever PUBLIC_ORIGIN says; httpOnly and SameSite=Lax are Better Auth's defaults, stated so they stay.
      useSecureCookies: true,
      defaultCookieAttributes: { httpOnly: true, secure: true, sameSite: 'lax' },
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
      database: {
        generateId: () => randomUUID(),
        // The check insists on `user.image`, which we leave out on purpose; the integration tests cover the schema.
        validateSchema: false,
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX,
      resetPasswordTokenExpiresIn: HOUR,
      revokeSessionsOnPasswordReset: true,
      onExistingUserSignUp: ({ user }, request) =>
        sendLater('alreadyRegistered', alreadyRegisteredMail(languageOf(request), user.email, `${publicOrigin}/#/signin`)),
      // Better Auth's own link puts the token in a server URL; ours keeps it in the hash, which is never sent.
      sendResetPassword: ({ user, token }, request) =>
        sendLater('reset', resetMail(languageOf(request), user.email, `${publicOrigin}/#/reset?token=${encodeURIComponent(token)}`)),
      onPasswordReset: async ({ user }) => {
        const { internalAdapter, adapter } = await auth.$context;
        // The link reached this mailbox, so the address is proven.
        if (!user.emailVerified) await internalAdapter.updateUser(user.id, { emailVerified: true });
        // Any other reset link still out there stops working too.
        await adapter.deleteMany({
          model: 'verification',
          where: [
            { field: 'value', value: user.id },
            { field: 'identifier', operator: 'starts_with', value: 'reset-password:' },
          ],
        });
        const scope = resetScope.getStore();
        if (scope) scope.user = { id: user.id, email: user.email, name: user.name };
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: false,
      expiresIn: DAY,
      sendVerificationEmail: ({ user, token }, request) => {
        const query = new URLSearchParams({ token, callbackURL: '/#/signin' });
        return sendLater('verify', verifyMail(languageOf(request), user.email, `${publicOrigin}${AUTH_PATHS.verifyEmail}?${query}`));
      },
    },
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== '/reset-password' || isAPIError(ctx.context.returned)) return;
        const user = resetScope.getStore()?.user;
        if (!user) return;
        const fresh = await ctx.context.internalAdapter.findUserById(user.id);
        if (!fresh) return;
        const session = await ctx.context.internalAdapter.createSession(user.id);
        await setSessionCookie(ctx, { session, user: fresh });
      }),
    },
  });

  return {
    async call({ method, path, query, body, ip, cookie, userAgent, lang }) {
      const url = new URL(path, publicOrigin);
      for (const [name, value] of Object.entries(query ?? {})) url.searchParams.set(name, value);
      // Built from scratch: nothing the client sent gets through unless it is named here.
      const headers = new Headers({ origin: publicOrigin, [CLIENT_IP_HEADER]: ip });
      if (cookie !== undefined) headers.set('cookie', cookie);
      if (userAgent !== undefined) headers.set('user-agent', userAgent);
      if (lang !== undefined) headers.set(LANGUAGE_HEADER, lang);
      if (body !== undefined) headers.set('content-type', 'application/json');
      const request = new Request(url, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

      const scope: { user: ResetUser | null } = { user: null };
      const response = await resetScope.run(scope, () => auth.handler(request));
      const text = await response.text();
      let parsed: unknown = null;
      try {
        parsed = text === '' ? null : JSON.parse(text);
      } catch {
        // Not JSON (a bare 404 or 500): the status says enough.
      }
      return {
        status: response.status,
        body: parsed,
        setCookie: response.headers.getSetCookie(),
        location: response.headers.get('location'),
        retryAfter: response.headers.get('x-retry-after'),
        resetUser: scope.user,
      };
    },
    async close() {
      await Promise.allSettled(sending);
      mailer.close();
    },
  };
}
