import { describe, expect, it } from 'vitest';
import {
  align,
  anchorAt,
  barAtBeat,
  beatToTime,
  clampTempo,
  clickBeats,
  countInClicks,
  loopRange,
  lowerBound,
  nextTempoPoint,
  normaliseLoop,
  noteAtBeat,
  positionAt,
  reanchorAtBeat,
  reanchorAtTime,
  secondsPerBeat,
  songClicks,
  songEndBeat,
  spanSeconds,
  tempoAt,
  TEMPO_MAX_PCT,
  TEMPO_MIN_PCT,
  timeToBeat,
  wrapAnchor,
  type Anchor,
} from './index';

const bar = (startBeat: number, lengthBeat: number, beats = 4, beatType = 4) => ({ startBeat, lengthBeat, beats, beatType });

describe('core/timing tempo and anchors (AD-7)', () => {
  it('seconds per quarter beat = 60 / (bpm × pct/100)', () => {
    expect(secondsPerBeat(120, 100)).toBe(0.5);
    expect(secondsPerBeat(120, 50)).toBe(1);
    expect(secondsPerBeat(100, 150)).toBeCloseTo(0.4, 12);
    expect(secondsPerBeat(100, 25)).toBeCloseTo(2.4, 12);
  });

  it('clamps tempo to 25–150% on the 5% grid', () => {
    expect(clampTempo(0)).toBe(TEMPO_MIN_PCT);
    expect(clampTempo(500)).toBe(TEMPO_MAX_PCT);
    expect(clampTempo(72)).toBe(70);
    expect(clampTempo(73)).toBe(75);
    expect(clampTempo(Number.NaN)).toBe(100);
  });

  it.each([25, 50, 75, 100, 125, 150])('beat ↔ time round-trips at %i%%', (pct) => {
    const a: Anchor = { t0: 3, beat0: -4, bpm: 96, pct };
    for (const beat of [-4, -1, 0, 0.5, 7.25, 100]) {
      const t = beatToTime(a, beat);
      expect(t).toBeCloseTo(3 + (beat + 4) * (60 / (96 * pct / 100)), 9);
      expect(timeToBeat(a, t)).toBeCloseTo(beat, 9);
    }
  });

  it('re-anchoring at a beat or a time keeps the position continuous (no jump)', () => {
    const a: Anchor = { t0: 10, beat0: 0, bpm: 120, pct: 100 };
    const b = reanchorAtBeat(a, 4, 50);
    expect(b).toEqual({ t0: 12, beat0: 4, bpm: 120, pct: 50 });
    expect(timeToBeat(b, 14)).toBe(6); // 120 bpm at 50%: one beat per second after the anchor
    const c = reanchorAtTime(a, 11, 150);
    expect(c.beat0).toBe(2);
    expect(timeToBeat(c, 11)).toBe(timeToBeat(a, 11));
  });

  it('a loop wrap re-anchors the loop start at the loop-end time', () => {
    const a: Anchor = { t0: 0, beat0: 0, bpm: 60, pct: 100 };
    const w = wrapAnchor(a, { startBeat: 8, endBeat: 16 });
    expect(w).toEqual({ t0: 16, beat0: 8, bpm: 60, pct: 100 });
    // Scheduling that already ran past the end wraps where it stopped.
    expect(wrapAnchor(a, { startBeat: 8, endBeat: 16 }, 16.5).t0).toBe(16.5);
  });

  it('positionAt uses the last segment that has started', () => {
    const anchors: Anchor[] = [
      { t0: 0, beat0: 0, bpm: 60, pct: 100 },
      { t0: 16, beat0: 8, bpm: 60, pct: 100 },
    ];
    expect(positionAt(anchors, 15.5)).toBe(15.5);
    expect(positionAt(anchors, 16)).toBe(8);
    expect(positionAt(anchors, 17)).toBe(9);
    expect(positionAt([], 1)).toBeNull();
    expect(anchorAt(anchors, -1)).toBe(anchors[0]);
  });
});

describe('core/timing tempo map (story 21)', () => {
  const map = [
    { beat: 0, bpm: 60 },
    { beat: 4, bpm: 120 },
    { beat: 6, bpm: 30 },
  ];

  it('tempoAt: the last point at or before the beat (the first one before any)', () => {
    expect(tempoAt(map, -2)).toBe(60);
    expect(tempoAt(map, 3.99)).toBe(60);
    expect(tempoAt(map, 4)).toBe(120);
    expect(tempoAt(map, 5.5)).toBe(120);
    expect(tempoAt(map, 100)).toBe(30);
    expect(tempoAt([{ beat: 0, bpm: 90 }], 7)).toBe(90);
  });

  it('nextTempoPoint: the first point strictly after the beat', () => {
    expect(nextTempoPoint(map, -4)).toEqual({ beat: 0, bpm: 60 });
    expect(nextTempoPoint(map, 0)).toEqual({ beat: 4, bpm: 120 });
    expect(nextTempoPoint(map, 4)).toEqual({ beat: 6, bpm: 30 });
    expect(nextTempoPoint(map, 6)).toBeNull();
  });

  it('spanSeconds adds each piece at its own tempo, scaled by the tempo %', () => {
    expect(spanSeconds(map, 0, 2, 100)).toBeCloseTo(2, 12);
    expect(spanSeconds(map, 3, 5, 100)).toBeCloseTo(1 + 0.5, 12);
    expect(spanSeconds(map, 0, 8, 100)).toBeCloseTo(4 + 1 + 4, 12);
    expect(spanSeconds(map, 3, 5, 50)).toBeCloseTo(3, 12);
    expect(spanSeconds(map, 3, 5, 150)).toBeCloseTo(1, 12);
    expect(spanSeconds(map, 5, 5, 100)).toBe(0);
    expect(spanSeconds([{ beat: 0, bpm: 120 }], 1, 3, 100)).toBeCloseTo(2 * secondsPerBeat(120, 100), 12);
  });

  it('wrapAnchor with a map takes the bpm in force at A', () => {
    const a: Anchor = { t0: 0, beat0: 6, bpm: 30, pct: 50 };
    const w = wrapAnchor(a, { startBeat: 2, endBeat: 8 }, 8, map);
    expect(w).toEqual({ t0: beatToTime(a, 8), beat0: 2, bpm: 60, pct: 50 });
    expect(wrapAnchor(a, { startBeat: 4, endBeat: 8 }, 8, map).bpm).toBe(120);
  });
});

describe('core/timing metronome grid', () => {
  it('4/4: four clicks, first accented', () => {
    expect(clickBeats(bar(8, 4))).toEqual([
      { beat: 8, accent: true },
      { beat: 9, accent: false },
      { beat: 10, accent: false },
      { beat: 11, accent: false },
    ]);
  });

  it('6/8: six eighth-note clicks', () => {
    const clicks = clickBeats(bar(0, 3, 6, 8));
    expect(clicks.map((c) => c.beat)).toEqual([0, 0.5, 1, 1.5, 2, 2.5]);
    expect(clicks.filter((c) => c.accent)).toHaveLength(1);
  });

  it('a pickup keeps the last beats of its bar, unaccented', () => {
    expect(clickBeats(bar(0, 1, 3, 4))).toEqual([{ beat: 0, accent: false }]);
    expect(songClicks([bar(0, 1, 3, 4), bar(1, 3, 3, 4)]).map((c) => [c.beat, c.accent])).toEqual([
      [0, false],
      [1, true],
      [2, false],
      [3, false],
    ]);
  });

  it('count-in: one full bar of the signature, ending at the start beat', () => {
    expect(countInClicks(0, { beats: 3, beatType: 4 })).toEqual([
      { beat: -3, accent: true },
      { beat: -2, accent: false },
      { beat: -1, accent: false },
    ]);
    expect(countInClicks(10, { beats: 2, beatType: 4 }).map((c) => c.beat)).toEqual([8, 9]);
  });
});

describe('core/timing lookups', () => {
  const notes = [{ startBeat: 0 }, { startBeat: 1 }, { startBeat: 1.5 }, { startBeat: 4 }];

  it('noteAtBeat: the last note started at or before the beat', () => {
    expect(noteAtBeat(notes, -0.5)).toBe(-1);
    expect(noteAtBeat(notes, 0)).toBe(0);
    expect(noteAtBeat(notes, 1.49)).toBe(1);
    expect(noteAtBeat(notes, 1.5)).toBe(2);
    expect(noteAtBeat(notes, 3.99)).toBe(2); // through a rest, the cursor stays
    expect(noteAtBeat(notes, 99)).toBe(3);
  });

  it('lowerBound: the first note at or after the beat', () => {
    expect(lowerBound(notes, 0)).toBe(0);
    expect(lowerBound(notes, 1.2)).toBe(2);
    expect(lowerBound(notes, 5)).toBe(4);
  });

  it('barAtBeat, loopRange and normaliseLoop', () => {
    const bars = [bar(0, 1, 3), bar(1, 3, 3), bar(4, 3, 3)];
    expect(barAtBeat(bars, -2)).toBe(0);
    expect(barAtBeat(bars, 3.9)).toBe(1);
    expect(barAtBeat(bars, 4)).toBe(2);
    expect(loopRange(bars, { startMeasure: 1, endMeasure: 2 })).toEqual({ startBeat: 1, endBeat: 7 });
    expect(loopRange(bars, { startMeasure: 1, endMeasure: 9 })).toBeNull();
    expect(normaliseLoop(5, 2)).toEqual({ startMeasure: 2, endMeasure: 5 });
  });

  it('songEndBeat: the last bar end, or a note ringing past it', () => {
    expect(songEndBeat([bar(0, 4), bar(4, 4)], [{ startBeat: 6, durationBeat: 1 }])).toBe(8);
    expect(songEndBeat([bar(0, 4)], [{ startBeat: 3, durationBeat: 3 }])).toBe(6);
    expect(songEndBeat([], [])).toBe(0);
  });
});

describe('core/timing align (AD-7)', () => {
  it('align(t, offsetMs) = t − offsetMs/1000; positionAt stays raw (unclamped)', () => {
    expect(align(2, 30)).toBeCloseTo(1.97);
    expect(align(2, 0)).toBe(2);
    const a: Anchor = { t0: 1, beat0: 0, bpm: 60, pct: 100 };
    expect(positionAt([a], 0.5)).toBeCloseTo(-0.5);
    expect(positionAt([a], 100)).toBeCloseTo(99);
  });
});
