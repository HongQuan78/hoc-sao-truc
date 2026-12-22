/**
 * Who is signed in, as this tab knows it (AD-17). The server decides through the
 * httpOnly cookie; this store holds its last answer. Kept free of the session
 * calls (`session.ts`) so stores and the practice code can ask `isSignedIn`.
 */
import { create } from 'zustand';
import type { AuthLinkResult, AuthUser } from '../../core/api/auth';
import { useDeviceSettingsStore } from '../stores/device-settings-store';

/** `unanswered`: no session check has got through yet (starting up, offline, or the API is down). */
export type AuthStatus = 'unanswered' | 'signedIn' | 'signedOut';

/** What a guest was about to do when asked to sign in; names the prompt (`auth.prompt.<action>`). */
export type GatedAction = 'import';

export type AuthState = {
  status: AuthStatus;
  user: AuthUser | null;
  /** The guest prompt on screen, or null. */
  prompt: GatedAction | null;
  /** The last screen outside sign-in, sign-up and reset: where signing in returns to. */
  returnTo: string | null;
  /** How the verification link that opened this page ended, until the sign-in screen is left. */
  linkResult: AuthLinkResult | null;
};

export const INITIAL_AUTH_STATE: AuthState = { status: 'unanswered', user: null, prompt: null, returnTo: null, linkResult: null };

export const useAuthStore = create<AuthState>()(() => INITIAL_AUTH_STATE);

/** A confirmed session, or a device last used signed in whose check has not been answered. */
const signedInFrom = (status: AuthStatus, lastSignedIn: boolean): boolean => status === 'signedIn' || (status === 'unanswered' && lastSignedIn);

export const isSignedIn = (): boolean => signedInFrom(useAuthStore.getState().status, useDeviceSettingsStore.getState().device.lastSignedIn);

export function useSignedIn(): boolean {
  const status = useAuthStore((s) => s.status);
  const lastSignedIn = useDeviceSettingsStore((s) => s.device.lastSignedIn);
  return signedInFrom(status, lastSignedIn);
}

export const closePrompt = (): void => useAuthStore.setState({ prompt: null });
