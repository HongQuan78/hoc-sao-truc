/**
 * Storage ports (AD-8): one repository interface per table. Adapters
 * (`adapters/storage` for IndexedDB, an in-memory set in `app/data`, and later
 * `adapters/remote`) implement them; only `app/data` picks which.
 */
export type { ExpectedNoteKey, ExpectedNoteRepo } from './expected-note';
export type { LessonRepo } from './lesson';
export type { PracticeRepo, PracticeSummary } from './practice';
export type { ProfileRepo } from './profile';
export type { ScoreRepo } from './score';
export type { DeviceSettingsRepo, SyncedSettingsRepo } from './settings';
export type { SongPrefPatch, SongPrefRepo } from './song-pref';
export type { AdapterSet, DataMode, Epoch } from './data-mode';
