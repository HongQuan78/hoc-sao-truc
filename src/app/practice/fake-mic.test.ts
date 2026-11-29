import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PitchFrame } from '../../core/pitch';
import { createFakeMic, FOLLOW_TICK_MS } from './fake-mic';

afterEach(() => vi.useRealTimers());

describe('fake mic follow (e2e only)', () => {
  it('emits frames one hop apart at engine time, sounding what the follower says; follow(false) stops', () => {
    vi.useFakeTimers();
    const clock = { now: 5 };
    const { mic, api } = createFakeMic({ now: () => clock.now, sounding: (t) => (t < 5.05 ? 74 : null) });
    const frames: PitchFrame[] = [];
    mic.pitch.subscribe((f) => frames.push(f));
    api.follow(true);
    for (let i = 0; i < 10; i++) {
      clock.now += FOLLOW_TICK_MS / 1000;
      vi.advanceTimersByTime(FOLLOW_TICK_MS);
    }
    expect(frames.length).toBeGreaterThan(8);
    expect(frames[0].t).toBeCloseTo(5.01, 6);
    expect(frames.every((f, i) => i === 0 || f.t > frames[i - 1].t)).toBe(true);
    expect(frames.filter((f) => f.t < 5.05).every((f) => f.midi === 74)).toBe(true);
    expect(frames.filter((f) => f.t >= 5.05).every((f) => f.midi === null)).toBe(true);
    const n = frames.length;
    api.follow(false);
    clock.now += 0.1;
    vi.advanceTimersByTime(100);
    expect(frames.length).toBe(n);
  });
});
