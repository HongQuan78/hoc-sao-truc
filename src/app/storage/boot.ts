import { openDb } from '../../adapters/storage/db';
import type { FlutePracticeDb } from '../../adapters/storage/db';
import { createProfileRepo } from '../../adapters/storage/profile-repo';
import { createScoreRepo } from '../../adapters/storage/score-repo';
import { createSettingsRepo } from '../../adapters/storage/settings-repo';
import { createSongPrefRepo } from '../../adapters/storage/song-pref-repo';
import { appError, type AppError } from '../../core/errors';
import { DEFAULT_SETTINGS, starterScoreId, type SongPref } from '../../core/schemas';
import { loadStarterSongs } from '../content/songs';
import { recordErrorCode } from '../error-boundary/diagnostics';
import { upsertStarter } from '../library/starters';
import { useLibraryStore, type StarterInfo } from '../stores/library-store';
import { useProfileStore } from '../stores/profile-store';
import { useSettingsStore } from '../stores/settings-store';
import { useStorageStore } from '../stores/storage-store';

function report(issue: AppError): void {
  recordErrorCode(issue.code);
  useStorageStore.getState().setIssue(issue);
}

/**
 * Opens the database and hydrates the settings and profile stores. Never throws: a blocked
 * or superseded database becomes an i18n reload prompt, and settings fall back
 * to the defaults so the shell still renders.
 */
export async function bootStorage(dbName?: string): Promise<void> {
  const opened = await openDb(
    {
      onBlocked: () => report(appError('storage.blocked', 'blocked')),
      onVersionChange: () => {
        // The connection is already closed; drop the handle so nothing uses it.
        useStorageStore.getState().setDb(null);
        report(appError('storage.blocked', 'versionchange'));
      },
    },
    dbName,
  );
  if (!opened.ok) {
    report(opened.error);
    useSettingsStore.getState().hydrate(DEFAULT_SETTINGS);
    useProfileStore.getState().hydrate([]);
    useLibraryStore.getState().hydrate([], {});
    return;
  }
  // The open succeeded, so any earlier "blocked" wait is over.
  if (useStorageStore.getState().issue?.code === 'storage.blocked') useStorageStore.getState().setIssue(null);
  useStorageStore.getState().setDb(opened.value);

  const settings = await createSettingsRepo(opened.value).get();
  if (!settings.ok) recordErrorCode(settings.error.code);
  useSettingsStore.getState().hydrate(settings.ok ? settings.value : DEFAULT_SETTINGS);

  const profiles = await createProfileRepo(opened.value).list();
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

  await bootLibrary(opened.value);
}

/**
 * Upserts the starter songs whose contentVersion changed (AD-8, AD-9), then
 * hydrates the library. A bad song file is reported and skipped; the app keeps running.
 */
async function bootLibrary(db: FlutePracticeDb): Promise<void> {
  const { songs, errors } = await loadStarterSongs();
  for (const e of errors) recordErrorCode(e.code);
  const starters: Record<string, StarterInfo> = {};
  for (const song of songs) {
    const r = await upsertStarter(db, song);
    if (!r.ok) recordErrorCode(r.error.code);
    const { slug, difficulty, originKey, provisional } = song;
    starters[starterScoreId(slug)] = { slug, difficulty, originKey, provisional };
  }
  const scores = await createScoreRepo(db).list();
  if (!scores.ok) recordErrorCode(scores.error.code);
  // Per-song tempo and hidden flags; a failed read is recorded and the songs show with defaults.
  const prefList = await createSongPrefRepo(db).list();
  if (!prefList.ok) recordErrorCode(prefList.error.code);
  const prefs: Record<string, SongPref> = {};
  for (const p of prefList.ok ? prefList.value : []) prefs[p.scoreId] = p;
  useLibraryStore.getState().hydrate(scores.ok ? scores.value : [], starters, prefs);
}
