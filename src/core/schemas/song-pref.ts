import { bool, nonEmptyStr, optional, positive, shape, validator } from './validate';

/**
 * Per-song learner preferences (storage version 2). Kept out of Score so a
 * version-1 build reading a version-2 database still validates every Score row.
 */
export type SongPref = {
  /** The Score id this preference belongs to (`starter:<slug>` or a UUID). */
  scoreId: string;
  /** Last tempo % set for the song, already clamped by `clampTempo`. Absent: 100 %. */
  tempoPct?: number;
  /** Starter songs only: hidden from the starters list. Ignored for retired starters and imports. */
  hidden?: boolean;
};

export const validateSongPref = validator<SongPref>(
  'SongPref',
  shape({
    scoreId: nonEmptyStr,
    tempoPct: optional(positive),
    hidden: optional(bool),
  }),
);
