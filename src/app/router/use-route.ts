import { useEffect } from 'react';
import { navigate, useHashLocation } from 'wouter/use-hash-location';
import { resolveRoute, ROUTES, type RouteMatch } from './routes';

/**
 * The current hash route. Unknown routes are replaced with `#/library`
 * (returns null for that one render).
 */
export function useRoute(): RouteMatch | null {
  const [location] = useHashLocation();
  const resolution = resolveRoute(location);
  const redirectTo = resolution.kind === 'redirect' ? resolution.to : null;
  useEffect(() => {
    if (redirectTo) navigate(redirectTo, { replace: true });
  }, [redirectTo, location]);
  return resolution.kind === 'match' ? resolution.route : null;
}

const SHORTCUTS: Record<string, string> = {
  t: ROUTES.tuner,
  b: ROUTES.library,
  n: ROUTES.theory,
};

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** Shell shortcuts from EXPERIENCE.md: T → Tuner, B → Library, N → Nhạc lý. */
export function useShellShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (isTypingTarget(e.target)) return;
      const to = SHORTCUTS[e.key.toLowerCase()];
      if (to) {
        e.preventDefault();
        navigate(to);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
