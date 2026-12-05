/**
 * Starter-song loader (AD-9, AD-12). Each song is a JSON content file bundled
 * as its own lazy JS chunk, so the JS precache glob covers it (AD-10) while it
 * stays out of the initial bundle. Files are validated by `core/schemas`; an
 * invalid one (including an unreadable schemaVersion) is skipped and reported
 * as `content.schema`, never thrown.
 */
import { appError, type AppError } from '../../core/errors';
import { validateSongContent, type SongContent } from '../../core/schemas';

type Loader = () => Promise<unknown>;

const LOADERS: Record<string, Loader> = import.meta.glob('../../content/songs/*.json', { import: 'default' });

export type LoadedSongs = { songs: SongContent[]; errors: AppError[] };

const byDifficultyThenTitle = (a: SongContent, b: SongContent) =>
  a.difficulty - b.difficulty || a.title.localeCompare(b.title, 'vi');

/** Loads and validates every starter song, easiest first. */
export async function loadStarterSongs(loaders: Record<string, Loader> = LOADERS): Promise<LoadedSongs> {
  const songs: SongContent[] = [];
  const errors: AppError[] = [];
  for (const [path, load] of Object.entries(loaders)) {
    let raw: unknown;
    try {
      raw = await load();
    } catch (e) {
      errors.push(appError('content.schema', `${path}: ${String(e)}`));
      continue;
    }
    const r = validateSongContent(raw);
    if (!r.ok) {
      errors.push(appError('content.schema', `${path}: ${r.error.detail ?? ''}`));
      continue;
    }
    if (!path.endsWith(`/${r.value.slug}.json`)) {
      errors.push(appError('content.schema', `${path}: slug ${r.value.slug} does not match the file name`));
      continue;
    }
    songs.push(r.value);
  }
  return { songs: songs.sort(byDifficultyThenTitle), errors };
}

/** The slug of every bundled song file (its file name), whether or not it loads and validates. */
export const shippedStarterSlugs = (loaders: Record<string, Loader> = LOADERS): string[] =>
  Object.keys(loaders).map((path) => path.slice(path.lastIndexOf('/') + 1, -'.json'.length));

/** Every bundled song file (for the content test). */
export const songLoaders = (): Record<string, Loader> => LOADERS;
