/**
 * "Vì sao?" hints loader (AD-9, AD-12, story 14). hints.json is small, so it
 * is bundled eagerly and validated once by `core/schemas`. An invalid file is
 * `content.schema` (recorded, never thrown): hints then show without a tip
 * or a "Học thêm" link.
 */
import type { AppError } from '../../core/errors';
import type { Result } from '../../core/result';
import { validateHints, type Hints } from '../../core/schemas';
import raw from '../../content/hints.json';
import { recordErrorCode } from '../error-boundary/diagnostics';

let cache: Result<Hints, AppError> | null = null;

/** The validated hints.json (cached for the bundled file; pass `source` to validate another value). */
export function loadHints(source?: unknown): Result<Hints, AppError> {
  if (source !== undefined) return validateHints(source);
  if (!cache) {
    cache = validateHints(raw);
    if (!cache.ok) recordErrorCode(cache.error.code);
  }
  return cache;
}

/** The bundled hints, or null when the file is invalid. */
export function bundledHints(): Hints | null {
  const r = loadHints();
  return r.ok ? r.value : null;
}

/** The raw bundled file (for the content test). */
export const rawHints = (): unknown => raw;
