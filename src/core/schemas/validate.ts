import { appError, type AppError } from '../errors';
import { err, ok, type Result } from '../result';

/**
 * A tiny, dependency-free validator toolkit. A `Check` returns null when the
 * value is valid, or a path-prefixed problem description otherwise.
 */
export type Check = (value: unknown, path: string) => string | null;

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export const str: Check = (v, p) => (typeof v === 'string' ? null : `${p}: expected string`);

export const nonEmptyStr: Check = (v, p) =>
  typeof v === 'string' && v.length > 0 ? null : `${p}: expected non-empty string`;

export const num: Check = (v, p) =>
  typeof v === 'number' && Number.isFinite(v) ? null : `${p}: expected finite number`;

export const int: Check = (v, p) => (Number.isInteger(v) ? null : `${p}: expected integer`);

export const nonNegInt: Check = (v, p) =>
  Number.isInteger(v) && (v as number) >= 0 ? null : `${p}: expected integer >= 0`;

export const positive: Check = (v, p) =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? null : `${p}: expected number > 0`;

export const bool: Check = (v, p) => (typeof v === 'boolean' ? null : `${p}: expected boolean`);

export const oneOf =
  (...allowed: readonly unknown[]): Check =>
  (v, p) =>
    allowed.includes(v) ? null : `${p}: expected one of ${allowed.map(String).join(', ')}`;

export const nullable =
  (check: Check): Check =>
  (v, p) =>
    v === null ? null : check(v, p);

export const optional =
  (check: Check): Check =>
  (v, p) =>
    v === undefined ? null : check(v, p);

export const arrayOf =
  (check: Check, opts: { minLength?: number; length?: number } = {}): Check =>
  (v, p) => {
    if (!Array.isArray(v)) return `${p}: expected array`;
    if (opts.length !== undefined && v.length !== opts.length) return `${p}: expected ${opts.length} items`;
    if (opts.minLength !== undefined && v.length < opts.minLength) return `${p}: expected at least ${opts.minLength} items`;
    for (let i = 0; i < v.length; i++) {
      const problem = check(v[i], `${p}[${i}]`);
      if (problem) return problem;
    }
    return null;
  };

/** Every declared field is checked, and undeclared fields are rejected (AD-8). */
export const shape =
  (fields: Record<string, Check>): Check =>
  (v, p) => {
    if (!isRecord(v)) return `${p}: expected object`;
    for (const key of Object.keys(v)) {
      if (!Object.hasOwn(fields, key)) return `${p}.${key}: undeclared field`;
    }
    for (const [key, check] of Object.entries(fields)) {
      const problem = check(v[key], `${p}.${key}`);
      if (problem) return problem;
    }
    return null;
  };

export function validator<T>(name: string, check: Check): (value: unknown) => Result<T, AppError> {
  return (value) => {
    const problem = check(value, name);
    return problem ? err(appError('content.schema', problem)) : ok(value as T);
  };
}
