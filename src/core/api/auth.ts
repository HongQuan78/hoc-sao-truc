/**
 * The account API contract (AD-17, AD-22): paths under `/api/auth/*`, payload
 * types and the input rules the web forms and the server both apply. No
 * response ever carries a session token: the session lives in an httpOnly cookie.
 */
import type { Language } from '../schemas';

export const AUTH_BASE_PATH = '/api/auth';

export const AUTH_PATHS = {
  signUp: `${AUTH_BASE_PATH}/sign-up/email`,
  signIn: `${AUTH_BASE_PATH}/sign-in/email`,
  signOut: `${AUTH_BASE_PATH}/sign-out`,
  session: `${AUTH_BASE_PATH}/get-session`,
  resendVerification: `${AUTH_BASE_PATH}/send-verification-email`,
  /** GET, opened from the verification mail; always redirects into the app. */
  verifyEmail: `${AUTH_BASE_PATH}/verify-email`,
  requestReset: `${AUTH_BASE_PATH}/request-password-reset`,
  resetPassword: `${AUTH_BASE_PATH}/reset-password`,
  updateProfile: `${AUTH_BASE_PATH}/update-user`,
  changePassword: `${AUTH_BASE_PATH}/change-password`,
} as const;

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
export const DISPLAY_NAME_MAX = 60;
export const EMAIL_MAX = 254;

/** The signed-in learner, as the client knows them. */
export type AuthUser = { readonly id: string; readonly email: string; readonly name: string };

export type SignUpRequest = { readonly name: string; readonly email: string; readonly password: string; readonly lang: Language };
export type SignInRequest = { readonly email: string; readonly password: string };
/** Resend the verification mail, or ask for a reset mail. */
export type EmailRequest = { readonly email: string; readonly lang: Language };
export type ResetPasswordRequest = { readonly token: string; readonly newPassword: string };
export type UpdateProfileRequest = { readonly name: string };
export type ChangePasswordRequest = { readonly currentPassword: string; readonly newPassword: string };

/** Sign-up, resend, reset request, sign-out, profile and password changes. Same body whether or not an account exists. */
export type AuthOkResponse = { readonly ok: true };
/** Sign-in and reset (which signs in). */
export type AuthUserResponse = { readonly user: AuthUser };
/** `user` is null when there is no session. */
export type SessionResponse = { readonly user: AuthUser | null };

/** `/?auth=<result>#/signin`: how a verification link ended. */
export const AUTH_RESULT_PARAM = 'auth';
export const AUTH_LINK_RESULTS = ['verified', 'expired', 'rateLimited', 'failed'] as const;
export type AuthLinkResult = (typeof AUTH_LINK_RESULTS)[number];

/** Where a mail link or provider may send the learner back to (AD-17). */
const CALLBACK_PATTERN = /^\/#\/[a-z0-9/_-]*$/;
export const DEFAULT_CALLBACK = '/#/library';

/** `value` when it is an allowed callback, else the Library. */
export function safeCallback(value: unknown): string {
  return typeof value === 'string' && CALLBACK_PATTERN.test(value) ? value : DEFAULT_CALLBACK;
}

/** Same shape the server's validator accepts, so a form never passes an address the API refuses. */
const EMAIL_PATTERN = /^(?!\.)(?!.*\.\.)[A-Za-z0-9_'+\-.]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;

export const isValidEmail = (value: string): boolean => value.length <= EMAIL_MAX && EMAIL_PATTERN.test(value);
export const isValidPassword = (value: string): boolean => value.length >= PASSWORD_MIN && value.length <= PASSWORD_MAX;
export const isValidDisplayName = (value: string): boolean => value.trim() !== '' && value.trim().length <= DISPLAY_NAME_MAX;

/** Reads an `AuthUser` out of untrusted JSON, dropping every other field; null when it is not one. */
export function parseAuthUser(value: unknown): AuthUser | null {
  if (typeof value !== 'object' || value === null) return null;
  const { id, email, name } = value as Record<string, unknown>;
  if (typeof id !== 'string' || id === '' || typeof email !== 'string' || typeof name !== 'string') return null;
  return { id, email, name };
}
