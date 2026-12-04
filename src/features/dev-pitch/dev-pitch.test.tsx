import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { translate } from '../../app/i18n';
import type { PitchFrame } from '../../core/pitch';

const h = vi.hoisted(() => {
  const listeners = new Set<(f: unknown) => void>();
  return {
    listeners,
    benchmarkDetector: vi.fn((_opts: { now: () => number; minHz: number }) => ({
      meanMs: 1.2345,
      p95Ms: 3.1,
      maxMs: 4.5,
      budgetMs: (128 / 48000) * 1000,
      loadPct: 11.57,
      ok: false,
    })),
    engine: {
      state: 'idle',
      lastError: null,
      config: { a4Hz: 440, gateRms: 0.01, acceptHz: { min: 196, max: 4186 } },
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
vi.mock('../../core/pitch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../core/pitch')>()),
  benchmarkDetector: h.benchmarkDetector,
}));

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

describe('DevPitchScreen — performance test (story 19)', () => {
  it('runs the benchmark after one macrotask with the lowest acceptHz.min and shows the stats and verdict', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      render(<DevPitchScreen />);
      const button = screen.getByTestId('dev-pitch-bench-run') as HTMLButtonElement;
      expect(button.textContent).toBe('Chạy đo');
      expect(screen.queryByTestId('dev-pitch-bench')).toBeNull();

      act(() => fireEvent.click(button));
      // The busy label paints before the synchronous run.
      expect(button.disabled).toBe(true);
      expect(button.textContent).toBe('Đang đo…');
      expect(h.benchmarkDetector).not.toHaveBeenCalled();

      act(() => vi.advanceTimersByTime(0));
      expect(h.benchmarkDetector).toHaveBeenCalledOnce();
      const opts = h.benchmarkDetector.mock.calls[0][0];
      // The profile range starts at G3 (196 Hz), above the default C3, so C3 is used.
      expect(opts.minHz).toBeCloseTo(130.81, 2);
      expect(typeof opts.now()).toBe('number');

      expect(button.disabled).toBe(false);
      expect(button.textContent).toBe('Chạy đo');
      const out = screen.getByTestId('dev-pitch-bench');
      expect(out.dataset).toMatchObject({ meanMs: '1.2345', p95Ms: '3.1', maxMs: '4.5', loadPct: '11.57', ok: 'false' });
      expect(Number(out.dataset.budgetMs)).toBeCloseTo(2.667, 3);
      expect(out.textContent).toContain('1.23 ms');
      expect(out.textContent).toContain('3.10 ms');
      expect(out.textContent).toContain('2.67 ms');
      expect(out.textContent).toContain('11.6 %');
      expect(screen.getByTestId('dev-pitch-bench-verdict').textContent).toBe('Có nguy cơ giật tiếng');
      expect(translate('en', 'devPitch.bench.verdict.risk')).toBe('Risk of audio glitches');
    } finally {
      vi.useRealTimers();
    }
  });
});
