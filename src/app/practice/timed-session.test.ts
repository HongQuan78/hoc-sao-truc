import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appError } from '../../core/errors';
import { measureTimeline, parseScore, tempoMap, toExpectedNotes } from '../../core/musicxml';
import { DEFAULT_PITCH_CONFIG, type PitchFrame } from '../../core/pitch';
import { err, ok } from '../../core/result';
import { validateNoteResult } from '../../core/schemas';
import { DEFAULT_SCORING_CONFIG } from '../../core/scoring';
import { xmlToNode } from '../../test-fixtures/musicxml/golden';
import type { EngineState } from '../audio-engine';
import { createTransport, INITIAL_TRANSPORT_STATE, START_DELAY_S, TICK_MS, useTransportStore, type LoadedSong, type Transport } from '../transport';
import { abSectionOf, type SaveRun } from './save-run';
import { INITIAL_PRACTICE_STATE, usePracticeStore, type RunSnapshot } from './store';
import { DRAIN_EXTRA_MS, micOffsetOf } from './timed-session';
import { createWaitPractice, type PracticeMic, type WaitPractice } from './wait-practice';

const q = (step: string, octave = 5) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>1</duration><voice>1</voice></note>`;
/** Two 4/4 bars at 120 bpm (0.5 s a beat): G A G G | B C6 D6 E6. */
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

const HOP_S = 512 / 48000;
const MIC_OFFSET_MS = 30;

type Player = {
  /** What the learner plays at (played) time t, given the note the transport sounds then. */
  play(t: number, note: { midi: number; startBeat: number; durationBeat: number } | null, beat: number | null): number | null;
};

/** Plays along: the right note, released for the last 15% (so repeats re-attack). */
const faithful: Player = {
  play: (_t, n, beat) => (n && beat !== null && beat < n.startBeat + 0.85 * n.durationBeat ? n.midi : null),
};

function harness(opts: { denied?: boolean; hintSeen?: boolean; latencyHintSeen?: boolean } = {}) {
  const listeners = new Set<(f: PitchFrame) => void>();
  let micState: EngineState = 'idle';
  const mic: PracticeMic = {
    start: vi.fn(async () => {
      if (opts.denied) return err(appError('mic.denied'));
      micState = 'running';
      return ok(undefined);
    }),
    resume: vi.fn(async () => ok(undefined)),
    get state() {
      return micState;
    },
    lastError: null,
    subscribeState: () => () => {},
    pitch: {
      subscribe: vi.fn((fn: (f: PitchFrame) => void) => {
        listeners.add(fn);
        return () => void listeners.delete(fn);
      }),
    },
    config: DEFAULT_PITCH_CONFIG,
  };
  const clock = { now: 10 };
  const intervals = new Set<unknown>();
  let nextId = 1;
  const voices = { playNote: vi.fn(), click: vi.fn(), stopAll: vi.fn(), dispose: vi.fn() };
  const transport: Transport = createTransport({
    engine: {
      startOutput: vi.fn(async () => ok({} as BaseAudioContext)),
      holdOutput: () => () => {},
      timing: () => ({ now: clock.now }),
      subscribeState: () => () => {},
    },
    loadVoices: async () => ok(voices),
    loadSong: async () => ok(songOf(SONG)),
    recordError: () => {},
    setInterval: () => {
      const id = nextId++;
      intervals.add(id);
      return id;
    },
    clearInterval: (id) => intervals.delete(id),
    requestFrame: () => nextId++,
    cancelFrame: () => {},
  });
  const timers = new Map<number, { at: number; fn: () => void }>();
  /** The offset the snapshot reports (the frames' real latency stays MIC_OFFSET_MS). */
  const offset = { ms: MIC_OFFSET_MS };
  let runs = 0;
  const snapshot = vi.fn((): RunSnapshot => {
    const t = useTransportStore.getState();
    return {
      mode: t.mode === 'tempo' ? 'tempo' : 'wait',
      profile: null,
      scoring: DEFAULT_SCORING_CONFIG,
      transpose: 0,
      tempoPct: t.tempoPct,
      abSection: abSectionOf(t.bars, t.loop),
      offsets: { micOffsetMs: offset.ms, tapOffsetMs: 0 },
    };
  });
  const saveRun = vi.fn<SaveRun>(async () => ({ verdict: { kind: 'first' }, saved: true, notSaved: null, error: null }));
  const hint = { seen: vi.fn(() => opts.hintSeen ?? true), markSeen: vi.fn() };
  const lateFlag = { value: opts.latencyHintSeen ?? true };
  const latencyHint = { seen: vi.fn(() => lateFlag.value), markSeen: vi.fn(() => void (lateFlag.value = true)) };
  const practice: WaitPractice = createWaitPractice({
    mic,
    transport,
    transportStore: useTransportStore,
    snapshot,
    newRunId: () => `run-${++runs}`,
    saveRun,
    headphoneHint: hint,
    latencyHint,
    timers: {
      set: (fn, ms) => {
        const id = nextId++;
        timers.set(id, { at: clock.now + ms / 1000, fn });
        return id;
      },
      clear: (id) => void timers.delete(id as number),
    },
  });

  let lastEmit: number | null = null;
  /**
   * Runs the clock for `seconds` in 10 ms steps (scheduler, cursor, timers),
   * emitting mic frames one hop apart while `player` is set. A frame heard at
   * played time p is stamped p + MIC_OFFSET_MS (the latency the snapshot undoes).
   */
  const run = (seconds: number, player: Player | null = faithful, lateMs = 0) => {
    const steps = Math.round(seconds / 0.01);
    for (let i = 0; i < steps; i++) {
      clock.now += 0.01;
      if (intervals.size > 0 && Math.round(clock.now * 1000) % TICK_MS < 10) transport.tick();
      transport.frame();
      if (player && listeners.size > 0) {
        if (lastEmit === null) lastEmit = clock.now;
        for (; lastEmit <= clock.now; lastEmit += HOP_S) {
          const played = lastEmit - MIC_OFFSET_MS / 1000 - lateMs / 1000;
          const at = transport.beatAt(played);
          const n = transport.soundingNote(played);
          const midi = player.play(played, n, at?.beat ?? null);
          [...listeners].forEach((fn) => fn({ t: lastEmit!, hz: midi === null ? null : 1, midi, clarity: midi === null ? 0.1 : 0.97, rms: midi === null ? 0.001 : 0.1 }));
        }
      } else lastEmit = null;
      for (const [id, tm] of [...timers]) {
        if (tm.at <= clock.now) {
          timers.delete(id);
          tm.fn();
        }
      }
    }
  };
  return { transport, practice, mic, listeners, snapshot, saveRun, hint, latencyHint, run, clock, voices, timers, offset };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const tStore = useTransportStore.getState;
const pStore = usePracticeStore.getState;

async function playing(h: ReturnType<typeof harness>, loop?: { startMeasure: number; endMeasure: number }) {
  await h.transport.load('s');
  h.transport.setMode('tempo');
  if (loop) {
    h.transport.setLoop(loop);
    h.transport.stop();
  }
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

describe('micOffsetOf (latency snapshot)', () => {
  it('uncalibrated: outputLatency + baseLatency (0.02 + 0.01 s → 30 ms); calibrated wins; missing → 0', () => {
    expect(micOffsetOf({ micOffsetMs: null }, { outputLatencyS: 0.02, baseLatencyS: 0.01 })).toBe(30);
    expect(micOffsetOf({ micOffsetMs: 12 }, { outputLatencyS: 0.02, baseLatencyS: 0.01 })).toBe(12);
    expect(micOffsetOf({ micOffsetMs: null }, null)).toBe(0);
    expect(micOffsetOf({ micOffsetMs: null }, { outputLatencyS: Number.NaN, baseLatencyS: 0.005 })).toBe(5);
  });
});

describe('Theo nhịp session (CAP-9)', () => {
  it('a clean run: the mic opens and the clock starts from one gesture; every note correct and on time; saved once as tempo', async () => {
    const h = make();
    await playing(h);
    expect(h.mic.start).toHaveBeenCalledOnce();
    expect(tStore()).toMatchObject({ mode: 'tempo', playing: true, countingIn: true });
    expect(pStore()).toMatchObject({ status: 'running', runId: 'run-1' });
    expect(pStore().snapshot).toMatchObject({ mode: 'tempo', offsets: { micOffsetMs: MIC_OFFSET_MS } });
    h.run(2 + 4); // count-in, then the first bar
    // Notes colour as their windows close; the cursor is the transport's.
    expect(Object.keys(pStore().results).length).toBeGreaterThanOrEqual(3);
    h.run(5);
    expect(tStore().ended).toBe(true);
    expect(pStore().status).toBe('finished');
    expect(h.saveRun).toHaveBeenCalledOnce();
    const saved = h.saveRun.mock.calls[0][0];
    expect(saved.snapshot).toMatchObject({ mode: 'tempo', offsets: { micOffsetMs: 30 } });
    expect(saved.rows).toHaveLength(8);
    expect(saved.rows.every((r) => validateNoteResult(r).ok)).toBe(true);
    expect(saved.rows.map((r) => r.state)).toEqual(Array(8).fill('correct'));
    expect(saved.rows.every((r) => r.onsetMs !== null && Math.abs(r.onsetMs) <= 15)).toBe(true);
    expect(saved.metrics.pctOnTime).toBe(100);
    expect(pStore()).toMatchObject({ sheetOpen: true, summary: { runId: 'run-1', mode: 'tempo' } });
    expect(h.listeners.size).toBe(0);
  });

  it('a late player (+120 ms, past the 100 ms window): still correct, on time 0%', async () => {
    const h = make();
    await playing(h);
    h.run(12, faithful, 120);
    const saved = h.saveRun.mock.calls[0][0];
    expect(saved.rows.filter((r) => r.state === 'correct').length).toBeGreaterThanOrEqual(7);
    expect(saved.metrics.pctOnTime).toBe(0);
  });

  it('a consistently late run (+120 ms) suggests calibrating once per device (story 17)', async () => {
    const h = make({ latencyHintSeen: false });
    await playing(h);
    h.run(12, faithful, 120);
    const rows = h.saveRun.mock.calls[0][0].rows;
    expect(rows.filter((r) => r.onsetMs !== null).length).toBeGreaterThanOrEqual(8);
    expect(pStore()).toMatchObject({ sheetOpen: true, summary: { mode: 'tempo', latencyHint: true } });
    expect(h.latencyHint.markSeen).toHaveBeenCalledOnce();
    // Seen: the same late run again shows no suggestion.
    h.practice.replayAll();
    await flush();
    h.run(12, faithful, 120);
    expect(h.saveRun).toHaveBeenCalledTimes(2);
    expect(pStore().summary?.latencyHint).toBeUndefined();
    expect(h.latencyHint.markSeen).toHaveBeenCalledOnce();
  });

  it('an on-time run never suggests calibrating', async () => {
    const h = make({ latencyHintSeen: false });
    await playing(h);
    h.run(12);
    expect(pStore().summary?.latencyHint).toBeUndefined();
    expect(h.latencyHint.markSeen).not.toHaveBeenCalled();
  });

  it('a late loop pass: the suggestion is marked seen only when a stop opens its Results', async () => {
    const h = make({ latencyHintSeen: false });
    await playing(h, { startMeasure: 0, endMeasure: 1 });
    h.run(2 + 4 + 0.3, faithful, 120); // count-in, one full pass, into the next
    expect(h.saveRun).toHaveBeenCalledTimes(1);
    expect(pStore()).toMatchObject({ sheetOpen: false, summary: { latencyHint: true } });
    expect(h.latencyHint.markSeen).not.toHaveBeenCalled();
    h.transport.stop();
    expect(pStore().sheetOpen).toBe(true);
    expect(h.latencyHint.markSeen).toHaveBeenCalledOnce();
  });

  it('the drain: when no frame passes the last note after the end, micOffsetMs + 250 ms later the rest is graded', async () => {
    const h = make();
    await playing(h);
    h.run(2 + 3.8); // into the last note (the song is 4 s)
    h.run(0.3, null); // the frames stop (the mic went quiet); the song ends
    expect(tStore().ended).toBe(true);
    expect(h.saveRun).not.toHaveBeenCalled();
    expect(h.timers.size).toBe(1);
    h.run((MIC_OFFSET_MS + DRAIN_EXTRA_MS) / 1000 + 0.02, null);
    expect(h.saveRun).toHaveBeenCalledOnce();
    expect(h.saveRun.mock.calls[0][0].rows).toHaveLength(8);
    expect(pStore().sheetOpen).toBe(true);
  });

  it('pause discards the run; the next play is a new run with a count-in', async () => {
    const h = make();
    await playing(h);
    h.run(3.5);
    h.practice.togglePlay();
    expect(tStore()).toMatchObject({ playing: false, paused: true });
    expect(pStore()).toMatchObject({ status: 'discarded', runId: 'run-1', sheetOpen: false });
    h.practice.play();
    await flush();
    expect(tStore().countingIn).toBe(true);
    expect(pStore()).toMatchObject({ status: 'running', runId: 'run-2', results: {} });
    expect(h.saveRun).not.toHaveBeenCalled();
  });

  it('stop and seek discard; a tempo change keeps the run', async () => {
    const h = make();
    await playing(h);
    h.run(3);
    h.transport.setTempo(80);
    expect(pStore()).toMatchObject({ status: 'running', runId: 'run-1' });
    h.transport.seek('1:0:0');
    expect(tStore().playing).toBe(false);
    expect(pStore().status).toBe('discarded');
    h.practice.play();
    await flush();
    h.transport.stop();
    expect(pStore()).toMatchObject({ status: 'discarded', runId: 'run-2' });
  });

  it('loop bar 2, two passes: two sessions with abSection; the passes after the first have no count-in', async () => {
    const h = make();
    await playing(h, { startMeasure: 1, endMeasure: 1 });
    h.run(2); // count-in
    const counted: boolean[] = [];
    const off = useTransportStore.subscribe((s) => counted.push(s.countingIn));
    h.run(2 + 2 + 0.3); // two passes, into the third
    off();
    expect(counted.includes(true)).toBe(false);
    expect(h.saveRun).toHaveBeenCalledTimes(2);
    for (const call of h.saveRun.mock.calls) {
      expect(call[0].snapshot.abSection).toEqual({ fromMeasure: 1, toMeasure: 1 });
      expect(call[0].rows.map((r) => r.noteKey)).toEqual(['1:0:0', '1:1:0', '1:2:0', '1:3:0']);
      expect(call[0].rows.map((r) => r.state)).toEqual(Array(4).fill('correct'));
    }
    expect(h.saveRun.mock.calls.map((c) => c[0].runId)).toEqual(['run-1', 'run-2']);
    expect(pStore()).toMatchObject({ runId: 'run-3', status: 'running', sheetOpen: false });
    // A stop opens the last finished pass.
    h.transport.stop();
    expect(pStore()).toMatchObject({ sheetOpen: true, summary: { runId: 'run-2' } });
  });

  it('the mic opens before the transport starts; with the mic already running, play starts at once', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setMode('tempo');
    h.practice.play();
    expect(h.mic.start).toHaveBeenCalledOnce();
    expect(tStore()).toMatchObject({ preparing: false, playing: false }); // waiting for the mic
    await flush();
    await flush();
    expect(tStore().playing).toBe(true);
    h.transport.stop();
    h.practice.play();
    expect(tStore().preparing).toBe(true); // mic running: straight from the gesture
    expect(h.mic.start).toHaveBeenCalledOnce();
  });

  it('a loop pass keeps the previous pass offsets: an offset that changes between passes never fakes a wrap', async () => {
    const h = make();
    await playing(h, { startMeasure: 1, endMeasure: 1 });
    h.run(2 + 1); // count-in, into the first pass
    h.offset.ms = MIC_OFFSET_MS + 40; // the engine now reports more output latency
    h.run(1 + 2 + 0.3); // the rest of pass 1, all of pass 2, into pass 3
    expect(h.saveRun).toHaveBeenCalledTimes(2);
    expect(h.saveRun.mock.calls.map((c) => c[0].runId)).toEqual(['run-1', 'run-2']);
    for (const call of h.saveRun.mock.calls) {
      expect(call[0].snapshot.offsets.micOffsetMs).toBe(MIC_OFFSET_MS);
      expect(call[0].rows.map((r) => r.state)).toEqual(Array(4).fill('correct'));
    }
  });

  it('a loop set mid-run (before the run reaches its last note): that run is discarded, the next pass covers the loop only', async () => {
    const h = make();
    await playing(h);
    h.run(2 + 1); // beat ~2 of bar 1
    // Loop bar 1: the wrap comes at beat 4, before run-1's last note (beat 7).
    h.transport.setLoop({ startMeasure: 0, endMeasure: 0 });
    h.run(1 + 0.3);
    expect(h.saveRun).not.toHaveBeenCalled();
    expect(pStore()).toMatchObject({ runId: 'run-2', status: 'running', noteKeys: ['0:0:0', '0:1:0', '0:2:0', '0:3:0'] });
    h.run(2);
    expect(h.saveRun).toHaveBeenCalledOnce();
    expect(h.saveRun.mock.calls[0][0]).toMatchObject({ runId: 'run-2', snapshot: { abSection: { fromMeasure: 0, toMeasure: 0 } } });
    expect(h.saveRun.mock.calls[0][0].rows.map((r) => r.noteKey)).toEqual(['0:0:0', '0:1:0', '0:2:0', '0:3:0']);
  });

  it('switching mode clears the run and its colouring', async () => {
    const h = make();
    await playing(h);
    h.run(4);
    h.transport.setMode('listen');
    expect(pStore()).toMatchObject({ status: 'idle', results: {}, runId: null });
    expect(h.listeners.size).toBe(0);
  });

  it('mic denied: micError set and the transport stops', async () => {
    const h = make({ denied: true });
    await playing(h);
    await flush();
    expect(pStore().micError?.code).toBe('mic.denied');
    // The transport never started: no count-in sounds without a mic.
    expect(tStore()).toMatchObject({ playing: false, preparing: false, countingIn: false });
    expect(h.voices.click).not.toHaveBeenCalled();
  });

  it('headphone hint: the first Theo nhịp play shows it; "Chỉ dùng máy đếm nhịp" turns samples off, the metronome on, and plays', async () => {
    const h = make({ hintSeen: false });
    await h.transport.load('s');
    h.transport.setMode('tempo');
    h.practice.play();
    expect(pStore().headphoneHint).toBe(true);
    expect(h.mic.start).not.toHaveBeenCalled();
    expect(tStore().preparing || tStore().playing).toBe(false);
    h.practice.chooseHeadphone('metronomeOnly');
    await flush();
    expect(pStore().headphoneHint).toBe(false);
    expect(h.hint.markSeen).toHaveBeenCalledOnce();
    expect(tStore()).toMatchObject({ flute: false, metronome: true, playing: true });
    h.run(4);
    expect(h.voices.playNote).not.toHaveBeenCalled();
    h.transport.stop();
    h.practice.play();
    expect(pStore().headphoneHint).toBe(false); // once per device
    expect(tStore().preparing).toBe(true);
    expect(START_DELAY_S).toBeGreaterThan(0);
  });

  it('"Chơi lại cả bài" and "Luyện lại" work in Theo nhịp', async () => {
    const h = make();
    await playing(h);
    h.run(12);
    expect(pStore().sheetOpen).toBe(true);
    h.practice.drillBar({ measureIndex: 1, passIndex: 0, firstNoteKey: '1:0:0' });
    expect(tStore()).toMatchObject({ mode: 'tempo', loop: { startMeasure: 1, endMeasure: 1 }, currentNoteKey: '1:0:0', playing: false });
    expect(pStore().sheetOpen).toBe(false);
    h.practice.replayAll();
    await flush();
    expect(tStore()).toMatchObject({ loop: null, playing: true, countingIn: true });
    expect(pStore()).toMatchObject({ runId: 'run-2', status: 'running' });
  });
});
