import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type InstrumentProfile } from '../../core/schemas';
import { INITIAL_TRANSPORT_STATE } from '../transport';
import { buildSnapshot, type SnapshotInput } from './snapshot';

const profile: InstrumentProfile = { id: 'p1', name: 'Sáo Rê', fluteType: 'sao-truc', tong: 'D', holes: 6, a4Hz: 440 };

const input = (micOffsetMs: number | null, timing: SnapshotInput['timing']): SnapshotInput => ({
  transport: { ...INITIAL_TRANSPORT_STATE, mode: 'tempo', scoreId: 's', tempoPct: 75 },
  scores: [{ id: 's', transpose: 2 }],
  settings: { ...DEFAULT_SETTINGS, activeProfileId: 'p1', device: { ...DEFAULT_SETTINGS.device, micOffsetMs, tapOffsetMs: 7 } },
  profiles: [profile],
  timing,
});

describe('buildSnapshot (AD-14)', () => {
  it('uncalibrated: micOffsetMs = outputLatency + baseLatency (0.02 + 0.01 s → 30 ms)', () => {
    expect(buildSnapshot(input(null, { outputLatencyS: 0.02, baseLatencyS: 0.01 }))).toMatchObject({
      mode: 'tempo',
      offsets: { micOffsetMs: 30, tapOffsetMs: 7 },
      profile,
      transpose: 2,
      tempoPct: 75,
      abSection: null,
    });
    expect(buildSnapshot(input(null, null)).offsets.micOffsetMs).toBe(0);
  });

  it('calibrated: the stored micOffsetMs wins; Nghe / Chờ runs snapshot as wait', () => {
    expect(buildSnapshot(input(55, { outputLatencyS: 0.02, baseLatencyS: 0.01 })).offsets.micOffsetMs).toBe(55);
    const wait = input(55, null);
    expect(buildSnapshot({ ...wait, transport: { ...wait.transport, mode: 'wait' } }).mode).toBe('wait');
  });
});
