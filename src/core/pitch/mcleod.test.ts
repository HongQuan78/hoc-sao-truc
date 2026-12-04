import { describe, expect, it } from 'vitest';
import { acceptRangeFor, DEFAULT_PITCH_CONFIG, detectFrame, WINDOW_SIZE } from './frame';
import { rmsOf } from './mcleod';
import { centsOf, hzToMidi, midiToHz } from './note-math';
import { FLUTE_HARMONICS, FLUTE_TEST_MIDIS, tone, whiteNoise } from './test-signals';

const RATES = [44100, 48000] as const;
const { acceptHz } = DEFAULT_PITCH_CONFIG;
/** Detunes in cents so the interpolation is tested between lag grid points too. */
const DETUNES = [0, 17, -31, 44] as const;

const centsError = (hz: number, truthHz: number) => 1200 * Math.log2(hz / truthHz);

function frameFor(buf: Float32Array, sampleRate: number, config = DEFAULT_PITCH_CONFIG) {
  return detectFrame(buf, sampleRate, 0, config);
}

describe('McLeod detector — pure tones (I/O matrix: pure tone)', () => {
  for (const sampleRate of RATES) {
    it(`C4–C7 at ${sampleRate} Hz: ≤ 5 cents, midi correct`, () => {
      let worst = 0;
      for (const midi of FLUTE_TEST_MIDIS) {
        for (const detune of DETUNES) {
          const truth = midiToHz(midi + detune / 100);
          const f = frameFor(tone({ hz: truth, sampleRate, samples: WINDOW_SIZE }), sampleRate);
          expect(f.hz, `${truth.toFixed(2)} Hz`).not.toBeNull();
          const e = Math.abs(centsError(f.hz as number, truth));
          worst = Math.max(worst, e);
          expect(e, `${truth.toFixed(2)} Hz @ ${sampleRate}`).toBeLessThanOrEqual(5);
          expect(Math.round(f.midi as number)).toBe(Math.round(midi + detune / 100));
        }
      }
      expect(worst).toBeLessThanOrEqual(5);
    });
  }

  it('reports cents relative to the nearest note', () => {
    const f = frameFor(tone({ hz: midiToHz(69.2), sampleRate: 48000, samples: WINDOW_SIZE }), 48000);
    expect(centsOf(f.midi as number)).toBeCloseTo(20, 0);
  });
});

describe('McLeod detector — flute-like single windows', () => {
  for (const sampleRate of RATES) {
    it(`harmonics 2–5 + 1 % noise at ${sampleRate} Hz: ≤ 5 cents at the true octave`, () => {
      for (const midi of FLUTE_TEST_MIDIS) {
        const truth = midiToHz(midi);
        const buf = tone({ hz: truth, sampleRate, samples: WINDOW_SIZE, harmonics: FLUTE_HARMONICS, noise: 0.01, seed: midi });
        const f = frameFor(buf, sampleRate);
        expect(f.hz, `${truth.toFixed(2)} Hz`).not.toBeNull();
        expect(Math.abs(centsError(f.hz as number, truth)), `${truth.toFixed(2)} Hz`).toBeLessThanOrEqual(5);
        expect(Math.round(f.midi as number)).toBe(midi);
      }
    });
  }
});

describe('range, gate, clarity and A4 (I/O matrix)', () => {
  it('a tone one octave above the range top (inside acceptHz) is reported at its true octave', () => {
    // Range top C7 (96); one octave above is C8 (108), which is the acceptHz edge (+ a hair).
    const config = { ...DEFAULT_PITCH_CONFIG, acceptHz: { min: acceptHz.min, max: midiToHz(108.05) } };
    for (const sampleRate of RATES) {
      const f = frameFor(tone({ hz: midiToHz(108), sampleRate, samples: WINDOW_SIZE }), sampleRate, config);
      expect(f.midi, `@${sampleRate}`).not.toBeNull();
      expect(Math.round(f.midi as number)).toBe(108);
    }
    // And one octave above the top of the default range is accepted as is.
    const g = frameFor(tone({ hz: midiToHz(104), sampleRate: 48000, samples: WINDOW_SIZE }), 48000);
    expect(Math.round(g.midi as number)).toBe(104);
  });

  it('a tone above acceptHz is rejected, never folded down an octave into range', () => {
    for (const hz of [4500, 5000, 6000]) {
      const f = frameFor(tone({ hz, sampleRate: 48000, samples: WINDOW_SIZE }), 48000);
      expect(f.hz, `${hz} Hz`).toBeNull();
      expect(f.midi).toBeNull();
    }
  });

  it('silence and sub-gate tones give hz: null with rms set', () => {
    const silence = frameFor(new Float32Array(WINDOW_SIZE), 48000);
    expect(silence).toMatchObject({ hz: null, midi: null, rms: 0 });

    const quiet = tone({ hz: 440, sampleRate: 48000, samples: WINDOW_SIZE, amplitude: 0.005 });
    const f = frameFor(quiet, 48000);
    expect(f.hz).toBeNull();
    expect(f.midi).toBeNull();
    expect(f.rms).toBeCloseTo(rmsOf(quiet), 6);
    expect(f.rms).toBeGreaterThan(0);
    expect(f.rms).toBeLessThan(DEFAULT_PITCH_CONFIG.gateRms);
  });

  it('breath noise above the gate gives hz: null (clarity ≤ 0.9)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const f = frameFor(whiteNoise(WINDOW_SIZE, 0.2, seed), 48000);
      expect(f.rms).toBeGreaterThan(DEFAULT_PITCH_CONFIG.gateRms);
      expect(f.clarity).toBeLessThanOrEqual(0.9);
      expect(f.hz).toBeNull();
    }
  });

  it('A4 = 442: a 442 Hz tone reads midi ≈ 69.00', () => {
    const config = { ...DEFAULT_PITCH_CONFIG, a4Hz: 442 };
    const f = frameFor(tone({ hz: 442, sampleRate: 48000, samples: WINDOW_SIZE }), 48000, config);
    expect(f.midi).toBeCloseTo(69, 1);
    expect(Math.abs(centsOf(f.midi as number))).toBeLessThanOrEqual(5);
    expect(hzToMidi(442, 442)).toBe(69);
  });
});

/** Adds a constant offset to a copy of `buf`. */
const withDc = (buf: Float32Array, dc: number) => buf.map((v) => v + dc);

describe('DC offset (story 19 I/O matrix)', () => {
  const AMPLITUDE = 0.3;
  for (const sampleRate of RATES) {
    for (const ratio of [0.5, 1]) {
      it(`flute-like C4–C7 + DC ${ratio}× the amplitude at ${sampleRate} Hz: same note, ≤ 5 cents`, () => {
        for (const midi of FLUTE_TEST_MIDIS) {
          const truth = midiToHz(midi);
          const clean = tone({ hz: truth, sampleRate, samples: WINDOW_SIZE, amplitude: AMPLITUDE, harmonics: FLUTE_HARMONICS, noise: 0.01, seed: midi });
          const base = frameFor(clean, sampleRate);
          const f = frameFor(withDc(clean, ratio * AMPLITUDE), sampleRate);
          expect(f.hz, `${truth.toFixed(2)} Hz`).not.toBeNull();
          expect(Math.round(f.midi as number), `${truth.toFixed(2)} Hz`).toBe(midi);
          expect(Math.round(f.midi as number)).toBe(Math.round(base.midi as number));
          expect(Math.abs(centsError(f.hz as number, truth)), `${truth.toFixed(2)} Hz`).toBeLessThanOrEqual(5);
          // rms is the AC level: the offset does not raise it.
          expect(Math.abs(f.rms / base.rms - 1)).toBeLessThan(2e-3);
        }
      });
    }
  }

  it('the input window is not modified', () => {
    const buf = withDc(tone({ hz: 440, sampleRate: 48000, samples: WINDOW_SIZE }), 0.2);
    const copy = buf.slice();
    frameFor(buf, 48000);
    expect(buf).toEqual(copy);
  });

  it('constant DC 0.1 on silence: rms ≈ 0, hz null', () => {
    const f = frameFor(new Float32Array(WINDOW_SIZE).fill(0.1), 48000);
    expect(f.rms).toBeLessThan(1e-6);
    expect(f.hz).toBeNull();
    expect(f.midi).toBeNull();
  });

  it('DC 0.1 + noise below the gate: rms is the noise level, below the gate, hz null', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const noise = whiteNoise(WINDOW_SIZE, 0.012, seed); // RMS ≈ 0.007
      const f = frameFor(withDc(noise, 0.1), 48000);
      expect(f.rms).toBeCloseTo(rmsOf(noise), 3);
      expect(f.rms).toBeLessThan(DEFAULT_PITCH_CONFIG.gateRms);
      expect(f.hz).toBeNull();
    }
  });
});

describe('mains hum below the accept range (story 19 I/O matrix)', () => {
  /** Relative amplitudes of harmonics 2–10. */
  const SPECTRA = {
    falling: Array.from({ length: 9 }, (_, i) => 1 / (i + 2)),
    flat: Array.from({ length: 9 }, () => 1),
    secondHeavy: [2.5, 0.6, 0.4, 0.3, 0.2, 0.15, 0.1, 0.08, 0.05],
  } as const;
  const RANGES = {
    default: DEFAULT_PITCH_CONFIG,
    gTong: { ...DEFAULT_PITCH_CONFIG, acceptHz: acceptRangeFor(67, 91) },
  } as const;

  it('G-tông accept range starts at G3 (196 Hz)', () => {
    expect(RANGES.gTong.acceptHz.min).toBeCloseTo(196, 0);
  });

  for (const [rangeName, config] of Object.entries(RANGES)) {
    it(`50, 60 and 100 Hz hum with harmonic-rich spectra + 1 % noise never reads as a pitch (${rangeName} range)`, () => {
      let cases = 0;
      for (const sampleRate of RATES) {
        for (const hz of [50, 60, 100]) {
          for (const [spectrum, harmonics] of Object.entries(SPECTRA)) {
            for (const seed of [1, 2, 3]) {
              for (const phase of [0.37, 1.9]) {
                const buf = tone({ hz, sampleRate, samples: WINDOW_SIZE, amplitude: 0.2, harmonics, noise: 0.01, seed, phase });
                const f = frameFor(buf, sampleRate, config);
                expect(f.hz, `${hz} Hz ${spectrum} @${sampleRate} seed ${seed} → ${f.hz}`).toBeNull();
                expect(f.midi).toBeNull();
                cases++;
              }
            }
          }
        }
      }
      expect(cases).toBe(108);
    });
  }
});
