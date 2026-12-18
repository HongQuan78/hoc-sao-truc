import { useEffect } from 'react';
import { navigate } from 'wouter/use-hash-location';
import { useDataMode } from '../data';
import { useProfileStore } from '../stores/profile-store';
import { useStorageStore } from '../stores/storage-store';
import { ROUTES, type RouteMatch } from './routes';

/**
 * First load (CAP-1): with no InstrumentProfile, `#/library` is replaced by
 * `#/setup`. Returns true while the Library must not render yet — profiles
 * are still loading, or the redirect is about to happen. While storage has an
 * issue (blocked, superseded, failed to open) neither happens: the
 * StorageNotice explains, and Setup could not save a profile anyway. Nor in
 * the offline `unknown` data mode (AD-8): it runs on an in-memory default flute.
 */
export function useFirstRunRedirect(route: RouteMatch | null): boolean {
  const loaded = useProfileStore((s) => s.loaded);
  const none = useProfileStore((s) => s.profiles.length === 0);
  const storageIssue = useStorageStore((s) => s.issue !== null);
  const unknownMode = useDataMode() === 'unknown';
  const onLibrary = route?.name === 'library' && !storageIssue && !unknownMode;
  const redirect = onLibrary && loaded && none;
  useEffect(() => {
    if (redirect) navigate(ROUTES.setup, { replace: true });
  }, [redirect]);
  return onLibrary && (!loaded || none);
}
