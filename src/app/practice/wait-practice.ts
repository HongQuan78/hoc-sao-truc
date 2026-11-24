/**
 * The Chờ controller the Song screen talks to: opens the mic from the
 * gesture (play, "Bật micro", "Thử lại", "Nghe tiếp"), starts listening on
 * the transport only once the mic is open, and owns the Wait session.
 * Mic failures go to `usePracticeStore.micError`; the transport stays
 * stopped and Nghe stays usable. It also carries the Results sheet's
 * actions: "Luyện lại ô nhịp {n}" and "Chơi lại cả bài" (CAP-10).
 */
import type { AppError } from '../../core/errors';
import type { Result } from '../../core/result';
import type { BarKey, MissedBar } from '../../core/scoring';
import type { AudioEngine } from '../audio-engine';
import type { Transport } from '../transport';
import { usePracticeStore } from './store';
import { createWaitSession, type TransportStoreLike, type WaitSessionDeps } from './wait-session';

/** The part of the audio engine practice needs (the engine itself, or the e2e fake). */
export type PracticeMic = Pick<AudioEngine, 'start' | 'resume' | 'state' | 'lastError' | 'subscribeState' | 'pitch' | 'config'>;

/** "Thử chậm hơn?" lowers the tempo by this many points (clamped to 25% by the transport). */
export const CHIP_TEMPO_STEP = 20;

export type WaitPracticeDeps = Omit<WaitSessionDeps, 'source' | 'transport'> & {
  mic: PracticeMic;
  transport: Pick<Transport, 'play' | 'pause' | 'stop' | 'seek' | 'setLoop' | 'setTempo' | 'advance' | 'runNotes'>;
  transportStore: TransportStoreLike;
};

export type WaitPractice = {
  readonly mic: PracticeMic;
  /** Gesture: opens (or resumes) the mic, then starts listening. */
  play(): void;
  /** Gesture: pause while listening, else play. */
  togglePlay(): void;
  /** Gesture: opens (or resumes) the mic without starting to listen. */
  enableMic(): void;
  /** The chip: tempo −20 points, chip dismissed. */
  slowerFromChip(bar: BarKey): void;
  /** "Luyện lại ô nhịp {n}": loop that bar, cursor on its first note, sheet closed; stays in Chờ, tempo unchanged. */
  drillBar(bar: Pick<MissedBar, 'measureIndex' | 'passIndex' | 'firstNoteKey'>): void;
  /** Gesture, "Chơi lại cả bài": no loop, back to the start, sheet closed, listening again. */
  replayAll(): void;
  /** Esc / ✕ on the Results sheet; the colouring stays. */
  closeResults(): void;
  dispose(): void;
};

export function createWaitPractice(deps: WaitPracticeDeps): WaitPractice {
  const { mic, transport, transportStore } = deps;
  const session = createWaitSession({ ...deps, source: mic, transport });
  /** Bumped when the mode or song changes, so a slow mic open never starts listening afterwards. */
  let token = 0;
  const offStore = transportStore.subscribe((s, prev) => {
    if (s.mode !== prev.mode || s.scoreId !== prev.scoreId) token++;
  });

  /** Must be called inside the gesture: the engine creates or resumes the AudioContext synchronously (AD-2). */
  function openMic(): Promise<Result<void, AppError>> {
    const pending = mic.state === 'needsGesture' ? mic.resume() : mic.start();
    if (usePracticeStore.getState().micError) usePracticeStore.setState({ micError: null });
    return pending.then((r) => {
      if (!r.ok) usePracticeStore.setState({ micError: r.error });
      return r;
    });
  }

  function play(): void {
    const s = transportStore.getState();
    if (s.mode !== 'wait' || s.playing || s.songStatus !== 'ready') return;
    const mine = ++token;
    void openMic().then((r) => {
      if (r.ok && mine === token && transportStore.getState().mode === 'wait') transport.play();
    });
  }

  return {
    mic,
    play,
    togglePlay: () => (transportStore.getState().playing ? transport.pause() : play()),
    enableMic: () => void openMic(),
    slowerFromChip(bar) {
      transport.setTempo(transportStore.getState().tempoPct - CHIP_TEMPO_STEP);
      session.dismissChip(bar);
    },
    drillBar(bar) {
      const i = transportStore.getState().bars.findIndex((b) => b.measureIndex === bar.measureIndex && b.passIndex === bar.passIndex);
      session.closeResults();
      if (i < 0) return;
      transport.setLoop({ startMeasure: i, endMeasure: i });
      transport.seek(bar.firstNoteKey);
    },
    replayAll() {
      session.closeResults();
      transport.setLoop(null);
      transport.stop();
      play();
    },
    closeResults: () => session.closeResults(),
    dispose() {
      offStore();
      session.dispose();
    },
  };
}
