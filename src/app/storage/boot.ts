import { openDb } from '../../adapters/storage/db';
import { createSettingsRepo } from '../../adapters/storage/settings-repo';
import { appError, type AppError } from '../../core/errors';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import { recordErrorCode } from '../error-boundary/diagnostics';
import { useSettingsStore } from '../stores/settings-store';
import { useStorageStore } from '../stores/storage-store';

function report(issue: AppError): void {
  recordErrorCode(issue.code);
  useStorageStore.getState().setIssue(issue);
}

/**
 * Opens the database and hydrates the settings store. Never throws: a blocked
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
    return;
  }
  // The open succeeded, so any earlier "blocked" wait is over.
  if (useStorageStore.getState().issue?.code === 'storage.blocked') useStorageStore.getState().setIssue(null);
  useStorageStore.getState().setDb(opened.value);

  const settings = await createSettingsRepo(opened.value).get();
  if (!settings.ok) recordErrorCode(settings.error.code);
  useSettingsStore.getState().hydrate(settings.ok ? settings.value : DEFAULT_SETTINGS);
}
