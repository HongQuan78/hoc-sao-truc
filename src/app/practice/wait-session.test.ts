import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appError } from '../../core/errors';
import { measureTimeline, parseScore, tempoMap, toExpectedNotes } from '../../core/musicxml';
import { DEFAULT_PITCH_CONFIG, type PitchFrame } from '../../core/pitch';
import { err, ok } from '../../core/result';
import { DEFAULT_SCORING_CONFIG } from '../../core/scoring';
import { xmlToNode } from '../../test-fixtures/musicxml/golden';
import type { EngineState } from '../audio-engine';
import { createTransport, INITIAL_TRANSPORT_STATE, useTransportStore, type LoadedSong, type Transport } from '../transport';
import { abSectionOf, type SaveOutcome, type SaveRun } from './save-run';
import { INITIAL_PRACTICE_STATE, usePracticeStore, type RunSnapshot } from './store';
import { createWaitPractice, type PracticeMic, type WaitPractice } from './wait-practice';

const q = (step: string, octave = 5) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>1</duration><voice>1</voice></note>`;

/** Two 4/4 bars: G A G G | B C6 D6 E6 (sounding MIDI 79 81 79 79 | 83 84 86 88). */
const SONG = `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">
  <measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
    <direction><sound tempo="120"/></direction>${q('G')}${q('A')}${q('G')}${q('G')}</measure>
  <measure number="2">${q('B')}${q('C', 6)}${q('D', 6)}${q('E', 6)}</measure>
</part></score-partwise>`;

function songOf(xml: string): LoadedSong {
  const root = xmlToNode(xml);
  const parsed = parseScore(root, 'x');
  const bars = measureTimeline(root);
  if (!parsed.ok || !bars.ok) throw new Error('fixture');
  const tempos = tempoMap(root);
  if (!tempos.ok) throw new Error('fixture');
  return { tempos: tempos.value, notes: toExpectedNotes('s', 1, 0, parsed.value.notes), bars: bars.value };
}

const MIDIS = [79, 81, 79, 79, 83, 84, 86, 88];
const HOP_S = 512 / 48000;

function harness(opts: { denied?: boolean } = {}) {
  const listeners = new Set<(f: PitchFrame) => void>();
  const micState = new Set<(s: EngineState) => void>();
  const transportState = new Set<(s: EngineState) => void>();
  let state: EngineState = 'idle';
  const mic: PracticeMic = {
    start: vi.fn(async () => {
      if (opts.denied) return err(appError('mic.denied'));
      state = 'running';
      return ok(undefined);
    }),
    resume: vi.fn(async () => {
      state = 'running';
      return ok(undefined);
    }),
    get state() {
      return state;
    },
    lastError: null,
    subscribeState: (fn) => {
      micState.add(fn);
      return () => void micState.delete(fn);
    },
    pitch: {
      subscribe: vi.fn((fn: (f: PitchFrame) => void) => {
        listeners.add(fn);
        return () => void listeners.delete(fn);
      }),
    },
    config: DEFAULT_PITCH_CONFIG,
  };
  const intervals = new Set<unknown>();
  const engine = {
    startOutput: vi.fn(async () => ok({} as BaseAudioContext)),
    holdOutput: vi.fn(() => () => {}),
    timing: () => ({ now: 1 }),
    subscribeState: (fn: (s: EngineState) => void) => {
      transportState.add(fn);
      return () => void transportState.delete(fn);
    },
  };
  const loadVoices = vi.fn(async () => ok({ playNote: vi.fn(), click: vi.fn(), stopAll: vi.fn(), dispose: vi.fn() }));
  const transport: Transport = createTransport({
    engine,
    loadVoices,
    loadSong: async () => ok(songOf(SONG)),
    recordError: () => {},
    setInterval: () => {
      const id = Symbol('timer');
      intervals.add(id);
      return id;
    },
    clearInterval: (id) => intervals.delete(id),
    requestFrame: () => 0,
    cancelFrame: () => {},
  });
  let runs = 0;
  const snapshot = vi.fn((): RunSnapshot => {
    const t = useTransportStore.getState();
    return { mode: 'wait', profile: null, scoring: DEFAULT_SCORING_CONFIG, transpose: 0, tempoPct: t.tempoPct, abSection: abSectionOf(t.bars, t.loop), offsets: { micOffsetMs: 0, tapOffsetMs: 0 } };
  });
  const outcome: { next: SaveOutcome } = { next: { verdict: { kind: 'first' }, saved: true, notSaved: null, error: null } };
  const saveRun = vi.fn<SaveRun>(async () => outcome.next);
  const practice: WaitPractice = createWaitPractice({
    mic,
    transport,
    transportStore: useTransportStore,
    snapshot,
    newRunId: () => `run-${++runs}`,
    saveRun,
  });
  let t = 0;
  const emit = (f: PitchFrame) => [...listeners].forEach((fn) => fn(f));
  const hold = (midi: number, ms: number) => {
    const end = t + ms / 1000;
    for (; t <= end; t += HOP_S) emit({ t, hz: 1, midi, clarity: 0.97, rms: 0.1 });
  };
  const rest = (ms: number) => {
    const end = t + ms / 1000;
    for (; t <= end; t += HOP_S) emit({ t, hz: null, midi: null, clarity: 0.1, rms: 0.001 });
  };
  /** Plays `midi` the way a learner would: a short breath, then the note. */
  const play = (midi: number) => {
    rest(170);
    hold(midi, 320);
  };
  const interrupt = () => {
    state = 'needsGesture';
    transportState.forEach((fn) => fn(state));
    micState.forEach((fn) => fn(state));
  };
  return { mic, transport, practice, engine, loadVoices, listeners, intervals, snapshot, saveRun, outcome, hold, rest, play, interrupt };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const tStore = useTransportStore.getState;
const pStore = usePracticeStore.getState;

async function listening(h: ReturnType<typeof harness>) {
  await h.transport.load('s');
  h.transport.setMode('wait');
  h.practice.play();
  await flush();
}

let current: ReturnType<typeof harness> | null = null;
const make = (opts?: Parameters<typeof harness>[0]) => (current = harness(opts));

beforeEach(() => {
  useTransportStore.setState({ ...INITIAL_TRANSPORT_STATE });
  usePracticeStore.setState({ ...INITIAL_PRACTICE_STATE });
});
afterEach(() => {
  current?.practice.dispose();
  current?.transport.dispose();
  current = null;
});

describe('Wait session (AD-14)', () => {
  it('holding each target for 300 ms walks the cursor to the end, every note green, without the clock ever running', async () => {
    const h = make();
    await listening(h);
    expect(tStore()).toMatchObject({ mode: 'wait', playing: true, currentNoteKey: '0:0:0' });
    expect(pStore()).toMatchObject({ status: 'running', runId: 'run-1', noteKeys: expect.arrayContaining(['0:0:0', '1:3:0']) });
    for (const m of MIDIS) h.play(m);
    expect(pStore().status).toBe('finished');
    expect(Object.values(pStore().results).map((r) => r.state)).toEqual(Array(8).fill('correct'));
    expect(tStore()).toMatchObject({ playing: false, currentNoteKey: '1:3:0' });
    expect(h.engine.startOutput).not.toHaveBeenCalled();
    expect(h.loadVoices).not.toHaveBeenCalled();
    expect(h.intervals.size).toBe(0);
    expect(h.listeners.size).toBe(0); // stopped listening at the end
  });

  it('a note first played an octave high: its row is octave with folded cents, and no wrong is counted', async () => {
    const h = make();
    await listening(h);
    h.rest(170);
    h.hold(91.06, 320);
    expect(pStore().live).toEqual({ noteKey: '0:0:0', evaluation: { state: 'octave', octaveDir: 1, cents: 6 } });
    h.play(79);
    expect(tStore().currentNoteKey).toBe('0:1:0');
    expect(pStore().live).toBeNull();
    expect(pStore().results['0:0:0']).toMatchObject({ state: 'octave', centsFromTarget: 6, expectedMidi: 79, sessionId: 'run-1' });
    expect(Object.values(pStore().results).filter((r) => r.state === 'wrong')).toHaveLength(0);
  });

  it('repeated notes need a re-attack: one unbroken G5 clears only the first of the two', async () => {
    const h = make();
    await listening(h);
    h.play(79);
    h.play(81);
    expect(tStore().currentNoteKey).toBe('0:2:0');
    h.hold(79, 1500); // bars 0:2 and 0:3 are both G5
    expect(tStore().currentNoteKey).toBe('0:3:0');
    h.play(79);
    expect(tStore().currentNoteKey).toBe('1:0:0');
  });

  it('takes the run snapshot at start; the store hears about results and advances only', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setMode('wait');
    h.transport.setTempo(75);
    const writes = vi.fn();
    const off = usePracticeStore.subscribe(writes);
    h.practice.play();
    await flush();
    expect(h.snapshot).toHaveBeenCalledOnce();
    expect(pStore().snapshot).toMatchObject({ tempoPct: 75, transpose: 0, scoring: { rightNoteCents: 50, heldMinMs: 300 } });
    writes.mockClear();
    h.hold(79, 320); // ~30 frames
    expect(writes.mock.calls.length).toBeLessThanOrEqual(4);
    off();
  });

  it('chip: two misses in a bar of four shows "Thử chậm hơn?"; tapping it slows by 20 points (snapped to 5 BPM) and dismisses it', async () => {
    const h = make();
    await listening(h);
    h.rest(170);
    h.hold(80, 320); // wrong on 0:0
    h.play(79);
    h.rest(170);
    h.hold(82, 320); // wrong on 0:1
    expect(pStore().chips).toEqual([{ bar: '0:0', measureIndex: 0, measureLabel: '1' }]);
    h.practice.slowerFromChip('0:0');
    expect(tStore().tempoPct).toBeCloseTo((95 * 100) / 120, 9); // 80% of ♩ 120 = ♩ 96 → ♩ 95
    expect(pStore().chips).toEqual([]);
    useTransportStore.setState({ tempoPct: 30 });
    h.play(81);
    h.rest(170);
    h.hold(78, 320); // a third miss: the chip stays dismissed this run
    expect(pStore().chips).toEqual([]);
  });

  it('chip outside Chờ (a sheet red-sea chip in Theo nhịp): slows by 20 points (snapped to 5 BPM) and leaves the practice store alone', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setMode('tempo');
    const writes = vi.fn();
    const off = usePracticeStore.subscribe(writes);
    h.practice.slowerFromChip('0:0');
    expect(tStore().tempoPct).toBeCloseTo((95 * 100) / 120, 9); // 80% of ♩ 120 = ♩ 96 → ♩ 95
    expect(writes).not.toHaveBeenCalled();
    off();
  });

  it('a loop wraps from B to A and starts a new run that clears the colouring', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setMode('wait');
    h.transport.setLoop({ startMeasure: 1, endMeasure: 1 });
    h.transport.stop();
    h.practice.play();
    await flush();
    expect(tStore().currentNoteKey).toBe('1:0:0');
    for (const m of [83, 84, 86]) h.play(m);
    expect(Object.keys(pStore().results)).toHaveLength(3);
    h.play(88);
    expect(tStore()).toMatchObject({ currentNoteKey: '1:0:0', playing: true });
    expect(pStore()).toMatchObject({ status: 'running', runId: 'run-2', results: {} });
    h.play(83);
    expect(pStore().results['1:0:0'].state).toBe('correct');
  });

  it('a loop set mid-run: reaching its B wraps to A, the old run is discarded and a new run starts', async () => {
    const h = make();
    await listening(h);
    h.play(79);
    h.transport.toggleBarLoop(); // loop bar 1 (measure 0) while on 0:1
    const statuses: string[] = [];
    const off = usePracticeStore.subscribe((s, prev) => {
      if (s.status !== prev.status || s.runId !== prev.runId) statuses.push(`${s.runId}:${s.status}`);
    });
    for (const m of [81, 79, 79]) h.play(m);
    off();
    expect(statuses).toEqual(['run-1:discarded', 'run-2:running']);
    expect(tStore()).toMatchObject({ currentNoteKey: '0:0:0', playing: true });
    expect(pStore()).toMatchObject({ runId: 'run-2', results: {} });
  });

  it('a loop cleared mid-run: past the old B the cursor keeps advancing under a new run', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setMode('wait');
    h.transport.setLoop({ startMeasure: 0, endMeasure: 0 });
    h.practice.play();
    await flush();
    h.play(79);
    h.transport.setLoop(null);
    const statuses: string[] = [];
    const off = usePracticeStore.subscribe((s, prev) => {
      if (s.status !== prev.status || s.runId !== prev.runId) statuses.push(`${s.runId}:${s.status}`);
    });
    for (const m of [81, 79, 79]) h.play(m); // the old run (bar 1 only) finishes here
    expect(tStore()).toMatchObject({ currentNoteKey: '1:0:0', playing: true });
    h.play(83);
    off();
    expect(statuses).toEqual(['run-1:finished', 'run-2:running']);
    // The old pass is saved with its loop section, and drilling isn't interrupted.
    expect(h.saveRun).toHaveBeenCalledOnce();
    expect(h.saveRun.mock.calls[0][0]).toMatchObject({ runId: 'run-1', snapshot: { abSection: { fromMeasure: 0, toMeasure: 0 } } });
    expect(pStore()).toMatchObject({ sheetOpen: false, summary: { runId: 'run-1' } });
    expect(tStore().currentNoteKey).toBe('1:1:0');
    expect(pStore()).toMatchObject({ runId: 'run-2', status: 'running' });
    expect(Object.keys(pStore().results)).toEqual(['1:0:0']);
  });

  it('pause keeps the run; stop and seek discard it (colouring stays until the next run)', async () => {
    const h = make();
    await listening(h);
    h.play(79);
    h.transport.pause();
    expect(h.listeners.size).toBe(0);
    expect(pStore().status).toBe('running');
    h.practice.play();
    await flush();
    expect(pStore().runId).toBe('run-1');
    h.play(81);
    expect(Object.keys(pStore().results)).toHaveLength(2);
    h.transport.seek('1:0:0');
    expect(tStore().playing).toBe(false);
    expect(pStore().status).toBe('discarded');
    expect(Object.keys(pStore().results)).toHaveLength(2);
    h.practice.play();
    await flush();
    expect(pStore()).toMatchObject({ runId: 'run-2', status: 'running', results: {} });
    h.transport.stop();
    expect(pStore().status).toBe('discarded');
  });

  it('a mic interruption pauses the run; the resume gesture resumes the mic and the same run', async () => {
    const h = make();
    await listening(h);
    h.play(79);
    h.interrupt();
    expect(tStore()).toMatchObject({ playing: false, paused: true, interrupted: true });
    expect(pStore().status).toBe('running');
    h.practice.play();
    await flush();
    expect(h.mic.resume).toHaveBeenCalled();
    expect(tStore().playing).toBe(true);
    expect(pStore().runId).toBe('run-1');
  });

  it('mic denied: micError set, transport stays stopped, no frames subscribed; Nghe still plays', async () => {
    const h = make({ denied: true });
    await listening(h);
    expect(pStore().micError?.code).toBe('mic.denied');
    expect(tStore().playing).toBe(false);
    expect(h.listeners.size).toBe(0);
    h.transport.setMode('listen');
    h.transport.play();
    await flush();
    expect(h.engine.startOutput).toHaveBeenCalled();
  });

  it('switching back to Nghe clears the run and its colouring', async () => {
    const h = make();
    await listening(h);
    h.play(79);
    h.transport.setMode('listen');
    expect(pStore()).toMatchObject({ status: 'idle', results: {}, runId: null });
    expect(h.listeners.size).toBe(0);
  });
});

describe('Results (CAP-10)', () => {
  it('a finished song run is saved once with one row per note; the sheet opens with its metrics and verdict', async () => {
    const h = make();
    await listening(h);
    h.rest(170);
    h.hold(80, 320); // wrong first attempt on 0:0
    for (const m of MIDIS) h.play(m);
    expect(h.saveRun).toHaveBeenCalledOnce();
    const run = h.saveRun.mock.calls[0][0];
    expect(run).toMatchObject({ runId: 'run-1', scoreId: 's', snapshot: { abSection: null } });
    expect(run.rows).toHaveLength(8);
    expect(run.rows.map((r) => r.noteKey)).toEqual(run.notes.map((n) => n.noteKey));
    expect(pStore()).toMatchObject({ sheetOpen: true, summary: { runId: 'run-1', verdict: null, saveError: null } });
    expect(pStore().summary?.metrics.pctCorrect).toBeCloseTo(87.5);
    expect(pStore().summary?.bars).toEqual([expect.objectContaining({ bar: '0:0', measureLabel: '1', misses: 1, firstNoteKey: '0:0:0' })]);
    await flush();
    expect(pStore()).toMatchObject({ historyVersion: 1, summary: { verdict: { kind: 'first' } } });
  });

  it('a failed save still shows Results, with the error', async () => {
    const h = make();
    h.outcome.next = { verdict: null, saved: false, notSaved: null, error: appError('storage.write') };
    await listening(h);
    for (const m of MIDIS) h.play(m);
    await flush();
    expect(pStore()).toMatchObject({ sheetOpen: true, historyVersion: 0, summary: { saveError: { code: 'storage.write' } } });
  });

  it('a stop mid-run saves nothing and shows nothing', async () => {
    const h = make();
    await listening(h);
    h.play(79);
    h.transport.stop();
    expect(pStore()).toMatchObject({ status: 'discarded', sheetOpen: false, summary: null });
    expect(h.saveRun).not.toHaveBeenCalled();
  });

  it('loop passes save without opening the sheet; a stop then shows the last finished pass', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setMode('wait');
    h.transport.setLoop({ startMeasure: 1, endMeasure: 1 });
    h.transport.stop();
    h.practice.play();
    await flush();
    for (const m of [83, 84, 86, 88]) h.play(m);
    expect(h.saveRun).toHaveBeenCalledTimes(1);
    expect(h.saveRun.mock.calls[0][0].snapshot.abSection).toEqual({ fromMeasure: 1, toMeasure: 1 });
    expect(pStore()).toMatchObject({ sheetOpen: false, summary: { runId: 'run-1' }, status: 'running' });
    for (const m of [83, 84, 86, 88]) h.play(m);
    expect(h.saveRun).toHaveBeenCalledTimes(2);
    h.play(83); // the third pass is cut short by the stop
    h.transport.stop();
    expect(pStore()).toMatchObject({ sheetOpen: true, summary: { runId: 'run-2' } });
    expect(h.saveRun).toHaveBeenCalledTimes(2);
  });

  it('"Luyện lại ô nhịp": loop on that bar, cursor on its first note, sheet closed, still in Chờ at the same tempo', async () => {
    const h = make();
    await listening(h);
    h.transport.setTempo(75);
    for (const m of MIDIS) h.play(m);
    expect(pStore().sheetOpen).toBe(true);
    h.practice.drillBar({ measureIndex: 1, passIndex: 0, firstNoteKey: '1:0:0' });
    expect(pStore().sheetOpen).toBe(false);
    expect(tStore()).toMatchObject({ mode: 'wait', loop: { startMeasure: 1, endMeasure: 1 }, currentNoteKey: '1:0:0', tempoPct: 75, playing: false });
    expect(Object.keys(pStore().results)).toHaveLength(8); // the colouring stays
  });

  it('"Chơi lại cả bài": no loop, back to the start, sheet closed and listening again', async () => {
    const h = make();
    await listening(h);
    for (const m of MIDIS) h.play(m);
    h.transport.setLoop({ startMeasure: 1, endMeasure: 1 });
    h.practice.replayAll();
    await flush();
    expect(pStore()).toMatchObject({ sheetOpen: false, runId: 'run-2', status: 'running' });
    expect(tStore()).toMatchObject({ loop: null, currentNoteKey: '0:0:0', playing: true });
  });

  it('closeResults keeps the colouring', async () => {
    const h = make();
    await listening(h);
    for (const m of MIDIS) h.play(m);
    h.practice.closeResults();
    expect(pStore().sheetOpen).toBe(false);
    expect(Object.keys(pStore().results)).toHaveLength(8);
  });
});
