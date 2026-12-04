import { describe, expect, it } from 'vitest';
import { benchmarkDetector, benchmarkInput } from './benchmark';
import { DEFAULT_PITCH_CONFIG, detectFrame } from './frame';

/** A clock that advances `stepMs` on every call, so each timed run lasts exactly `stepMs`. */
function fixedClock(stepMs: number) {
  let t = 0;
  let calls = 0;
  return {
    now: () => {
      calls++;
      return (t += stepMs);
    },
    calls: () => calls,
  };
}

const minHz = DEFAULT_PITCH_CONFIG.acceptHz.min;

describe('benchmarkDetector (story 19)', () => {
  it('reports mean, p95 and max from the injected clock, with a one-quantum budget at 48 kHz', () => {
    const clock = fixedClock(0.5);
    const r = benchmarkDetector({ now: clock.now, minHz, runs: 40 });
    expect(clock.calls()).toBe(80); // two reads per timed run, none during warm-up
    expect(r.meanMs).toBeCloseTo(0.5, 9);
    expect(r.p95Ms).toBeCloseTo(0.5, 9);
    expect(r.maxMs).toBeCloseTo(0.5, 9);
    expect(r.budgetMs).toBeCloseTo((128 / 48000) * 1000, 9);
    expect(r.budgetMs).toBeCloseTo(2.667, 3);
    // load = mean ÷ hop time (512 samples at 48 kHz = 10.67 ms).
    expect(r.loadPct).toBeCloseTo((0.5 / ((512 / 48000) * 1000)) * 100, 9);
    expect(r.ok).toBe(true);
  });

  it('ok flips when p95 exceeds the budget', () => {
    expect(benchmarkDetector({ now: fixedClock(2.6).now, minHz, runs: 10 }).ok).toBe(true);
    const slow = benchmarkDetector({ now: fixedClock(2.7).now, minHz, runs: 10 });
    expect(slow.ok).toBe(false);
    expect(slow.p95Ms).toBeGreaterThan(slow.budgetMs);
  });

  it('p95 ignores the slowest 5 % but max does not', () => {
    // 100 runs: 95 last 1 ms, the last 5 last 10 ms.
    let t = 0;
    let call = 0;
    const now = () => {
      const run = call >> 1;
      const end = call % 2 === 1;
      call++;
      if (end) t += run < 95 ? 1 : 10;
      return t;
    };
    const r = benchmarkDetector({ now, minHz, runs: 100 });
    expect(r.p95Ms).toBeCloseTo(1, 9);
    expect(r.maxMs).toBeCloseTo(10, 9);
    expect(r.meanMs).toBeCloseTo((95 + 50) / 100, 9);
    expect(r.ok).toBe(true);
  });

  it('the budget follows the sample rate', () => {
    const r = benchmarkDetector({ now: fixedClock(1).now, minHz, sampleRate: 44100, runs: 5 });
    expect(r.budgetMs).toBeCloseTo((128 / 44100) * 1000, 9);
    expect(r.loadPct).toBeCloseTo((1 / ((512 / 44100) * 1000)) * 100, 9);
  });
});

describe('benchmarkInput: the timed call does real detection work', () => {
  it('the bench window is detected as C4 with the given minHz', () => {
    for (const lowest of [minHz, 196]) {
      const { buf, config } = benchmarkInput(48000, lowest);
      expect(config.acceptHz.min).toBe(lowest);
      const f = detectFrame(buf, 48000, 0, config);
      expect(f.hz).not.toBeNull();
      expect(Math.round(f.midi as number)).toBe(60);
    }
  });
});
