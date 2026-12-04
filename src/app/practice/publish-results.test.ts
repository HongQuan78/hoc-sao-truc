import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NoteResult } from '../../core/schemas';
import { DEFAULT_SCORING_CONFIG, runMetrics } from '../../core/scoring';
import { INITIAL_TRANSPORT_STATE, type TransportState } from '../transport';
import { publishResults, type HintFlag } from './publish-results';
import type { SaveRun } from './save-run';
import { INITIAL_PRACTICE_STATE, usePracticeStore, type RunSnapshot } from './store';

const row = (i: number, onsetMs: number | null): NoteResult => ({
  sessionId: 'run-1',
  noteKey: `0:${i}:0`,
  measureIndex: 0,
  expectedMidi: 74,
  measuredMidi: 74,
  centsFromTarget: 0,
  state: 'correct',
  onsetMs,
});

const snapshot = (mode: RunSnapshot['mode']): RunSnapshot => ({
  mode,
  profile: null,
  scoring: DEFAULT_SCORING_CONFIG,
  transpose: 0,
  tempoPct: 100,
  abSection: null,
  offsets: { micOffsetMs: 0, tapOffsetMs: 0 },
});

function publish(mode: RunSnapshot['mode'], onsets: (number | null)[], seen: boolean, open = true) {
  const flag: HintFlag = { seen: vi.fn(() => seen), markSeen: vi.fn() };
  const rows = onsets.map((o, i) => row(i, o));
  const transportStore = { getState: (): TransportState => ({ ...INITIAL_TRANSPORT_STATE, scoreId: null }), subscribe: () => () => {} };
  const saveRun = vi.fn<SaveRun>();
  publishResults({ transportStore, saveRun, latencyHint: flag }, { runId: 'run-1', notes: [], rows, metrics: runMetrics(rows.length, rows, 100), snapshot: snapshot(mode) }, open);
  return flag;
}

beforeEach(() => {
  usePracticeStore.setState({ ...INITIAL_PRACTICE_STATE });
});

describe('publishResults: the latency suggestion (story 17)', () => {
  const late10 = [100, 110, 115, 118, 120, 120, 125, 130, 140, 150];

  it('late run: 10 onsets with median 120 ms, flag unseen → suggestion shown and flag written', () => {
    const flag = publish('tempo', late10, false);
    expect(usePracticeStore.getState().summary?.latencyHint).toBe(true);
    expect(flag.markSeen).toHaveBeenCalledOnce();
  });

  it('seen: the same run with the flag set → no suggestion', () => {
    const flag = publish('tempo', late10, true);
    expect(usePracticeStore.getState().summary?.latencyHint).toBeUndefined();
    expect(flag.markSeen).not.toHaveBeenCalled();
  });

  it('few onsets: 7 at +150 ms (nulls ignored) → no suggestion', () => {
    publish('tempo', [...Array(7).fill(150), null, null, null], false);
    expect(usePracticeStore.getState().summary?.latencyHint).toBeUndefined();
  });

  it('wait run → no suggestion', () => {
    const flag = publish('wait', late10, false);
    expect(usePracticeStore.getState().summary?.latencyHint).toBeUndefined();
    expect(flag.markSeen).not.toHaveBeenCalled();
  });

  it('a pass whose Results stay closed is not marked seen yet', () => {
    const flag = publish('tempo', late10, false, false);
    expect(usePracticeStore.getState().summary?.latencyHint).toBe(true);
    expect(flag.markSeen).not.toHaveBeenCalled();
  });
});
