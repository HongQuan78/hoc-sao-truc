import { DEFAULT_A4_HZ, DEFAULT_PITCH_CONFIG, type PitchConfig } from '../../core/pitch';
import type { Settings } from '../../core/schemas';
import { useSettingsStore } from '../stores/settings-store';
import type { AudioEngine } from './engine';

/**
 * Derives the engine config from the stores (AD-2). A4 belongs to the active
 * InstrumentProfile and acceptHz to its fingering chart; neither store exists
 * until story 3, so both use the defaults (440 Hz, C4–C7 ± one octave).
 */
export function deriveEngineConfig(settings: Settings): PitchConfig {
  return { a4Hz: DEFAULT_A4_HZ, gateRms: settings.noiseGateRms, acceptHz: DEFAULT_PITCH_CONFIG.acceptHz };
}

const same = (a: PitchConfig, b: PitchConfig) =>
  a.a4Hz === b.a4Hz && a.gateRms === b.gateRms && a.acceptHz.min === b.acceptHz.min && a.acceptHz.max === b.acceptHz.max;

/** Keeps the engine configured from the settings store. Returns a stop function. */
export function startConfigBridge(engine: Pick<AudioEngine, 'configure'>): () => void {
  let current = deriveEngineConfig(useSettingsStore.getState().settings);
  engine.configure(current);
  return useSettingsStore.subscribe((s) => {
    const next = deriveEngineConfig(s.settings);
    if (same(next, current)) return;
    current = next;
    engine.configure(next);
  });
}
