/**
 * Playback voices (CAP-7, AD-7): a Tone.js flute sampler and a metronome
 * click, on the engine's one AudioContext (AD-2), played at times the
 * transport gives. `Tone.Transport` is never used and no second context is
 * created: Tone is imported module by module (never its index, which builds a
 * default context on import), and `setContext(ctx)` runs before any other
 * Tone code. Tone stays in its own lazy chunk (AD-10). Nothing throws:
 * failures come back as `playback.samples` / `playback.audio` (AD-12).
 */
import { appError, type AppError } from '../../core/errors';
import { err, ok, type Result } from '../../core/result';

export type Voices = {
  /** A flute note at sounding `midi`, starting at context time `t` (s), lasting `durS` (s). */
  playNote(midi: number, t: number, durS: number): void;
  /** A metronome click at context time `t`; the bar's first beat is accented. */
  click(t: number, accent: boolean): void;
  /** Silences everything sounding or scheduled. */
  stopAll(): void;
  dispose(): void;
};

/** What this module uses of a Tone Sampler. */
export type SamplerLike = {
  triggerAttackRelease(frequencyHz: number, durationS: number, time: number): unknown;
  releaseAll(time?: number): unknown;
  /** Connects the output to a native node (the context destination; Tone's own Destination is never loaded). */
  connect(node: AudioNode): unknown;
  dispose(): unknown;
  volume?: { value: number };
};

export type SamplerOptions = {
  /** Sample URL by midi number. */
  urls: Record<number, string>;
  onload: () => void;
  onerror: (e: unknown) => void;
};

export type SamplerCtor = new (options: SamplerOptions) => SamplerLike;

/** The two Tone entry points this module needs, in the order they must be used. */
export type ToneApi = {
  setContext(ctx: BaseAudioContext): void;
  /** Imported only after `setContext`. */
  loadSampler(): Promise<SamplerCtor>;
};

/** Gives up on samples that neither load nor fail (e.g. a stalled request). */
export const SAMPLE_LOAD_TIMEOUT_MS = 20_000;

const CLICK_S = 0.03;
const SAMPLER_VOLUME_DB = -4;

/** Tone's context module only; the Sampler module is imported after the context is set. */
export async function loadTone(): Promise<ToneApi> {
  (globalThis as { TONE_SILENCE_LOGGING?: boolean }).TONE_SILENCE_LOGGING = true;
  const global = await import('tone/build/esm/core/Global.js');
  return {
    setContext: (ctx) => global.setContext(ctx as unknown as AudioContext),
    loadSampler: async () => (await import('tone/build/esm/instrument/Sampler.js')).Sampler as unknown as SamplerCtor,
  };
}

const hzOf = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

function createClick(ctx: BaseAudioContext, live: Set<AudioScheduledSourceNode>) {
  return (t: number, accent: boolean) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = accent ? 1760 : 1320;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(accent ? 0.5 : 0.3, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + CLICK_S);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + CLICK_S + 0.01);
    live.add(osc);
    osc.onended = () => {
      live.delete(osc);
      try {
        gain.disconnect();
      } catch {
        // already disconnected
      }
    };
  };
}

/**
 * Loads Tone on `ctx` and the flute samples. Resolves once every sample is
 * decoded, or with `playback.samples` when one fails to load or decode.
 */
export async function createVoices(
  ctx: BaseAudioContext,
  sampleUrls: Record<number, string>,
  tone: () => Promise<ToneApi> = loadTone,
): Promise<Result<Voices, AppError>> {
  let Sampler: SamplerCtor;
  try {
    const api = await tone();
    api.setContext(ctx); // AD-2: before any other Tone code
    Sampler = await api.loadSampler();
  } catch (e) {
    return err(appError('playback.samples', `tone: ${String(e)}`));
  }

  let sampler: SamplerLike | null = null;
  const loaded = new Promise<Result<void, AppError>>((resolve) => {
    const timer = setTimeout(() => resolve(err(appError('playback.samples', 'timeout'))), SAMPLE_LOAD_TIMEOUT_MS);
    try {
      sampler = new Sampler({
        urls: sampleUrls,
        onload: () => {
          clearTimeout(timer);
          resolve(ok(undefined));
        },
        onerror: (e) => {
          clearTimeout(timer);
          resolve(err(appError('playback.samples', String(e))));
        },
      });
    } catch (e) {
      clearTimeout(timer);
      resolve(err(appError('playback.samples', String(e))));
    }
  });
  const r = await loaded;
  if (!r.ok) {
    try {
      (sampler as SamplerLike | null)?.dispose();
    } catch {
      // nothing to release
    }
    return r;
  }

  const voice = sampler as SamplerLike | null;
  if (!voice) return err(appError('playback.samples', 'no sampler'));
  try {
    if (voice.volume) voice.volume.value = SAMPLER_VOLUME_DB;
    voice.connect(ctx.destination);
  } catch (e) {
    return err(appError('playback.audio', String(e)));
  }

  const clicks = new Set<AudioScheduledSourceNode>();
  const click = createClick(ctx, clicks);
  let disposed = false;

  const stopAll = (): void => {
    if (disposed) return;
    try {
      voice.releaseAll(ctx.currentTime);
    } catch {
      // nothing sounding
    }
    for (const osc of clicks) {
      try {
        osc.stop(ctx.currentTime);
      } catch {
        // already stopped
      }
    }
    clicks.clear();
  };

  return ok({
    playNote(midi, t, durS) {
      if (disposed || !(durS > 0)) return;
      try {
        voice.triggerAttackRelease(hzOf(midi), durS, Math.max(t, ctx.currentTime));
      } catch (e) {
        console.error('[voices] note failed', e);
      }
    },
    click(t, accent) {
      if (disposed) return;
      try {
        click(Math.max(t, ctx.currentTime), accent);
      } catch (e) {
        console.error('[voices] click failed', e);
      }
    },
    stopAll,
    dispose() {
      if (disposed) return;
      stopAll();
      disposed = true;
      try {
        voice.dispose();
      } catch {
        // already released
      }
    },
  });
}
