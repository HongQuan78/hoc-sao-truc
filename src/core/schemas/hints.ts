import { TOPICS, type Topic } from '../lessons/topics';
import { appError, type AppError } from '../errors';
import { err, ok, type Result } from '../result';
import type { NoteState } from './note-result';
import { arrayOf, int, nonEmptyStr, oneOf, shape, type Check } from './validate';

/** The only hints schema version this build can read (AD-9, AD-15). */
export const HINTS_SCHEMA_VERSION = 1;

/** The note states a "Vì sao?" hint explains (a green note has none). */
export type HintState = Exclude<NoteState, 'correct'>;

/**
 * The closed contexts per state (story 14), derived from a note's recorded
 * attempt by `core/hints`. hints.json must list every pair exactly once.
 */
export const HINT_CONTEXTS = {
  wrong: ['holeCovered', 'holeOpened', 'fingering'],
  missed: ['silent'],
  offpitch: ['sharp', 'flat'],
  octave: ['over', 'under'],
} as const satisfies Record<HintState, readonly string[]>;

export type HintContext = (typeof HINT_CONTEXTS)[HintState][number];

export const HINT_STATES = Object.keys(HINT_CONTEXTS) as HintState[];

export type NoteHint = {
  state: HintState;
  context: HintContext;
  /** i18n key of the one tip (`hint.tip.*`); may use `{address}` and the context's params. */
  tipKey: string;
  /** "Học thêm": resolved to the first lesson declaring it, in suggested order. */
  topic: Topic;
};

export type Hints = {
  schemaVersion: number;
  notes: NoteHint[];
  /** The Results link shown when a Theo nhịp run's % on time is below `belowPct`. */
  onTime: { belowPct: number; topic: Topic };
};

const tipKey: Check = (v, p) => nonEmptyStr(v, p) ?? (/^hint\.tip\.[a-zA-Z]+$/.test(v as string) ? null : `${p}: expected a hint.tip.* key`);

const pct: Check = (v, p) => int(v, p) ?? ((v as number) >= 1 && (v as number) <= 100 ? null : `${p}: expected 1–100`);

const baseCheck: Check = shape({
  schemaVersion: oneOf(HINTS_SCHEMA_VERSION),
  notes: arrayOf(
    shape({
      state: oneOf(...HINT_STATES),
      context: nonEmptyStr,
      tipKey,
      topic: oneOf(...TOPICS),
    }),
    { minLength: 1 },
  ),
  onTime: shape({ belowPct: pct, topic: oneOf(...TOPICS) }),
});

/** Cross-field rules: each context belongs to its state, and every (state, context) pair appears exactly once. */
function hintRules(hints: Hints): string | null {
  const seen = new Set<string>();
  for (const [i, n] of hints.notes.entries()) {
    const allowed: readonly string[] = HINT_CONTEXTS[n.state];
    if (!allowed.includes(n.context)) return `Hints.notes[${i}].context: expected one of ${allowed.join(', ')} for ${n.state}`;
    const pair = `${n.state}:${n.context}`;
    if (seen.has(pair)) return `Hints.notes[${i}]: duplicate ${pair}`;
    seen.add(pair);
  }
  for (const state of HINT_STATES) {
    for (const context of HINT_CONTEXTS[state]) {
      if (!seen.has(`${state}:${context}`)) return `Hints.notes: missing ${state}:${context}`;
    }
  }
  return null;
}

/** Validates hints.json (AD-9). Invalid → `content.schema`. */
export function validateHints(value: unknown): Result<Hints, AppError> {
  const problem = baseCheck(value, 'Hints');
  if (problem) return err(appError('content.schema', problem));
  const hints = value as Hints;
  const rule = hintRules(hints);
  if (rule) return err(appError('content.schema', rule));
  return ok(hints);
}
