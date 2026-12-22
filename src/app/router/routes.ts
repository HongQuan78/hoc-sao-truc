/**
 * Hash routes from the spine's Routing convention:
 * #/library, #/song/:id, #/tuner, #/theory, #/lesson/:slug, #/settings, #/setup;
 * the account screens #/signin, #/signup, #/reset (AD-17).
 */
export const ROUTES = {
  library: '/library',
  song: '/song/:id',
  tuner: '/tuner',
  theory: '/theory',
  lesson: '/lesson/:slug',
  settings: '/settings',
  setup: '/setup',
  signin: '/signin',
  signup: '/signup',
  /** Asks for a reset mail; with `?token=` (the mailed link) it sets the new password. */
  reset: '/reset',
  /** Hidden raw pitch readout (story 2 checkpoint + latency harness). Not in the nav. */
  devPitch: '/dev/pitch',
} as const;

export type RouteName = keyof typeof ROUTES;
export type RouteParams = Record<string, string>;

export const DEFAULT_PATH = ROUTES.library;

/**
 * How the app shell frames each route (DESIGN.md → Layout & Spacing):
 * - `page`: top bar + centred 1344px container (Library, Tuner, Nhạc lý, Settings).
 * - `workspace`: top bar + a full-height surface with no page scroll (Song).
 * - `focus`: no top bar; the screen draws its own bar (Lesson).
 * - `setup`: the top bar shows the lockup only (Welcome / Setup, and the account screens).
 */
export type RouteLayout = 'page' | 'workspace' | 'focus' | 'setup';

const LAYOUTS: Partial<Record<RouteName, RouteLayout>> = { song: 'workspace', lesson: 'focus', setup: 'setup', signin: 'setup', signup: 'setup', reset: 'setup' };

export type RouteMatch = { name: RouteName; params: RouteParams; layout: RouteLayout };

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
    if (params) return { name, params, layout: LAYOUTS[name] ?? 'page' };
  }
  return null;
}

/** Sign in, sign up or reset. */
export function isAuthPath(path: string): boolean {
  const name = matchRoute(path)?.name;
  return name === 'signin' || name === 'signup' || name === 'reset';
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
  /** Settings scrolled to one section (`flute` → "Sáo của bạn"); the query never changes the route. */
  settingsSection: (section: string) => `#${ROUTES.settings}?section=${encodeURIComponent(section)}`,
  setup: () => `#${ROUTES.setup}`,
  signin: () => `#${ROUTES.signin}`,
  signup: () => `#${ROUTES.signup}`,
  reset: () => `#${ROUTES.reset}`,
  devPitch: () => `#${ROUTES.devPitch}`,
};
