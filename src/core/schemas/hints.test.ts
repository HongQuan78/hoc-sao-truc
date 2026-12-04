import { describe, expect, it } from 'vitest';
import { HINT_CONTEXTS, HINT_STATES, validateHints, type Hints } from './index';

const hints = (): Hints => ({
  schemaVersion: 1,
  notes: HINT_STATES.flatMap((state) =>
    HINT_CONTEXTS[state].map((context) => ({ state, context, tipKey: `hint.tip.${context}`, topic: 'staff.notes' as const })),
  ),
  onTime: { belowPct: 70, topic: 'rhythm.counting' },
});

describe('validateHints (AD-9)', () => {
  it('accepts one entry per (state, context) pair', () => {
    expect(validateHints(hints()).ok).toBe(true);
  });

  it.each([
    ['a missing pair', () => ({ ...hints(), notes: hints().notes.slice(1) }), 'missing wrong:holeCovered'],
    ['a duplicated pair', () => ({ ...hints(), notes: [...hints().notes, hints().notes[0]] }), 'duplicate wrong:holeCovered'],
    ['a context of another state', () => ({ ...hints(), notes: [{ ...hints().notes[0], context: 'sharp' }, ...hints().notes.slice(1)] }), 'context'],
    ['a correct state', () => ({ ...hints(), notes: [{ ...hints().notes[0], state: 'correct' }] }), 'state'],
    ['an unknown topic', () => ({ ...hints(), notes: [{ ...hints().notes[0], topic: 'made.up' }] }), 'topic'],
    ['a tip key outside hint.tip', () => ({ ...hints(), notes: [{ ...hints().notes[0], tipKey: 'song.x' }] }), 'tipKey'],
    ['a bad belowPct', () => ({ ...hints(), onTime: { belowPct: 0, topic: 'rhythm.counting' } }), 'belowPct'],
    ['a future schemaVersion', () => ({ ...hints(), schemaVersion: 2 }), 'schemaVersion'],
    ['an undeclared field', () => ({ ...hints(), points: 5 }), 'points'],
  ])('rejects %s as content.schema', (_name, make, where) => {
    const r = validateHints(make());
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe('content.schema');
      expect(r.error.detail).toContain(where);
    }
  });
});
