import { isSignedIn, useAuthStore, type GatedAction } from './store';

/**
 * The one guard for actions that need an account: true when they may go ahead;
 * otherwise it opens the sign-in prompt named after `action` and returns false.
 * The action is not replayed after signing in.
 */
export function requireSignIn(action: GatedAction): boolean {
  if (isSignedIn()) return true;
  useAuthStore.setState({ prompt: action });
  return false;
}
