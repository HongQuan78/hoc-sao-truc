import { appError, type AppError } from '../../core/errors';
import { DEFAULT_DEVICE_SETTINGS, DEFAULT_SETTINGS, starterScoreId, type SongPref } from '../../core/schemas';
import { loadStarterSongs } from '../content/songs';
import { data, openData, type MemorySeed } from '../data';
import { recordErrorCode } from '../error-boundary/diagnostics';
import { upsertStarter } from '../library/starters';
import { isOnlineNow } from '../network/snapshot';
import { defaultProfile } from '../stores/default-profile';
import { useDeviceSettingsStore } from '../stores/device-settings-store';
import { useLibraryStore, type StarterInfo } from '../stores/library-store';
import { useProfileStore } from '../stores/profile-store';
import { useSettingsStore } from '../stores/settings-store';
import { useStorageStore } from '../stores/storage-store';

function report(issue: AppError): void {
  recordErrorCode(issue.code);
  useStorageStore.getState().setIssue(issue);
}

/** What the offline `unknown` mode starts from: the defaults on "Sáo Rê · 6 lỗ" at A4 440, in memory only. */
function unknownSeed(): MemorySeed {
  const profile = defaultProfile(DEFAULT_SETTINGS.naming);
  return { settings: { ...DEFAULT_SETTINGS, activeProfileId: profile.id }, profiles: [profile] };
}

/**
 * Opens the data layer (AD-8) and hydrates the device, settings, profile and
 * library stores. Never throws: a blocked or superseded database becomes an
 * i18n reload prompt, and settings fall back to the defaults so the shell still renders.
 */
export async function bootStorage(dbName?: string): Promise<void> {
  const opened = await openData(
    {
      onBlocked: () => report(appError('storage.blocked', 'blocked')),
      onVersionChange: () => report(appError('storage.blocked', 'versionchange')),
    },
    { dbName, online: isOnlineNow(), unknownSeed },
  );
  if (!opened.ok) {
    report(opened.error);
    useDeviceSettingsStore.getState().hydrate(DEFAULT_DEVICE_SETTINGS);
    useSettingsStore.getState().hydrate(DEFAULT_SETTINGS);
    useProfileStore.getState().hydrate([]);
    useLibraryStore.getState().hydrate([], {});
    return;
  }
  // The open succeeded, so any earlier "blocked" wait is over.
  if (useStorageStore.getState().issue?.code === 'storage.blocked') useStorageStore.getState().setIssue(null);
  useDeviceSettingsStore.getState().hydrate(opened.value.device);
  await hydrateUserData();
}

/** Fills the settings, profile and library stores from the current adapters: at boot, and when an offline start gets its data back. */
export async function hydrateUserData(): Promise<void> {
  const settings = await data.run((repos) => repos.settings.get());
  if (!settings.ok) recordErrorCode(settings.error.code);
  useSettingsStore.getState().hydrate(settings.ok ? settings.value : DEFAULT_SETTINGS);

  const profiles = await data.run((repos) => repos.profiles.list());
  if (!profiles.ok) recordErrorCode(profiles.error.code);
  const list = profiles.ok ? profiles.value : [];
  useProfileStore.getState().hydrate(list);

  // Repair a dangling active pointer (e.g. a row that no longer validates) so the
  // engine and the first-run redirect see a consistent active profile (AD-4).
  // Only when Settings were read: otherwise the write would put the defaults over the stored row.
  const { activeProfileId } = useSettingsStore.getState().settings;
  if (settings.ok && list.length > 0 && !list.some((p) => p.id === activeProfileId)) {
    await useSettingsStore.getState().setActiveProfile(useProfileStore.getState().profiles[0].id);
  }

  await bootLibrary();
}

/**
 * Upserts the starter songs whose contentVersion changed (AD-8, AD-9), then
 * hydrates the library. In the `unknown` mode the adapters are in memory, so
 * the starters come from content and nothing is written. A bad song file is
 * reported and skipped; the app keeps running.
 */
async function bootLibrary(): Promise<void> {
  const { songs, errors } = await loadStarterSongs();
  for (const e of errors) recordErrorCode(e.code);
  const starters: Record<string, StarterInfo> = {};
  for (const song of songs) {
    const r = await data.run((repos) => upsertStarter(repos, song));
    if (!r.ok) recordErrorCode(r.error.code);
    const { slug, difficulty, originKey, provisional } = song;
    starters[starterScoreId(slug)] = { slug, difficulty, originKey, provisional };
  }
  const scores = await data.run((repos) => repos.scores.list());
  if (!scores.ok) recordErrorCode(scores.error.code);
  // Per-song tempo and hidden flags; a failed read is recorded and the songs show with defaults.
  const prefList = await data.run((repos) => repos.songPrefs.list());
  if (!prefList.ok) recordErrorCode(prefList.error.code);
  const prefs: Record<string, SongPref> = {};
  for (const p of prefList.ok ? prefList.value : []) prefs[p.scoreId] = p;
  useLibraryStore.getState().hydrate(scores.ok ? scores.value : [], starters, prefs);
}
