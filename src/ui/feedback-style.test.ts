import { describe, expect, it } from 'vitest';
import { FEEDBACK_STYLE, feedbackStyleOf, OCTAVE_DOWN_GLYPH } from './feedback-style';

describe('feedback-style (AD-6)', () => {
  it('octave picks ↑8 or ↓8 by octaveDir; other kinds ignore it', () => {
    expect(feedbackStyleOf('octave', 1).glyph).toBe('↑8');
    expect(feedbackStyleOf('octave').glyph).toBe('↑8');
    expect(feedbackStyleOf('octave', -1)).toEqual({ glyph: OCTAVE_DOWN_GLYPH, wordKey: 'note.state.octave', tone: 'octave' });
    expect(OCTAVE_DOWN_GLYPH).toBe('↓8');
    expect(feedbackStyleOf('wrong', -1)).toBe(FEEDBACK_STYLE.wrong);
    expect(feedbackStyleOf('missed').tone).toBe('wrong');
  });
});
