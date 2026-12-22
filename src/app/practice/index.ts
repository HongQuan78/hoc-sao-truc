/**
 * Practice orchestration (AD-14). The app's one practice controller (Chờ and Theo nhịp), wired to the
 * audio engine (or, in the e2e build only, a scripted fake mic), the
 * transport and the stores that make up a run's snapshot.
 *
 * Setup and the Tuner import `./held-session` directly, so this module (and
 * the transport it pulls in) stays in the Song chunk.
 */
import { engine } from '../audio-engine';
import { isSignedIn } from '../auth/store';
import { useLibraryStore } from '../stores/library-store';
import { useProfileStore } from '../stores/profile-store';
import { data } from '../data';
import { useDeviceSettingsStore } from '../stores/device-settings-store';
import { useSettingsStore } from '../stores/settings-store';
import { transport, useTransportStore } from '../transport';
import { createFakeMic } from './fake-mic';
import { createRunSaver } from './save-run';
import { buildSnapshot } from './snapshot';
import { usePracticeStore, type RunSnapshot } from './store';
import { createWaitPractice, type PracticeMic, type WaitPractice } from './wait-practice';

export { createHeldSession, SILENCE_HINT_MS, type HeldSession, type HeldStatus, type PitchSource } from './held-session';
export { INITIAL_PRACTICE_STATE, usePracticeStore, type ChipBar, type PracticeRunStatus, type PracticeState, type RunSnapshot, type RunSummary } from './store';
export { abSectionOf, createRunSaver, sessionOf, type FinishedRun, type RunData, type RunSaverDeps, type SaveOutcome, type SaveRun } from './save-run';
export { createWaitSession, type WaitSession, type WaitSessionDeps } from './wait-session';
export { createTimedSession, DRAIN_EXTRA_MS, micOffsetOf, type TimedSession, type TimedSessionDeps, type Timers } from './timed-session';
export { publishResults, wantsLatencyHint, type HintFlag, type PublishDeps, type TransportStoreLike } from './publish-results';
export { buildSnapshot, type SnapshotInput } from './snapshot';
export { barResults } from './bar-results';
export { CHIP_TEMPO_STEP, createWaitPractice, type HeadphoneChoice, type HeadphoneHintFlag, type PracticeMic, type WaitPractice } from './wait-practice';

function snapshot(): RunSnapshot {
  return buildSnapshot({
    transport: useTransportStore.getState(),
    scores: useLibraryStore.getState().scores,
    settings: useSettingsStore.getState().settings,
    device: useDeviceSettingsStore.getState().device,
    profiles: useProfileStore.getState().profiles,
    timing: engine.timing(),
  });
}

/** The e2e fake breathes this long before a repeated pitch (just over one hop). */
const FAKE_BREATH_S = 0.012;

/** The e2e build drives practice through `window.__fakePitch` (e2e/wait-mode.spec.ts, e2e/tempo-mode.spec.ts). */
function practiceMic(): PracticeMic {
  if (import.meta.env.MODE !== 'e2e') return engine;
  const fake = createFakeMic({
    now: () => engine.timing()?.now ?? null,
    // What the transport sounded one mic offset ago (the latency the run's snapshot undoes),
    // with a breath just before a repeated pitch so it re-attacks.
    sounding: (t) => {
      const played = t - (usePracticeStore.getState().snapshot?.offsets.micOffsetMs ?? 0) / 1000;
      const n = transport.soundingNote(played);
      if (!n) return null;
      const next = transport.soundingNote(played + FAKE_BREATH_S);
      return next && next !== n && next.midi === n.midi ? null : n.midi;
    },
  });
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
  saveRun: createRunSaver({ run: data.run, canSave: () => isSignedIn() || data.mode() === 'unknown' }),
  headphoneHint: {
    seen: () => useDeviceSettingsStore.getState().device.headphoneHintSeen,
    markSeen: () => void useDeviceSettingsStore.getState().update({ headphoneHintSeen: true }),
  },
  latencyHint: {
    seen: () => useDeviceSettingsStore.getState().device.latencyHintSeen,
    markSeen: () => void useDeviceSettingsStore.getState().update({ latencyHintSeen: true }),
  },
});
