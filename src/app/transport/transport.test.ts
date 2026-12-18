import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Voices } from '../../adapters/audio/voices';
import { appError, type AppError } from '../../core/errors';
import { measureTimeline, parseScore, tempoMap, toExpectedNotes } from '../../core/musicxml';
import { err, ok, type Result } from '../../core/result';
import { tempoBpm } from '../../core/timing';
import { FIXTURES, GOLDEN, xmlToNode } from '../../test-fixtures/musicxml/golden';
import type { EngineState } from '../audio-engine';
import { sampleFileOf, sampleUrls, SAMPLE_MIDIS } from './samples';
import { INITIAL_TRANSPORT_STATE, useTransportStore } from './store';
import { createTransport, LOOKAHEAD_S, START_DELAY_S, TEMPO_SAVE_DELAY_MS, TICK_MS, type LoadedSong, type Transport } from './transport';

// ---- fixtures ---------------------------------------------------------------

const q = (step: string, octave = 5) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>1</duration><voice>1</voice></note>`;
const h = (step: string, octave = 5) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>2</duration><voice>1</voice></note>`;

/** Four 4/4 bars at 120 bpm: C D E F | G A (half) | B C6 (half) | D6 (whole). */
const FOUR_BARS = `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">
  <measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
    <direction><sound tempo="120"/></direction>${q('C')}${q('D')}${q('E')}${q('F')}</measure>
  <measure number="2">${q('G')}${q('A')}${h('B')}</measure>
  <measure number="3">${q('C', 6)}${q('D', 6)}${h('E', 6)}</measure>
  <measure number="4"><note><pitch><step>F</step><octave>6</octave></pitch><duration>4</duration><voice>1</voice></note></measure>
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

/** The played BPM of the 120 bpm FOUR_BARS song (float noise rounded away). */
const bpmOf = (h: { store: () => { tempoPct: number } }) => Math.round(tempoBpm(120, h.store().tempoPct) * 1e6) / 1e6;

// ---- harness ----------------------------------------------------------------

type Played = { midi: number; t: number; durS: number; at: number };
type Clicked = { t: number; accent: boolean; at: number };

function harness(
  opts: {
    song?: LoadedSong;
    /** Per-id songs (e.g. a remembered tempo); falls back to `song`. */
    songs?: Record<string, LoadedSong>;
    saveTempo?: (scoreId: string, pct: number) => void;
    voices?: () => Promise<Result<Voices, AppError>>;
    output?: () => Promise<Result<BaseAudioContext, AppError>>;
  } = {},
) {
  const clock = { now: 10 };
  const played: Played[] = [];
  const clicks: Clicked[] = [];
  const stateListeners = new Set<(s: EngineState) => void>();
  let leases = 0;
  const intervals = new Set<unknown>();
  /** Pending one-shot timers (the trailing tempo write) and their delays. */
  const timeouts = new Map<unknown, { fn: () => void; ms: number }>();
  let nextId = 1;
  const ctx = {} as BaseAudioContext;
  const voices: Voices = {
    playNote: vi.fn((midi: number, t: number, durS: number) => played.push({ midi, t, durS, at: clock.now })),
    click: vi.fn((t: number, accent: boolean) => clicks.push({ t, accent, at: clock.now })),
    stopAll: vi.fn(),
    dispose: vi.fn(),
  };
  const engine = {
    startOutput: vi.fn(opts.output ?? (async () => ok(ctx))),
    holdOutput: vi.fn(() => {
      leases++;
      let held = true;
      return () => {
        if (held) leases--;
        held = false;
      };
    }),
    timing: () => ({ now: clock.now }),
    subscribeState: (fn: (s: EngineState) => void) => {
      stateListeners.add(fn);
      return () => stateListeners.delete(fn);
    },
  };
  const loadVoices = vi.fn(opts.voices ?? (async () => ok(voices)));
  const recordError = vi.fn();
  const transport: Transport = createTransport({
    engine,
    loadVoices,
    loadSong: async (id) => ok(opts.songs?.[id] ?? opts.song ?? songOf(FOUR_BARS)),
    recordError,
    saveTempo: opts.saveTempo,
    setTimeout: (fn, ms) => {
      const id = nextId++;
      timeouts.set(id, { fn, ms });
      return id;
    },
    clearTimeout: (id) => timeouts.delete(id),
    setInterval: () => {
      const id = nextId++;
      intervals.add(id);
      return id;
    },
    clearInterval: (id) => intervals.delete(id),
    requestFrame: () => nextId++,
    cancelFrame: () => {},
  });
  /** Moves the fake context clock forward in scheduler ticks, running the timer and rAF. */
  const advance = (seconds: number) => {
    const steps = Math.round(seconds / (TICK_MS / 1000));
    for (let i = 0; i < steps; i++) {
      clock.now += TICK_MS / 1000;
      if (intervals.size > 0) transport.tick();
      transport.frame();
    }
  };
  const emitState = (s: EngineState) => stateListeners.forEach((fn) => fn(s));
  return {
    transport,
    clock,
    played,
    clicks,
    voices,
    engine,
    loadVoices,
    recordError,
    advance,
    emitState,
    leases: () => leases,
    timers: () => intervals.size,
    timeouts: () => [...timeouts.values()],
    /** Fires every pending one-shot timer. */
    runTimeouts: () => {
      const due = [...timeouts.values()];
      timeouts.clear();
      for (const t of due) t.fn();
    },
    store: useTransportStore.getState,
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

async function started(h: ReturnType<typeof harness>) {
  await h.transport.load('s');
  h.transport.play();
  await flush();
  return h.clock.now + START_DELAY_S; // the anchor time
}

let current: ReturnType<typeof harness> | null = null;
const make = (opts?: Parameters<typeof harness>[0]) => (current = harness(opts));

beforeEach(() => {
  useTransportStore.setState({ ...INITIAL_TRANSPORT_STATE });
});
afterEach(() => {
  current?.transport.dispose();
  current = null;
});

// ---- tests ------------------------------------------------------------------

describe('transport clock (AD-7)', () => {
  // Every 5 BPM step of the 120 bpm song, ♩ 30 (25%) to ♩ 180 (150%).
  const BPMS = Array.from({ length: 31 }, (_, i) => 30 + 5 * i);

  it.each(BPMS)('at ♩ %i every note starts at startBeat × 60/(bpm × pct) after the anchor, same midi, within one tick', async (bpm) => {
    const pct = (bpm * 100) / 120;
    const h = make();
    const song = songOf(FOUR_BARS);
    await h.transport.load('s');
    h.transport.setTempo(pct);
    h.transport.play();
    await flush();
    const t0 = h.clock.now + START_DELAY_S;
    h.advance((16 * 60) / (120 * pct / 100) + 1);
    expect(h.played.map((p) => p.midi)).toEqual(song.notes.map((n) => n.midi));
    h.played.forEach((p, i) => {
      const n = song.notes[i];
      expect(p.t).toBeCloseTo(t0 + n.startBeat * (60 / (120 * (pct / 100))), 9);
      expect(p.durS).toBeCloseTo(n.durationBeat * (60 / (120 * (pct / 100))), 9);
      // Handed over ahead of time, but never more than the lookahead plus one tick early.
      expect(p.at).toBeLessThanOrEqual(p.t + 1e-9);
      expect(p.t - p.at).toBeLessThanOrEqual(LOOKAHEAD_S + TICK_MS / 1000 + START_DELAY_S + 1e-9);
    });
    expect(h.store().playing).toBe(false);
  });

  it('a tempo change while playing re-anchors at the current beat: no jump, later notes at the new tempo', async () => {
    const h = make();
    const t0 = await started(h);
    h.advance(1.0); // 120 bpm: beat ≈ 2 (minus the start delay)
    const beforeKey = h.store().currentNoteKey;
    h.transport.setTempo(50);
    h.advance(0.05);
    expect(h.store().currentNoteKey).toBe(beforeKey); // no jump
    h.advance(20);
    const spbOld = 0.5;
    const spbNew = 1;
    // Notes already handed over keep their time; later ones follow the new tempo from the re-anchor.
    const early = h.played.filter((p) => p.t < t0 + 1.2);
    early.forEach((p, i) => expect(p.t).toBeCloseTo(t0 + i * spbOld, 9));
    const late = h.played.slice(early.length);
    for (let i = 1; i < late.length; i++) {
      const song = songOf(FOUR_BARS);
      const a = song.notes[early.length + i - 1];
      const b = song.notes[early.length + i];
      expect(late[i].t - late[i - 1].t).toBeCloseTo((b.startBeat - a.startBeat) * spbNew, 9);
    }
    expect(h.played.map((p) => p.midi)).toEqual(songOf(FOUR_BARS).notes.map((n) => n.midi));
  });

  it('tempo snaps to 5 BPM inside 25–150% of the song, nudges 5 BPM and resets to 100%; a song with no remembered tempo opens at 100%', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setTempo(10);
    expect(bpmOf(h)).toBe(30); // 25% of 120
    h.transport.nudgeTempo(-1);
    expect(bpmOf(h)).toBe(30);
    h.transport.setTempo(148);
    expect(bpmOf(h)).toBe(180); // 150% of 120
    h.transport.nudgeTempo(1);
    expect(bpmOf(h)).toBe(180);
    h.transport.nudgeTempo(-1);
    expect(bpmOf(h)).toBe(175);
    h.transport.setTempo(83); // ♩ 99.6 → ♩ 100
    expect(bpmOf(h)).toBe(100);
    h.transport.resetTempo();
    expect(h.store().tempoPct).toBe(100);
    h.transport.nudgeTempo(1);
    expect(bpmOf(h)).toBe(125);
    await h.transport.load('s');
    expect(h.store().tempoPct).toBe(100);
  });

  it('a song off the 5 BPM grid steps to the next multiple of 5 and resets to its own tempo (♩ 96)', async () => {
    const s96 = songOf(FOUR_BARS.replace('tempo="120"', 'tempo="96"'));
    const h = make({ song: s96 });
    await h.transport.load('s');
    const at = () => Math.round(tempoBpm(96, h.store().tempoPct) * 1e6) / 1e6;
    h.transport.nudgeTempo(1);
    expect(at()).toBe(100);
    h.transport.resetTempo();
    expect(at()).toBe(96);
    h.transport.nudgeTempo(-1);
    expect(at()).toBe(95);
    h.transport.setTempo(1);
    expect(at()).toBe(25);
    h.transport.setTempo(1000);
    expect(at()).toBe(140);
    h.transport.setTempo(80); // the chip: ♩ 76.8 → ♩ 75
    expect(at()).toBe(75);
  });

  it('a remembered tempo is applied on load (snapped to 5 BPM); none or an invalid one gives 100%', async () => {
    const base = songOf(FOUR_BARS);
    const h = make({ songs: { even: { ...base, tempoPct: 75 }, slow: { ...base, tempoPct: 70 }, odd: { ...base, tempoPct: 72 }, wild: { ...base, tempoPct: 900 }, bad: { ...base, tempoPct: Number.NaN }, plain: base } });
    await h.transport.load('even');
    expect(h.store().tempoPct).toBe(75); // ♩ 90 is on the grid: unchanged
    await h.transport.load('slow');
    expect(bpmOf(h)).toBe(85); // a legacy 70%: ♩ 84 → ♩ 85
    await h.transport.load('odd');
    expect(bpmOf(h)).toBe(85);
    await h.transport.load('wild');
    expect(h.store().tempoPct).toBe(150);
    await h.transport.load('bad');
    expect(h.store().tempoPct).toBe(100);
    await h.transport.load('plain');
    expect(h.store().tempoPct).toBe(100);
  });

  it('plays a song with a remembered 75% at 75%: notes start at startBeat × 60/(bpm × 0.75)', async () => {
    const song = songOf(FOUR_BARS);
    const h = make({ song: { ...song, tempoPct: 75 } });
    const t0 = await started(h);
    h.advance(1);
    const spb = 60 / (song.tempos[0]!.bpm * 0.75);
    expect(h.played[1]?.t).toBeCloseTo(t0 + song.notes[1]!.startBeat * spb, 6);
  });

  it('tempo changes are saved for the loaded song: a burst becomes one trailing write', async () => {
    const saveTempo = vi.fn();
    const h = make({ saveTempo });
    await h.transport.load('s');
    for (let i = 0; i < 6; i++) h.transport.nudgeTempo(-1);
    h.transport.setTempo(10); // clamped to 25% (♩ 30) before it is saved
    h.transport.setTempo(75);
    expect(saveTempo).not.toHaveBeenCalled();
    expect(h.timeouts()).toEqual([expect.objectContaining({ ms: TEMPO_SAVE_DELAY_MS })]);
    h.runTimeouts();
    expect(saveTempo).toHaveBeenCalledOnce();
    expect(saveTempo).toHaveBeenCalledWith('s', 75);
    // An unchanged value is not written again.
    h.transport.setTempo(75);
    expect(h.timeouts()).toEqual([]);
    expect(TEMPO_SAVE_DELAY_MS).toBe(500);
  });

  it('a pending tempo write is flushed on unload, on loading another song, and on flushTempo', async () => {
    const saveTempo = vi.fn();
    const h = make({ saveTempo });
    await h.transport.load('a');
    h.transport.setTempo(75);
    await h.transport.load('b');
    expect(saveTempo).toHaveBeenLastCalledWith('a', 75);
    expect(h.timeouts()).toEqual([]);
    h.transport.setTempo(50);
    h.transport.unload();
    expect(saveTempo).toHaveBeenLastCalledWith('b', 50);
    await h.transport.load('c');
    h.transport.setTempo(125);
    h.transport.flushTempo();
    expect(saveTempo).toHaveBeenLastCalledWith('c', 125);
    expect(saveTempo).toHaveBeenCalledTimes(3);
    h.runTimeouts();
    h.transport.unload();
    expect(saveTempo).toHaveBeenCalledTimes(3);
  });

  it('loading a song (its remembered tempo) and changes before it is ready are not saved', async () => {
    const saveTempo = vi.fn();
    const h = make({ saveTempo, song: { ...songOf(FOUR_BARS), tempoPct: 75 } });
    const loading = h.transport.load('s');
    h.transport.setTempo(50);
    await loading;
    expect(h.store().tempoPct).toBe(75);
    h.runTimeouts();
    h.transport.unload();
    expect(saveTempo).not.toHaveBeenCalled();
  });

  it('no count-in is reported during the start delay of a play without count-in, or a seek', async () => {
    const h = make();
    await started(h);
    h.transport.frame(); // still before the first anchor's t0
    expect(h.store().countingIn).toBe(false);
    h.advance(0.5);
    h.transport.seek('2:0:0');
    h.transport.frame();
    expect(h.store().countingIn).toBe(false);
  });

  it('after a stall longer than the lookahead, overdue notes and clicks are dropped, not burst', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.toggleMetronome();
    h.transport.play();
    await flush();
    h.advance(2.5); // past the count-in
    const notes = h.played.length;
    const clicks = h.clicks.length;
    h.clock.now += 2; // the main thread stalls: no ticks for 2 s
    h.transport.tick();
    const fresh = h.played.slice(notes);
    const freshClicks = h.clicks.slice(clicks);
    expect(fresh.every((p) => p.t >= h.clock.now - 1e-9)).toBe(true);
    expect(freshClicks.every((c) => c.t >= h.clock.now - 1e-9)).toBe(true);
    expect(fresh.length).toBeLessThanOrEqual(1);
  });

  it('store updates stay low-rate: about one per note or beat, not one per frame', async () => {
    const h = make();
    await started(h);
    let updates = 0;
    const off = useTransportStore.subscribe(() => updates++);
    h.advance(9); // 16 beats at 120 bpm = 8 s, at 40 frames per second
    off();
    expect(updates).toBeLessThan(40);
    expect(updates).toBeGreaterThan(5);
  });
});

describe('transport count-in and metronome', () => {
  it('play from stop with the metronome on: one accented bar of clicks, then the notes', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.toggleMetronome();
    h.transport.play();
    await flush();
    const t0 = h.clock.now + START_DELAY_S;
    expect(h.store().countingIn).toBe(true);
    h.advance(2.5);
    const countIn = h.clicks.filter((c) => c.t < t0 + 2 - 1e-9);
    expect(countIn.map((c) => [c.t - t0, c.accent])).toEqual([
      [0, true],
      [0.5, false],
      [1, false],
      [1.5, false],
    ].map(([t, a]) => [expect.closeTo(t as number, 9), a]));
    expect(h.played[0].t).toBeCloseTo(t0 + 2, 9); // after one bar
    expect(h.store().countingIn).toBe(false);
    // Bar clicks continue on the grid with the downbeat accented.
    expect(h.clicks.find((c) => Math.abs(c.t - (t0 + 2)) < 1e-9)?.accent).toBe(true);
  });

  it('pickup fixture: the count-in is a full bar of the first signature (3/4), then the pickup sounds', async () => {
    const h = make({ song: songOf(FIXTURES['pickup.musicxml']) });
    await h.transport.load('s');
    h.transport.toggleMetronome();
    h.transport.play();
    await flush();
    const t0 = h.clock.now + START_DELAY_S;
    h.advance(2);
    const spb = 60 / GOLDEN['pickup.musicxml'].tempoBpm;
    const before = h.clicks.filter((c) => c.t < t0 + 3 * spb - 1e-9);
    expect(before).toHaveLength(3);
    expect(before[0].accent).toBe(true);
    expect(h.played[0].midi).toBe(74);
    expect(h.played[0].t).toBeCloseTo(t0 + 3 * spb, 9);
  });

  it('resume from pause has no count-in; M toggles clicks during playback', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.play();
    await flush();
    h.advance(0.6);
    expect(h.clicks).toHaveLength(0);
    h.transport.toggleMetronome();
    h.advance(0.6);
    expect(h.clicks.length).toBeGreaterThan(0);
    h.transport.pause();
    expect(h.store()).toMatchObject({ playing: false, paused: true });
    const n = h.clicks.length;
    const played = h.played.length;
    h.transport.play();
    await flush();
    const t0 = h.clock.now + START_DELAY_S;
    h.advance(0.6);
    expect(h.store().countingIn).toBe(false);
    // The next note follows straight on, no bar of clicks first.
    expect(h.played[played].t - t0).toBeLessThan(0.5 + 1e-9);
    expect(h.clicks.length - n).toBeLessThanOrEqual(3);
  });
});

describe('transport A–B loop', () => {
  it('past the end of B the next scheduled note is the first note of A, and nothing outside A–B sounds', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setLoop({ startMeasure: 1, endMeasure: 2 }); // bars 2–3
    h.transport.stop(); // stop goes to A when looping
    expect(h.store().positionBeat).toBe(4);
    h.transport.play();
    await flush();
    const t0 = h.clock.now + START_DELAY_S;
    h.advance(12); // three passes of 8 beats at 0.5 s
    const inLoop = new Set([79, 81, 83, 84, 86, 88]);
    expect(h.played.every((p) => inLoop.has(p.midi))).toBe(true);
    const midis = h.played.map((p) => p.midi);
    expect(midis.slice(0, 7)).toEqual([79, 81, 83, 84, 86, 88, 79]);
    // Wrapped notes are sample-accurate: A sounds exactly when B ends.
    expect(h.played[6].t).toBeCloseTo(t0 + 8 * 0.5, 9);
    // Notes are clipped at B.
    expect(h.played[5].t + h.played[5].durS).toBeCloseTo(t0 + 4, 9);
  });

  it('the cursor wraps back to bar A', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setLoop({ startMeasure: 2, endMeasure: 3 });
    h.transport.stop();
    h.transport.play();
    await flush();
    const keys: string[] = [];
    const off = useTransportStore.subscribe((s, prev) => {
      if (s.currentNoteKey !== prev.currentNoteKey && s.currentNoteKey) keys.push(s.currentNoteKey);
    });
    h.advance(9);
    off();
    expect(keys.slice(0, 5)).toEqual(['2:1:0', '2:2:0', '3:0:0', '2:0:0', '2:1:0']);
    expect(h.store().playing).toBe(true);
  });

  it('L sets a loop on the current bar and clears it; the A–B button cycles A → B (normalised) → clear', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.seek('2:0:0');
    h.transport.toggleBarLoop();
    expect(h.store().loop).toEqual({ startMeasure: 2, endMeasure: 2 });
    h.transport.toggleBarLoop();
    expect(h.store().loop).toBeNull();

    h.transport.cycleLoop();
    expect(h.store().loopA).toBe(2);
    expect(h.store().loop).toBeNull();
    h.transport.seek('0:1:0');
    h.transport.cycleLoop();
    expect(h.store().loop).toEqual({ startMeasure: 0, endMeasure: 2 });
    expect(h.store().loopA).toBeNull();
    h.transport.cycleLoop();
    expect(h.store().loop).toBeNull();
  });

  it('seeking outside the loop clears it; inside keeps it', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setLoop({ startMeasure: 1, endMeasure: 2 });
    h.transport.seek('2:1:0');
    expect(h.store().loop).not.toBeNull();
    h.transport.seek('3:0:0');
    expect(h.store().loop).toBeNull();
  });

  it('volta: L in the second pass of measure 1 loops that unrolled bar only', async () => {
    const h = make({ song: songOf(FIXTURES['repeat-volta.musicxml']) });
    await h.transport.load('s');
    h.transport.seek('1:0:1'); // bar "2", pass 2 = timeline index 3
    h.transport.toggleBarLoop();
    expect(h.store().loop).toEqual({ startMeasure: 3, endMeasure: 3 });
    h.transport.stop();
    expect(h.store().positionBeat).toBe(6);
    h.transport.play();
    await flush();
    const t0 = h.clock.now + START_DELAY_S;
    h.advance(5);
    expect(h.played.length).toBeGreaterThan(4);
    expect(h.played.map((p) => p.midi).slice(0, 4)).toEqual([74, 76, 74, 76]);
    expect(h.played.every((p) => p.midi === 74 || p.midi === 76)).toBe(true);
    expect(h.played[2].t).toBeCloseTo(t0 + 2 * 0.6, 9); // 100 bpm, 2-beat bar
  });

  it('a loop set while playing takes effect at its end', async () => {
    const h = make();
    await started(h);
    h.advance(0.3);
    h.transport.toggleBarLoop(); // bar 1
    h.advance(5);
    expect(h.played.every((p) => [72, 74, 76, 77].includes(p.midi))).toBe(true);
    expect(h.played.length).toBeGreaterThan(4);
  });
});

describe('transport repeats, seek and end', () => {
  it('volta fixture: pass 1 then pass 2 sound in order; the cursor revisits the drawn bars', async () => {
    const song = songOf(FIXTURES['repeat-volta.musicxml']);
    const h = make({ song });
    await started(h);
    const keys: string[] = [];
    const off = useTransportStore.subscribe((s, prev) => {
      if (s.currentNoteKey !== prev.currentNoteKey && s.currentNoteKey) keys.push(s.currentNoteKey);
    });
    h.advance(10);
    off();
    expect(h.played.map((p) => p.midi)).toEqual(GOLDEN['repeat-volta.musicxml'].rows.map((r) => r[1]));
    expect(keys).toEqual(GOLDEN['repeat-volta.musicxml'].rows.slice(1).map((r) => r[0]));
  });

  it('tap a note while playing: the cursor and the next sound start there', async () => {
    const h = make();
    await started(h);
    h.advance(0.5);
    const n = h.played.length;
    h.transport.seek('2:1:0'); // bar 3's 2nd note
    expect(h.voices.stopAll).toHaveBeenCalled();
    expect(h.store().currentNoteKey).toBe('2:1:0');
    const t = h.clock.now + START_DELAY_S;
    h.advance(0.2);
    expect(h.played[n]).toMatchObject({ midi: 86 });
    expect(h.played[n].t).toBeCloseTo(t, 9);
    expect(h.store().playing).toBe(true);
  });

  it('a tap that maps to no note (rest, blank) is ignored', async () => {
    const h = make();
    await h.transport.load('s');
    const before = h.store();
    h.transport.seek('9:0:0');
    expect(h.store().currentNoteKey).toBe(before.currentNoteKey);
    expect(h.store().positionBeat).toBe(before.positionBeat);
  });

  it('← / → move one note while stopped, and do nothing while playing', async () => {
    const h = make();
    await h.transport.load('s');
    expect(h.store().currentNoteKey).toBe('0:0:0');
    h.transport.step(1);
    h.transport.step(1);
    expect(h.store().currentNoteKey).toBe('0:2:0');
    h.transport.step(-1);
    expect(h.store()).toMatchObject({ currentNoteKey: '0:1:0', positionBeat: 1 });
    h.transport.step(-1);
    h.transport.step(-1);
    expect(h.store().currentNoteKey).toBe('0:0:0');
    h.transport.play();
    await flush();
    h.advance(0.1);
    const key = h.store().currentNoteKey;
    h.transport.step(1);
    expect(h.store().currentNoteKey).toBe(key);
  });

  it('stop returns to the start; the song end stops with the cursor on the last note and releases the lease', async () => {
    const h = make();
    await started(h);
    expect(h.leases()).toBe(1);
    h.advance(1.2);
    h.transport.stop();
    expect(h.store()).toMatchObject({ playing: false, paused: false, positionBeat: 0, currentNoteKey: '0:0:0' });
    expect(h.leases()).toBe(0);
    expect(h.timers()).toBe(0);

    h.transport.play();
    await flush();
    h.advance(9);
    expect(h.store()).toMatchObject({ playing: false, currentNoteKey: '3:0:0', positionBeat: 12 });
    expect(h.leases()).toBe(0);
    expect(h.timers()).toBe(0);
    // Play after the end starts over.
    h.transport.play();
    await flush();
    expect(h.store().positionBeat).toBe(0);
  });
});

describe('transport errors, interruption and leaving', () => {
  it('samples fail: playback.samples, transport stays stopped, no lease held, nothing thrown', async () => {
    const h = make({ voices: async () => err(appError('playback.samples', 'decode')) });
    await h.transport.load('s');
    h.transport.play();
    expect(h.store().preparing).toBe(true);
    await flush();
    expect(h.store()).toMatchObject({ playing: false, preparing: false, error: { code: 'playback.samples' } });
    expect(h.recordError).toHaveBeenCalledWith('playback.samples');
    expect(h.leases()).toBe(0);
    expect(h.timers()).toBe(0);
  });

  it('a context that cannot start: playback.audio', async () => {
    const h = make({ output: async () => err(appError('playback.audio', 'no ctx')) });
    await h.transport.load('s');
    h.transport.play();
    await flush();
    expect(h.store().error?.code).toBe('playback.audio');
    expect(h.loadVoices).not.toHaveBeenCalled();
  });

  it('the context is created in the play call itself (inside the gesture), and voices load once', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.play();
    expect(h.engine.startOutput).toHaveBeenCalledOnce(); // synchronously
    await flush();
    h.transport.stop();
    h.transport.play();
    await flush();
    expect(h.loadVoices).toHaveBeenCalledOnce();
  });

  it('an interruption pauses and flags the resume prompt; play resumes', async () => {
    const h = make();
    await started(h);
    h.advance(1);
    h.emitState('needsGesture');
    expect(h.store()).toMatchObject({ playing: false, paused: true, interrupted: true });
    expect(h.leases()).toBe(0);
    h.transport.play();
    await flush();
    expect(h.store()).toMatchObject({ playing: true, interrupted: false });
  });

  it('leaving the screen: voices stop, timers and lease released, state reset', async () => {
    const h = make();
    await started(h);
    h.advance(0.5);
    h.transport.unload();
    expect(h.voices.stopAll).toHaveBeenCalled();
    expect(h.timers()).toBe(0);
    expect(h.leases()).toBe(0);
    expect(h.store()).toMatchObject({ playing: false, scoreId: null, songStatus: 'empty' });
  });

  it('stop during sample loading cancels the pending play', async () => {
    let resolve: (r: Result<Voices, AppError>) => void = () => {};
    const h = make({ voices: () => new Promise((r) => (resolve = r)) });
    await h.transport.load('s');
    h.transport.play();
    await flush();
    h.transport.stop();
    resolve(ok(h.voices));
    await flush();
    expect(h.store().playing).toBe(false);
    expect(h.leases()).toBe(0);
  });
});

describe('transport samples', () => {
  it('13 same-origin samples, C4..C7 every 3rd semitone', () => {
    expect(SAMPLE_MIDIS).toEqual([60, 63, 66, 69, 72, 75, 78, 81, 84, 87, 90, 93, 96]);
    expect(sampleFileOf(63)).toBe('Ds4.wav');
    const urls = sampleUrls('/');
    expect(urls[60]).toBe('/samples/flute/C4.wav');
    expect(Object.values(urls).every((u) => u.startsWith('/samples/flute/'))).toBe(true);
  });
});

describe('transport wait mode (story 8)', () => {
  it('defaults to Nghe; setMode switches and stops playback', async () => {
    const h = make();
    await started(h);
    expect(h.store().mode).toBe('listen');
    h.advance(1);
    h.transport.setMode('wait');
    expect(h.store()).toMatchObject({ mode: 'wait', playing: false, paused: false, positionBeat: 0, currentNoteKey: '0:0:0' });
    expect(h.timers()).toBe(0);
    expect(h.leases()).toBe(0);
  });

  it('play in Chờ starts listening without clock, context, voices or lease; position moves only by advance()', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setMode('wait');
    h.transport.play();
    expect(h.store()).toMatchObject({ playing: true, preparing: false });
    expect(h.engine.startOutput).not.toHaveBeenCalled();
    expect(h.loadVoices).not.toHaveBeenCalled();
    expect(h.timers()).toBe(0);
    expect(h.leases()).toBe(0);
    h.advance(5);
    expect(h.store().currentNoteKey).toBe('0:0:0');
    expect(h.played).toEqual([]);
    expect(h.clicks).toEqual([]);
    expect(h.transport.advance()).toBe('advanced');
    expect(h.store()).toMatchObject({ currentNoteKey: '0:1:0', positionBeat: 1 });
    expect(h.transport.currentNote()?.midi).toBe(74);
  });

  it('advance() walks to the song end, then stops; the next play starts over', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setMode('wait');
    expect(h.transport.advance()).toBe('none'); // not listening
    h.transport.play();
    const outcomes = Array.from({ length: 11 }, () => h.transport.advance());
    expect(outcomes.slice(0, 10).every((o) => o === 'advanced')).toBe(true);
    expect(outcomes[10]).toBe('ended');
    expect(h.store()).toMatchObject({ playing: false, paused: false, currentNoteKey: '3:0:0' });
    h.transport.play();
    expect(h.store()).toMatchObject({ playing: true, currentNoteKey: '0:0:0' });
  });

  it('loop A=bar 2, B=bar 3: the last note of bar 3 wraps to the first note of bar 2', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setMode('wait');
    h.transport.setLoop({ startMeasure: 1, endMeasure: 2 });
    expect(h.store().currentNoteKey).toBe('0:0:0');
    h.transport.stop(); // to A
    expect(h.store().currentNoteKey).toBe('1:0:0');
    expect(h.transport.runNotes().map((n) => n.noteKey)).toEqual(['1:0:0', '1:1:0', '1:2:0', '2:0:0', '2:1:0', '2:2:0']);
    h.transport.play();
    for (let i = 0; i < 5; i++) expect(h.transport.advance()).toBe('advanced');
    expect(h.store().currentNoteKey).toBe('2:2:0');
    expect(h.transport.advance()).toBe('wrapped');
    expect(h.store()).toMatchObject({ currentNoteKey: '1:0:0', positionBeat: 4, playing: true });
  });

  it('pause keeps the place; seek and stop end listening; ← → only while stopped', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setMode('wait');
    h.transport.play();
    h.transport.advance();
    h.transport.togglePlay();
    expect(h.store()).toMatchObject({ playing: false, paused: true, currentNoteKey: '0:1:0' });
    h.transport.play();
    h.transport.step(1);
    expect(h.store().currentNoteKey).toBe('0:1:0'); // listening: no step
    h.transport.seek('1:0:0');
    expect(h.store()).toMatchObject({ playing: false, paused: false, currentNoteKey: '1:0:0' });
    h.transport.step(1);
    expect(h.store().currentNoteKey).toBe('1:1:0');
    h.transport.play();
    h.transport.stop();
    expect(h.store()).toMatchObject({ playing: false, paused: false, currentNoteKey: '0:0:0' });
  });

  it('← → do nothing while paused in Chờ (the paused run keeps its place)', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setMode('wait');
    h.transport.play();
    h.transport.advance();
    h.transport.pause();
    h.transport.step(1);
    h.transport.step(-1);
    expect(h.store()).toMatchObject({ paused: true, currentNoteKey: '0:1:0' });
  });

  it('a mic interruption pauses listening and flags the resume prompt', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setMode('wait');
    h.transport.play();
    h.emitState('needsGesture');
    expect(h.store()).toMatchObject({ playing: false, paused: true, interrupted: true });
    h.transport.play();
    expect(h.store()).toMatchObject({ playing: true, interrupted: false });
  });

  it('a tempo change in Chờ only sets the tempo (used by Nghe)', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setMode('wait');
    h.transport.play();
    h.transport.setTempo(75);
    expect(h.store()).toMatchObject({ tempoPct: 75, playing: true });
    expect(h.timers()).toBe(0);
  });
});

describe('transport Theo nhịp (story 10)', () => {
  async function tempoStarted(h: ReturnType<typeof harness>) {
    await h.transport.load('s');
    h.transport.setMode('tempo');
    h.transport.play();
    await flush();
    return h.clock.now + START_DELAY_S;
  }

  it('plays on the clock like Nghe, with a one-bar count-in whose clicks sound with the metronome off', async () => {
    const h = make();
    const t0 = await tempoStarted(h);
    expect(h.store()).toMatchObject({ mode: 'tempo', playing: true, countingIn: true, metronome: false });
    expect(h.engine.startOutput).toHaveBeenCalledOnce();
    h.advance(3);
    const countIn = h.clicks.filter((c) => c.t < t0 + 2 - 1e-9);
    expect(countIn.map((c) => c.accent)).toEqual([true, false, false, false]);
    // No bar clicks after the count-in: the metronome is off.
    expect(h.clicks).toHaveLength(4);
    expect(h.played[0]).toMatchObject({ midi: 72 });
    expect(h.played[0].t).toBeCloseTo(t0 + 2, 9);
  });

  it('a play after pause counts in again', async () => {
    const h = make();
    await tempoStarted(h);
    h.advance(3);
    h.transport.pause();
    const n = h.clicks.length;
    h.transport.play();
    await flush();
    expect(h.store().countingIn).toBe(true);
    h.advance(2.5);
    expect(h.clicks.length - n).toBe(4);
  });

  it('flute off: no samples in Theo nhịp (clicks still sound); Nghe always plays them', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setMode('tempo');
    h.transport.setFlute(false);
    h.transport.toggleMetronome();
    h.transport.play();
    await flush();
    h.advance(4);
    expect(h.played).toEqual([]);
    expect(h.clicks.length).toBeGreaterThan(4);
    h.transport.setMode('listen');
    h.transport.play();
    await flush();
    h.advance(3); // count-in (metronome on), then notes
    expect(h.played.length).toBeGreaterThan(0);
    h.transport.toggleFlute();
    expect(h.store().flute).toBe(true);
  });

  it('a seek stops playback (the run is over), releasing the lease and timers', async () => {
    const h = make();
    await tempoStarted(h);
    h.advance(3);
    h.transport.seek('1:0:0');
    expect(h.store()).toMatchObject({ playing: false, paused: false, countingIn: false, currentNoteKey: '1:0:0', positionBeat: 4 });
    expect(h.leases()).toBe(0);
    expect(h.timers()).toBe(0);
    expect(h.transport.beatAt(h.clock.now)).toBeNull();
  });

  it('beatAt is raw: before the first note during the count-in, past the end after a natural end, until play / stop', async () => {
    const h = make();
    const t0 = await tempoStarted(h);
    expect(h.transport.beatAt(t0)).toEqual({ beat: expect.closeTo(-4, 9), msPerBeat: 500 });
    h.advance(11);
    expect(h.store()).toMatchObject({ playing: false, ended: true });
    // The song ends at beat 16 (t0 + 2 + 8 s); a lagging frame from after it still maps.
    expect(h.transport.beatAt(t0 + 10.5)?.beat).toBeCloseTo(17, 9);
    expect(h.transport.soundingNote(t0 + 2 + 6.5)?.midi).toBe(89);
    expect(h.transport.soundingNote(t0 + 10.5)).toBeNull();
    h.transport.stop();
    expect(h.store().ended).toBe(false);
    expect(h.transport.beatAt(t0 + 10.5)).toBeNull();
  });

  it('play clears ended; a tempo change keeps the beat continuous', async () => {
    const h = make();
    const t0 = await tempoStarted(h);
    h.advance(11);
    h.transport.play();
    expect(h.store().ended).toBe(false);
    await flush();
    const t1 = h.clock.now + START_DELAY_S;
    h.advance(3);
    const before = h.transport.beatAt(h.clock.now + LOOKAHEAD_S)!;
    h.transport.setTempo(50);
    const after = h.transport.beatAt(h.clock.now + LOOKAHEAD_S)!;
    expect(after.beat).toBeCloseTo(before.beat, 6);
    h.advance(1);
    expect(h.transport.beatAt(h.clock.now + 1)?.msPerBeat).toBe(1000);
    expect(t1).toBeGreaterThan(t0);
  });

  it('passNotes: the loop range notes; runNotes the first pass; anchors survive a wrap for lagging frames', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setMode('tempo');
    expect(h.transport.passNotes()).toEqual([]);
    h.transport.setLoop({ startMeasure: 1, endMeasure: 1 });
    h.transport.stop();
    expect(h.transport.passNotes().map((n) => n.midi)).toEqual([79, 81, 83]);
    expect(h.transport.runNotes().map((n) => n.midi)).toEqual([79, 81, 83]);
    h.transport.play();
    await flush();
    const t0 = h.clock.now + START_DELAY_S;
    h.advance(4.5); // count-in 2 s + one pass of 2 s, then into the second pass
    // A frame from just before the wrap (aligned, lagging) still reads the first pass.
    expect(h.transport.beatAt(t0 + 3.9)?.beat).toBeCloseTo(7.8, 6);
    expect(h.transport.beatAt(t0 + 4.1)?.beat).toBeCloseTo(4.2, 6);
    expect(h.store().playing).toBe(true);
  });
});

describe('transport tempo map (story 21)', () => {
  const FILE = 'tempo-change.musicxml';
  const POINTS = GOLDEN[FILE].tempos!;
  /** Seconds from beat 0 to `beat` on the golden map at `pct` (an independent integration of the table). */
  const mapTime = (beat: number, pct = 100) => {
    let s = 0;
    POINTS.forEach(([from, bpm], i) => {
      const to = Math.min(beat, POINTS[i + 1]?.[0] ?? Infinity);
      if (to > from) s += ((to - from) * 60) / (bpm * (pct / 100));
    });
    return s;
  };
  const song = () => songOf(FIXTURES[FILE]);

  it('loads the golden map', () => {
    expect(song().tempos.map((p) => [p.beat, p.bpm])).toEqual(POINTS);
  });

  it.each([50, 100, 150])('at %i percent every note starts and lasts as the map says; the cursor follows the sounding note', async (pct) => {
    const s = song();
    const h = make({ song: s });
    await h.transport.load('s');
    h.transport.setTempo(pct);
    h.transport.play();
    await flush();
    const t0 = h.clock.now + START_DELAY_S;
    const changes: { key: string; at: number }[] = [];
    const off = useTransportStore.subscribe((st, prev) => {
      if (st.currentNoteKey !== prev.currentNoteKey && st.currentNoteKey) changes.push({ key: st.currentNoteKey, at: h.clock.now });
    });
    h.advance(mapTime(24, pct) + 1);
    off();
    expect(h.played.map((p) => p.midi)).toEqual(s.notes.map((n) => n.midi));
    h.played.forEach((p, i) => {
      const n = s.notes[i];
      expect(p.t).toBeCloseTo(t0 + mapTime(n.startBeat, pct), 9);
      expect(p.durS).toBeCloseTo(mapTime(n.startBeat + n.durationBeat, pct) - mapTime(n.startBeat, pct), 9);
    });
    // The cursor moves to each note within one frame of the time it sounds.
    expect(changes.map((c) => c.key)).toEqual(s.notes.slice(1).map((n) => n.noteKey));
    changes.forEach((c, i) => {
      const t = t0 + mapTime(s.notes[i + 1].startBeat, pct);
      expect(c.at).toBeGreaterThanOrEqual(t - 1e-9);
      expect(c.at - t).toBeLessThan(TICK_MS / 1000 + 1e-9);
    });
    expect(h.store()).toMatchObject({ playing: false, ended: true });
  });

  it('a note spanning a tempo point lasts its length on the map', async () => {
    const h = make({ song: song() });
    const t0 = await started(h);
    h.advance(6);
    const a = h.played.find((p) => p.midi === 81)!; // the held A, beats 5–7, the point at 6
    expect(a.t).toBeCloseTo(t0 + 5 * (60 / 90), 9);
    expect(a.durS).toBeCloseTo(60 / 90 + 60 / 100, 9);
  });

  it('the count-in clicks at the tempo in force at the start beat', async () => {
    const h = make({ song: song() });
    await h.transport.load('s');
    h.transport.toggleMetronome();
    h.transport.seek('1:3:0'); // beat 7: 100 bpm since the point at 6
    h.transport.play();
    await flush();
    const t0 = h.clock.now + START_DELAY_S;
    h.advance(4);
    const countIn = h.clicks.filter((c) => c.t < t0 + 4 * 0.6 - 1e-9);
    expect(countIn.map((c) => c.t - t0)).toEqual([0, 0.6, 1.2, 1.8].map((x) => expect.closeTo(x, 9)));
    expect(h.played[0]).toMatchObject({ midi: 83 });
    expect(h.played[0].t).toBeCloseTo(t0 + 2.4, 9);
    // From beat 8 on, 120 bpm.
    expect(h.played[1].t - h.played[0].t).toBeCloseTo(0.6, 9);
    expect(h.played[2].t - h.played[1].t).toBeCloseTo(0.5, 9);
  });

  it('a count-in from a start beat on a point uses that point', async () => {
    const h = make({ song: song() });
    await h.transport.load('s');
    h.transport.setMode('tempo');
    h.transport.seek('2:0:0'); // beat 8: the point to 120
    h.transport.play();
    await flush();
    const t0 = h.clock.now + START_DELAY_S;
    h.advance(3);
    expect(h.clicks.slice(0, 4).map((c) => c.t - t0)).toEqual([0, 0.5, 1, 1.5].map((x) => expect.closeTo(x, 9)));
    expect(h.played[0].t).toBeCloseTo(t0 + 2, 9);
  });

  it('a loop wrap uses the tempo in force at A, then crosses the points inside the loop again', async () => {
    const h = make({ song: song() });
    await h.transport.load('s');
    h.transport.setLoop({ startMeasure: 1, endMeasure: 2 }); // beats 4–12: 90, 100 at 6, 120 at 8
    h.transport.stop();
    h.transport.play();
    await flush();
    const t0 = h.clock.now + START_DELAY_S;
    const pass = mapTime(12) - mapTime(4);
    h.advance(2 * pass + 0.5);
    const midis = h.played.map((p) => p.midi);
    expect(midis.slice(0, 8)).toEqual([79, 81, 83, 86, 88, 89, 91, 79]);
    for (let k = 0; k < 2; k++) {
      const base = t0 + k * pass;
      const notes = h.played.slice(7 * k, 7 * k + 7);
      [4, 5, 7, 8, 9, 10, 11].forEach((beat, i) => expect(notes[i].t).toBeCloseTo(base + mapTime(beat) - mapTime(4), 9));
    }
    // The wrapped segment is slower (90 at A) than the end of B (120).
    expect(h.played[8].t - h.played[7].t).toBeCloseTo(60 / 90, 9);
  });

  it('beatAt reports each segment\'s msPerBeat before and after a point (Theo nhịp)', async () => {
    const h = make({ song: song() });
    await h.transport.load('s');
    h.transport.setMode('tempo');
    h.transport.play();
    await flush();
    const t0 = h.clock.now + START_DELAY_S; // beat −4 (count-in at 90)
    const atBeat = (b: number) => t0 + mapTime(4) + mapTime(b); // the count-in bar lasts as long as beats 0–4
    h.advance(atBeat(6.5) - h.clock.now + 0.2);
    const before = h.transport.beatAt(atBeat(5.75))!;
    expect(before.beat).toBeCloseTo(5.75, 6);
    expect(before.msPerBeat).toBeCloseTo(1000 * (60 / 90), 6);
    const after = h.transport.beatAt(atBeat(6.5))!;
    expect(after.beat).toBeCloseTo(6.5, 6);
    expect(after.msPerBeat).toBeCloseTo(600, 6);
    expect(h.transport.soundingNote(atBeat(6.5))?.midi).toBe(81);
  });

  it('a tempo % change after a point keeps the map\'s bpm, and later points still apply', async () => {
    const h = make({ song: song() });
    const t0 = await started(h);
    h.advance(t0 + mapTime(9) - h.clock.now); // past the point to 120 at beat 8
    h.transport.setTempo(50);
    h.advance(1);
    expect(h.transport.beatAt(h.clock.now + 0.05)?.msPerBeat).toBeCloseTo(1000, 6); // 120 at 50%
    h.advance(10);
    // Notes from beat 10 on: 120 × 50% (1 s a beat) until the point at 14, then 100 × 50% (1.2 s a beat).
    const s = song();
    const at = (beat: number) => h.played[s.notes.findIndex((n) => n.startBeat === beat)];
    const gaps: [number, number, number][] = [
      [10, 11, 1],
      [11, 12, 1],
      [12, 13, 1],
      [13, 15, 1 + 1.2],
      [15, 16, 1.2],
      [16, 17, 1],
    ];
    for (const [a, b, gap] of gaps) expect(at(b).t - at(a).t).toBeCloseTo(gap, 9);
    // The held A (13–15) spans the point: 1 s + 1.2 s.
    expect(at(13).durS).toBeCloseTo(2.2, 9);
    expect(at(10).t).toBeGreaterThan(t0 + mapTime(9));
  });

  it('a seek while playing restarts at the tempo in force at the target', async () => {
    const s = song();
    const h = make({ song: s });
    await started(h);
    h.advance(1); // in the 90 bpm section
    const n = h.played.length;
    h.transport.seek('2:1:0'); // beat 9: 120 bpm since the point at 8
    const t = h.clock.now + START_DELAY_S;
    h.advance(1.5);
    expect(h.played.slice(n, n + 3).map((p) => p.midi)).toEqual([88, 89, 91]);
    expect(h.played[n].t).toBeCloseTo(t, 9);
    expect(h.played[n + 1].t - h.played[n].t).toBeCloseTo(0.5, 9);
    expect(h.played[n + 2].t - h.played[n + 1].t).toBeCloseTo(0.5, 9);
    expect(h.transport.beatAt(h.clock.now)?.msPerBeat).toBeCloseTo(500, 9);
  });

  it('existing fixtures load a single point at their written tempo', () => {
    for (const file of Object.keys(GOLDEN).filter((f) => f !== FILE)) {
      expect(songOf(FIXTURES[file]).tempos).toEqual([{ beat: 0, bpm: GOLDEN[file].tempoBpm }]);
    }
    expect(songOf(FOUR_BARS).tempos).toEqual([{ beat: 0, bpm: 120 }]);
  });
});

describe('transport read-only state for the Song readout (story 29)', () => {
  it('count-in: countInBeats is the bar, countInBeat steps 1 → N as clicks pass, countInBpm is the played tempo, 0 after the downbeat', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setTempo(90);
    h.transport.toggleMetronome();
    h.transport.play();
    await flush();
    expect(h.store()).toMatchObject({ countingIn: true, countInBeats: 4, countInBeat: 1, countInBpm: 110 }); // 90% of 120 = ♩ 108 → ♩ 110
    const seen: number[] = [];
    for (let i = 0; i < 120 && h.store().countingIn; i++) {
      h.advance(TICK_MS / 1000);
      const b = h.store().countInBeat;
      if (h.store().countingIn && seen.at(-1) !== b) seen.push(b);
    }
    expect(seen).toEqual([1, 2, 3, 4]);
    expect(h.store()).toMatchObject({ countingIn: false, countInBeat: 0 });
  });

  it('loopPass: 1 on the first pass of a Nghe loop, 2 after the wrap, 0 after stop()', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setLoop({ startMeasure: 1, endMeasure: 2 });
    h.transport.stop();
    h.transport.play();
    await flush();
    expect(h.store().loopPass).toBe(1);
    h.advance(5); // 8 beats at 0.5 s = 4 s, plus the start delay
    expect(h.store().loopPass).toBe(2);
    h.transport.stop();
    expect(h.store().loopPass).toBe(0);
  });

  it('loopPass: +1 when a Chờ advance() wraps', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.setMode('wait');
    h.transport.setLoop({ startMeasure: 1, endMeasure: 2 });
    h.transport.stop();
    h.transport.play();
    expect(h.store().loopPass).toBe(1);
    for (let i = 0; i < 5; i++) h.transport.advance();
    expect(h.transport.advance()).toBe('wrapped');
    expect(h.store().loopPass).toBe(2);
  });

  it('currentNoteInBar: 3 on a bar’s third note, 1 on the first note of a repeated pass', async () => {
    const h = make();
    await h.transport.load('s');
    h.transport.seek('0:2:0');
    expect(h.transport.currentNoteInBar()).toBe(3);
    h.transport.dispose();

    const v = make({ song: songOf(FIXTURES['repeat-volta.musicxml']) });
    await v.transport.load('s');
    v.transport.seek('1:0:1');
    expect(v.transport.currentNoteInBar()).toBe(1);
    v.transport.seek('1:1:1');
    expect(v.transport.currentNoteInBar()).toBe(2);
  });
});
