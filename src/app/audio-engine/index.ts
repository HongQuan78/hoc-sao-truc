import { appError, type AppError } from '../../core/errors';
import { err, ok, type Result } from '../../core/result';
import { openMic } from '../../adapters/audio/mic';
import { PITCH_PROCESSOR_NAME } from '../../adapters/audio/protocol';
import { PITCH_WORKLET_URL } from '../../adapters/audio/worklet-url';
import { recordErrorCode, setAudioDiagnostics } from '../error-boundary/diagnostics';
import { startConfigBridge } from './config-bridge';
import { createAudioEngine, type AudioEngine } from './engine';

export { createAudioEngine, IDLE_STOP_MS } from './engine';
export type { AudioEngine, EngineDeps, EngineState, EngineTiming, PitchListener } from './engine';
export { deriveEngineConfig, startConfigBridge } from './config-bridge';

type AudioContextCtor = new (options?: AudioContextOptions) => AudioContext;

function createContext(): Result<AudioContext, AppError> {
  const w = globalThis as typeof globalThis & { webkitAudioContext?: AudioContextCtor };
  const Ctor: AudioContextCtor | undefined = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctor) return err(appError('mic.unsupported', 'AudioContext is missing'));
  try {
    return ok(new Ctor({ latencyHint: 'interactive' }));
  } catch (e) {
    return err(appError('audio.context', String(e)));
  }
}

function createNode(ctx: AudioContext): AudioWorkletNode {
  return new AudioWorkletNode(ctx, PITCH_PROCESSOR_NAME, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
    channelCount: 1,
    channelCountMode: 'explicit',
    channelInterpretation: 'speakers',
  });
}

/** The app's one audio engine (AD-2). Its config follows the settings store. */
export const engine: AudioEngine = createAudioEngine({
  createContext,
  openMic: () => openMic(),
  createNode,
  workletUrl: PITCH_WORKLET_URL,
  setAudioDiagnostics,
  recordError: recordErrorCode,
});

startConfigBridge(engine);
