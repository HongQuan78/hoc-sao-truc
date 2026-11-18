/**
 * The single audio engine (AD-2). It alone owns the AudioContext, the mic
 * MediaStream and the pitch AudioWorklet. Frames reach consumers only through
 * `pitch.subscribe` (AD-3), never through React state.
 */
import type { AudioDiagnostics } from '../error-boundary/diagnostics';
import { appError, type AppError, type ErrorCode } from '../../core/errors';
import { DEFAULT_PITCH_CONFIG, type PitchConfig, type PitchFrame } from '../../core/pitch';
import { err, ok, type Result } from '../../core/result';
import type { FromWorklet, ToWorklet } from '../../adapters/audio/protocol';

export type EngineState = 'idle' | 'starting' | 'running' | 'needsGesture' | 'error';

export type PitchListener = (frame: PitchFrame) => void;

export type EngineTiming = {
  /** AudioContext time now (s). */
  now: number;
  /** baseLatency + the mic track's reported latency (s); 0 where absent. */
  inputLatencyS: number;
};

export type AudioEngine = {
  /** Call from a user gesture: creates/resumes the context, opens the mic, loads the worklet. */
  start(): Promise<Result<void, AppError>>;
  /** Call from a user gesture after `needsGesture` (iOS call, tab switch). */
  resume(): Promise<Result<void, AppError>>;
  /** The only way to change pitch parameters (AD-2). Called by app/, never by features. */
  configure(config: Partial<PitchConfig>): void;
  readonly pitch: { subscribe(fn: PitchListener): () => void };
  readonly state: EngineState;
  readonly lastError: AppError | null;
  subscribeState(fn: (state: EngineState) => void): () => void;
  /** Clock facts for the latency harness; null before a context exists. */
  timing(): EngineTiming | null;
  readonly config: PitchConfig;
};

export type EngineDeps = {
  /** Creates the AudioContext. Called synchronously inside the gesture. */
  createContext(): Result<AudioContext, AppError>;
  openMic(): Promise<Result<MediaStream, AppError>>;
  createNode(ctx: AudioContext): AudioWorkletNode;
  workletUrl: string;
  setAudioDiagnostics(d: AudioDiagnostics): void;
  recordError(code: ErrorCode): void;
  /** Mic idle stop after the last unsubscribe (AD-2: 10 s). */
  idleStopMs?: number;
};

export const IDLE_STOP_MS = 10_000;

export function createAudioEngine(deps: EngineDeps): AudioEngine {
  const idleStopMs = deps.idleStopMs ?? IDLE_STOP_MS;
  let ctx: AudioContext | null = null;
  let node: AudioWorkletNode | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let stream: MediaStream | null = null;
  let workletLoaded: Promise<Result<void, AppError>> | null = null;
  let starting: Promise<Result<void, AppError>> | null = null;
  let state: EngineState = 'idle';
  let lastError: AppError | null = null;
  let config: PitchConfig = DEFAULT_PITCH_CONFIG;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<PitchListener>();
  const stateListeners = new Set<(s: EngineState) => void>();

  function setState(next: EngineState): void {
    if (next === state) return;
    state = next;
    for (const fn of [...stateListeners]) fn(next);
  }

  function fail(e: AppError): Result<void, AppError> {
    lastError = e;
    deps.recordError(e.code);
    setState('error');
    return err(e);
  }

  const micLive = () => !!stream && stream.getAudioTracks().some((t) => t.readyState === 'live');

  function onContextState(): void {
    if (ctx?.state === 'running') reportDiagnostics();
    if (!ctx || state === 'idle' || state === 'starting' || state === 'error') return;
    const s = ctx.state as AudioContextState | 'interrupted';
    if (s === 'interrupted' || s === 'suspended') setState('needsGesture');
    else if (s === 'running' && micLive()) setState('running');
  }

  /** Synchronous: must run inside the user gesture (AD-2). */
  function ensureContext(): Result<AudioContext, AppError> {
    if (ctx && ctx.state !== 'closed') {
      void ctx.resume().catch(() => {});
      return ok(ctx);
    }
    const created = deps.createContext();
    if (!created.ok) return created;
    ctx = created.value;
    ctx.addEventListener('statechange', onContextState);
    void ctx.resume().catch(() => {});
    reportDiagnostics();
    return ok(ctx);
  }

  /** outputLatency is often 0 until the context runs, so this is refreshed on `running` too. */
  function reportDiagnostics(): void {
    if (!ctx) return;
    deps.setAudioDiagnostics({
      sampleRate: ctx.sampleRate,
      baseLatency: typeof ctx.baseLatency === 'number' ? ctx.baseLatency : null,
      outputLatency: typeof ctx.outputLatency === 'number' ? ctx.outputLatency : null,
    });
  }

  function loadWorklet(c: AudioContext): Promise<Result<void, AppError>> {
    if (!workletLoaded) {
      workletLoaded = (async () => {
        if (!c.audioWorklet) return err(appError('mic.unsupported', 'AudioWorklet is missing'));
        try {
          await c.audioWorklet.addModule(deps.workletUrl);
          return ok(undefined);
        } catch (e) {
          return err(appError('audio.context', `addModule: ${String(e)}`));
        }
      })();
      // A failed load may be retried on the next gesture.
      void workletLoaded.then((r) => {
        if (!r.ok) workletLoaded = null;
      });
    }
    return workletLoaded;
  }

  function post(msg: ToWorklet): void {
    node?.port.postMessage(msg);
  }

  function onWorkletMessage(e: MessageEvent<FromWorklet>): void {
    if (e.data?.type !== 'frame') return;
    const frame = e.data.frame;
    for (const fn of [...listeners]) {
      try {
        fn(frame);
      } catch (error) {
        console.error('[audio-engine] pitch subscriber threw', error);
      }
    }
  }

  function stopMic(): void {
    const had = stream !== null;
    for (const t of stream?.getTracks() ?? []) t.stop();
    // The context may be suspended before the worklet sees an empty input, so clear it explicitly.
    if (had) post({ type: 'reset' });
    try {
      source?.disconnect();
    } catch {
      // already disconnected
    }
    source = null;
    stream = null;
  }

  /** running, or needsGesture while the context is still suspended/interrupted. */
  function stateFromContext(c: AudioContext): EngineState {
    const s = c.state as AudioContextState | 'interrupted';
    return s === 'suspended' || s === 'interrupted' ? 'needsGesture' : 'running';
  }

  /** Unplugged mic or revoked permission: drop the stream; the next tap re-runs start(). */
  function watchTracks(s: MediaStream): void {
    for (const t of s.getAudioTracks()) {
      t.addEventListener('ended', () => {
        if (stream !== s) return;
        stopMic();
        clearIdle();
        setState('needsGesture');
      });
    }
  }

  function clearIdle(): void {
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = null;
  }

  function scheduleIdleStop(): void {
    clearIdle();
    if (listeners.size > 0 || !stream) return;
    idleTimer = setTimeout(() => {
      idleTimer = null;
      if (listeners.size > 0) return;
      stopMic();
      setState('idle');
      void ctx?.suspend().catch(() => {});
    }, idleStopMs);
  }

  async function connect(c: AudioContext): Promise<Result<void, AppError>> {
    const [mic, worklet] = await Promise.all([deps.openMic(), loadWorklet(c)]);
    if (!mic.ok) return fail(mic.error);
    if (!worklet.ok) {
      for (const t of mic.value.getTracks()) t.stop();
      return fail(worklet.error);
    }
    try {
      if (!node) {
        node = deps.createNode(c);
        node.port.onmessage = onWorkletMessage;
        node.connect(c.destination); // pulled by the graph; outputs silence
      }
      stopMic();
      stream = mic.value;
      source = c.createMediaStreamSource(stream);
      source.connect(node);
    } catch (e) {
      // Release the mic we just opened (and any previous one): no recording indicator left on.
      for (const t of mic.value.getTracks()) t.stop();
      stopMic();
      return fail(appError('audio.context', String(e)));
    }
    watchTracks(mic.value);
    post({ type: 'config', config });
    lastError = null;
    setState(stateFromContext(c));
    scheduleIdleStop();
    return ok(undefined);
  }

  function start(): Promise<Result<void, AppError>> {
    if (starting) return starting;
    const c = ensureContext();
    if (!c.ok) return Promise.resolve(fail(c.error));
    if (micLive() && node) {
      lastError = null;
      setState(stateFromContext(c.value));
      scheduleIdleStop();
      return Promise.resolve(ok(undefined));
    }
    setState('starting');
    starting = connect(c.value).finally(() => {
      starting = null;
    });
    return starting;
  }

  async function resume(): Promise<Result<void, AppError>> {
    if (!ctx || !micLive() || !node) return start();
    const pending = ctx.resume(); // initiated synchronously, inside the gesture
    try {
      await pending;
    } catch (e) {
      return fail(appError('audio.context', `resume: ${String(e)}`));
    }
    setState(ctx.state === 'running' ? 'running' : 'needsGesture');
    return ok(undefined);
  }

  return {
    start,
    resume,
    configure(next) {
      config = { ...config, ...next };
      post({ type: 'config', config });
    },
    pitch: {
      subscribe(fn) {
        listeners.add(fn);
        clearIdle();
        let active = true;
        return () => {
          if (!active) return;
          active = false;
          listeners.delete(fn);
          scheduleIdleStop();
        };
      },
    },
    get state() {
      return state;
    },
    get lastError() {
      return lastError;
    },
    get config() {
      return config;
    },
    subscribeState(fn) {
      stateListeners.add(fn);
      return () => {
        stateListeners.delete(fn);
      };
    },
    timing() {
      if (!ctx) return null;
      const track = stream?.getAudioTracks()[0];
      const settings = (track?.getSettings?.() ?? {}) as MediaTrackSettings & { latency?: number };
      const trackLatency = typeof settings.latency === 'number' ? settings.latency : 0;
      const base = typeof ctx.baseLatency === 'number' ? ctx.baseLatency : 0;
      return { now: ctx.currentTime, inputLatencyS: base + trackLatency };
    },
  };
}
