import { describe, expect, it } from 'vitest';
import type { PitchFrame } from '../pitch';
import { DEFAULT_SCORING_CONFIG } from './config';
import { evaluateHeld, initialHeldState, isAir, type HeldOptions, type HeldStep } from './held';

const HOP_S = 512 / 48000; // ~10.7 ms between frames

const voiced = (t: number, midi: number): PitchFrame => ({ t, hz: 440 * 2 ** ((midi - 69) / 12), midi, clarity: 0.97, rms: 0.1 });
const quiet = (t: number, rms = 0.001, clarity = 0.2): PitchFrame => ({ t, hz: null, midi: null, clarity, rms });

const ANY: HeldOptions = { target: 'any', config: DEFAULT_SCORING_CONFIG, gateRms: 0.01, range: { low: 74, high: 98 } };

function run(frames: PitchFrame[], opts: HeldOptions = ANY): HeldStep[] {
  let state = initialHeldState();
  return frames.map((f) => {
    const step = evaluateHeld(state, f, opts);
    state = step.state;
    return step;
  });
}

const steady = (midi: number, ms: number, t0 = 0) =>
  Array.from({ length: Math.ceil(ms / 1000 / HOP_S) + 1 }, (_, i) => voiced(t0 + i * HOP_S, midi));

describe('evaluateHeld (AD-6)', () => {
  it('a steady Rê at +20c for 300 ms resolves to offpitch with its cents', () => {
    const steps = run(steady(74.2, 300));
    const last = steps.at(-1)!;
    expect(last.result?.note).toBe(74);
    expect(last.result?.evaluation).toEqual({ state: 'offpitch', cents: 20 });
    expect(last.result?.midi).toBeCloseTo(74.2, 9);
    // Not before 300 ms of hold.
    expect(steps.findIndex((s) => s.result) * HOP_S * 1000).toBeGreaterThanOrEqual(300);
    expect(steps.slice(0, -1).every((s) => s.signal === 'near')).toBe(true);
  });

  it('within ±10c resolves to correct and signals "in" while holding', () => {
    const steps = run(steady(74.05, 320));
    expect(steps[0].signal).toBe('in');
    expect(steps.at(-1)?.result?.evaluation.state).toBe('correct');
  });

  it('a held result is sticky', () => {
    let state = initialHeldState();
    for (const f of steady(80, 320)) state = evaluateHeld(state, f, ANY).state;
    const after = evaluateHeld(state, quiet(5), ANY);
    expect(after.result?.note).toBe(80);
  });

  it('a note change restarts the hold', () => {
    const frames = [...steady(74, 200), ...steady(76, 200, 0.21)];
    expect(run(frames).some((s) => s.result)).toBe(false);
  });

  it('a short dropout (≤ 150 ms of unvoiced or off-note frames) keeps the hold going', () => {
    const dropout = [
      ...steady(74, 200),
      quiet(0.21),
      voiced(0.25, 77), // a stray off-note frame
      quiet(0.3),
      ...steady(74, 120, 0.33),
    ];
    const steps = run(dropout);
    expect(steps.at(-1)?.result?.note).toBe(74);
    expect(steps.findIndex((s) => s.result)).toBeGreaterThan(0);
  });

  it('a gap longer than 150 ms restarts the hold, so the next frame cannot resolve instantly', () => {
    const longGap = [...steady(74, 200), quiet(0.3), ...steady(74, 200, 0.6)];
    expect(run(longGap).some((s) => s.result)).toBe(false);
    // A long pause with no frames at all, then one on-note frame, also restarts.
    const pause = [...steady(74, 250), voiced(5, 74)];
    expect(run(pause).at(-1)?.result).toBeNull();
  });

  it('notes outside the flute range are "far" and never resolve', () => {
    const steps = run(steady(60, 400));
    expect(steps.every((s) => s.signal === 'far' && !s.result)).toBe(true);
  });

  it('signals "air" when loud but unclear (rms ≥ 1.5 × gate, clarity ≤ 0.7)', () => {
    const [air, notAir, soft] = run([quiet(0, 0.02, 0.5), quiet(0.01, 0.02, 0.8), quiet(0.02, 0.014, 0.5)]);
    expect(air.signal).toBe('air');
    expect(notAir.signal).toBe('silence');
    expect(soft.signal).toBe('silence');
  });

  it('isAir is the single air predicate (edges inclusive, never on a voiced frame)', () => {
    expect(isAir(quiet(0, 0.015, 0.7), 0.01)).toBe(true);
    expect(isAir(quiet(0, 0.0149, 0.7), 0.01)).toBe(false);
    expect(isAir(quiet(0, 0.02, 0.71), 0.01)).toBe(false);
    expect(isAir({ ...voiced(0, 74), clarity: 0.5 }, 0.01)).toBe(false);
  });

  it('counts silence since the last voiced or air frame', () => {
    const frames = [voiced(0, 74), ...Array.from({ length: 10 }, (_, i) => quiet(1 + i))];
    const steps = run(frames);
    expect(steps.at(-1)?.silentMs).toBe(10_000);
    expect(run([quiet(0), quiet(8)]).at(-1)?.silentMs).toBe(8000);
    expect(run([quiet(0, 0.05, 0.3), quiet(3)]).at(-1)?.silentMs).toBe(3000);
  });

  it('a numeric target reports wrong and octave notes and resolves only on the target', () => {
    const opts: HeldOptions = { ...ANY, target: 76 };
    expect(run([voiced(0, 74)], opts)[0].signal).toBe('wrong');
    expect(run([voiced(0, 88)], opts)[0].signal).toBe('octave');
    expect(run(steady(76, 300), opts).at(-1)?.result?.evaluation.state).toBe('correct');
  });

  it('honours a longer heldMinMs (calibration: 2 s)', () => {
    const opts: HeldOptions = { ...ANY, config: { ...DEFAULT_SCORING_CONFIG, heldMinMs: 2000 } };
    expect(run(steady(74, 1900), opts).some((s) => s.result)).toBe(false);
    expect(run(steady(74, 2000), opts).at(-1)?.result).not.toBeNull();
  });
});

describe('evaluateHeld attempts (story 8)', () => {
  const G5: HeldOptions = { ...ANY, target: 79, range: null };
  const attempts = (steps: HeldStep[]) => steps.flatMap((s) => (s.attempt ? [s.attempt] : []));

  it('a wrong note held for 300 ms yields one attempt (cents from the target), never a result', () => {
    const steps = run(steady(81.1, 600), G5); // A5 +10c
    const found = attempts(steps);
    expect(found).toHaveLength(1);
    expect(found[0].evaluation).toEqual({ state: 'wrong', cents: 210 });
    expect(found[0].note).toBe(81);
    expect(steps.findIndex((s) => s.attempt) * HOP_S * 1000).toBeGreaterThanOrEqual(300);
    expect(steps.every((s) => s.result === null && s.signal === 'wrong')).toBe(true);
  });

  it('an octave above: state octave, octaveDir +1, cents folded to the target octave', () => {
    const [found] = attempts(run(steady(91.08, 320), G5));
    expect(found.evaluation).toEqual({ state: 'octave', octaveDir: 1, cents: 8 });
    expect(found.midi).toBeCloseTo(91.08, 9);
  });

  it('an octave below: octaveDir −1', () => {
    const [found] = attempts(run(steady(66.9, 320), { ...G5, target: 79 }));
    expect(found.evaluation).toEqual({ state: 'octave', octaveDir: -1, cents: -10 });
    const [two] = attempts(run(steady(55, 320), G5));
    expect(two.evaluation).toMatchObject({ state: 'octave', octaveDir: -1 });
  });

  it('a short blip (120 ms) yields nothing', () => {
    const steps = run([...steady(81, 120), ...Array.from({ length: 30 }, (_, i) => quiet(0.13 + i * HOP_S))], G5);
    expect(attempts(steps)).toEqual([]);
  });

  it('overblown then right: the attempt comes first, then the note resolves', () => {
    const steps = run([...steady(91, 320), ...steady(79, 320, 0.5)], G5);
    expect(attempts(steps).map((a) => a.evaluation.state)).toEqual(['octave']);
    expect(steps.at(-1)?.result?.evaluation.state).toBe('correct');
  });

  it('a new attempt needs a new hold: a long hold reports once; a gap > 150 ms starts another', () => {
    expect(attempts(run(steady(81, 2000), G5))).toHaveLength(1);
    const two = [...steady(81, 320), quiet(0.5), ...steady(83, 320, 0.7)];
    expect(attempts(run(two, G5)).map((a) => a.note)).toEqual([81, 83]);
  });

  it('no attempts for the any-note target (setup unchanged)', () => {
    expect(attempts(run(steady(74, 400)))).toEqual([]);
  });
});
