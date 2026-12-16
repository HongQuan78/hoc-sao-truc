/**
 * The transport (AD-7): the only clock and the only position owner.
 *
 * Beats map to AudioContext seconds through anchors (`core/timing`): one
 * segment per start, tempo % change, tempo-map point crossed or loop wrap, so
 * audio and cursor share one formula. A lookahead loop (25 ms timer, 100 ms
 * horizon) hands notes and clicks to the voices ahead of time; the cursor is read on
 * requestAnimationFrame from the context clock and only reaches the store
 * when the current note changes or the beat steps.
 *
 * Every dependency is injected so tests run on a fake clock.
 *
 * Theo nhịp (`tempo`) plays like Nghe; app/practice maps its aligned mic
 * frames to beats through `beatAt`, which reads the run's anchors (kept
 * after a natural end until the next play, stop, seek or load, because
 * aligned frames lag the clock).
 */
import { appError, type AppError, type ErrorCode } from '../../core/errors';
import type { TempoPoint, TimelineBar } from '../../core/musicxml';
import type { Result } from '../../core/result';
import type { ExpectedNote, NoteKey } from '../../core/schemas';
import {
  anchorAt,
  barAtBeat,
  barLengthOf,
  beatToTime,
  clampTempo,
  nudgeTempoPct,
  snapTempoPct,
  countInClicks,
  loopRange,
  lowerBound,
  nextTempoPoint,
  normaliseLoop,
  noteAtBeat,
  positionAt,
  reanchorAtBeat,
  secondsPerBeat,
  songClicks,
  songEndBeat,
  spanSeconds,
  tempoAt,
  TEMPO_DEFAULT_PCT,
  timeToBeat,
  wrapAnchor,
  type Anchor,
  type BarLoop,
  type BeatRange,
  type Click,
} from '../../core/timing';
import type { Voices } from '../../adapters/audio/voices';
import type { EngineState } from '../audio-engine';
import { INITIAL_TRANSPORT_STATE, useTransportStore, type TransportMode, type TransportState } from './store';

/** Scheduler timer period and how far ahead it schedules (s). */
export const TICK_MS = 25;
export const LOOKAHEAD_S = 0.1;
/** Delay between pressing play (or seeking while playing) and the first sound (s). */
export const START_DELAY_S = 0.06;

const EPS = 1e-9;

export type LoadedSong = {
  /** The tempo map at 100% (`tempoMap`): quarter-note BPM steps on the unrolled beat axis, the first at beat 0. */
  tempos: TempoPoint[];
  /** Melody notes in play order (ExpectedNote, unrolled). */
  notes: ExpectedNote[];
  bars: TimelineBar[];
  /** The tempo % remembered for this song (SongPref); absent or invalid → 100 %. */
  tempoPct?: number;
};

export type TransportEngine = {
  /** Must be called synchronously inside the play gesture (AD-2). */
  startOutput(): Promise<Result<BaseAudioContext, AppError>>;
  holdOutput(): () => void;
  timing(): { now: number } | null;
  subscribeState(fn: (state: EngineState) => void): () => void;
};

export type TransportDeps = {
  engine: TransportEngine;
  loadVoices(ctx: BaseAudioContext): Promise<Result<Voices, AppError>>;
  loadSong(scoreId: string): Promise<Result<LoadedSong, AppError>>;
  recordError(code: ErrorCode): void;
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(id: unknown): void;
  requestFrame(fn: () => void): unknown;
  cancelFrame(id: unknown): void;
  /**
   * Remembers the loaded song's tempo. Called once per burst of changes
   * (`TEMPO_SAVE_DELAY_MS` after the last one), and right away on unload or
   * when another song loads. Failures are the callee's to record.
   */
  saveTempo?(scoreId: string, pct: number): void;
  /** Timer for the trailing tempo write; defaults to the global timer. */
  setTimeout?(fn: () => void, ms: number): unknown;
  clearTimeout?(id: unknown): void;
};

/** A burst of tempo changes (long-press, repeated keys) becomes one write this long after the last change (ms). */
export const TEMPO_SAVE_DELAY_MS = 500;

/** Anchors stay this long after they are superseded, so lagging (aligned) frames still map to beats (s). */
export const ANCHOR_KEEP_S = 2;

/** A moment on the beat axis: the beat and how long one beat lasts there. */
export type BeatAt = { beat: number; msPerBeat: number };

/** What `advance()` did: the next note, back to loop A (a new run), the song end, or nothing. */
export type AdvanceOutcome = 'advanced' | 'wrapped' | 'ended' | 'none';

export type Transport = {
  load(scoreId: string): Promise<void>;
  /**
   * Call from the gesture (button, Space): creates or resumes the context synchronously.
   * In `wait` mode it only starts listening: no clock, no voices, no context (the mic is
   * opened by app/practice from the same gesture).
   */
  play(): void;
  pause(): void;
  togglePlay(): void;
  /** Back to the start, or to A when looping. */
  stop(): void;
  /** Moves to the pass-0 occurrence of a drawn note's key; keeps playing if playing. */
  seek(key: NoteKey): void;
  /** One note back or forward while stopped. */
  step(direction: -1 | 1): void;
  /**
   * A tempo ratio of the song's base (first tempo mark), snapped to the 5 BPM grid (`snapTempoPct`).
   * Remembered per song: the change is saved once a burst of changes settles (see `TransportDeps.saveTempo`).
   */
  setTempo(pct: number): void;
  /** −/+ one 5 BPM step (`nudgeTempoPct`). */
  nudgeTempo(direction: -1 | 1): void;
  /** Back to the song's own tempo (100 %). */
  resetTempo(): void;
  setLoop(loop: BarLoop | null): void;
  /** `L`: a loop on the current bar, or clear the loop. */
  toggleBarLoop(): void;
  /** The A–B button: set A → set B → clear. */
  cycleLoop(): void;
  toggleMetronome(): void;
  /** Theo nhịp: flute samples on / off (the metronome and count-in still sound). */
  setFlute(on: boolean): void;
  toggleFlute(): void;
  /** Nghe ↔ Chờ ↔ Theo nhịp. Switching stops playback. */
  setMode(mode: TransportMode): void;
  /**
   * Wait mode, while listening: moves to the next note. At loop B it wraps to
   * A's first note (`wrapped`, a new run); at the song end it stops (`ended`).
   */
  advance(): AdvanceOutcome;
  /** The note at the cursor. */
  currentNote(): ExpectedNote | null;
  /** Read-only: the cursor note's place in its bar (1-based, that bar pass's notes in order), or null. */
  currentNoteInBar(): number | null;
  /** The notes a run started now would cover: from the cursor to loop B or the song end. */
  runNotes(): ExpectedNote[];
  /** The notes of one loop pass (A to B), for the passes after a wrap; [] without a loop. */
  passNotes(): ExpectedNote[];
  /**
   * The raw (unclamped) beat at context time `t`, from the current run's
   * anchors, or the last run's after a natural end; null when there are none.
   */
  beatAt(t: number): BeatAt | null;
  /** The note sounding at context time `t` (startBeat ≤ beat < its end), else null. */
  soundingNote(t: number): ExpectedNote | null;
  /** Leaving the Song screen: voices stop, timers cleared, lease released. The loaded samples are kept. */
  unload(): void;
  /** Hands a pending tempo write to `saveTempo` now (the page is being hidden or closed). */
  flushTempo(): void;
  /** Frees the loaded samples; the next play loads them again. */
  dropVoices(): void;
  /** Runs one scheduler pass now (the timer calls this; tests call it directly). */
  tick(): void;
  /** Runs one cursor frame now (rAF calls this; tests call it directly). */
  frame(): void;
  dispose(): void;
};

type Run = {
  anchors: Anchor[];
  /** Everything before this beat (on the last anchor's segment) has been handed to the voices. */
  scheduledUntil: number;
  /** Notes start sounding from here; earlier beats are the count-in. */
  countInEnd: number;
  countIn: Click[];
  /** Context time the song ends, once the end is scheduled. */
  endAt: number | null;
  release: () => void;
  timer: unknown;
  frameId: unknown;
};

export function createTransport(deps: TransportDeps): Transport {
  const get = useTransportStore.getState;
  // A count-in that stops (end, pause, stop, seek, failure) clears its beat with it.
  const set = (patch: Partial<TransportState>) => useTransportStore.setState(patch.countingIn === false ? { countInBeat: 0, ...patch } : patch);

  type Song = LoadedSong & { endBeat: number; clicks: { startBeat: number; accent: boolean }[] };
  let song: Song | null = null;
  /** The last run reached the song end: the next play starts over. */
  let atEnd = false;
  let voices: Voices | null = null;
  let voicesLoading: Promise<Result<Voices, AppError>> | null = null;
  let run: Run | null = null;
  /** The anchors of a run that ended by itself, until the next play, stop, seek or load. */
  let endedAnchors: Anchor[] | null = null;
  /** Bumped to cancel a pending play (stop, pause, unload, a newer play). */
  let playToken = 0;
  let loadToken = 0;
  /** A tempo change not yet handed to `saveTempo`, and its trailing timer. */
  let pendingTempo: { scoreId: string; pct: number; timer: unknown } | null = null;
  const startTimer = deps.setTimeout ?? ((fn: () => void, ms: number) => globalThis.setTimeout(fn, ms));
  const stopTimer = deps.clearTimeout ?? ((id: unknown) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>));

  const now = (): number | null => deps.engine.timing()?.now ?? null;

  /** Hands a pending tempo write to `saveTempo` now. */
  function flushTempo(): void {
    if (!pendingTempo) return;
    const { scoreId, pct, timer } = pendingTempo;
    pendingTempo = null;
    stopTimer(timer);
    deps.saveTempo?.(scoreId, pct);
  }

  /** Schedules one trailing write for the loaded song's tempo; a newer change restarts the wait. */
  function queueTempo(pct: number): void {
    const scoreId = get().scoreId;
    if (!deps.saveTempo || !song || !scoreId) return;
    if (pendingTempo) stopTimer(pendingTempo.timer);
    pendingTempo = { scoreId, pct, timer: startTimer(flushTempo, TEMPO_SAVE_DELAY_MS) };
  }

  function fail(error: AppError): void {
    deps.recordError(error.code);
    set({ preparing: false, playing: false, countingIn: false, error });
  }

  // ---- positions ----

  const loopBeats = (loop: BarLoop | null = get().loop): BeatRange | null => (song && loop ? loopRange(song.bars, loop) : null);

  /** The note shown while stopped at `beat`: the first starting there or later (the last note at the end). */
  function noteFrom(beat: number): ExpectedNote | null {
    if (!song || song.notes.length === 0) return null;
    return song.notes[Math.min(lowerBound(song.notes, beat), song.notes.length - 1)];
  }

  /** The note sounding (or last started) at `beat` while playing. */
  function noteAt(beat: number): ExpectedNote | null {
    if (!song || song.notes.length === 0) return null;
    return song.notes[Math.max(0, noteAtBeat(song.notes, beat))];
  }

  /** The live beat of a run at time `t`: held at the start during the count-in, clamped to the song. */
  function liveBeat(r: Run, t: number): number {
    const beat = positionAt(r.anchors, t) ?? r.countInEnd;
    return Math.min(Math.max(beat, r.countInEnd), song?.endBeat ?? beat);
  }

  /** The beat the learner is at: live while playing, the stored one otherwise. */
  function currentBeat(): number {
    const t = now();
    return run && t !== null ? liveBeat(run, t) : get().positionBeat;
  }

  const currentBar = (): number => (song ? barAtBeat(song.bars, currentBeat()) : 0);

  // ---- scheduling ----

  function scheduleRange(seg: Anchor, from: number, to: number, endBeat: number, tNow: number): void {
    if (!song || !voices || !run) return;
    // After a main-thread stall, overdue events are dropped rather than burst out at once.
    const late = (beat: number) => beatToTime(seg, beat) < tNow - EPS;
    const s = get();
    const tempo = s.mode === 'tempo';
    // "Chỉ dùng máy đếm nhịp": no flute samples in Theo nhịp (Nghe always plays them).
    for (let i = lowerBound(song.notes, from); i < song.notes.length && (s.flute || !tempo); i++) {
      const n = song.notes[i];
      if (n.startBeat >= to - EPS) break;
      if (n.startBeat < run.countInEnd - EPS || late(n.startBeat)) continue;
      const durBeat = Math.min(n.durationBeat, endBeat - n.startBeat);
      // A note spanning a tempo point lasts its length on the map.
      voices.playNote(n.midi, beatToTime(seg, n.startBeat), spanSeconds(song.tempos, n.startBeat, n.startBeat + durBeat, seg.pct));
    }
    // The Theo nhịp count-in always clicks, metronome or not.
    if (s.metronome || tempo) {
      for (const c of run.countIn) {
        if (c.beat >= from - EPS && c.beat < to - EPS && !late(c.beat)) voices.click(beatToTime(seg, c.beat), c.accent);
      }
    }
    if (!s.metronome) return;
    for (let i = lowerBound(song.clicks, from); i < song.clicks.length; i++) {
      const c = song.clicks[i];
      if (c.startBeat >= to - EPS) break;
      if (c.startBeat < run.countInEnd - EPS || late(c.startBeat)) continue;
      voices.click(beatToTime(seg, c.startBeat), c.accent);
    }
  }

  function tick(): void {
    if (!run || !song) return;
    const t = now();
    if (t === null) return;
    const horizon = t + LOOKAHEAD_S;
    for (let guard = 0; guard < 256; guard++) {
      const seg = run.anchors[run.anchors.length - 1];
      const loop = loopBeats();
      const endBeat = loop ? loop.endBeat : song.endBeat;
      // A segment runs to the next tempo point (the count-in keeps the start tempo) or to the end.
      const next = nextTempoPoint(song.tempos, Math.max(seg.beat0, run.countInEnd));
      const point = next && next.beat < endBeat - EPS ? next : null;
      const limit = point ? point.beat : endBeat;
      const horizonBeat = timeToBeat(seg, horizon);
      const upto = Math.min(horizonBeat, limit);
      if (upto > run.scheduledUntil + EPS) {
        scheduleRange(seg, run.scheduledUntil, upto, endBeat, t);
        run.scheduledUntil = upto;
      }
      if (horizonBeat < limit - EPS) break;
      if (point) {
        // Crossing a tempo point: a new segment at the map's bpm, continuous in time.
        run.anchors.push({ t0: beatToTime(seg, point.beat), beat0: point.beat, bpm: point.bpm, pct: seg.pct });
        run.scheduledUntil = Math.max(run.scheduledUntil, point.beat);
        continue;
      }
      if (loop) {
        // Past B: the next segment starts at A, sample-accurately at the wrap time.
        run.anchors.push(wrapAnchor(seg, loop, run.scheduledUntil, song.tempos));
        run.scheduledUntil = loop.startBeat;
        run.countInEnd = -Infinity;
        run.countIn = [];
        continue;
      }
      run.endAt = beatToTime(seg, song.endBeat);
      break;
    }
    checkEnd(t);
  }

  function checkEnd(t: number): boolean {
    if (!run || run.endAt === null || t < run.endAt - EPS || !song) return false;
    const last = song.notes[song.notes.length - 1];
    endedAnchors = run.anchors;
    teardown(false);
    atEnd = true;
    set({ playing: false, paused: false, countingIn: false, ended: true, positionBeat: last?.startBeat ?? 0, currentNoteKey: last?.noteKey ?? null });
    return true;
  }

  function frame(): void {
    if (!run) return;
    const r = run;
    r.frameId = deps.requestFrame(frame);
    const t = now();
    if (t === null || checkEnd(t)) return;
    // Drop segments that have been over for a while (aligned mic frames lag), keeping the one in force.
    while (r.anchors.length > 1 && r.anchors[1].t0 <= t - ANCHOR_KEEP_S) r.anchors.shift();
    const beat = liveBeat(r, t);
    const s = get();
    const key = noteAt(beat)?.noteKey ?? null;
    const raw = positionAt(r.anchors, t) ?? 0;
    const countingIn = r.countIn.length > 0 && raw < r.countInEnd - EPS;
    const patch: Partial<TransportState> = {};
    if (key !== s.currentNoteKey) patch.currentNoteKey = key;
    if (Math.floor(beat + EPS) !== Math.floor(s.positionBeat + EPS) || key !== s.currentNoteKey) patch.positionBeat = beat;
    if (countingIn !== s.countingIn) patch.countingIn = countingIn;
    if (countingIn) {
      // The count-in click sounding now (1-based): the clicks at or before the raw beat.
      const heard = r.countIn.filter((c) => c.beat <= raw + EPS).length;
      const countInBeat = Math.min(r.countIn.length, Math.max(1, heard));
      if (countInBeat !== s.countInBeat) patch.countInBeat = countInBeat;
    }
    // The live beat jumped back while a loop is set: a new pass through A–B.
    if (s.loop && !countingIn && beat < s.positionBeat - EPS) patch.loopPass = s.loopPass + 1;
    if (Object.keys(patch).length > 0) set(patch);
  }

  // ---- run lifecycle ----

  function teardown(silence: boolean): void {
    if (!run) return;
    deps.clearInterval(run.timer);
    deps.cancelFrame(run.frameId);
    run.release();
    run = null;
    if (silence) voices?.stopAll();
  }

  function begin(countIn: boolean): void {
    if (!song) return;
    const t = now();
    if (t === null) {
      fail(appError('playback.audio', 'no context time'));
      return;
    }
    const s = get();
    const start = Math.min(Math.max(s.positionBeat, 0), song.endBeat);
    const bar = song.bars[barAtBeat(song.bars, start)];
    const clicks = countIn && bar ? countInClicks(start, bar) : [];
    const beat0 = clicks.length > 0 && bar ? start - barLengthOf(bar) : start;
    run = {
      anchors: [{ t0: t + START_DELAY_S, beat0, bpm: tempoAt(song.tempos, start), pct: s.tempoPct }],
      scheduledUntil: beat0,
      countInEnd: start,
      countIn: clicks,
      endAt: null,
      release: deps.engine.holdOutput(),
      timer: null,
      frameId: null,
    };
    run.timer = deps.setInterval(tick, TICK_MS);
    run.frameId = deps.requestFrame(frame);
    const counting = clicks.length > 0;
    set({
      playing: true,
      paused: false,
      preparing: false,
      countingIn: counting,
      ...(counting ? { countInBeat: 1, countInBeats: clicks.length, countInBpm: Math.round((tempoAt(song.tempos, start) * s.tempoPct) / 100) } : {}),
      loopPass: s.loop && s.loopPass === 0 ? 1 : s.loopPass,
      interrupted: false,
      error: null,
      positionBeat: start,
    });
    tick();
  }

  function ensureVoices(ctx: BaseAudioContext): Promise<Result<Voices, AppError>> {
    if (voices) return Promise.resolve({ ok: true, value: voices });
    if (!voicesLoading) {
      voicesLoading = deps.loadVoices(ctx).then((r) => {
        voicesLoading = null;
        if (r.ok) voices = r.value;
        return r;
      });
    }
    return voicesLoading;
  }

  // ---- actions ----

  function play(): void {
    const s = get();
    if (!song || s.playing || s.preparing || song.notes.length === 0) return;
    // After the song ended, play starts over.
    endedAnchors = null;
    if (s.ended) set({ ended: false });
    if (atEnd) {
      atEnd = false;
      const range = loopBeats();
      const from = range ? range.startBeat : 0;
      set({ positionBeat: from, currentNoteKey: noteFrom(from)?.noteKey ?? null, loopPass: 0 });
    }
    if (s.mode === 'wait') {
      // Chờ: the clock never runs and nothing sounds (no samples or clicks leak into the mic).
      cancelPending();
      const pass = get().loopPass;
      set({ playing: true, paused: false, preparing: false, countingIn: false, interrupted: false, error: null, loopPass: s.loop && pass === 0 ? 1 : pass });
      return;
    }
    const started = deps.engine.startOutput(); // synchronous create/resume inside the gesture (AD-2)
    const fromStop = !s.paused;
    const token = ++playToken;
    set({ preparing: true, error: null, interrupted: false });
    void started.then(async (ctx) => {
      if (token !== playToken) return;
      if (!ctx.ok) return fail(ctx.error);
      const v = await ensureVoices(ctx.value);
      if (token !== playToken) return;
      if (!v.ok) return fail(v.error);
      // Theo nhịp: every play from stop or pause counts in; Nghe only from stop with the metronome on.
      begin(get().mode === 'tempo' || (fromStop && get().metronome));
    });
  }

  function cancelPending(): void {
    playToken++;
    if (get().preparing) set({ preparing: false });
  }

  function pause(): void {
    cancelPending();
    if (get().mode === 'wait') {
      if (get().playing) set({ playing: false, paused: true });
      return;
    }
    if (!run) return;
    const t = now();
    const beat = t !== null ? liveBeat(run, t) : get().positionBeat;
    teardown(true);
    set({ playing: false, paused: true, countingIn: false, positionBeat: beat, currentNoteKey: noteAt(beat)?.noteKey ?? null });
  }

  function stop(): void {
    atEnd = false;
    endedAnchors = null;
    cancelPending();
    teardown(true);
    const range = loopBeats();
    const from = range ? range.startBeat : 0;
    set({ playing: false, paused: false, countingIn: false, ended: false, loopPass: 0, positionBeat: from, currentNoteKey: noteFrom(from)?.noteKey ?? null });
  }

  /** Moves to `note`; a target outside the loop clears it. */
  function moveTo(note: ExpectedNote): void {
    atEnd = false;
    endedAnchors = null;
    const range = loopBeats();
    const patch: Partial<TransportState> = { positionBeat: note.startBeat, currentNoteKey: note.noteKey, ended: false };
    // Chờ and Theo nhịp: a seek ends the run (app/practice discards it), so playback stops too.
    const mode = get().mode;
    if (mode === 'wait' || mode === 'tempo') {
      patch.playing = false;
      patch.paused = false;
      patch.loopPass = 0;
    }
    if (mode === 'tempo') {
      cancelPending();
      teardown(true);
      patch.countingIn = false;
    }
    if (range && (note.startBeat < range.startBeat - EPS || note.startBeat >= range.endBeat - EPS)) {
      patch.loop = null;
      patch.loopA = null;
      patch.loopPass = 0;
    }
    set(patch);
    const t = now();
    if (run && t !== null && song) {
      voices?.stopAll();
      run.anchors = [{ t0: t + START_DELAY_S, beat0: note.startBeat, bpm: tempoAt(song.tempos, note.startBeat), pct: get().tempoPct }];
      run.scheduledUntil = note.startBeat;
      run.countInEnd = note.startBeat;
      run.countIn = [];
      run.endAt = null;
      set({ countingIn: false });
      tick();
    }
  }

  function seek(key: NoteKey): void {
    const note = song?.notes.find((n) => n.noteKey === key);
    if (note) moveTo(note);
  }

  function step(direction: -1 | 1): void {
    const s = get();
    if (!song || s.playing || s.preparing || song.notes.length === 0) return;
    // Chờ: ← → only while stopped; a paused run keeps its place.
    if (s.mode === 'wait' && s.paused) return;
    const i = song.notes.findIndex((n) => n.noteKey === s.currentNoteKey);
    const from = i >= 0 ? i : Math.max(0, noteAtBeat(song.notes, s.positionBeat));
    const next = song.notes[Math.min(song.notes.length - 1, Math.max(0, from + direction))];
    moveTo(next);
  }

  /** The loaded song's base BPM (its first tempo mark); NaN with no song, so the tempo helpers only clamp. */
  const baseBpm = (): number => song?.tempos[0]?.bpm ?? Number.NaN;

  function setTempo(pct: number): void {
    const tempoPct = snapTempoPct(baseBpm(), pct);
    if (tempoPct === get().tempoPct) return;
    set({ tempoPct });
    queueTempo(tempoPct);
    if (!run) return;
    // Re-anchor where scheduling stopped: what is already handed to the voices keeps its time, so nothing jumps.
    const seg = run.anchors[run.anchors.length - 1];
    run.anchors.push(reanchorAtBeat(seg, run.scheduledUntil, tempoPct));
    run.endAt = null;
  }

  function setLoop(loop: BarLoop | null): void {
    set({ loop, loopA: null, loopPass: loop && get().playing ? 1 : 0 });
    if (run) run.endAt = null;
  }

  function toggleBarLoop(): void {
    if (!song) return;
    if (get().loop || get().loopA !== null) return setLoop(null);
    const bar = currentBar();
    setLoop({ startMeasure: bar, endMeasure: bar });
  }

  function cycleLoop(): void {
    if (!song) return;
    const s = get();
    if (s.loop) return setLoop(null);
    const bar = currentBar();
    if (s.loopA === null) set({ loopA: bar });
    else setLoop(normaliseLoop(s.loopA, bar));
  }

  function setMode(mode: TransportMode): void {
    if (get().mode === mode) return;
    stop();
    set({ mode, interrupted: false, error: null });
  }

  const indexOfCurrent = (): number => (song ? song.notes.findIndex((n) => n.noteKey === get().currentNoteKey) : -1);

  function advance(): AdvanceOutcome {
    const s = get();
    if (!song || s.mode !== 'wait' || !s.playing) return 'none';
    const i = indexOfCurrent();
    if (i < 0) return 'none';
    const next: ExpectedNote | undefined = song.notes[i + 1];
    const range = loopBeats();
    if (range && (!next || next.startBeat >= range.endBeat - EPS)) {
      const first = noteFrom(range.startBeat);
      if (first) set({ positionBeat: first.startBeat, currentNoteKey: first.noteKey, loopPass: get().loopPass + 1 });
      return 'wrapped';
    }
    if (!next) {
      atEnd = true;
      set({ playing: false, paused: false });
      return 'ended';
    }
    set({ positionBeat: next.startBeat, currentNoteKey: next.noteKey });
    return 'advanced';
  }

  function currentNoteInBar(): number | null {
    const i = indexOfCurrent();
    if (!song || i < 0) return null;
    const n = song.notes[i];
    let place = 1;
    for (let j = i - 1; j >= 0 && song.notes[j].measureIndex === n.measureIndex && song.notes[j].passIndex === n.passIndex; j--) place++;
    return place;
  }

  function passNotes(): ExpectedNote[] {
    const range = loopBeats();
    if (!song || !range) return [];
    return song.notes.filter((n) => n.startBeat >= range.startBeat - EPS && n.startBeat < range.endBeat - EPS);
  }

  function beatAt(t: number): BeatAt | null {
    const anchors = run?.anchors ?? endedAnchors;
    const a = anchors ? anchorAt(anchors, t) : null;
    if (!a) return null;
    return { beat: timeToBeat(a, t), msPerBeat: 1000 * secondsPerBeat(a.bpm, a.pct) };
  }

  function soundingNote(t: number): ExpectedNote | null {
    const at = beatAt(t);
    if (!song || !at) return null;
    const n = song.notes[noteAtBeat(song.notes, at.beat)];
    return n && at.beat < n.startBeat + n.durationBeat - EPS ? n : null;
  }

  function runNotes(): ExpectedNote[] {
    if (!song) return [];
    const range = loopBeats();
    return song.notes.slice(Math.max(0, indexOfCurrent())).filter((n) => !range || n.startBeat < range.endBeat - EPS);
  }

  async function load(scoreId: string): Promise<void> {
    flushTempo();
    cancelPending();
    teardown(true);
    endedAnchors = null;
    song = null;
    const token = ++loadToken;
    useTransportStore.setState({
      ...INITIAL_TRANSPORT_STATE,
      metronome: get().metronome,
      flute: get().flute,
      scoreId,
      songStatus: 'loading',
      tempoPct: TEMPO_DEFAULT_PCT,
    });
    const r = await deps.loadSong(scoreId);
    if (token !== loadToken) return;
    if (!r.ok) {
      deps.recordError(r.error.code);
      set({ songStatus: 'error', error: r.error });
      return;
    }
    const notes = [...r.value.notes].sort((a, b) => a.startBeat - b.startBeat);
    const clicks = songClicks(r.value.bars).map((c) => ({ startBeat: c.beat, accent: c.accent }));
    song = { ...r.value, notes, endBeat: songEndBeat(r.value.bars, notes), clicks };
    atEnd = false;
    // The remembered tempo: snapped to the 5 BPM grid, and 100 % when the song never had one (or it is invalid).
    const tempoPct = r.value.tempoPct === undefined ? TEMPO_DEFAULT_PCT : snapTempoPct(baseBpm(), clampTempo(r.value.tempoPct));
    set({ songStatus: 'ready', bars: r.value.bars, positionBeat: 0, currentNoteKey: noteFrom(0)?.noteKey ?? null, tempoPct });
  }

  function unload(): void {
    flushTempo();
    cancelPending();
    teardown(true);
    loadToken++;
    endedAnchors = null;
    song = null;
    useTransportStore.setState({ ...INITIAL_TRANSPORT_STATE, metronome: get().metronome, flute: get().flute });
  }

  // A context interruption pauses playback and asks for a tap (AD-2).
  const offEngine = deps.engine.subscribeState((state) => {
    if (state !== 'needsGesture') return;
    if (get().mode === 'wait') {
      // The mic was interrupted: the run pauses (kept) and the resume prompt shows.
      if (get().playing) {
        pause();
        set({ interrupted: true });
      }
      return;
    }
    if (!run && !get().preparing) return;
    pause();
    set({ interrupted: true });
  });

  return {
    load,
    play,
    pause,
    togglePlay: () => (get().playing || get().preparing ? pause() : play()),
    stop,
    seek,
    step,
    setTempo,
    nudgeTempo: (direction) => setTempo(nudgeTempoPct(baseBpm(), get().tempoPct, direction)),
    resetTempo: () => setTempo(TEMPO_DEFAULT_PCT),
    setLoop,
    toggleBarLoop,
    cycleLoop,
    toggleMetronome: () => set({ metronome: !get().metronome }),
    setFlute: (flute) => set({ flute }),
    toggleFlute: () => set({ flute: !get().flute }),
    setMode,
    advance,
    currentNote: () => (song ? (song.notes[indexOfCurrent()] ?? null) : null),
    currentNoteInBar,
    runNotes,
    passNotes,
    beatAt,
    soundingNote,
    unload,
    flushTempo,
    dropVoices: () => {
      if (run) return;
      voices?.dispose();
      voices = null;
    },
    tick,
    frame,
    dispose: () => {
      unload();
      offEngine();
      voices?.dispose();
      voices = null;
    },
  };
}
