import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { translate } from '../../app/i18n';
import type { PitchFrame } from '../../core/pitch';

const h = vi.hoisted(() => {
  const listeners = new Set<(f: unknown) => void>();
  return {
    listeners,
    engine: {
      state: 'idle',
      lastError: null,
      start: vi.fn(async () => ({ ok: true, value: undefined }) as const),
      resume: vi.fn(async () => ({ ok: true, value: undefined }) as const),
      subscribeState: vi.fn((_fn: (s: string) => void) => () => {}),
      timing: vi.fn(() => ({ now: 2.06, inputLatencyS: 0.01 })),
      pitch: {
        subscribe: vi.fn((fn: (f: unknown) => void) => {
          listeners.add(fn);
          return () => listeners.delete(fn);
        }),
      },
    },
  };
});

vi.mock('../../app/audio-engine', () => ({ engine: h.engine }));

import { DevPitchScreen } from './DevPitchScreen';

let rafQueue: FrameRequestCallback[] = [];
const flushRaf = () => {
  const q = rafQueue;
  rafQueue = [];
  for (const cb of q) cb(0);
};

beforeEach(() => {
  rafQueue = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => rafQueue.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  h.listeners.clear();
});

const voiced = (midi: number, onsetT: number): PitchFrame => ({
  t: 2,
  hz: 440 * 2 ** ((midi - 69) / 12),
  midi,
  clarity: 0.97,
  rms: 0.1,
  debug: { onsetT },
});

describe('DevPitchScreen (#/dev/pitch)', () => {
  it('starts the engine from the button tap', async () => {
    render(<DevPitchScreen />);
    await act(async () => fireEvent.click(screen.getByTestId('dev-pitch-start')));
    expect(h.engine.start).toHaveBeenCalledOnce();
    expect(screen.getByTestId('dev-pitch-start').textContent).toBe('Bật micro');
  });

  it('shows the i18n error when the mic is denied', async () => {
    h.engine.start.mockResolvedValueOnce({ ok: false, error: { code: 'mic.denied' } } as never);
    render(<DevPitchScreen />);
    await act(async () => fireEvent.click(screen.getByTestId('dev-pitch-start')));
    expect(screen.getByRole('alert').textContent).toContain('Chưa được phép dùng micro');
  });

  it('draws subscribed frames on rAF and reports latency and segments for the harness', () => {
    render(<DevPitchScreen />);
    expect(h.engine.pitch.subscribe).toHaveBeenCalled();
    act(() => {
      for (let i = 0; i < 12; i++) for (const fn of h.listeners) fn(voiced(69.05, 2));
    });
    flushRaf();
    expect(screen.getByTestId('dev-pitch-note').textContent).toBe('La4');
    expect(screen.getByTestId('dev-pitch-hz').textContent).toBe('441.3 Hz');
    expect(screen.getByTestId('dev-pitch-cents').textContent).toBe('+5 cent'); // vi
    expect(translate('en', 'devPitch.value.cents', { cents: '+5' })).toBe('+5 cents');
    // (2.06 − 2 + 0.01) s = 70 ms
    expect(screen.getByTestId('dev-pitch-latency').textContent).toBe('70 ms');
    act(() => {
      for (const fn of h.listeners) fn({ t: 3, hz: null, midi: null, clarity: 0.2, rms: 0.001, debug: { onsetT: null } });
    });
    flushRaf();
    const harness = screen.getByTestId('dev-pitch-harness');
    expect(JSON.parse(harness.dataset.latencies ?? '[]')).toEqual([70]);
    expect(JSON.parse(harness.dataset.segments ?? '[]')).toEqual([
      expect.objectContaining({ midi: 69, frames: 12, medianCents: 5 }),
    ]);
    expect(screen.getByTestId('dev-pitch-note').textContent).toBe('—');
  });
});
