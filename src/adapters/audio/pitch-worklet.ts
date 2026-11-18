/**
 * Pitch AudioWorklet (AD-2, AD-3). Bundled by Vite as a same-origin module
 * (`?worker&url`) and loaded with `audioWorklet.addModule`; the core pitch code
 * is bundled into this chunk.
 *
 * Per render quantum it feeds channel 0 into the pure pipeline (window 2048,
 * hop 512, McLeod, gate, clarity > 0.9, acceptHz, 5-frame median) and posts
 * each PitchFrame. Frame `t` comes from `currentFrame`, so it is on the
 * AudioContext clock. The node outputs silence; audio is never stored.
 */
import { createPitchPipeline, DEFAULT_PITCH_CONFIG, type PitchFrame } from '../../core/pitch';
import { PITCH_PROCESSOR_NAME, type FromWorklet, type ToWorklet } from './protocol';

// AudioWorkletGlobalScope (not in lib.dom).
declare const sampleRate: number;
declare const currentFrame: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor();
}
declare function registerProcessor(
  name: string,
  ctor: new () => AudioWorkletProcessor & { process(inputs: Float32Array[][]): boolean },
): void;

class PitchProcessor extends AudioWorkletProcessor {
  private readonly pipeline = createPitchPipeline(
    sampleRate,
    (frame: PitchFrame) => this.port.postMessage({ type: 'frame', frame } satisfies FromWorklet),
    DEFAULT_PITCH_CONFIG,
  );

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<ToWorklet>) => {
      if (e.data?.type === 'config') this.pipeline.configure(e.data.config);
      else if (e.data?.type === 'reset') this.pipeline.reset();
    };
  }

  private idle = true;

  process(inputs: Float32Array[][]): boolean {
    const channel = inputs[0]?.[0];
    if (channel && channel.length > 0) {
      this.idle = false;
      this.pipeline.process(channel, currentFrame);
    } else if (!this.idle) {
      // Mic disconnected (idle stop, unplug): drop stale audio, median history and onset
      // so a reopened mic starts clean.
      this.idle = true;
      this.pipeline.reset();
    }
    return true;
  }
}

registerProcessor(PITCH_PROCESSOR_NAME, PitchProcessor);
