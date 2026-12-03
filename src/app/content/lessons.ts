/**
 * Lesson loader (AD-9, AD-12). Each lesson is a JSON content file bundled as
 * its own lazy JS chunk (precached with the JS, AD-10), validated by
 * `core/schemas` on load. An invalid file is skipped and reported as
 * `content.schema`, never thrown.
 */
import { appError, type AppError } from '../../core/errors';
import { bySuggestedOrder } from '../../core/lessons';
import { err, ok, type Result } from '../../core/result';
import { validateLesson, type Lesson } from '../../core/schemas';

type Loader = () => Promise<unknown>;

const LOADERS: Record<string, Loader> = import.meta.glob('../../content/lessons/*.json', { import: 'default' });

export type LoadedLessons = { lessons: Lesson[]; errors: AppError[] };

/** Validates one raw file and checks its slug matches the file name. */
async function loadOne(path: string, load: Loader): Promise<Result<Lesson, AppError>> {
  let raw: unknown;
  try {
    raw = await load();
  } catch (e) {
    return err(appError('content.schema', `${path}: ${String(e)}`));
  }
  const r = validateLesson(raw);
  if (!r.ok) return err(appError('content.schema', `${path}: ${r.error.detail ?? ''}`));
  if (!path.endsWith(`/${r.value.slug}.json`)) {
    return err(appError('content.schema', `${path}: slug ${r.value.slug} does not match the file name`));
  }
  return r;
}

let cache: Promise<LoadedLessons> | null = null;

/** Every valid lesson in suggested order (cached for the bundled set). */
export function loadLessons(loaders: Record<string, Loader> = LOADERS): Promise<LoadedLessons> {
  const run = async (): Promise<LoadedLessons> => {
    const lessons: Lesson[] = [];
    const errors: AppError[] = [];
    for (const [path, load] of Object.entries(loaders)) {
      const r = await loadOne(path, load);
      if (r.ok) lessons.push(r.value);
      else errors.push(r.error);
    }
    return { lessons: lessons.sort(bySuggestedOrder), errors };
  };
  if (loaders !== LOADERS) return run();
  cache ??= run();
  return cache;
}

/** One lesson by slug; an unknown slug or invalid file is a typed `content.schema` error. */
export async function lessonBySlug(slug: string, loaders: Record<string, Loader> = LOADERS): Promise<Result<Lesson, AppError>> {
  const path = Object.keys(loaders).find((p) => p.endsWith(`/${slug}.json`));
  if (path === undefined) return err(appError('content.schema', `no lesson ${slug}`));
  const r = await loadOne(path, loaders[path]);
  return r.ok ? ok(r.value) : r;
}

/** Every bundled lesson file (for the content test). */
export const lessonLoaders = (): Record<string, Loader> => LOADERS;
