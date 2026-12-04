import { usePracticeStore } from '../../app/practice';
import { resultAt } from '../../app/sheet';
import type { NoteKey } from '../../core/schemas';

/**
 * A note has a "Vì sao?" hint (story 14) when it has a recorded, non-green
 * result: green notes, unrecorded notes, rests and the live attempt do not.
 */
export function hasHint(key: NoteKey): boolean {
  const r = resultAt(usePracticeStore.getState(), key);
  return r !== null && r.state !== 'correct';
}
