import type { PitchConfig, PitchFrame } from '../../core/pitch';

/** Name the worklet registers under; the engine creates its node with it. */
export const PITCH_PROCESSOR_NAME = 'flutepractice-pitch';

/** Main thread → worklet. */
export type ToWorklet = { readonly type: 'config'; readonly config: PitchConfig } | { readonly type: 'reset' };

/** Worklet → main thread. */
export type FromWorklet = { readonly type: 'frame'; readonly frame: PitchFrame };
