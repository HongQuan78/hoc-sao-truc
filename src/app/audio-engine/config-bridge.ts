import type { AppError } from '../../core/errors';
import { rangeOf } from '../../core/music';
import { acceptRangeFor, DEFAULT_FLUTE_MIDI, DEFAULT_PITCH_CONFIG, type PitchConfig } from '../../core/pitch';
import type { Result } from '../../core/result';
import type { FingeringChart, HoleCount, InstrumentProfile, Settings } from '../../core/schemas';
import { loadChart } from '../content/fingering';
import { selectActiveProfile, useProfileStore } from '../stores/profile-store';
import { useSettingsStore } from '../stores/settings-store';
import type { AudioEngine } from './engine';

export type ChartLoader = (tong: string, holes: HoleCount) => Result<FingeringChart, AppError>;

/**
 * Derives the engine config from the stores (AD-2, AD-4): gateRms from
 * Settings, a4Hz from the active InstrumentProfile, and acceptHz from that
 * profile's fingering chart widened by one octave on each side (AD-3).
 * Without a profile (or with an unreadable chart) the defaults stay:
 * 440 Hz and C4–C7 ± one octave.
 */
export function deriveEngineConfig(
  settings: Settings,
  profiles: readonly InstrumentProfile[] = [],
  chartFor: ChartLoader = loadChart,
): PitchConfig {
  const gateRms = settings.noiseGateRms;
  const profile = selectActiveProfile(profiles, settings);
  if (!profile) return { ...DEFAULT_PITCH_CONFIG, gateRms };
  const chart = chartFor(profile.tong, profile.holes);
  if (!chart.ok) {
    return { a4Hz: profile.a4Hz, gateRms, acceptHz: acceptRangeFor(DEFAULT_FLUTE_MIDI.low, DEFAULT_FLUTE_MIDI.high, profile.a4Hz) };
  }
  const { low, high } = rangeOf(chart.value);
  return { a4Hz: profile.a4Hz, gateRms, acceptHz: acceptRangeFor(low, high, profile.a4Hz) };
}

const same = (a: PitchConfig, b: PitchConfig) =>
  a.a4Hz === b.a4Hz && a.gateRms === b.gateRms && a.acceptHz.min === b.acceptHz.min && a.acceptHz.max === b.acceptHz.max;

/** Keeps the engine configured from the settings and profile stores. Returns a stop function. */
export function startConfigBridge(engine: Pick<AudioEngine, 'configure'>, chartFor: ChartLoader = loadChart): () => void {
  const derive = () => deriveEngineConfig(useSettingsStore.getState().settings, useProfileStore.getState().profiles, chartFor);
  let current = derive();
  engine.configure(current);
  const onChange = () => {
    const next = derive();
    if (same(next, current)) return;
    current = next;
    engine.configure(next);
  };
  const offSettings = useSettingsStore.subscribe(onChange);
  const offProfiles = useProfileStore.subscribe(onChange);
  return () => {
    offSettings();
    offProfiles();
  };
}
