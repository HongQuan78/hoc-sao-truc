/**
 * Hash routes from the spine's Routing convention:
 * #/library, #/song/:id, #/tuner, #/theory, #/lesson/:slug, #/settings, #/setup.
 */
export const ROUTES = {
  library: '/library',
  song: '/song/:id',
  tuner: '/tuner',
  theory: '/theory',
  lesson: '/lesson/:slug',
  settings: '/settings',
  setup: '/setup',
  /** Hidden raw pitch readout (story 2 checkpoint + latency harness). Not in the nav. */
  devPitch: '/dev/pitch',
} as const;

export type RouteName = keyof typeof ROUTES;
export type RouteParams = Record<string, string>;

export const DEFAULT_PATH = ROUTES.library;

/** Song and Lesson hide the nav and show a back arrow / ✕ (EXPERIENCE.md). */
const FULL_HEIGHT: ReadonlySet<RouteName> = new Set<RouteName>(['song', 'lesson']);

export type RouteMatch = { name: RouteName; params: RouteParams; hideNav: boolean };

export type Resolution = { kind: 'match'; route: RouteMatch } | { kind: 'redirect'; to: string };

function matchPattern(pattern: string, path: string): RouteParams | null {
  const want = pattern.split('/').filter(Boolean);
  const got = path.split('?')[0].split('/').filter(Boolean);
  if (want.length !== got.length) return null;
  const params: RouteParams = {};
  for (let i = 0; i < want.length; i++) {
    if (want[i].startsWith(':')) {
      try {
        params[want[i].slice(1)] = decodeURIComponent(got[i]);
      } catch {
        return null;
      }
    } else if (want[i] !== got[i]) {
      return null;
    }
  }
  return params;
}

export function matchRoute(path: string): RouteMatch | null {
  for (const [name, pattern] of Object.entries(ROUTES) as [RouteName, string][]) {
    const params = matchPattern(pattern, path);
    if (params) return { name, params, hideNav: FULL_HEIGHT.has(name) };
  }
  return null;
}

/** Unknown paths (including `/`) redirect to the Library. */
export function resolveRoute(path: string): Resolution {
  const route = matchRoute(path);
  return route ? { kind: 'match', route } : { kind: 'redirect', to: DEFAULT_PATH };
}

/** `href` values for plain anchors (hash routing needs no click handlers). */
export const hrefs = {
  library: () => `#${ROUTES.library}`,
  song: (id: string) => `#/song/${encodeURIComponent(id)}`,
  tuner: () => `#${ROUTES.tuner}`,
  theory: () => `#${ROUTES.theory}`,
  lesson: (slug: string) => `#/lesson/${encodeURIComponent(slug)}`,
  settings: () => `#${ROUTES.settings}`,
  setup: () => `#${ROUTES.setup}`,
  devPitch: () => `#${ROUTES.devPitch}`,
};
