import { describe, expect, it, vi } from 'vitest';

/** A fake context clock and voices that record every scheduled note. */
const h = vi.hoisted(() => ({
  ctx: { currentTime: 10 },
  played: [] as [number, number, number][],
}));

vi.mock('../audio-engine', () => ({
  engine: {
    startOutput: vi.fn(async () => ({ ok: true, value: h.ctx })),
    holdOutput: vi.fn(() => () => {}),
  },
}));

vi.mock('../../adapters/audio/voices', () => ({
  createVoices: vi.fn(async () => ({
    ok: true,
    value: {
      playNote: (midi: number, at: number, dur: number) => h.played.push([midi, at, dur]),
      click: vi.fn(),
      stopAll: vi.fn(),
    },
  })),
}));

import { lessonAudio, scheduleNotes } from './lesson-audio';

describe('lessonAudio.playNotes', () => {
  it('schedules timed notes on the voices: rests are silent, legato notes overlap the next slot', async () => {
    const r = await lessonAudio.playNotes([67, null, 67], { beats: [1, 1, 1], bpm: 60, legato: true });
    expect(r.ok).toBe(true);
    // Start = context time 10 + 0.15 s lead; 1 s per beat at 60 bpm; legato = slot + 0.04 s.
    expect(h.played).toHaveLength(2);
    const [[m0, at0, dur0], [m1, at1, dur1]] = h.played;
    expect(m0).toBe(67);
    expect(at0).toBeCloseTo(10.15);
    expect(dur0).toBeCloseTo(1.04);
    expect(m1).toBe(67);
    expect(at1).toBeCloseTo(12.15);
    expect(dur1).toBeCloseTo(1.04);
    lessonAudio.release();
  });
});

describe('scheduleNotes (timed Nghe & nhận)', () => {
  it('untimed: every note gets a 0.7 s slot and sounds for 90% of it', () => {
    const s = scheduleNotes([64, 67], 1);
    expect(s.map((n) => n.midi)).toEqual([64, 67]);
    expect(s[0].at).toBeCloseTo(1);
    expect(s[1].at).toBeCloseTo(1.7);
    expect(s[0].dur).toBeCloseTo(0.63);
  });

  it('beats at the step tempo: 1 beat then 2 beats at 60 bpm', () => {
    const s = scheduleNotes([67, 67], 0, { beats: [1, 2], bpm: 60 });
    expect(s[0].at).toBeCloseTo(0);
    expect(s[1].at).toBeCloseTo(1);
    expect(s[0].dur).toBeCloseTo(0.9);
    expect(s[1].dur).toBeCloseTo(1.8);
  });

  it('defaults to 80 bpm', () => {
    const s = scheduleNotes([67, 67], 0, { beats: [1, 1] });
    expect(s[1].at).toBeCloseTo(0.75);
  });

  it('a rest is a silent slot of its beats', () => {
    const s = scheduleNotes([67, null, 67], 0, { beats: [1, 1, 1], bpm: 60 });
    expect(s).toHaveLength(2);
    expect(s[1].at).toBeCloseTo(2);
  });

  it('legato notes run into the next with no gap; detached notes leave one', () => {
    const legato = scheduleNotes([67, 69], 0, { beats: [1, 1], bpm: 60, legato: true });
    expect(legato[0].at + legato[0].dur).toBeGreaterThan(legato[1].at);
    const detached = scheduleNotes([67, 69], 0, { beats: [1, 1], bpm: 60 });
    expect(detached[0].at + detached[0].dur).toBeLessThan(detached[1].at);
  });
});
