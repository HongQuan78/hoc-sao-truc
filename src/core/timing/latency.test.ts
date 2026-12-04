import { describe, expect, it } from 'vitest';
import { calibrateTaps, looksLate, matchTaps, median } from './index';

/** 4 lead-in clicks then 8 counted clicks at 100 BPM (0.6 s apart), counted from t0 = 10 s. */
const T0 = 10;
const LEAD_IN = [0, 1, 2, 3].map((k) => T0 - (4 - k) * 0.6);
const CLICKS = Array.from({ length: 8 }, (_, k) => T0 + k * 0.6);
const tapsAt = (lagsMs: readonly number[], clicks = CLICKS) => lagsMs.map((lag, k) => clicks[k] + lag / 1000);

describe('core/timing latency calibration (story 17)', () => {
  it('median of odd and even lists', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it('steady tapper: 8 taps at +80…+110 ms with 12 ms input latency → tap 95, mic 107', () => {
    const r = calibrateTaps(CLICKS, tapsAt([80, 85, 90, 95, 95, 100, 105, 110]), 0.012);
    expect(r).toEqual({ ok: true, tapOffsetMs: 95, micOffsetMs: 107, matched: 8 });
  });

  it('too few: 5 matched taps → try again (tooFew)', () => {
    const r = calibrateTaps(CLICKS, tapsAt([90, 90, 90, 90, 90]), 0.012);
    expect(r).toEqual({ ok: false, reason: 'tooFew', matched: 5 });
  });

  it('uneven: 8 taps with lags 20…85 ms (spread 65) → try again (uneven)', () => {
    const r = calibrateTaps(CLICKS, tapsAt([20, 30, 40, 50, 60, 70, 80, 85]), 0);
    expect(r).toEqual({ ok: false, reason: 'uneven', matched: 8 });
  });

  it('a spread just under 60 ms is valid; exactly 60 ms is uneven', () => {
    expect(calibrateTaps(CLICKS, tapsAt([40, 50, 60, 70, 80, 90, 95, 99]), 0).ok).toBe(true);
    expect(calibrateTaps(CLICKS, tapsAt([40, 50, 60, 70, 80, 90, 95, 100]), 0)).toMatchObject({ ok: false, reason: 'uneven' });
  });

  it('lead-in taps are ignored; the counted taps still calibrate', () => {
    const lead = tapsAt([90, 90, 90, 90], LEAD_IN);
    const good = tapsAt([90, 92, 94, 96, 98, 100, 102, 104]);
    expect(matchTaps(CLICKS, [...lead, ...good])).toHaveLength(8);
    expect(calibrateTaps(CLICKS, [...lead, ...good], 0)).toEqual({ ok: true, tapOffsetMs: 97, micOffsetMs: 97, matched: 8 });
  });

  it('double tap: the first tap in a click window counts, the second is ignored', () => {
    const taps = tapsAt([90, 90, 90, 90, 90, 90, 90, 90]);
    taps.push(CLICKS[0] + 0.2); // a second tap at +200 ms on click 0
    const lags = matchTaps(CLICKS, taps);
    expect(lags).toHaveLength(8);
    expect(lags.every((l) => Math.abs(l - 90) < 1e-6)).toBe(true);
    expect(calibrateTaps(CLICKS, taps, 0)).toMatchObject({ ok: true, tapOffsetMs: 90 });
  });

  it('taps outside ±250 ms of every click do not match', () => {
    expect(matchTaps(CLICKS, [CLICKS[0] + 0.26, CLICKS[3] - 0.26])).toEqual([]);
    expect(matchTaps(CLICKS, [CLICKS[0] - 0.24])).toHaveLength(1);
  });

  it('negative (early) lags are kept signed', () => {
    const r = calibrateTaps(CLICKS, tapsAt([-30, -25, -20, -20, -20, -10, -10, -5]), 0.01);
    expect(r).toEqual({ ok: true, tapOffsetMs: -20, micOffsetMs: -10, matched: 8 });
  });

  it('no input latency (timing() null) → mic = tap; non-finite counts as 0', () => {
    const taps = tapsAt([95, 95, 95, 95, 95, 95, 95, 95]);
    expect(calibrateTaps(CLICKS, taps, null)).toMatchObject({ tapOffsetMs: 95, micOffsetMs: 95 });
    expect(calibrateTaps(CLICKS, taps, undefined)).toMatchObject({ tapOffsetMs: 95, micOffsetMs: 95 });
    expect(calibrateTaps(CLICKS, taps, Number.NaN)).toMatchObject({ tapOffsetMs: 95, micOffsetMs: 95 });
  });

  it('looksLate: 10 onsets with median 120 ms → true', () => {
    expect(looksLate([100, 110, 115, 118, 120, 120, 125, 130, 140, 150])).toBe(true);
  });

  it('looksLate: 7 onsets at +150 ms → false (too few)', () => {
    expect(looksLate(Array(7).fill(150))).toBe(false);
  });

  it('looksLate: null onsets do not count; median just under 60 → false', () => {
    expect(looksLate([...Array(7).fill(150), null, null])).toBe(false);
    expect(looksLate([...Array(8).fill(60)])).toBe(true);
    expect(looksLate([...Array(4).fill(59), ...Array(4).fill(59.9)])).toBe(false);
  });
});
