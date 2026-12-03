/**
 * The closed vocabularies of Nhạc lý content (AD-9). A lesson declares the
 * topics it teaches; "Học thêm" links (story 14) resolve a topic to the
 * first lesson that declares it, so topics are never free text.
 */

/** The four chapters of Theory home, in display order (EXPERIENCE.md → Nhạc lý). */
export const CHAPTERS = ['staff', 'rhythm', 'keys', 'technique'] as const;
export type ChapterId = (typeof CHAPTERS)[number];

export const TOPICS = [
  'staff.basics',
  'staff.notes',
  'notes.names',
  'notes.octave',
  'rhythm.values',
  'rhythm.counting',
  'rhythm.rests',
  'keys.accidentals',
  'keys.tong',
  'technique.fingering',
  'technique.ornaments',
] as const;
export type Topic = (typeof TOPICS)[number];

export const isTopic = (v: unknown): v is Topic => typeof v === 'string' && (TOPICS as readonly string[]).includes(v);
export const isChapter = (v: unknown): v is ChapterId => typeof v === 'string' && (CHAPTERS as readonly string[]).includes(v);
