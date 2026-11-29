import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createVoices, SAMPLE_LOAD_TIMEOUT_MS, type SamplerOptions } from './voices';

/** Tone is mocked module by module, as voices.ts imports it (never the index). */
const tone = vi.hoisted(() => {
  const calls: string[] = [];
  const instances: FakeSampler[] = [];
  let behaviour: 'load' | 'error' | 'stall' | 'throw' = 'load';
  class FakeSampler {
    volume = { value: 0 };
    triggerAttackRelease = vi.fn();
    releaseAll = vi.fn();
    connect = vi.fn(() => this);
    dispose = vi.fn();
    options: SamplerOptions;
    constructor(options: SamplerOptions) {
      this.options = options;
      calls.push('new Sampler');
      instances.push(this);
      if (behaviour === 'throw') throw new Error('bad url key');
      if (behaviour === 'load') queueMicrotask(() => options.onload());
      if (behaviour === 'error') queueMicrotask(() => options.onerror(new Error('decode failed')));
    }
  }
  return {
    calls,
    instances,
    FakeSampler,
    setBehaviour: (b: typeof behaviour) => {
      behaviour = b;
    },
  };
});

vi.mock('tone/build/esm/core/Global.js', () => {
  tone.calls.push('import Global');
  return { setContext: vi.fn(() => tone.calls.push('setContext')) };
});
vi.mock('tone/build/esm/instrument/Sampler.js', () => {
  tone.calls.push('import Sampler');
  return { Sampler: tone.FakeSampler };
});

class FakeParam {
  value = 0;
  setValueAtTime = vi.fn();
  linearRampToValueAtTime = vi.fn();
  exponentialRampToValueAtTime = vi.fn();
}

function fakeContext() {
  const oscillators: { frequency: FakeParam; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; onended: null | (() => void) }[] = [];
  const ctx = {
    currentTime: 5,
    destination: {},
    createOscillator: vi.fn(() => {
      const osc = { frequency: new FakeParam(), connect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null };
      oscillators.push(osc);
      return osc;
    }),
    createGain: vi.fn(() => ({ gain: new FakeParam(), connect: vi.fn(), disconnect: vi.fn() })),
  };
  return { ctx: ctx as unknown as BaseAudioContext, oscillators };
}

const URLS = { 60: '/samples/flute/C4.wav', 69: '/samples/flute/A4.wav' };

beforeEach(() => {
  tone.setBehaviour('load');
  tone.instances.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
});

describe('adapters/audio/voices (CAP-7, AD-2, AD-7)', () => {
  it('sets the shared context before any other Tone code, then loads the sampler', async () => {
    const { ctx } = fakeContext();
    const r = await createVoices(ctx, URLS);
    expect(r.ok).toBe(true);
    const order = tone.calls.filter((c) => c !== 'import Global');
    expect(order.indexOf('setContext')).toBeLessThan(order.indexOf('import Sampler'));
    expect(order.indexOf('setContext')).toBeLessThan(order.indexOf('new Sampler'));
    const { setContext } = await import('tone/build/esm/core/Global.js');
    expect(setContext).toHaveBeenCalledWith(ctx);
    expect(tone.instances[0].options.urls).toEqual(URLS);
    expect(tone.instances[0].connect).toHaveBeenCalledWith(ctx.destination);
  });

  it('plays a note at its sounding pitch, at the given time and length', async () => {
    const { ctx } = fakeContext();
    const r = await createVoices(ctx, URLS);
    if (!r.ok) throw new Error('no voices');
    r.value.playNote(69, 7.25, 0.5);
    r.value.playNote(81, 8, 1);
    const sampler = tone.instances[0];
    expect(sampler.triggerAttackRelease).toHaveBeenNthCalledWith(1, 440, 0.5, 7.25);
    expect(sampler.triggerAttackRelease.mock.calls[1][0]).toBeCloseTo(880, 9);
    // A late note is never scheduled in the past.
    r.value.playNote(69, 1, 0.5);
    expect(sampler.triggerAttackRelease).toHaveBeenLastCalledWith(440, 0.5, 5);
    r.value.playNote(69, 9, 0);
    expect(sampler.triggerAttackRelease).toHaveBeenCalledTimes(3);
  });

  it('clicks on the shared context, accented higher, and stopAll silences scheduled clicks and notes', async () => {
    const { ctx, oscillators } = fakeContext();
    const r = await createVoices(ctx, URLS);
    if (!r.ok) throw new Error('no voices');
    r.value.click(6, true);
    r.value.click(6.5, false);
    expect(oscillators).toHaveLength(2);
    expect(oscillators[0].start).toHaveBeenCalledWith(6);
    expect(oscillators[0].frequency.value).toBeGreaterThan(oscillators[1].frequency.value);
    r.value.stopAll();
    expect(oscillators[0].stop).toHaveBeenLastCalledWith(5);
    expect(tone.instances[0].releaseAll).toHaveBeenCalledWith(5);
    r.value.dispose();
    expect(tone.instances[0].dispose).toHaveBeenCalled();
    r.value.playNote(69, 7, 1);
    expect(tone.instances[0].triggerAttackRelease).not.toHaveBeenCalled();
  });

  it('a sample that fails to load or decode resolves err(playback.samples), nothing thrown', async () => {
    tone.setBehaviour('error');
    const r = await createVoices(fakeContext().ctx, URLS);
    expect(!r.ok && r.error.code).toBe('playback.samples');
    expect(tone.instances[0].dispose).toHaveBeenCalled();
  });

  it('a sampler constructor that throws resolves err(playback.samples)', async () => {
    tone.setBehaviour('throw');
    const r = await createVoices(fakeContext().ctx, URLS);
    expect(!r.ok && r.error.code).toBe('playback.samples');
  });

  it('stalled samples time out as playback.samples', async () => {
    vi.useFakeTimers();
    tone.setBehaviour('stall');
    const pending = createVoices(fakeContext().ctx, URLS);
    await vi.advanceTimersByTimeAsync(SAMPLE_LOAD_TIMEOUT_MS);
    const r = await pending;
    expect(!r.ok && r.error.code).toBe('playback.samples');
  });

  it('a Tone chunk that fails to load resolves err(playback.samples)', async () => {
    const r = await createVoices(fakeContext().ctx, URLS, async () => {
      throw new Error('chunk 404');
    });
    expect(!r.ok && r.error.code).toBe('playback.samples');
  });
});
