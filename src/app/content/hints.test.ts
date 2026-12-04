import { describe, expect, it, vi } from 'vitest';
import { clearErrorCodes, recentErrorCodes } from '../error-boundary/diagnostics';
import { bundledHints } from './hints';

vi.mock('../../content/hints.json', () => ({ default: { schemaVersion: 1, notes: [], onTime: { belowPct: 70, topic: 'rhythm.counting' } } }));

describe('app/content/hints, invalid bundled file (story 14)', () => {
  it('returns null and records content.schema once, never throws', () => {
    clearErrorCodes();
    expect(bundledHints()).toBeNull();
    expect(bundledHints()).toBeNull();
    expect(recentErrorCodes().filter((c) => c === 'content.schema')).toHaveLength(1);
  });
});
