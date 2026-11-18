import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appError } from '../../core/errors';
import { DEFAULT_PITCH_CONFIG, type PitchFrame } from '../../core/pitch';
import { err, ok } from '../../core/result';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import { useSettingsStore } from '../stores/settings-store';
import { deriveEngineConfig, startConfigBridge } from './config-bridge';
import { createAudioEngine, IDLE_STOP_MS, type EngineDeps } from './engine';

class FakeTrack extends EventTarget {
  readyState: 'live' | 'ended' = 'live';
  stop = vi.fn(() => {
    this.readyState = 'ended';
  });
  getSettings = () => ({ latency: 0.012 });
}

class FakeStream {
  readonly track = new FakeTrack();
  getTracks = () => [this.track];
  getAudioTracks = () => [this.track];
}

class FakeContext extends EventTarget {
  state: string = 'suspended';
  sampleRate = 48000;
  baseLatency = 0.005;
  outputLatency = 0.02;
  currentTime = 3.5;
  destination = {};
  audioWorklet = { addModule: vi.fn(async (_url: string) => {}) };
  resume = vi.fn(async () => this.set('running'));
  suspend = vi.fn(async () => this.set('suspended'));
  createMediaStreamSource = vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() }));
  set(state: string) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

function setup(overrides: Partial<EngineDeps> = {}) {
  const ctx = new FakeContext();
  const streams: FakeStream[] = [];
  const port = { postMessage: vi.fn(), onmessage: null as ((e: MessageEvent) => void) | null };
  const node = { port, connect: vi.fn() };
  const deps: EngineDeps = {
    createContext: vi.fn(() => ok(ctx as unknown as AudioContext)),
    openMic: vi.fn(async () => {
      const s = new FakeStream();
      streams.push(s);
      return ok(s as unknown as MediaStream);
    }),
    createNode: vi.fn(() => node as unknown as AudioWorkletNode),
    workletUrl: '/assets/pitch-worklet.js',
    setAudioDiagnostics: vi.fn(),
    recordError: vi.fn(),
    ...overrides,
  };
  const engine = createAudioEngine(deps);
  const emit = (frame: PitchFrame) => port.onmessage?.({ data: { type: 'frame', frame } } as MessageEvent);
  return { engine, deps, ctx, node, port, streams, emit };
}

const frame = (midi: number | null): PitchFrame => ({ t: 1, hz: midi === null ? null : 440, midi, clarity: 0.95, rms: 0.1 });

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS });
});

describe('audio engine — start (AD-2)', () => {
  it('creates and resumes the context synchronously inside the gesture, then opens the mic and worklet', async () => {
    const { engine, deps, ctx, port } = setup();
    const pending = engine.start();
    // Synchronous part: context created and resume() initiated before any await.
    expect(deps.createContext).toHaveBeenCalledOnce();
    expect(ctx.resume).toHaveBeenCalledOnce();
    expect(engine.state).toBe('starting');
    expect(await pending).toEqual(ok(undefined));
    expect(ctx.audioWorklet.addModule).toHaveBeenCalledWith('/assets/pitch-worklet.js');
    expect(deps.openMic).toHaveBeenCalledOnce();
    expect(port.postMessage).toHaveBeenCalledWith({ type: 'config', config: DEFAULT_PITCH_CONFIG });
    expect(engine.state).toBe('running');
    expect(deps.setAudioDiagnostics).toHaveBeenCalledWith({ sampleRate: 48000, baseLatency: 0.005, outputLatency: 0.02 });
  });

  it('keeps one context, one worklet and one mic across repeated starts', async () => {
    const { engine, deps, ctx } = setup();
    engine.pitch.subscribe(() => {});
    await engine.start();
    await engine.start();
    await Promise.all([engine.start(), engine.start()]);
    expect(deps.createContext).toHaveBeenCalledOnce();
    expect(deps.createNode).toHaveBeenCalledOnce();
    expect(deps.openMic).toHaveBeenCalledOnce();
    expect(ctx.audioWorklet.addModule).toHaveBeenCalledOnce();
  });

  it.each(['mic.denied', 'mic.nodevice', 'mic.unsupported'] as const)('resolves err(%s) without throwing', async (code) => {
    const { engine, deps } = setup({ openMic: vi.fn(async () => err(appError(code))) });
    const r = await engine.start();
    expect(r).toEqual(err(appError(code)));
    expect(engine.state).toBe('error');
    expect(engine.lastError?.code).toBe(code);
    expect(deps.recordError).toHaveBeenCalledWith(code);
  });

  it('a context that cannot be created resolves err(audio.context)', async () => {
    const { engine } = setup({ createContext: () => err(appError('audio.context', 'boom')) });
    const r = await engine.start();
    expect(!r.ok && r.error.code).toBe('audio.context');
  });

  it('a worklet that fails to load resolves err(audio.context) and releases the mic', async () => {
    const { engine, ctx, streams } = setup();
    ctx.audioWorklet.addModule.mockRejectedValueOnce(new Error('404'));
    const r = await engine.start();
    expect(!r.ok && r.error.code).toBe('audio.context');
    expect(streams[0].track.stop).toHaveBeenCalled();
    // A later gesture can retry.
    expect((await engine.start()).ok).toBe(true);
  });
});

describe('audio engine — frames and config (AD-3)', () => {
  it('delivers frames only to subscribers, until they unsubscribe', async () => {
    const { engine, emit } = setup();
    await engine.start();
    const a = vi.fn();
    const b = vi.fn();
    const offA = engine.pitch.subscribe(a);
    engine.pitch.subscribe(b);
    emit(frame(69));
    offA();
    emit(frame(null));
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
    expect(b).toHaveBeenLastCalledWith(frame(null));
  });

  it('configure() merges and forwards to the worklet', async () => {
    const { engine, port } = setup();
    await engine.start();
    engine.configure({ a4Hz: 442 });
    expect(port.postMessage).toHaveBeenLastCalledWith({ type: 'config', config: { ...DEFAULT_PITCH_CONFIG, a4Hz: 442 } });
    expect(engine.config.a4Hz).toBe(442);
  });

  it('a config set before start reaches the worklet on start', async () => {
    const { engine, port } = setup();
    engine.configure({ gateRms: 0.02 });
    await engine.start();
    expect(port.postMessage).toHaveBeenCalledWith({ type: 'config', config: { ...DEFAULT_PITCH_CONFIG, gateRms: 0.02 } });
  });

  it('timing() reports context time and baseLatency + track latency', async () => {
    const { engine } = setup();
    expect(engine.timing()).toBeNull();
    await engine.start();
    const timing = engine.timing();
    expect(timing?.now).toBe(3.5);
    expect(timing?.inputLatencyS).toBeCloseTo(0.017, 9);
  });
});

describe('audio engine — mic idle stop (AD-2)', () => {
  it('stops the mic 10 s after the last unsubscribe; a resubscribe within 10 s keeps it', async () => {
    const { engine, streams, port } = setup();
    const off1 = engine.pitch.subscribe(() => {});
    await engine.start();
    const track = streams[0].track;

    off1();
    await vi.advanceTimersByTimeAsync(IDLE_STOP_MS - 100);
    expect(track.readyState).toBe('live');
    const off2 = engine.pitch.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(IDLE_STOP_MS * 3);
    expect(track.readyState).toBe('live');

    off2();
    off2(); // idempotent
    await vi.advanceTimersByTimeAsync(IDLE_STOP_MS);
    expect(track.stop).toHaveBeenCalled();
    expect(engine.state).toBe('idle');
    expect(port.postMessage).toHaveBeenLastCalledWith({ type: 'reset' }); // worklet drops stale audio

    // The next gesture reopens the mic.
    engine.pitch.subscribe(() => {});
    expect((await engine.start()).ok).toBe(true);
    expect(streams).toHaveLength(2);
    expect(engine.state).toBe('running');
  });

  it('a start with no subscribers also stops the mic after 10 s', async () => {
    const { engine, streams } = setup();
    await engine.start();
    await vi.advanceTimersByTimeAsync(IDLE_STOP_MS);
    expect(streams[0].track.readyState).toBe('ended');
  });
});

describe('audio engine — interruptions (AD-2)', () => {
  it.each(['interrupted', 'suspended'])('statechange to %s sets needsGesture; resume() from a tap restores frames', async (s) => {
    const { engine, ctx, emit } = setup();
    const seen = vi.fn();
    engine.pitch.subscribe(seen);
    const states: string[] = [];
    engine.subscribeState((st) => states.push(st));
    await engine.start();
    ctx.set(s);
    expect(engine.state).toBe('needsGesture');
    const r = await engine.resume();
    expect(r.ok).toBe(true);
    expect(engine.state).toBe('running');
    emit(frame(69));
    expect(seen).toHaveBeenCalledOnce();
    expect(states).toEqual(['starting', 'running', 'needsGesture', 'running']);
  });
});

describe('audio engine — failure and recovery paths', () => {
  it('stops the newly opened mic tracks when building the graph throws', async () => {
    const { engine, streams } = setup({
      createNode: vi.fn(() => {
        throw new Error('no node');
      }),
    });
    const r = await engine.start();
    expect(!r.ok && r.error.code).toBe('audio.context');
    expect(streams[0].track.stop).toHaveBeenCalled();
    expect(streams[0].track.readyState).toBe('ended');
    expect(engine.state).toBe('error');
  });

  it('a mic track ending (unplug, permission revoked) drops the stream and asks for a gesture; a tap reopens it', async () => {
    const { engine, streams } = setup();
    engine.pitch.subscribe(() => {});
    await engine.start();
    const track = streams[0].track;
    track.readyState = 'ended';
    track.dispatchEvent(new Event('ended'));
    expect(engine.state).toBe('needsGesture');
    expect(engine.timing()?.inputLatencyS).toBeCloseTo(0.005, 9); // no track any more
    expect((await engine.resume()).ok).toBe(true);
    expect(streams).toHaveLength(2);
    expect(engine.state).toBe('running');
  });

  it('needsGesture → running when the context resumes on its own (no resume() call)', async () => {
    const { engine, ctx } = setup();
    await engine.start();
    ctx.set('interrupted');
    expect(engine.state).toBe('needsGesture');
    ctx.set('running');
    expect(engine.state).toBe('running');
  });

  it('a context that stays suspended after start ends in needsGesture, then running when it resumes', async () => {
    const { engine, ctx } = setup();
    ctx.resume.mockImplementation(async () => {});
    expect((await engine.start()).ok).toBe(true);
    expect(engine.state).toBe('needsGesture');
    ctx.set('running');
    expect(engine.state).toBe('running');
  });

  it('resume() whose ctx.resume() rejects resolves err(audio.context); a later tap recovers from error', async () => {
    const { engine, ctx } = setup();
    await engine.start();
    ctx.set('interrupted');
    ctx.resume.mockRejectedValueOnce(new Error('denied'));
    const r = await engine.resume();
    expect(!r.ok && r.error.code).toBe('audio.context');
    expect(engine.state).toBe('error');

    // Mic is still live: start() takes the fast path and must leave the error state.
    const again = await engine.start();
    expect(again.ok).toBe(true);
    expect(engine.lastError).toBeNull();
    await vi.advanceTimersByTimeAsync(0);
    expect(engine.state).toBe('running');
  });
});

describe('config bridge', () => {
  it('derives gateRms from settings and defaults a4/acceptHz until profiles exist', () => {
    expect(deriveEngineConfig({ ...DEFAULT_SETTINGS, noiseGateRms: 0.03 })).toEqual({
      a4Hz: 440,
      gateRms: 0.03,
      acceptHz: DEFAULT_PITCH_CONFIG.acceptHz,
    });
  });

  it('configures the engine now and whenever the gate setting changes', () => {
    const configure = vi.fn();
    const stop = startConfigBridge({ configure });
    expect(configure).toHaveBeenCalledWith(deriveEngineConfig(DEFAULT_SETTINGS));
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, theme: 'dark' } });
    expect(configure).toHaveBeenCalledTimes(1);
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, noiseGateRms: 0.02 } });
    expect(configure).toHaveBeenCalledTimes(2);
    expect(configure).toHaveBeenLastCalledWith(expect.objectContaining({ gateRms: 0.02 }));
    stop();
  });
});
