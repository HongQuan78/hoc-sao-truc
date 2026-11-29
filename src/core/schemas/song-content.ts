import { bool, nonEmptyStr, nonNegInt, oneOf, shape, validator, type Check } from './validate';

/** The only starter-song schema version this build can read (AD-9, AD-15). */
export const SONG_SCHEMA_VERSION = 1;

export type SongDifficulty = 1 | 2 | 3;

/**
 * A bundled starter song (AD-9). It is stored as the Score `starter:<slug>`
 * and upserted whenever `contentVersion` changes (AD-8).
 */
export type SongContent = {
  schemaVersion: number;
  /** Stable, never renamed: it is part of the Score id. */
  slug: string;
  /** The song's own name (a proper noun, not UI copy). */
  title: string;
  /** i18n key for the origin line, e.g. `library.origin.bacBo`. */
  originKey: string;
  difficulty: SongDifficulty;
  contentVersion: number;
  /** True until a human has checked the transcription by ear. */
  provisional: boolean;
  /** Uncompressed score-partwise MusicXML. */
  musicXml: string;
};

const slug: Check = (v, p) => nonEmptyStr(v, p) ?? (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v as string) ? null : `${p}: expected a kebab-case slug`);

const originKey: Check = (v, p) =>
  nonEmptyStr(v, p) ?? (/^library\.origin\.[a-zA-Z]+$/.test(v as string) ? null : `${p}: expected a library.origin.* key`);

/** Validates a starter-song file; an unreadable schemaVersion or any bad field is `content.schema`. */
export const validateSongContent = validator<SongContent>(
  'SongContent',
  shape({
    schemaVersion: oneOf(SONG_SCHEMA_VERSION),
    slug,
    title: nonEmptyStr,
    originKey,
    difficulty: oneOf(1, 2, 3),
    contentVersion: nonNegInt,
    provisional: bool,
    musicXml: nonEmptyStr,
  }),
);

/** The Score id of a starter song (AD-8). */
export const starterScoreId = (songSlug: string): string => `starter:${songSlug}`;
