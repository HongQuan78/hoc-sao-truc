import { appError, type AppError } from '../errors';
import { err, ok, type Result } from '../result';
import type { HoleCount } from './instrument-profile';
import { arrayOf, bool, int, nonEmptyStr, oneOf, optional, shape, type Check } from './validate';

/** The only fingering-chart schema version this build can read (AD-9, AD-15). */
export const FINGERING_SCHEMA_VERSION = 1;

export type HoleState = 'closed' | 'open' | 'half';
export const HOLE_STATES = ['closed', 'open', 'half'] as const;

/** Blowing register relative to the flute's lowest note (all holes covered). */
export type Register = 'low' | 'base' | 'high' | 'high2';
export const REGISTERS = ['low', 'base', 'high', 'high2'] as const;

export type FingeringEntry = {
  /** Sounding MIDI number. */
  midi: number;
  /** One state per hole; hole 1 is nearest the blow hole. */
  holes: HoleState[];
  register: Register;
  /** i18n key (`fingering.name.*`) for the fingering name; core fills its params from `holes`. */
  nameKey: string;
  /** Alternative fingerings for the same note. */
  alt?: HoleState[][];
};

/**
 * One chart per (tông, holes) (AD-9). `placeholder` marks a provisional chart
 * ("Bảng bấm tạm thời") so the real one can replace it by editing content only.
 */
export type FingeringChart = {
  schemaVersion: number;
  tong: string;
  holes: HoleCount;
  placeholder?: boolean;
  entries: FingeringEntry[];
};

const nameKey: Check = (v, p) =>
  nonEmptyStr(v, p) ?? (/^fingering\.name\.[a-zA-Z]+$/.test(v as string) ? null : `${p}: expected a fingering.name.* key`);

const baseCheck: Check = shape({
  schemaVersion: oneOf(FINGERING_SCHEMA_VERSION),
  tong: nonEmptyStr,
  holes: oneOf(6, 10),
  placeholder: optional(bool),
  entries: arrayOf(
    shape({
      midi: int,
      holes: arrayOf(oneOf(...HOLE_STATES)),
      register: oneOf(...REGISTERS),
      nameKey,
      alt: optional(arrayOf(arrayOf(oneOf(...HOLE_STATES)))),
    }),
    { minLength: 1 },
  ),
});

/** Cross-field rules the shape check can't express: hole counts match, midi strictly ascending. */
function chartRules(chart: FingeringChart): string | null {
  let prev = -Infinity;
  for (const [i, e] of chart.entries.entries()) {
    const p = `FingeringChart.entries[${i}]`;
    if (e.holes.length !== chart.holes) return `${p}.holes: expected ${chart.holes} items`;
    for (const [j, a] of (e.alt ?? []).entries()) {
      if (a.length !== chart.holes) return `${p}.alt[${j}]: expected ${chart.holes} items`;
    }
    if (e.midi <= prev) return `${p}.midi: entries must be strictly ascending`;
    prev = e.midi;
  }
  return null;
}

/** Validates a fingering chart loaded from content (AD-9). Invalid → `content.schema`. */
export function validateFingeringChart(value: unknown): Result<FingeringChart, AppError> {
  const problem = baseCheck(value, 'FingeringChart');
  if (problem) return err(appError('content.schema', problem));
  const chart = value as FingeringChart;
  const rule = chartRules(chart);
  if (rule) return err(appError('content.schema', rule));
  return ok(chart);
}
