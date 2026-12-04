import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../schemas';
import { GATE_LEVELS, nearestGateLevel } from './noise-gate';

describe('noise gate levels (CAP-13)', () => {
  it('has five levels from most to least sensitive', () => {
    expect(GATE_LEVELS.map((l) => l.rms)).toEqual([0.005, 0.0075, 0.01, 0.02, 0.04]);
  });

  it('maps every level to itself, and the default to Vừa', () => {
    GATE_LEVELS.forEach((l, i) => expect(nearestGateLevel(l.rms)).toBe(i));
    expect(GATE_LEVELS[nearestGateLevel(DEFAULT_SETTINGS.noiseGateRms)].id).toBe('medium');
  });

  it('shows an odd stored value as the nearest level', () => {
    expect(GATE_LEVELS[nearestGateLevel(0.03)].id).toBe('strict');
    expect(GATE_LEVELS[nearestGateLevel(0.035)].id).toBe('veryStrict');
    expect(GATE_LEVELS[nearestGateLevel(0)].id).toBe('veryLoose');
    expect(GATE_LEVELS[nearestGateLevel(1)].id).toBe('veryStrict');
    expect(GATE_LEVELS[nearestGateLevel(0.008)].id).toBe('loose');
  });

  it('a non-finite value reads as Vừa', () => {
    expect(GATE_LEVELS[nearestGateLevel(Number.NaN)].id).toBe('medium');
  });
});
