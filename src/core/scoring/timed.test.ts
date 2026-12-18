import { describe, expect, it } from 'vitest';
import type { ExpectedNote } from '../schemas';
import { DEFAULT_SCORING_CONFIG } from './config';
import { runMetrics } from './metrics';
import { discardTempoRun, finishTempoRun, startTempoRun, tempoFrame, tempoRows, type TempoRun } from './tempo-run';
import { evaluateTimed, requiredHoldBeats, type BeatFrame, type TimedOptions } from './timed';

const HOP_MS = (512 / 48000) * 1000;

/** `midis` as one-beat notes, beat i. */
function notesOf(midis: readonly number[], durationBeat = 1): ExpectedNote[] {
  return midis.map((midi, i) => ({
    scoreId: 's',
    transpose: 0,
    revision: 1,
    parserVersion: 1,
    noteKey: `${Math.floor(i / 4)}:${i % 4}:0`,
    measureIndex: Math.floor(i / 4),
    measureLabel: String(Math.floor(i / 4) + 1),
    beatInMeasure: i % 4,
    startBeat: i * durationBeat,
    durationBeat,
    passIndex: 0,
    midi,
  }));
}

type Tone = { from: number; to: number; midi: number | null };

/** Frames one hop apart from `fromMs` to `toMs`, sounding `tones` (ms on the aligned axis). */
function framesOf(tones: readonly Tone[], msPerBeat: number, fromMs = -500, toMs?: number): BeatFrame[] {
  const end = toMs ?? Math.max(...tones.map((x) => x.to)) + 200;
  const out: BeatFrame[] = [];
  for (let ms = fromMs; ms <= end; ms += HOP_MS) {
    const tone = tones.find((x) => ms >= x.from && ms < x.to);
    out.push({ t: ms / 1000, beat: ms / msPerBeat, msPerBeat, midi: tone?.midi ?? null });
  }
  return out;
}

/** Each note played `lateMs` late, for `ratio` of its length, with a breath between. */
function played(midis: readonly (number | null)[], msPerBeat: number, lateMs = 0, ratio = 0.9): Tone[] {
  return midis.map((midi, i) => ({ from: i * msPerBeat + lateMs, to: i * msPerBeat + lateMs + ratio * msPerBeat, midi }));
}

const opts = (tempoPct = 100): TimedOptions => ({ config: DEFAULT_SCORING_CONFIG, tempoPct });

function runAll(notes: ExpectedNote[], frames: BeatFrame[], o = opts()): TempoRun {
  let run = startTempoRun('r', notes);
  for (const f of frames) run = tempoFrame(run, f, o);
  return finishTempoRun(run, o);
}

describe('evaluateTimed (CAP-9)', () => {
  it('required hold = max(ratio × dur, min(heldMinMs, 0.9 × dur))', () => {
    expect(requiredHoldBeats(1, 1000, DEFAULT_SCORING_CONFIG)).toBeCloseTo(0.7); // 700 ms
    expect(requiredHoldBeats(1, 200, DEFAULT_SCORING_CONFIG)).toBeCloseTo(0.9); // 200 ms note: 180 ms
    expect(requiredHoldBeats(0.5, 1000, DEFAULT_SCORING_CONFIG)).toBeCloseTo(0.35);
  });

  it('octave: the target +12 held → octave, octaveDir 1, cents folded', () => {
    const [note] = notesOf([74]);
    const r = evaluateTimed(note, framesOf([{ from: 20, to: 950, midi: 86.08 }], 1000), opts());
    expect(r.evaluation).toMatchObject({ state: 'octave', octaveDir: 1, cents: 8 });
    expect(r.evaluation.onsetMs).toBeGreaterThan(15);
    expect(r.measuredMidi).toBeCloseTo(86.08);
  });

  it('another note held → wrong; nothing long enough → missed', () => {
    const [note] = notesOf([74]);
    expect(evaluateTimed(note, framesOf([{ from: 0, to: 900, midi: 76 }], 1000), opts()).evaluation.state).toBe('wrong');
    expect(evaluateTimed(note, framesOf([{ from: 0, to: 300, midi: 74 }], 1000), opts()).evaluation).toEqual({ state: 'missed' });
  });

  it('a slightly flat note is offpitch by its median cents', () => {
    const [note] = notesOf([74]);
    expect(evaluateTimed(note, framesOf([{ from: 0, to: 900, midi: 73.8 }], 1000), opts()).evaluation).toMatchObject({ state: 'offpitch', cents: -20 });
  });
});

describe('TempoRun (I/O matrix)', () => {
  const midis = [74, 76, 78, 79];

  it('clean run: every note on pitch within ±40 ms → all correct, on time 100%', () => {
    const notes = notesOf(midis);
    const tones = played(midis, 500, 0).map((x, i) => ({ ...x, from: x.from + [-40, 25, 40, -10][i] }));
    const run = runAll(notes, framesOf(tones, 500));
    const rows = tempoRows(run);
    expect(rows.map((r) => r.state)).toEqual(['correct', 'correct', 'correct', 'correct']);
    rows.forEach((r, i) => expect(Math.abs(r.onsetMs! - [-40, 25, 40, -10][i])).toBeLessThan(HOP_MS + 0.1));
    expect(runMetrics(notes.length, rows, 100).pctOnTime).toBe(100);
  });

  it('late player: onsets +150 ms at 100% → still correct, on time 0%', () => {
    const notes = notesOf(midis);
    const run = runAll(notes, framesOf(played(midis, 1000, 150, 1), 1000));
    const rows = tempoRows(run);
    expect(rows.map((r) => r.state)).toEqual(Array(4).fill('correct'));
    rows.forEach((r) => expect(r.onsetMs).toBeGreaterThanOrEqual(150));
    const m = runMetrics(notes.length, rows, 100);
    expect(m.pctOnTime).toBe(0);
    expect(m.pctCorrect).toBe(100);
  });

  it('slow tempo: at 50% the window is 200 ms, so +150 ms is on time', () => {
    const notes = notesOf(midis);
    expect(DEFAULT_SCORING_CONFIG.onTimeMs(50)).toBe(200);
    const run = runAll(notes, framesOf(played(midis, 2000, 150, 0.9), 2000), opts(50));
    expect(runMetrics(notes.length, tempoRows(run), 50).pctOnTime).toBe(100);
  });

  it('silence: nothing voiced in a window → missed, onset null, left out of on time', () => {
    const notes = notesOf(midis);
    const run = runAll(notes, framesOf(played([74, null, 78, 79], 500), 500));
    const rows = tempoRows(run);
    expect(rows[1]).toMatchObject({ state: 'missed', onsetMs: null, measuredMidi: null, centsFromTarget: null });
    const m = runMetrics(notes.length, rows, 100);
    expect(m.pctOnTime).toBe(100); // 3 of 3 onsets
    expect(m.pctCorrect).toBe(75);
  });

  it('legato repeat: the same pitch carried over with no gap is graded, with no onset', () => {
    const notes = notesOf([74, 74]);
    const run = runAll(notes, framesOf([{ from: 0, to: 1950, midi: 74 }], 1000));
    const rows = tempoRows(run);
    expect(rows.map((r) => r.state)).toEqual(['correct', 'correct']);
    expect(rows[0].onsetMs).not.toBeNull();
    expect(rows[1].onsetMs).toBeNull();
  });

  it('notes are graded as soon as a frame passes their end; rows are valid NoteResults', () => {
    const notes = notesOf(midis);
    let run = startTempoRun('run-9', notes);
    const frames = framesOf(played(midis, 500), 500);
    const firstAfter = frames.findIndex((f) => f.beat >= 1);
    for (const f of frames.slice(0, firstAfter)) run = tempoFrame(run, f, opts());
    expect(Object.keys(run.results)).toEqual([]);
    run = tempoFrame(run, frames[firstAfter], opts());
    expect(Object.keys(run.results)).toEqual(['0:0:0']);
    expect(run.results['0:0:0']).toMatchObject({ sessionId: 'run-9', expectedMidi: 74, measureIndex: 0 });
    expect(run.frames.length).toBeLessThan(60); // pruned to what the next note can need
  });

  it('a run that sees frames past its last note finishes by itself; discard keeps nothing running', () => {
    const notes = notesOf(midis);
    let run = startTempoRun('r', notes);
    for (const f of framesOf(played(midis, 500), 500)) run = tempoFrame(run, f, opts());
    expect(run.status).toBe('finished');
    expect(discardTempoRun(startTempoRun('x', notes)).status).toBe('discarded');
    expect(discardTempoRun(run)).toBe(run);
  });

  it('finishing early grades the rest as missed', () => {
    const notes = notesOf(midis);
    const run = finishTempoRun(startTempoRun('r', notes), opts());
    expect(tempoRows(run).map((r) => r.state)).toEqual(Array(4).fill('missed'));
    expect(runMetrics(4, tempoRows(run), 100).pctOnTime).toBeNull();
  });
});
