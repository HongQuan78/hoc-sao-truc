import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_PRACTICE_STATE, usePracticeStore, type RunSnapshot } from '../../app/practice';
import { clearErrorCodes, recentErrorCodes } from '../../app/error-boundary/diagnostics';
import { bootStorage } from '../../app/storage/boot';
import { useLibraryStore } from '../../app/stores/library-store';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useStorageStore } from '../../app/stores/storage-store';
import { INITIAL_TRANSPORT_STATE, useTransportStore } from '../../app/transport';
import { DEFAULT_SETTINGS, type NoteResult } from '../../core/schemas';
import { DEFAULT_SCORING_CONFIG } from '../../core/scoring';
import { SongScreen } from './SongScreen';

/** Story 14 matrix rows "Lessons not loaded" and "Bad hints.json": the hint still opens, without what is missing. */
const state = vi.hoisted(() => ({ lessons: 'pending' as 'pending' | 'failed', hintsValid: true }));
const renderer = vi.hoisted(() => ({ render: vi.fn(), noteAtPoint: vi.fn() }));

vi.mock('../../adapters/audio/voices', () => ({
  createVoices: async () => ({ ok: true, value: { playNote: vi.fn(), click: vi.fn(), stopAll: vi.fn(), dispose: vi.fn() } }),
}));
vi.mock('../../adapters/score/osmd-renderer', () => ({
  createSheetRenderer: async () => ({
    ok: true,
    value: {
      render: renderer.render,
      setZoom: async () => ({ ok: true as const, value: undefined }),
      measureAtPoint: () => null,
      keyAt: () => null,
      elementFor: () => null,
      measureElementFor: () => null,
      staffSpace: () => 10,
      staffBandFor: () => null,
      headFor: () => null,
      labelsFor: () => [],
      noteAtPoint: renderer.noteAtPoint,
      drawnNotes: () => [],
      dispose: vi.fn(),
    },
  }),
}));
vi.mock('../../app/content/lessons', async (orig) => {
  const real = await orig<typeof import('../../app/content/lessons')>();
  return {
    ...real,
    loadLessons: () => (state.lessons === 'pending' ? new Promise(() => {}) : Promise.reject(new Error('boom'))),
  };
});
vi.mock('../../app/content/hints', async (orig) => {
  const real = await orig<typeof import('../../app/content/hints')>();
  return { ...real, bundledHints: () => (state.hintsValid ? real.bundledHints() : null) };
});

let counter = 0;
beforeEach(async () => {
  renderer.render.mockImplementation(async () => ({ ok: true, value: undefined }));
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
  useProfileStore.setState({ profiles: [], loaded: false });
  useLibraryStore.setState({ scores: [], starters: {}, loaded: false });
  useTransportStore.setState({ ...INITIAL_TRANSPORT_STATE });
  usePracticeStore.setState({ ...INITIAL_PRACTICE_STATE });
  await bootStorage(`why-hint-fallback-${++counter}`);
  await useProfileStore.getState().create({ name: 'Sáo Rê', tong: 'D', holes: 6 });
});
afterEach(() => {
  useStorageStore.getState().db?.close();
  useStorageStore.setState({ db: null });
  usePracticeStore.setState({ ...INITIAL_PRACTICE_STATE });
});

const wrong: NoteResult = { sessionId: 'r', noteKey: '0:0:0', measureIndex: 0, expectedMidi: 76, measuredMidi: 77, centsFromTarget: 0, state: 'wrong', onsetMs: null };

async function openHint() {
  render(<SongScreen params={{ id: 'starter:trong-com' }} />);
  await waitFor(() => expect(useTransportStore.getState().songStatus).toBe('ready'));
  await waitFor(() => expect(renderer.render).toHaveBeenCalled());
  const snapshot: RunSnapshot = {
    mode: 'wait',
    profile: useProfileStore.getState().profiles[0],
    scoring: DEFAULT_SCORING_CONFIG,
    transpose: 0,
    tempoPct: 100,
    abSection: null,
    offsets: { micOffsetMs: 0, tapOffsetMs: 0 },
  };
  act(() => usePracticeStore.setState({ runId: 'r', status: 'finished', snapshot, noteKeys: [wrong.noteKey], results: { [wrong.noteKey]: wrong } }));
  renderer.noteAtPoint.mockReturnValue(wrong.noteKey);
  fireEvent.click(screen.getByTestId('sheet-stage'));
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
  return within(screen.getByRole('dialog', { name: 'Vì sao?' }));
}

describe('"Vì sao?" hint fallbacks (story 14)', () => {
  it.each(['pending', 'failed'] as const)('lessons %s: the hint shows with its tip but no link', async (lessons) => {
    state.lessons = lessons;
    state.hintsValid = true;
    clearErrorCodes();
    const dlg = await openHint();
    expect(dlg.getByTestId('why-hint-line').textContent).toBe('Bạn thổi Fa, bài cần Mi.');
    expect(dlg.getByTestId('why-hint-tip')).toBeTruthy();
    expect(dlg.queryByTestId('why-hint-learn')).toBeNull();
    if (lessons === 'failed') expect(recentErrorCodes()).toContain('content.schema');
  });

  it('invalid hints.json: the hint shows without tip and link, never throws', async () => {
    state.lessons = 'pending';
    state.hintsValid = false;
    const dlg = await openHint();
    expect(dlg.getByTestId('why-hint-line').textContent).toBe('Bạn thổi Fa, bài cần Mi.');
    expect(dlg.getByTestId('why-hint-target')).toBeTruthy();
    expect(dlg.queryByTestId('why-hint-tip')).toBeNull();
    expect(dlg.queryByTestId('why-hint-learn')).toBeNull();
  });
});
