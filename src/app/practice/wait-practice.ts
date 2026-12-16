/**
 * The one practice controller the Song screen talks to (Chờ and Theo nhịp).
 * It opens the mic from the gesture (play, "Bật micro", "Thử lại", "Nghe
 * tiếp") and owns both sessions:
 *
 * - Chờ: starts listening on the transport only once the mic is open.
 * - Theo nhịp: opens the mic and starts the clocked transport in the same
 *   gesture; the first Theo nhịp play on a device shows the headphone hint
 *   first, and play continues after the choice.
 *
 * Mic failures go to `usePracticeStore.micError`; Nghe stays usable. It also
 * carries the Results sheet's actions: "Luyện lại ô nhịp {n}" and "Chơi lại
 * cả bài" (CAP-10), in both modes.
 */
import type { AppError } from '../../core/errors';
import type { Result } from '../../core/result';
import type { BarKey, MissedBar } from '../../core/scoring';
import type { AudioEngine } from '../audio-engine';
import type { Transport } from '../transport';
import type { HintFlag } from './publish-results';
import { usePracticeStore } from './store';
import { createTimedSession, type Timers } from './timed-session';
import { createWaitSession, type TransportStoreLike, type WaitSessionDeps } from './wait-session';

/** The part of the audio engine practice needs (the engine itself, or the e2e fake). */
export type PracticeMic = Pick<AudioEngine, 'start' | 'resume' | 'state' | 'lastError' | 'subscribeState' | 'pitch' | 'config'>;

/** "Thử chậm hơn?" lowers the tempo ratio by this many points; the transport snaps it to the 5 BPM grid and the range. */
export const CHIP_TEMPO_STEP = 20;

/** The once-per-device headphone hint flag (`Settings.device.headphoneHintSeen`). */
export type HeadphoneHintFlag = HintFlag;

export type WaitPracticeDeps = Omit<WaitSessionDeps, 'source' | 'transport'> & {
  mic: PracticeMic;
  transport: Pick<
    Transport,
    'play' | 'pause' | 'stop' | 'seek' | 'setLoop' | 'setTempo' | 'advance' | 'runNotes' | 'passNotes' | 'beatAt' | 'setFlute' | 'toggleMetronome'
  >;
  transportStore: TransportStoreLike;
  timers?: Timers;
  headphoneHint?: HeadphoneHintFlag;
  /** The once-per-device "audio looks late" Results suggestion (`Settings.device.latencyHintSeen`, story 17). */
  latencyHint?: HintFlag;
};

/** The headphone hint's two answers. */
export type HeadphoneChoice = 'metronomeOnly' | 'ok';

export type WaitPractice = {
  readonly mic: PracticeMic;
  /** Gesture: Chờ opens (or resumes) the mic, then listens; Theo nhịp opens the mic and plays; Nghe plays. */
  play(): void;
  /** Gesture: pause while playing / listening, else play. */
  togglePlay(): void;
  /** Gesture: opens (or resumes) the mic without starting to listen. */
  enableMic(): void;
  /** Gesture, the headphone hint: "Chỉ dùng máy đếm nhịp" (samples off, metronome on) or "OK"; then play continues. */
  chooseHeadphone(choice: HeadphoneChoice): void;
  /** The chip, in any mode: tempo −20 points; in Chờ the run's chip is dismissed too (other modes have no wait run to touch). */
  slowerFromChip(bar: BarKey): void;
  /** "Luyện lại ô nhịp {n}": loop that bar, cursor on its first note, sheet closed; same mode and tempo. */
  drillBar(bar: Pick<MissedBar, 'measureIndex' | 'passIndex' | 'firstNoteKey'>): void;
  /** Gesture, "Chơi lại cả bài": no loop, back to the start, sheet closed, playing again. */
  replayAll(): void;
  /** Esc / ✕ on the Results sheet; the colouring stays. */
  closeResults(): void;
  dispose(): void;
};

const DEFAULT_TIMERS: Timers = {
  set: (fn, ms) => globalThis.setTimeout(fn, ms),
  clear: (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
};

export function createWaitPractice(deps: WaitPracticeDeps): WaitPractice {
  const { mic, transport, transportStore } = deps;
  const session = createWaitSession({ ...deps, source: mic, transport });
  const timed = createTimedSession({ ...deps, source: mic, transport, timers: deps.timers ?? DEFAULT_TIMERS });
  /** Bumped when the mode or song changes, so a slow mic open never starts listening afterwards. */
  let token = 0;
  /** The hint was answered in this session (even if saving the flag failed). */
  let hintAnswered = false;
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

  const hintSeen = () => hintAnswered || (deps.headphoneHint?.seen() ?? true);

  function play(): void {
    const s = transportStore.getState();
    if (s.playing || s.preparing || s.songStatus !== 'ready') return;
    if (s.mode === 'listen') return transport.play();
    const mine = ++token;
    if (s.mode === 'wait') {
      void openMic().then((r) => {
        if (r.ok && mine === token && transportStore.getState().mode === 'wait') transport.play();
      });
      return;
    }
    if (!hintSeen()) {
      usePracticeStore.setState({ headphoneHint: true });
      return;
    }
    // Theo nhịp: with the mic already open, play straight away (in the gesture). Otherwise the
    // mic opens from the gesture (creating / resuming the context) and the song starts once it
    // is open, so no count-in or note runs unheard; no mic, no run.
    if (mic.state === 'running') return transport.play();
    void openMic().then((r) => {
      if (r.ok && mine === token && transportStore.getState().mode === 'tempo') transport.play();
    });
  }

  return {
    mic,
    play,
    togglePlay: () => {
      const s = transportStore.getState();
      if (s.playing || s.preparing) transport.pause();
      else play();
    },
    enableMic: () => void openMic(),
    chooseHeadphone(choice) {
      hintAnswered = true;
      usePracticeStore.setState({ headphoneHint: false });
      deps.headphoneHint?.markSeen();
      if (choice === 'metronomeOnly') {
        transport.setFlute(false);
        if (!transportStore.getState().metronome) transport.toggleMetronome();
      }
      play();
    },
    slowerFromChip(bar) {
      transport.setTempo(transportStore.getState().tempoPct - CHIP_TEMPO_STEP);
      if (transportStore.getState().mode === 'wait') session.dismissChip(bar);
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
      timed.dispose();
      session.dispose();
    },
  };
}
