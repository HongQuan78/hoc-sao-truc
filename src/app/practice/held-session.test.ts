import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PITCH_CONFIG, type PitchFrame } from '../../core/pitch';
import { createHeldSession, SILENCE_HINT_MS, type HeldStatus, type PitchSource } from './held-session';

function fakeSource() {
  const listeners = new Set<(f: PitchFrame) => void>();
  const source: PitchSource = {
    config: DEFAULT_PITCH_CONFIG,
    pitch: {
      subscribe: vi.fn((fn: (f: PitchFrame) => void) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      }),
    },
  };
  const emit = (f: PitchFrame) => {
    for (const fn of [...listeners]) fn(f);
  };
  return { source, listeners, emit };
}

const voiced = (t: number, midi: number): PitchFrame => ({ t, hz: 1, midi, clarity: 0.97, rms: 0.1 });
const quiet = (t: number, rms = 0.001, clarity = 0.2): PitchFrame => ({ t, hz: null, midi: null, clarity, rms });

describe('createHeldSession (AD-14)', () => {
  it('carries the latest octave / wrong attempt in the status and keeps listening (Thổi thử)', () => {
    const { source, listeners, emit } = fakeSource();
    const seen: HeldStatus[] = [];
    createHeldSession(source, { target: 76, onStatus: (s) => seen.push(s) });
    let t = 0;
    for (let i = 0; i < 40; i++) emit(voiced((t += 0.01), 88));
    const octave = seen.at(-1)!;
    expect(octave.signal).toBe('octave');
    expect(octave.attempt?.evaluation).toMatchObject({ state: 'octave', octaveDir: 1 });
    expect(octave.result).toBeNull();
    for (let i = 0; i < 20; i++) emit(quiet((t += 0.01)));
    expect(seen.at(-1)!.attempt).toBe(octave.attempt);
    for (let i = 0; i < 40; i++) emit(voiced((t += 0.01), 77));
    expect(seen.at(-1)!.attempt?.evaluation.state).toBe('wrong');
    expect(listeners.size).toBe(1);
    for (let i = 0; i < 40; i++) emit(voiced((t += 0.01), 76));
    expect(seen.at(-1)!.result?.evaluation.state).toBe('correct');
    expect(listeners.size).toBe(0);
  });

  it('reports only status changes, resolves, then unsubscribes', () => {
    const { source, listeners, emit } = fakeSource();
    const seen: HeldStatus[] = [];
    createHeldSession(source, { target: 'any', range: { low: 74, high: 98 }, onStatus: (s) => seen.push(s) });
    expect(listeners.size).toBe(1);
    for (let i = 0; i < 40; i++) emit(voiced(i * 0.01, 74.2));
    expect(seen.map((s) => s.signal)).toEqual(['near', 'near']);
    expect(seen[0].note).toBe(74);
    expect(seen[1].result?.evaluation.state).toBe('offpitch');
    expect(listeners.size).toBe(0);
  });

  it('uses the engine gate for the "only air" signal and raises the silence hint after 8 s', () => {
    const { source, emit } = fakeSource();
    const onStatus = vi.fn();
    createHeldSession(source, { target: 'any', onStatus });
    emit(quiet(0, DEFAULT_PITCH_CONFIG.gateRms * 2, 0.4));
    expect(onStatus).toHaveBeenLastCalledWith(expect.objectContaining({ signal: 'air', silenceHint: false }));
    emit(quiet(SILENCE_HINT_MS / 1000 - 0.1));
    expect(onStatus).toHaveBeenLastCalledWith(expect.objectContaining({ signal: 'silence', silenceHint: false }));
    emit(quiet(SILENCE_HINT_MS / 1000));
    expect(onStatus).toHaveBeenLastCalledWith(expect.objectContaining({ signal: 'silence', silenceHint: true }));
    const calls = onStatus.mock.calls.length;
    emit(quiet(SILENCE_HINT_MS / 1000 + 1));
    expect(onStatus.mock.calls.length).toBe(calls); // unchanged status → no callback
  });

  it('stop() unsubscribes and is idempotent', () => {
    const { source, listeners } = fakeSource();
    const s = createHeldSession(source, { target: 'any', onStatus: () => {} });
    s.stop();
    s.stop();
    expect(listeners.size).toBe(0);
  });

  it('accepts a config override (calibration hold of 2 s)', () => {
    const { source, emit } = fakeSource();
    const onStatus = vi.fn();
    createHeldSession(source, { target: 'any', config: { heldMinMs: 2000 }, onStatus });
    for (let i = 0; i <= 150; i++) emit(voiced(i * 0.01, 74));
    expect(onStatus).not.toHaveBeenCalledWith(expect.objectContaining({ result: expect.anything() }));
    for (let i = 151; i <= 205; i++) emit(voiced(i * 0.01, 74));
    expect(onStatus).toHaveBeenLastCalledWith(expect.objectContaining({ result: expect.objectContaining({ note: 74 }) }));
  });
});
