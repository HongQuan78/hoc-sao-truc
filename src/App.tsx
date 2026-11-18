/**
 * Composition root: wires app/ (router, i18n, stores, pwa) to ui/ and the
 * feature screens. It sits outside the layer table on purpose — app/ may not
 * import features/ or ui/, so this is the one place that joins them.
 */
import { lazy, Suspense, useCallback, type ComponentType, type ReactNode } from 'react';
import { useT } from './app/i18n';
import { UpdateBanner } from './app/pwa';
import { hrefs, useFirstRunRedirect, useRoute, useShellShortcuts, type RouteName, type RouteParams } from './app/router';
import { StorageNotice } from './app/storage/StorageNotice';
import { useLibraryStore } from './app/stores/library-store';
import { useDocumentSync } from './app/theme/theme';
import { AppShell, DropZone, LibraryIcon, SettingsIcon, TheoryIcon, TunerIcon, type NavItem } from './ui';

type Screen = ComponentType<{ params: RouteParams }>;

/** Each screen is its own lazy chunk, so heavy screens never weigh on the initial JS (AD-10). */
const screens: Record<RouteName, Screen> = {
  library: lazy(() => import('./features/library/LibraryScreen').then((m) => ({ default: m.LibraryScreen }))),
  song: lazy(() => import('./features/song/SongScreen').then((m) => ({ default: m.SongScreen }))),
  tuner: lazy(() => import('./features/tuner/TunerScreen').then((m) => ({ default: m.TunerScreen }))),
  theory: lazy(() => import('./features/theory/TheoryScreen').then((m) => ({ default: m.TheoryScreen }))),
  lesson: lazy(() => import('./features/theory/LessonScreen').then((m) => ({ default: m.LessonScreen }))),
  settings: lazy(() => import('./features/settings/SettingsScreen').then((m) => ({ default: m.SettingsScreen }))),
  setup: lazy(() => import('./features/setup/SetupScreen').then((m) => ({ default: m.SetupScreen }))),
  devPitch: lazy(() => import('./features/dev-pitch/DevPitchScreen').then((m) => ({ default: m.DevPitchScreen }))),
};

/** Lazy: it carries the .mxl unzip code, which the first paint never needs (AD-10). */
const ImportDialog = lazy(() => import('./features/library/ImportDialog').then((m) => ({ default: m.ImportDialog })));

type NavDef = { id: 'library' | 'tuner' | 'theory' | 'settings'; labelKey: string; href: string; icon: ReactNode };

const NAV: readonly NavDef[] = [
  { id: 'library', labelKey: 'nav.library', href: hrefs.library(), icon: <LibraryIcon /> },
  { id: 'tuner', labelKey: 'nav.tuner', href: hrefs.tuner(), icon: <TunerIcon /> },
  { id: 'theory', labelKey: 'nav.theory', href: hrefs.theory(), icon: <TheoryIcon /> },
  { id: 'settings', labelKey: 'nav.settings', href: hrefs.settings(), icon: <SettingsIcon /> },
];

/** Which rail item is highlighted for each route. */
const NAV_SECTION: Record<RouteName, NavDef['id'] | null> = {
  library: 'library',
  song: 'library',
  tuner: 'tuner',
  theory: 'theory',
  lesson: 'theory',
  settings: 'settings',
  setup: null,
  devPitch: null,
};

export function App() {
  useDocumentSync();
  useShellShortcuts();
  const t = useT();
  const route = useRoute();
  const holdForSetup = useFirstRunRedirect(route);
  const importOpen = useLibraryStore((s) => s.importRequest.open);
  const onDrop = useCallback((file: File) => useLibraryStore.getState().openImport(file), []);
  if (!route) return null;

  const Screen = screens[route.name];
  const items: NavItem[] = NAV.map((n) => ({
    id: n.id,
    href: n.href,
    label: t(n.labelKey),
    icon: n.icon,
    active: NAV_SECTION[route.name] === n.id,
  }));

  return (
    <>
      <AppShell
        nav={route.hideNav ? null : { label: t('nav.label'), items }}
        banners={
          <>
            <StorageNotice />
            <UpdateBanner />
          </>
        }
      >
        <Suspense fallback={<p className="type-body-md">{t('app.loading')}</p>}>
          {holdForSetup ? <p className="type-body-md">{t('app.loading')}</p> : <Screen params={route.params} />}
        </Suspense>
      </AppShell>
      <DropZone label={t('import.drop')} onFile={onDrop} />
      {importOpen && (
        <Suspense fallback={null}>
          <ImportDialog />
        </Suspense>
      )}
    </>
  );
}
