/**
 * Fingering-chart loader (AD-9, AD-12). Charts ship as JSON content, one per
 * (tông, holes), and are validated by `core/schemas` the first time they are
 * read. Invalid or missing charts come back as `content.schema`, never a throw.
 */
import { appError, type AppError } from '../../core/errors';
import { err, type Result } from '../../core/result';
import { validateFingeringChart, type FingeringChart, type HoleCount } from '../../core/schemas';

/** Raw chart files, keyed by path. Small enough to bundle eagerly. */
const RAW: Record<string, unknown> = import.meta.glob('../../content/fingering/*.json', {
  eager: true,
  import: 'default',
});

export const chartFileName = (tong: string, holes: HoleCount): string => `${tong.toLowerCase()}-${holes}.json`;

const cache = new Map<string, Result<FingeringChart, AppError>>();

/** Validates one raw chart and checks it is the chart its file name promises. */
export function parseChart(raw: unknown, tong: string, holes: HoleCount): Result<FingeringChart, AppError> {
  const r = validateFingeringChart(raw);
  if (!r.ok) return r;
  if (r.value.tong !== tong || r.value.holes !== holes) {
    return err(appError('content.schema', `chart is ${r.value.tong}/${r.value.holes}, expected ${tong}/${holes}`));
  }
  return r;
}

/** The chart for (tông, holes), validated and cached. */
export function loadChart(tong: string, holes: HoleCount, source: Record<string, unknown> = RAW): Result<FingeringChart, AppError> {
  const name = chartFileName(tong, holes);
  const useCache = source === RAW;
  const hit = useCache ? cache.get(name) : undefined;
  if (hit) return hit;
  const path = Object.keys(source).find((p) => p.endsWith(`/${name}`));
  const r = path === undefined ? err(appError('content.schema', `no chart ${name}`)) : parseChart(source[path], tong, holes);
  if (useCache) cache.set(name, r);
  return r;
}

/** Every bundled chart file (for the content test). */
export const rawCharts = (): Record<string, unknown> => RAW;
