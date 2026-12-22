import { useEffect } from 'react';
import { useHashLocation } from 'wouter/use-hash-location';
import { isAuthPath, matchRoute } from '../router/routes';
import { useAuthStore } from './store';

/**
 * Remembers the screen the learner is on, so signing in from anywhere returns
 * there. Setup is not one: it leads on by itself.
 */
export function useReturnRoute(): void {
  const [location] = useHashLocation();
  useEffect(() => {
    if (!isAuthPath(location) && matchRoute(location) && matchRoute(location)?.name !== 'setup') useAuthStore.setState({ returnTo: location });
  }, [location]);
}
