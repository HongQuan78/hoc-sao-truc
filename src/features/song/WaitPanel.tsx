/**
 * Chờ (CAP-8) and Theo nhịp (CAP-9) on the Song screen: a polite live region
 * that announces the bar at each new bar, each wrong / octave attempt in Chờ
 * (its `note.state.*` word) and a summary when the run ends — at most once
 * per second (Accessibility Floor). The mic states moved to the dock's mic
 * prompt (`MicPrompt`) and the panel callout (story 29).
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useT, type TFunction } from '../../app/i18n';
import { usePracticeStore } from '../../app/practice';
import { transport, useTransportStore } from '../../app/transport';

/** Live-region throttle (spine Accessibility; EXPERIENCE.md → Accessibility Floor). */
export const ANNOUNCE_EVERY_MS = 1000;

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
  const region = useRef<HTMLDivElement>(null);
  useAnnouncer(region, t);
  return <div ref={region} className="visually-hidden" aria-live="polite" data-testid="wait-live" />;
}
