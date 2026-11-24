/**
 * Practice orchestration (AD-14). The app's one Chờ controller, wired to the
 * audio engine (or, in the e2e build only, a scripted fake mic), the
 * transport and the stores that make up a run's snapshot.
 *
 * Setup and the Tuner import `./held-session` directly, so this module (and
 * the transport it pulls in) stays in the Song chunk.
 */
import { DEFAULT_SCORING_CONFIG } from '../../core/scoring';
import { engine } from '../audio-engine';
import { useLibraryStore } from '../stores/library-store';
import { selectActiveProfile, useProfileStore } from '../stores/profile-store';
import { useSettingsStore } from '../stores/settings-store';
import { useStorageStore } from '../stores/storage-store';
import { transport, useTransportStore } from '../transport';
import { createFakeMic } from './fake-mic';
import { abSectionOf, createRunSaver } from './save-run';
import type { RunSnapshot } from './store';
import { createWaitPractice, type PracticeMic, type WaitPractice } from './wait-practice';

export { createHeldSession, SILENCE_HINT_MS, type HeldSession, type HeldStatus, type PitchSource } from './held-session';
export { INITIAL_PRACTICE_STATE, usePracticeStore, type ChipBar, type PracticeRunStatus, type PracticeState, type RunSnapshot, type RunSummary } from './store';
export { abSectionOf, createRunSaver, sessionOf, type FinishedRun, type RunSaverDeps, type SaveOutcome, type SaveRun } from './save-run';
export { createWaitSession, type WaitSession, type WaitSessionDeps } from './wait-session';
export { CHIP_TEMPO_STEP, createWaitPractice, type PracticeMic, type WaitPractice } from './wait-practice';

function snapshot(): RunSnapshot {
  const t = useTransportStore.getState();
  const score = useLibraryStore.getState().scores.find((s) => s.id === t.scoreId);
  return {
    profile: selectActiveProfile(useProfileStore.getState().profiles, useSettingsStore.getState().settings),
    scoring: DEFAULT_SCORING_CONFIG,
    transpose: score?.transpose ?? 0,
    tempoPct: t.tempoPct,
    abSection: abSectionOf(t.bars, t.loop),
  };
}

/** The e2e build drives Wait mode through `window.__fakePitch` (e2e/wait-mode.spec.ts). */
function practiceMic(): PracticeMic {
  if (import.meta.env.MODE !== 'e2e') return engine;
  const fake = createFakeMic();
  // `target()`: the sounding MIDI of the note at the cursor, so the spec can play the song.
  (globalThis as { __fakePitch?: unknown }).__fakePitch = { ...fake.api, target: () => transport.currentNote()?.midi ?? null };
  return fake.mic;
}

export const waitPractice: WaitPractice = createWaitPractice({
  mic: practiceMic(),
  transport,
  transportStore: useTransportStore,
  snapshot,
  newRunId: () => crypto.randomUUID(),
  saveRun: createRunSaver({
    db: () => useStorageStore.getState().db,
    device: () => useSettingsStore.getState().settings.device,
  }),
});
