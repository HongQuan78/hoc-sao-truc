/**
 * A scripted stand-in for the mic, used only by the e2e build
 * (`vite build --mode e2e`): Playwright drives Wait mode with exact pitches
 * through `window.__fakePitch` instead of a real flute. Frames follow the
 * PitchFrame contract (AD-3) on their own clock, one hop apart, delivered
 * synchronously. Never part of a normal build.
 *
 * `follow(true)` is for Theo nhịp: on a timer it emits frames stamped with
 * engine time, sounding whatever the transport is playing at that moment.
 */
import { appError } from '../../core/errors';
import { DEFAULT_PITCH_CONFIG, HOP_SIZE, type PitchFrame } from '../../core/pitch';
import { ok } from '../../core/result';
import type { EngineState, PitchListener } from '../audio-engine';
import type { PracticeMic } from './wait-practice';

const HOP_S = HOP_SIZE / 48000;

export type FakePitchApi = {
  /** Plays `midi` (fractional allowed) for `ms`. */
  hold(midi: number, ms: number): void;
  /** Silence for `ms`. */
  rest(ms: number): void;
  /** Makes the next mic open fail as denied. */
  deny(): void;
  /** Theo nhịp: frames at engine time on a timer, playing the transport's sounding note (or silence). */
  follow(on: boolean): void;
};

export type FakeMicFollow = {
  /** Engine (AudioContext) time now, or null before a context exists. */
  now(): number | null;
  /** The MIDI to sound at engine time `t`, or null for silence. */
  sounding(t: number): number | null;
};

/** How often `follow` emits a batch of frames (ms). */
export const FOLLOW_TICK_MS = 10;

export function createFakeMic(follower?: FakeMicFollow): { mic: PracticeMic; api: FakePitchApi } {
  const listeners = new Set<PitchListener>();
  const stateListeners = new Set<(s: EngineState) => void>();
  let state: EngineState = 'idle';
  let denied = false;
  let t = 0;

  const setState = (next: EngineState) => {
    if (next === state) return;
    state = next;
    stateListeners.forEach((fn) => fn(state));
  };
  const emit = (frame: PitchFrame) => [...listeners].forEach((fn) => fn(frame));
  const run = (ms: number, frame: (t: number) => PitchFrame) => {
    const end = t + ms / 1000;
    for (; t <= end; t += HOP_S) emit(frame(t));
  };
  const open = async () => {
    if (denied) {
      setState('error');
      return { ok: false as const, error: appError('mic.denied') };
    }
    setState('running');
    return ok(undefined);
  };

  const mic: PracticeMic = {
    start: open,
    resume: open,
    get state() {
      return state;
    },
    get lastError() {
      return denied ? appError('mic.denied') : null;
    },
    subscribeState(fn) {
      stateListeners.add(fn);
      return () => void stateListeners.delete(fn);
    },
    pitch: {
      subscribe(fn) {
        listeners.add(fn);
        return () => void listeners.delete(fn);
      },
    },
    config: DEFAULT_PITCH_CONFIG,
  };

  let followTimer: ReturnType<typeof setInterval> | null = null;
  let followT: number | null = null;
  const voicedFrame = (at: number, midi: number): PitchFrame => ({ t: at, hz: 440 * 2 ** ((midi - 69) / 12), midi, clarity: 0.97, rms: 0.1 });
  const silentFrame = (at: number): PitchFrame => ({ t: at, hz: null, midi: null, clarity: 0.1, rms: 0.001 });
  const followTick = () => {
    const now = follower?.now() ?? null;
    if (now === null) return;
    if (followT === null || followT > now) followT = now;
    for (; followT <= now; followT += HOP_S) {
      const midi = follower!.sounding(followT);
      emit(midi === null ? silentFrame(followT) : voicedFrame(followT, midi));
    }
  };
  const api: FakePitchApi = {
    hold: (midi, ms) => run(ms, (at) => ({ t: at, hz: 440 * 2 ** ((midi - 69) / 12), midi, clarity: 0.97, rms: 0.1 })),
    rest: (ms) => run(ms, (at) => ({ t: at, hz: null, midi: null, clarity: 0.1, rms: 0.001 })),
    deny: () => {
      denied = true;
    },
    follow: (on) => {
      if (followTimer !== null) clearInterval(followTimer);
      followTimer = null;
      followT = null;
      if (on && follower) followTimer = setInterval(followTick, FOLLOW_TICK_MS);
    },
  };
  return { mic, api };
}
