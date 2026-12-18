import type { ExpectedNoteRepo } from './expected-note';
import type { LessonRepo } from './lesson';
import type { PracticeRepo } from './practice';
import type { ProfileRepo } from './profile';
import type { ScoreRepo } from './score';
import type { DeviceSettingsRepo, SyncedSettingsRepo } from './settings';
import type { SongPrefRepo } from './song-pref';

/**
 * Where user data lives (AD-8): `unknown` is a signed-in device that started
 * offline (in-memory, nothing saved); `guest` is IndexedDB; `migrating` and
 * `remote` arrive with accounts (stories 40–43).
 */
export type DataMode = 'unknown' | 'guest' | 'migrating' | 'remote';

/** Stamped on every data call; a call whose epoch changed before it finished is dropped (`auth.sessionChanged`). */
export type Epoch = { readonly n: number; readonly mode: DataMode; readonly userId: string | null };

/** One repository per table, all from the same data mode. `device` is always the local one. */
export type AdapterSet = {
  readonly profiles: ProfileRepo;
  readonly scores: ScoreRepo;
  readonly songPrefs: SongPrefRepo;
  readonly lessons: LessonRepo;
  readonly practice: PracticeRepo;
  readonly expectedNotes: ExpectedNoteRepo;
  readonly settings: SyncedSettingsRepo;
  readonly device: DeviceSettingsRepo;
};
