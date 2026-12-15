/**
 * Read-only: the recorded first attempts of one unrolled bar of the last run,
 * in play order (Results' bar thumbnails and detail lines, story 30). A note
 * with no recorded result is skipped.
 */
import type { NoteResult } from '../../core/schemas';
import type { MissedBar } from '../../core/scoring';
import type { PracticeState } from './store';

export function barResults(p: Pick<PracticeState, 'results' | 'noteKeys'>, bar: Pick<MissedBar, 'measureIndex' | 'passIndex'>): NoteResult[] {
  const out: NoteResult[] = [];
  for (const key of p.noteKeys) {
    // noteKey = measureIndex:beatInMeasure:passIndex
    const [measure, , pass] = key.split(':');
    if (Number(measure) !== bar.measureIndex || Number(pass) !== bar.passIndex) continue;
    const r = p.results[key];
    if (r) out.push(r);
  }
  return out;
}
