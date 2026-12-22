/**
 * The session calls (AD-8, AD-17). Only signing in and out (here, or the server
 * ending the session) change `lastSignedIn`; only signing in and out post a mode
 * switch, which makes the other tabs reload. The check at boot never blocks the
 * app, and a check that fails changes nothing: it runs again when the
 * browser is back online.
 */
import { navigate } from 'wouter/use-hash-location';
import { createAuthClient, type AuthClient } from '../../adapters/auth/client';
import { AUTH_LINK_RESULTS, AUTH_RESULT_PARAM, type AuthLinkResult, type AuthUser } from '../../core/api/auth';
import type { AppError } from '../../core/errors';
import { ok, type Result } from '../../core/result';
import { data } from '../data';
import { recordErrorCode } from '../error-boundary/diagnostics';
import { t } from '../i18n';
import { isOnlineNow } from '../network/snapshot';
import { DEFAULT_PATH, isAuthPath, ROUTES } from '../router/routes';
import { hydrateUserData } from '../storage/boot';
import { useDeviceSettingsStore } from '../stores/device-settings-store';
import { useSettingsStore } from '../stores/settings-store';
import { toast } from '../toast/toast-store';
import { useAuthStore } from './store';

const SIGN_OUT_KEY = 'sign-out';
const SESSION_GONE_KEY = 'session-gone';

let client: AuthClient = createAuthClient();

/** Bumped by every sign-in and sign-out, so a check that was already on its way is dropped. */
let generation = 0;

type Answer<T> = Promise<Result<T, AppError>>;

const language = () => useSettingsStore.getState().settings.language;

function noted<T>(r: Result<T, AppError>): Result<T, AppError> {
  if (!r.ok) recordErrorCode(r.error.code);
  return r;
}

/**
 * Until story 42 an account uses the same IndexedDB adapters as a guest. The
 * stores already show those rows, except after an offline start (`unknown`), which ran on defaults.
 */
async function enterGuestAdapters(userId: string | null, tellOtherTabs: boolean): Promise<void> {
  const fromUnknown = data.mode() === 'unknown';
  if (tellOtherTabs) data.switchMode('guest', userId);
  else if (fromUnknown || (userId === null && data.epoch().userId !== null)) data.settleMode('guest', userId);
  if (fromUnknown) await hydrateUserData();
}

/** After sign-in or reset. The sign-in screens leave by themselves once the status changes (`leaveAuthScreens`). */
async function signedInAs(user: AuthUser): Promise<void> {
  generation++;
  toast.dismissKey(SESSION_GONE_KEY);
  await useDeviceSettingsStore.getState().update({ lastSignedIn: true });
  await enterGuestAdapters(user.id, true);
  useAuthStore.setState({ status: 'signedIn', user, prompt: null });
}

/** The server says there is no session: a guest again. The learner hears about it only if this device was signed in. */
async function sessionGone(): Promise<void> {
  const wasSignedIn = useAuthStore.getState().status === 'signedIn' || useDeviceSettingsStore.getState().device.lastSignedIn;
  if (wasSignedIn) await useDeviceSettingsStore.getState().update({ lastSignedIn: false });
  await enterGuestAdapters(null, false);
  useAuthStore.setState({ status: 'signedOut', user: null });
  if (!wasSignedIn) return;
  toast.show({
    key: SESSION_GONE_KEY,
    tone: 'offline',
    message: t('auth.sessionGone'),
    action: { label: t('auth.signIn'), run: () => navigate(ROUTES.signin) },
  });
}

/** Asks the server who is signed in. Skipped while offline: the answer can't come, and the `online` event asks again. */
export async function checkSession(): Promise<void> {
  if (!isOnlineNow()) return;
  const asked = generation;
  const r = noted(await client.session());
  if (asked !== generation || !r.ok) return;
  if (r.value === null) return sessionGone();
  useAuthStore.setState({ status: 'signedIn', user: r.value, prompt: null });
  await enterGuestAdapters(r.value.id, false);
}

/** Starts the session check, once the device settings are read, and repeats an unanswered one when back online. Returns the stop function. */
export function startSession(): () => void {
  const onOnline = () => {
    if (useAuthStore.getState().status === 'unanswered') void checkSession();
  };
  window.addEventListener('online', onOnline);
  void checkSession();
  return () => window.removeEventListener('online', onOnline);
}

/**
 * Takes `?auth=<result>`, how the server ended a verification link, out of the
 * address into the store. It sits before the hash; runs before the first render.
 */
export function takeLinkResult(): void {
  const url = new URL(window.location.href);
  const value = url.searchParams.get(AUTH_RESULT_PARAM);
  if (value === null) return;
  url.searchParams.delete(AUTH_RESULT_PARAM);
  history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
  if ((AUTH_LINK_RESULTS as readonly string[]).includes(value)) useAuthStore.setState({ linkResult: value as AuthLinkResult });
}

export const signUp = async (input: { name: string; email: string; password: string }): Answer<void> => noted(await client.signUp({ ...input, lang: language() }));

export async function signIn(input: { email: string; password: string }): Answer<void> {
  const r = noted(await client.signIn(input));
  if (!r.ok) return r;
  await signedInAs(r.value);
  return ok(undefined);
}

export const resendVerification = async (email: string): Answer<void> => noted(await client.resendVerification({ email, lang: language() }));

export const requestReset = async (email: string): Answer<void> => noted(await client.requestReset({ email, lang: language() }));

/** Sets a new password from a mailed link; the learner is signed in afterwards. */
export async function resetPassword(input: { token: string; newPassword: string }): Answer<void> {
  const r = noted(await client.resetPassword(input));
  if (!r.ok) return r;
  await signedInAs(r.value);
  return ok(undefined);
}

/** Signs out and opens the Library as a guest. Without an answer from the server the learner stays signed in and is told why. */
export async function signOut(): Promise<void> {
  const r = noted(await client.signOut());
  if (!r.ok) {
    const offline = r.error.code === 'network.offline';
    toast.show({
      key: SIGN_OUT_KEY,
      tone: offline ? 'offline' : 'error',
      message: t('auth.signOutFailed.title'),
      detail: t(offline ? 'auth.signOutFailed.offline' : 'auth.signOutFailed.other'),
    });
    return;
  }
  generation++;
  await useDeviceSettingsStore.getState().update({ lastSignedIn: false });
  await enterGuestAdapters(null, true);
  useAuthStore.setState({ status: 'signedOut', user: null, returnTo: null });
  navigate(DEFAULT_PATH);
  toast.show({ key: SIGN_OUT_KEY, message: t('auth.signedOut') });
}

/** A signed-in call refused for lack of a session: it ended on the server. */
async function afterProfileCall(r: Result<void, AppError>): Answer<void> {
  noted(r);
  if (!r.ok && r.error.code === 'auth.required') {
    generation++;
    await sessionGone();
  }
  return r;
}

export async function rename(name: string): Answer<void> {
  const r = await afterProfileCall(await client.updateProfile({ name }));
  const { user } = useAuthStore.getState();
  if (r.ok && user) useAuthStore.setState({ user: { ...user, name } });
  return r;
}

export const changePassword = async (input: { currentPassword: string; newPassword: string }): Answer<void> => afterProfileCall(await client.changePassword(input));

/** From the sign-in, sign-up or reset screen back to where the learner was. Does nothing on any other screen. */
export function leaveAuthScreens(): void {
  if (!isAuthPath(window.location.hash.slice(1))) return;
  // Not wouter's navigate: it would move the route's own query (`/settings?section=flute`) in front of the hash.
  history.replaceState(history.state, '', `#${useAuthStore.getState().returnTo ?? DEFAULT_PATH}`);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

/** Test seam: another client, and no memory of earlier calls. */
export function setAuthClient(next: AuthClient): void {
  client = next;
  generation++;
}
