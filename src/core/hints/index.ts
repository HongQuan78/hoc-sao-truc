/**
 * "Vì sao?" hints (CAP-11, story 14): pure facts about one recorded note
 * attempt — which (state, context) it is, the played and target fingerings
 * and the holes that differ — and the tip and "Học thêm" topic that
 * hints.json gives that pair (AD-9). Display strings are never made here.
 */
import { fingeringFor } from '../music';
import type { FingeringChart, FingeringEntry, HintContext, HintState, Hints, HoleState, NoteResult } from '../schemas';
import type { Topic } from '../lessons/topics';

export type HintFacts = {
  state: HintState;
  context: HintContext;
  /** Tip params, e.g. `{ hole: 3 }` (1-based, counted from the blow hole). */
  params: Record<string, number>;
  targetMidi: number;
  /** What was heard, rounded to a semitone; null when nothing was. */
  playedMidi: number | null;
  /** The target's fingering on the run's chart (null: no chart or no entry). */
  targetEntry: FingeringEntry | null;
  /** The heard note's fingering, for wrong and octave notes (null: none heard, out of range, or not shown). */
  playedEntry: FingeringEntry | null;
  /** True when a note was heard that the chart can't finger (shown as out of range). */
  playedOutOfRange: boolean;
  /** 0-based holes where played and target differ (empty unless both fingerings are known). */
  differingHoles: number[];
};

/** How covered a hole is, for telling "covered too much" from "too little". */
const COVER: Record<HoleState, number> = { open: 0, half: 1, closed: 2 };

function differing(a: readonly HoleState[], b: readonly HoleState[]): number[] {
  if (a.length !== b.length) return [];
  const out: number[] = [];
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) out.push(i);
  return out;
}

/**
 * The facts of a recorded note's hint, or null for a correct note. Wrong:
 * exactly one differing hole → `holeCovered` (the learner covers it more than
 * the target) or `holeOpened`, else `fingering`. Missed → `silent`. Off-pitch
 * → `sharp` / `flat` by the sign of `centsFromTarget`. Octave → `over` /
 * `under` by the measured pitch.
 */
export function hintFacts(result: NoteResult, chart: FingeringChart | null): HintFacts | null {
  if (result.state === 'correct') return null;
  const targetMidi = result.expectedMidi;
  const playedMidi = result.measuredMidi === null ? null : Math.round(result.measuredMidi);
  const targetEntry = chart ? fingeringFor(targetMidi, chart) : null;
  const showsPlayed = (result.state === 'wrong' || result.state === 'octave') && playedMidi !== null;
  const playedEntry = showsPlayed && chart ? fingeringFor(playedMidi, chart) : null;
  const playedOutOfRange = showsPlayed && chart !== null && playedEntry === null;
  const differingHoles = playedEntry && targetEntry ? differing(playedEntry.holes, targetEntry.holes) : [];
  const base = { targetMidi, playedMidi, targetEntry, playedEntry, playedOutOfRange, differingHoles, params: {} };

  switch (result.state) {
    case 'wrong': {
      if (differingHoles.length === 1 && playedEntry && targetEntry) {
        const i = differingHoles[0];
        const covered = COVER[playedEntry.holes[i]] > COVER[targetEntry.holes[i]];
        return { ...base, state: 'wrong', context: covered ? 'holeCovered' : 'holeOpened', params: { hole: i + 1 } };
      }
      return { ...base, state: 'wrong', context: 'fingering' };
    }
    case 'missed':
      return { ...base, state: 'missed', context: 'silent' };
    case 'offpitch': {
      const cents = result.centsFromTarget ?? (result.measuredMidi === null ? 0 : (result.measuredMidi - targetMidi) * 100);
      return { ...base, state: 'offpitch', context: cents >= 0 ? 'sharp' : 'flat' };
    }
    case 'octave': {
      const under = result.measuredMidi !== null && result.measuredMidi < targetMidi;
      return { ...base, state: 'octave', context: under ? 'under' : 'over' };
    }
  }
}

/** The tip and topic hints.json gives a note's (state, context); null when there is none. */
export function hintFor(facts: Pick<HintFacts, 'state' | 'context'>, hints: Hints): { tipKey: string; topic: Topic } | null {
  const hit = hints.notes.find((n) => n.state === facts.state && n.context === facts.context);
  return hit ? { tipKey: hit.tipKey, topic: hit.topic } : null;
}

/**
 * The Results "Học thêm" topic for a run's % on time: only a scored (non-null)
 * value below the threshold, compared as displayed (rounded), so 69.6% shown
 * as "70%" gets no link.
 */
export function onTimeTopic(pctOnTime: number | null, hints: Hints): Topic | null {
  return pctOnTime !== null && Math.round(pctOnTime) < hints.onTime.belowPct ? hints.onTime.topic : null;
}
