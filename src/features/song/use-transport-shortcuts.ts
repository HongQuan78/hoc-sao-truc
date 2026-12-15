import { useEffect, useRef } from 'react';
import { waitPractice } from '../../app/practice';
import { transport, useTransportStore } from '../../app/transport';
import type { NoteKey } from '../../core/schemas';
import { hasHint } from './has-hint';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

const inside = (target: EventTarget | null, selector: string): boolean => target instanceof Element && target.closest(selector) !== null;

/**
 * Song shortcuts (EXPERIENCE.md → Interaction Primitives): Space play/pause
 * (in Chờ and Theo nhịp through the practice controller, opening the mic from
 * the key press), Esc stop, [ ] tempo, L loop on the current bar, M metronome
 * (not in Chờ), 1 / 2 / 3 mode Nghe / Chờ / Theo nhịp, ← → one note (while stopped). Skipped while typing, with a modifier held, inside an open
 * dialog, and for arrows inside the transport toolbar (which uses them to
 * move focus). T / B / N stay with the shell. V opens the "Vì sao?" hint
 * (`onHint`, anchored to the cursor) for the cursor's note while stopped (story 14): a no-op on a
 * green, unrecorded or rest position, or when any dialog is open.
 */
export function useTransportShortcuts(onHint?: (key: NoteKey, anchor?: Element | null) => void): void {
  const hint = useRef(onHint);
  useEffect(() => {
    hint.current = onHint;
  }, [onHint]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (isTypingTarget(e.target) || inside(e.target, '[role="dialog"]')) return;
      const arrow = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
      if (arrow && inside(e.target, '[role="toolbar"]')) return;
      // Holding [ ] repeats the tempo step; everything else acts once per press.
      if (e.repeat && e.key !== '[' && e.key !== ']') return;
      let act: (() => void) | null = null;
      const mode = useTransportStore.getState().mode;
      const wait = mode === 'wait';
      if (e.code === 'Space' || e.key === ' ') {
        // A focused button or link keeps its native Space activation.
        if (inside(e.target, 'button, [role="button"], a')) return;
        act = () => (mode === 'listen' ? transport.togglePlay() : waitPractice.togglePlay());
      }
      else if (e.key === 'Escape') act = () => transport.stop();
      else if (e.key === '[') act = () => transport.nudgeTempo(-1);
      else if (e.key === ']') act = () => transport.nudgeTempo(1);
      else if (e.key === 'l' || e.key === 'L') act = () => transport.toggleBarLoop();
      else if ((e.key === 'm' || e.key === 'M') && !wait) act = () => transport.toggleMetronome();
      else if (e.key === '1') act = () => transport.setMode('listen');
      else if (e.key === '2') act = () => transport.setMode('wait');
      else if (e.key === '3') act = () => transport.setMode('tempo');
      else if (e.key === 'v' || e.key === 'V') {
        const { playing, preparing, countingIn, currentNoteKey } = useTransportStore.getState();
        const open = hint.current;
        if (playing || preparing || countingIn || !open || !currentNoteKey || !hasHint(currentNoteKey) || document.querySelector('[role="dialog"]')) return;
        // The popover points at the cursor (story 30); a hidden cursor centres it.
        act = () => open(currentNoteKey, document.querySelector('.sheet__cursor:not([hidden])'));
      }
      else if (e.key === 'ArrowLeft') act = () => transport.step(-1);
      else if (e.key === 'ArrowRight') act = () => transport.step(1);
      if (!act) return;
      e.preventDefault();
      act();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
