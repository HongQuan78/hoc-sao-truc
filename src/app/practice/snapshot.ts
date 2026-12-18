/**
 * The run snapshot (AD-14) built from what the stores and the engine hold
 * when a run starts: mode, latency offsets (micOffsetMs = the calibrated
 * value, else outputLatency + baseLatency), profile, scoring, transpose,
 * tempo and loop section. Pure: `index.ts` passes the live state in.
 */
import type { DeviceSettings, InstrumentProfile, Settings } from '../../core/schemas';
import { DEFAULT_SCORING_CONFIG } from '../../core/scoring';
import type { EngineTiming } from '../audio-engine';
import { selectActiveProfile } from '../stores/profile-store';
import type { TransportState } from '../transport';
import { abSectionOf } from './save-run';
import type { RunSnapshot } from './store';
import { micOffsetOf } from './timed-session';

export type SnapshotInput = {
  transport: Pick<TransportState, 'mode' | 'scoreId' | 'tempoPct' | 'bars' | 'loop'>;
  scores: readonly { id: string; transpose: number }[];
  settings: Settings;
  /** Per-device offsets (AD-8: DeviceSettings, never synced). */
  device: Pick<DeviceSettings, 'micOffsetMs' | 'tapOffsetMs'>;
  profiles: readonly InstrumentProfile[];
  timing: Pick<EngineTiming, 'outputLatencyS' | 'baseLatencyS'> | null;
};

export function buildSnapshot({ transport: t, scores, settings, device, profiles, timing }: SnapshotInput): RunSnapshot {
  const score = scores.find((s) => s.id === t.scoreId);
  return {
    mode: t.mode === 'tempo' ? 'tempo' : 'wait',
    offsets: { micOffsetMs: micOffsetOf(device, timing), tapOffsetMs: device.tapOffsetMs },
    profile: selectActiveProfile(profiles, settings),
    scoring: DEFAULT_SCORING_CONFIG,
    transpose: score?.transpose ?? 0,
    tempoPct: t.tempoPct,
    abSection: abSectionOf(t.bars, t.loop),
  };
}
