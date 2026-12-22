/**
 * Composition root: wires app/ (router, i18n, stores, pwa) to ui/ and the
 * feature screens. It sits outside the layer table on purpose — app/ may not
 * import features/ or ui/, so this is the one place that joins them.
 */
import { lazy, Suspense, useCallback, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { useAuthStore, useReturnRoute } from './app/auth';
import { useDataMode } from './app/data';
import { renderToken, useT } from './app/i18n';
import { useOfflineToast, useOnline } from './app/network/online';
import { useToastHold, useUpdateToast } from './app/pwa';
import { hrefs, useFirstRunRedirect, useRoute, useShellShortcuts, type RouteName, type RouteParams } from './app/router';
import { StorageNotice, useStorageDim } from './app/storage/StorageNotice';
import { useLibraryStore } from './app/stores/library-store';
import { useActiveProfile } from './app/stores/profile-store';
import { useSettingsStore } from './app/stores/settings-store';
import { useDocumentSync } from './app/theme/theme';
import { selectCurrentToast, useToastStore } from './app/toast';
import { tongName } from './core/music';
import { AccountControl } from './features/auth/AccountControl';
import {
  AppShell,
  DropZone,
  LibraryIcon,
  OfflineIcon,
  PageSkeleton,
  SettingsIcon,
  TheoryIcon,
  Toast,
  ToastViewport,
  TunerIcon,
  useDelayedVisibility,
  type NavItem,
} from './ui';

type Screen = ComponentType<{ params: RouteParams }>;

/** Each screen is its own lazy chunk, so heavy screens never weigh on the initial JS (AD-10). */
const loaders: Record<RouteName, () => Promise<Screen>> = {
  library: () => import('./features/library/LibraryScreen').then((m) => m.LibraryScreen),
  song: () => import('./features/song/SongScreen').then((m) => m.SongScreen),
  tuner: () => import('./features/tuner/TunerScreen').then((m) => m.TunerScreen),
  theory: () => import('./features/theory/TheoryScreen').then((m) => m.TheoryScreen),
  lesson: () => import('./features/theory/LessonScreen').then((m) => m.LessonScreen),
  settings: () => import('./features/settings/SettingsScreen').then((m) => m.SettingsScreen),
  setup: () => import('./features/setup/SetupScreen').then((m) => m.SetupScreen),
  signin: () => import('./features/auth/SignInScreen').then((m) => m.SignInScreen),
  signup: () => import('./features/auth/SignUpScreen').then((m) => m.SignUpScreen),
  reset: () => import('./features/auth/ResetScreen').then((m) => m.ResetScreen),
  devPitch: () => import('./features/dev-pitch/DevPitchScreen').then((m) => m.DevPitchScreen),
};

type Loaded = { screen: Screen } | { error: unknown };
const loaded = new Map<RouteName, Loaded>();

/**
 * The route's screen component once its chunk has loaded, else null. Loading
 * is tracked here rather than by Suspense so the shell can hold the skeleton
 * for its 300ms minimum (EXPERIENCE.md → Loading). A failed chunk is rethrown
 * during render so the ErrorBoundary shows it, as React.lazy would.
 */
function useScreen(name: RouteName): Screen | null {
  const [, setTick] = useState(0);
  const entry = loaded.get(name);
  useEffect(() => {
    if (loaded.has(name)) return;
    let live = true;
    loaders[name]().then(
      (screen) => loaded.set(name, { screen }),
      (error: unknown) => loaded.set(name, { error }),
    ).finally(() => {
      if (live) setTick((n) => n + 1);
    });
    return () => {
      live = false;
    };
  }, [name, entry]);
  if (entry && 'error' in entry) throw entry.error;
  return entry ? entry.screen : null;
}

/** Lazy: it carries the .mxl unzip code, which the first paint never needs (AD-10). */
const ImportDialog = lazy(() => import('./features/library/ImportDialog').then((m) => ({ default: m.ImportDialog })));

/** Only a guest who tries a gated action needs it. */
const SignInPrompt = lazy(() => import('./features/auth/SignInPrompt').then((m) => ({ default: m.SignInPrompt })));

type NavDef = { id: 'library' | 'tuner' | 'theory' | 'settings'; labelKey: string; href: string; icon: ReactNode };

const NAV: readonly NavDef[] = [
  { id: 'library', labelKey: 'nav.library', href: hrefs.library(), icon: <LibraryIcon /> },
  { id: 'tuner', labelKey: 'nav.tuner', href: hrefs.tuner(), icon: <TunerIcon /> },
  { id: 'theory', labelKey: 'nav.theory', href: hrefs.theory(), icon: <TheoryIcon /> },
  { id: 'settings', labelKey: 'nav.settings', href: hrefs.settings(), icon: <SettingsIcon /> },
];

/** Which top bar tab is current for each route. */
const NAV_SECTION: Record<RouteName, NavDef['id'] | null> = {
  library: 'library',
  song: 'library',
  tuner: 'tuner',
  theory: 'theory',
  lesson: 'theory',
  settings: 'settings',
  setup: null,
  signin: null,
  signup: null,
  reset: null,
  devPitch: null,
};

/** "Sáo Rê · 6 lỗ" for the active profile, in the learner's note naming. */
function useFluteChipLabel(): string | null {
  const t = useT();
  const profile = useActiveProfile();
  const naming = useSettingsStore((s) => s.settings.naming);
  if (!profile) return null;
  return t('shell.fluteChip', { tong: renderToken(t, tongName(profile.tong, naming)), holes: profile.holes });
}

/** The one toast on screen (app/toast queue → ui/Toast), in a polite live region. */
function ToastHost() {
  const t = useT();
  const current = useToastStore(selectCurrentToast);
  const dismiss = useToastStore((s) => s.dismiss);
  return (
    <ToastViewport>
      {current && (
        <Toast
          key={current.id}
          message={current.message}
          detail={current.detail}
          icon={current.tone}
          sticky={current.sticky}
          action={current.action ? { label: current.action.label, onAction: current.action.run } : null}
          dismissLabel={current.dismissLabel ?? t('shell.toastDismiss')}
          dismissText={current.dismissLabel}
          onDismiss={() => {
            dismiss(current.id);
            current.onDismiss?.();
          }}
        />
      )}
    </ToastViewport>
  );
}

/** The amber "Ngoại tuyến" chip in the top bar's end slot while the browser is offline. */
function OfflineChip({ label }: { label: string }) {
  return (
    <span className="status-chip status-chip--warn" data-testid="offline-chip">
      <OfflineIcon />
      <span>{label}</span>
    </span>
  );
}

/**
 * Global state hooks: the offline chip state and its once-per-session toast,
 * the update toast, and the toast hold during a practice run or a lesson.
 */
function useGlobalStates(): { online: boolean } {
  const online = useOnline();
  useOfflineToast(online);
  useUpdateToast();
  useToastHold();
  return { online };
}

const openImport = () => useLibraryStore.getState().openImport();

export function App() {
  useDocumentSync();
  useShellShortcuts();
  useReturnRoute();
  const t = useT();
  const { online } = useGlobalStates();
  const dimmed = useStorageDim();
  const route = useRoute();
  const holdForSetup = useFirstRunRedirect(route);
  const importOpen = useLibraryStore((s) => s.importRequest.open);
  const promptOpen = useAuthStore((s) => s.prompt !== null);
  // Offline signed-in device (AD-8): imports would only live in memory, so every import entry point is hidden.
  const canImport = useDataMode() !== 'unknown';
  const onDrop = useCallback((file: File) => useLibraryStore.getState().openImport(file), []);
  const fluteLabel = useFluteChipLabel();
  const Screen = useScreen(route?.name ?? 'library');
  const loading = !Screen || holdForSetup;
  const showSkeleton = useDelayedVisibility(loading);
  if (!route) return null;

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
        layout={route.layout}
        skipLinkLabel={t(route.layout === 'workspace' ? 'shell.skipToSheet' : 'shell.skipToContent')}
        topBar={{
          brandName: t('app.name'),
          homeHref: hrefs.library(),
          nav: { label: t('nav.label'), items },
          flute: fluteLabel ? { label: fluteLabel, href: hrefs.settingsSection('flute') } : null,
          status: online ? null : <OfflineChip label={t('shell.offline.chip')} />,
          importAction: canImport ? { label: t('shell.import'), onClick: openImport } : null,
          account: <AccountControl online={online} />,
        }}
        banners={<StorageNotice />}
        dimmed={dimmed}
        busy={loading}
      >
        {Screen && !showSkeleton && !holdForSetup ? (
          <Screen params={route.params} />
        ) : route.layout === 'workspace' ? (
          // The workspace shell leaves `main` to the screen: keep one while its chunk loads.
          <main id="main" tabIndex={-1} className="workspace-placeholder">
            {showSkeleton && <PageSkeleton />}
          </main>
        ) : showSkeleton ? (
          <PageSkeleton />
        ) : null}
      </AppShell>
      {canImport && <DropZone title={t('import.drop')} hint={t('import.dropHint')} onFile={onDrop} />}
      {importOpen && (
        <Suspense fallback={null}>
          <ImportDialog />
        </Suspense>
      )}
      {promptOpen && (
        <Suspense fallback={null}>
          <SignInPrompt />
        </Suspense>
      )}
      <ToastHost />
    </>
  );
}
