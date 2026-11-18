import { describe, expect, it } from 'vitest';
import {
  clampCents,
  createPitchTrail,
  formatCents,
  smoothToward,
  trailSegments,
  TRAIL_KEEP_S,
  tuneZoneOf,
  tunerCentsOf,
  type TrailSample,
} from './tuner';

describe('tuneZoneOf (DEFAULT_SCORING_CONFIG zones, edges inclusive)', () => {
  it.each([
    [0, 'in'],
    [10, 'in'],
    [-10, 'in'],
    [10.01, 'near'],
    [-25, 'near'],
    [25, 'near'],
    [25.01, 'far'],
    [-40, 'far'],
  ] as const)('%s c → %s', (c, zone) => {
    expect(tuneZoneOf(c)).toBe(zone);
  });

  it('cents from a fractional MIDI number survive float noise at the edges', () => {
    expect(tunerCentsOf(74.1)).toBe(10);
    expect(tuneZoneOf(tunerCentsOf(74.1))).toBe('in');
    expect(tunerCentsOf(73.75)).toBe(-25);
    expect(tuneZoneOf(tunerCentsOf(73.75))).toBe('near');
    expect(tunerCentsOf(74.04)).toBe(4);
  });

  it('honours custom zones', () => {
    expect(tuneZoneOf(12, { in: 15, near: 30 })).toBe('in');
  });
});

describe('formatCents', () => {
  it('uses a real minus sign, a plus sign and ±0', () => {
    expect(formatCents(18)).toBe('+18');
    expect(formatCents(-40)).toBe('−40');
    expect(formatCents(0)).toBe('±0');
    expect(formatCents(-0.4)).toBe('±0');
    expect(formatCents(17.6)).toBe('+18');
  });
});

describe('ribbon smoothing', () => {
  it('k = 1 − exp(−dt·11), or 30 under reduced motion', () => {
    const dt = 1 / 60;
    expect(smoothToward(0, 10, dt)).toBeCloseTo(10 * (1 - Math.exp(-dt * 11)), 10);
    expect(smoothToward(0, 10, dt, true)).toBeCloseTo(10 * (1 - Math.exp(-dt * 30)), 10);
  });

  it('never overshoots (no spring) and holds still at dt 0', () => {
    let x = 0;
    for (let i = 0; i < 200; i++) {
      x = smoothToward(x, 20, 1 / 60);
      expect(x).toBeLessThanOrEqual(20);
    }
    expect(x).toBeCloseTo(20, 3);
    expect(smoothToward(5, 20, 0)).toBe(5);
  });

  it('clamps cents to the ±50 ribbon', () => {
    expect(clampCents(-60)).toBe(-50);
    expect(clampCents(70)).toBe(50);
    expect(clampCents(12)).toBe(12);
  });
});

const collect = (trail: { forEach(fn: (s: TrailSample) => void): void }) => {
  const out: TrailSample[] = [];
  trail.forEach((s) => out.push(s));
  return out;
};

describe('pitch trail ring buffer', () => {
  it('keeps only the last 5.2 s, oldest first', () => {
    const trail = createPitchTrail();
    for (let i = 0; i <= 1000; i++) trail.push({ t: i * 0.01, cents: 0 });
    const samples = collect(trail);
    expect(trail.newestT).toBeCloseTo(10);
    expect(samples[0].t).toBeGreaterThanOrEqual(10 - TRAIL_KEEP_S - 1e-9);
    expect(samples.every((s, i) => i === 0 || s.t > samples[i - 1].t)).toBe(true);
    expect(trail.size).toBe(samples.length);
  });

  it('grows past its initial capacity without losing order', () => {
    const trail = createPitchTrail(5.2, 4);
    for (let i = 0; i < 50; i++) trail.push({ t: i * 0.001, cents: i });
    expect(collect(trail).map((s) => s.cents)).toEqual([...Array(50).keys()]);
  });

  it('clear empties it', () => {
    const trail = createPitchTrail();
    trail.push({ t: 1, cents: 0 });
    trail.clear();
    expect(trail.size).toBe(0);
    expect(trail.newestT).toBeNull();
  });
});

describe('trailSegments (break rules)', () => {
  const build = (samples: TrailSample[]) => {
    const trail = createPitchTrail();
    for (const s of samples) trail.push(s);
    return trailSegments(trail);
  };

  it('joins consecutive voiced samples and colours by zone', () => {
    const segs = build([
      { t: 0, cents: 2 },
      { t: 0.01, cents: 15 },
      { t: 0.02, cents: 30 },
    ]);
    expect(segs.map((s) => s.zone)).toEqual(['near', 'far']);
    expect(segs[0]).toMatchObject({ t0: 0, c0: 2, t1: 0.01, c1: 15 });
  });

  it('breaks when either sample is unvoiced', () => {
    expect(build([{ t: 0, cents: 0 }, { t: 0.01, cents: null }, { t: 0.02, cents: 0 }])).toEqual([]);
  });

  it('breaks over a gap above 120 ms (120 ms itself still joins)', () => {
    expect(build([{ t: 0, cents: 0 }, { t: 0.121, cents: 0 }])).toEqual([]);
    expect(build([{ t: 0, cents: 0 }, { t: 0.12, cents: 0 }])).toHaveLength(1);
  });

  it('breaks on a jump above 40 c', () => {
    expect(build([{ t: 0, cents: -20 }, { t: 0.01, cents: 21 }])).toEqual([]);
    expect(build([{ t: 0, cents: -20 }, { t: 0.01, cents: 20 }])).toHaveLength(1);
  });
});
