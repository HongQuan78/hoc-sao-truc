import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type FingeringChart } from '../schemas';
import {
  clampA4,
  fingeringFor,
  fingeringNameOf,
  inRange,
  isAcceptableA4,
  lowestMidiOf,
  naming,
  rangeOf,
  registerOf,
  suggestA4,
  tongName,
} from './index';

const chart: FingeringChart = {
  schemaVersion: 1,
  tong: 'D',
  holes: 6,
  entries: [
    { midi: 74, holes: ['closed', 'closed', 'closed', 'closed', 'closed', 'closed'], register: 'base', nameKey: 'fingering.name.all' },
    { midi: 75, holes: ['closed', 'closed', 'closed', 'closed', 'closed', 'half'], register: 'base', nameKey: 'fingering.name.coverHalf' },
    { midi: 84, holes: ['open', 'closed', 'closed', 'open', 'open', 'open'], register: 'base', nameKey: 'fingering.name.coverList' },
    { midi: 98, holes: ['closed', 'closed', 'closed', 'closed', 'closed', 'closed'], register: 'high2', nameKey: 'fingering.name.all' },
  ],
};

const N = DEFAULT_SETTINGS.naming;

describe('core/music range (AD-4)', () => {
  it('derives the range from the chart', () => {
    expect(rangeOf(chart)).toEqual({ low: 74, high: 98 });
    expect(lowestMidiOf(chart)).toBe(74);
    expect(inRange(73.6, rangeOf(chart))).toBe(true);
    expect(inRange(73.4, rangeOf(chart))).toBe(false);
  });
});

describe('core/music fingering', () => {
  it('finds the entry for the nearest semitone', () => {
    expect(fingeringFor(74.3, chart)?.midi).toBe(74);
    expect(fingeringFor(76, chart)).toBeNull();
  });

  it('fills fingering-name params from the holes', () => {
    expect(fingeringNameOf(chart.entries[0])).toEqual({ key: 'fingering.name.all', params: { n: 6, closed: '1, 2, 3, 4, 5, 6', half: '' } });
    expect(fingeringNameOf(chart.entries[1]).params).toMatchObject({ n: 5, half: '6' });
    expect(fingeringNameOf(chart.entries[2]).params).toMatchObject({ n: 2, closed: '2, 3' });
  });

  it('gives a register hint only off the base register', () => {
    expect(registerOf(chart.entries[0])).toBeNull();
    expect(registerOf(chart.entries[3])?.key).toBe('fingering.register.highest');
  });
});

describe('core/music naming tokens (AD-4)', () => {
  it('solfège without octave by default', () => {
    expect(naming(74, N, chart)).toEqual({ key: 'note.solfege.D', params: { octave: '' }, fingering: null });
    expect(naming(73.8, N, null).key).toBe('note.solfege.D');
  });

  it('letter style, flats and octave numbers follow the settings', () => {
    expect(naming(70, { ...N, style: 'letter', accidentals: 'flat', octaveNumbers: true }, null)).toMatchObject({
      key: 'note.letter.Bflat',
      params: { octave: 4 },
    });
    expect(naming(70, N, null).key).toBe('note.solfege.Asharp');
  });

  it('adds the fingering name when that option is on and the chart has the note', () => {
    expect(naming(74, { ...N, fingeringNames: true }, chart).fingering?.key).toBe('fingering.name.all');
    expect(naming(76, { ...N, fingeringNames: true }, chart).fingering).toBeNull();
  });

  it('names a tông without octave, Si♭ as a flat', () => {
    expect(tongName('Bb', N)).toEqual({ key: 'note.solfege.Bflat', params: { octave: '' } });
    expect(tongName('D', { style: 'letter' }).key).toBe('note.letter.D');
  });

  it("treats style 'off' as solfège outside the sheet", () => {
    expect(naming(74, { ...N, style: 'off' }, null).key).toBe('note.solfege.D');
    expect(tongName('Bb', { style: 'off' }).key).toBe('note.solfege.Bflat');
  });
});

describe('core/music A4 calibration (CAP-1)', () => {
  it('the lowest note read +20c at 440 suggests 445.0', () => {
    const hz = suggestA4(440, 74.2, 74);
    expect(hz).toBe(445);
    expect(isAcceptableA4(hz)).toBe(true);
  });

  it('rounds to 0.5 Hz', () => {
    expect(suggestA4(440, 74.05, 74)).toBe(441.5); // 441.27 → 441.5
    expect(suggestA4(442, 73.95, 74)).toBe(440.5); // 440.73 → 440.5
  });

  it('rejects suggestions outside 438–445', () => {
    expect(isAcceptableA4(suggestA4(440, 76, 74))).toBe(false); // a whole tone up
    expect(isAcceptableA4(437.5)).toBe(false);
    expect(isAcceptableA4(445.5)).toBe(false);
    expect(isAcceptableA4(438)).toBe(true);
  });

  it('clamps stepper values', () => {
    expect(clampA4(446)).toBe(445);
    expect(clampA4(437)).toBe(438);
    expect(clampA4(440.3)).toBe(440.5);
  });
});
