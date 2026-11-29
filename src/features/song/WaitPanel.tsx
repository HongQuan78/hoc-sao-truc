/**
 * Chờ (CAP-8) and Theo nhịp (CAP-9) on the Song screen: the mic card states
 * (EXPERIENCE.md → Mic not yet allowed, Mic denied) and a polite live region
 * that announces the bar at each new bar, each wrong / octave attempt in Chờ
 * (its `note.state.*` word) and a summary when the run ends — at most once
 * per second (Accessibility Floor). Nghe never needs the mic. The
 * "Thử chậm hơn?" chips are Chờ only (the Theo nhịp session never raises them).
 */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { useT, type TFunction } from '../../app/i18n';
import { MicDeniedHelp } from '../../app/mic';
import { usePracticeStore, waitPractice } from '../../app/practice';
import { transport, useTransportStore } from '../../app/transport';

/** Live-region throttle (spine Accessibility; EXPERIENCE.md → Accessibility Floor). */
export const ANNOUNCE_EVERY_MS = 1000;

const subscribeMic = (fn: () => void) => waitPractice.mic.subscribeState(fn);
const micState = () => waitPractice.mic.state;

function MicCard() {
  const t = useT();
  const engineState = useSyncExternalStore(subscribeMic, micState, micState);
  const micError = usePracticeStore((s) => s.micError);
  const interrupted = useTransportStore((s) => s.interrupted);
  const listening = useTransportStore((s) => s.playing);
  const tempo = useTransportStore((s) => s.mode === 'tempo');
  const error = micError ?? (engineState === 'error' ? waitPractice.mic.lastError : null);

  if (error) {
    return (
      <div className="card" data-testid="wait-mic-error">
        <ErrorNotice error={error} />
        {error.code === 'mic.denied' && <MicDeniedHelp />}
        <p className="type-body-md muted">{t('song.wait.mic.listenStill')}</p>
        <div className="row">
          <button type="button" className="button button--primary" onClick={() => waitPractice.enableMic()} data-testid="wait-mic-retry">
            {t('song.wait.mic.retry')}
          </button>
        </div>
      </div>
    );
  }
  if (engineState === 'needsGesture' || interrupted) {
    return (
      <div className="card row song__wait-card" data-testid="wait-mic-paused">
        <p className="type-body-lg">{t('song.wait.mic.paused')}</p>
        <button
          type="button"
          className="button button--primary"
          onClick={() => (interrupted ? waitPractice.play() : waitPractice.enableMic())}
        >
          {t('song.wait.mic.resume')}
        </button>
      </div>
    );
  }
  if (engineState !== 'running') {
    const starting = engineState === 'starting';
    return (
      <div className="card" data-testid="wait-mic-invite">
        <p className="type-headline-md">{t('song.wait.mic.prompt')}</p>
        <p className="type-body-md muted">{t('song.wait.mic.privacy')}</p>
        <div className="row">
          <button type="button" className="button button--primary" disabled={starting} onClick={() => waitPractice.enableMic()} data-testid="wait-mic-start">
            {starting ? t('song.wait.mic.starting') : t('song.wait.mic.start')}
          </button>
        </div>
      </div>
    );
  }
  if (!listening) return null;
  return (
    <p className="type-body-md muted" data-testid="wait-hint">
      {t(tempo ? 'song.tempo.hint' : 'song.wait.hint')}
    </p>
  );
}

/** The message for a finished run: right notes (correct + offpitch) out of the run's notes. */
function summaryOf(t: TFunction): string {
  const p = usePracticeStore.getState();
  const right = Object.values(p.results).filter((r) => r.state === 'correct' || r.state === 'offpitch').length;
  return t('song.wait.live.done', { right, total: p.noteKeys.length });
}

/** Writes announcements into a polite live region, throttled: the latest message wins. */
function useAnnouncer(region: RefObject<HTMLElement | null>, t: TFunction): void {
  const [tRef] = useState(() => ({ current: t }));
  tRef.current = t;
  useEffect(() => {
    let lastAt = -Infinity;
    let pending: string | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const write = (msg: string) => {
      lastAt = Date.now();
      if (region.current) region.current.textContent = msg;
    };
    const announce = (msg: string) => {
      const wait = lastAt + ANNOUNCE_EVERY_MS - Date.now();
      if (wait <= 0 && !timer) return write(msg);
      pending = msg;
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        if (pending !== null) write(pending);
        pending = null;
      }, Math.max(0, wait));
    };
    const barOf = () => {
      const n = transport.currentNote();
      return n ? { key: `${n.measureIndex}:${n.passIndex}`, label: n.measureLabel } : null;
    };
    let lastBar: string | null = null;
    const offTransport = useTransportStore.subscribe((s, prev) => {
      if (s.mode === 'listen' || !s.playing) {
        lastBar = null;
        return;
      }
      if (s.currentNoteKey === prev.currentNoteKey && s.playing === prev.playing) return;
      const bar = barOf();
      if (!bar || bar.key === lastBar) return;
      lastBar = bar.key;
      announce(tRef.current('song.wait.live.bar', { bar: bar.label }));
    });
    const offPractice = usePracticeStore.subscribe((s, prev) => {
      // A new wrong / octave attempt on the current note: "Sai", "Quãng tám" (the ↑8 / ↓8 word).
      if (s.live && s.live !== prev.live) announce(tRef.current(`note.state.${s.live.evaluation.state}`));
      if (s.status === 'finished' && prev.status !== 'finished') announce(summaryOf(tRef.current));
    });
    return () => {
      offTransport();
      offPractice();
      if (timer) clearTimeout(timer);
    };
  }, [region, tRef]);
}

export function WaitPanel() {
  const t = useT();
  const mode = useTransportStore((s) => s.mode);
  const region = useRef<HTMLDivElement>(null);
  useAnnouncer(region, t);
  let card: ReactNode = null;
  if (mode === 'wait' || mode === 'tempo') card = <MicCard />;
  return (
    <>
      {card}
      <div ref={region} className="visually-hidden" aria-live="polite" data-testid="wait-live" />
    </>
  );
}
