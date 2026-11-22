import { useEffect } from 'react';
import { transport } from '../../app/transport';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

const inside = (target: EventTarget | null, selector: string): boolean => target instanceof Element && target.closest(selector) !== null;

/**
 * Song shortcuts (EXPERIENCE.md → Interaction Primitives): Space play/pause,
 * Esc stop, [ ] tempo, L loop on the current bar, M metronome, ← → one note
 * (while stopped). Skipped while typing, with a modifier held, inside an open
 * dialog, and for arrows inside the transport toolbar (which uses them to
 * move focus). T / B / N stay with the shell.
 */
export function useTransportShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (isTypingTarget(e.target) || inside(e.target, '[role="dialog"]')) return;
      const arrow = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
      if (arrow && inside(e.target, '[role="toolbar"]')) return;
      // Holding [ ] repeats the tempo step; everything else acts once per press.
      if (e.repeat && e.key !== '[' && e.key !== ']') return;
      let act: (() => void) | null = null;
      if (e.code === 'Space' || e.key === ' ') {
        // A focused button or link keeps its native Space activation.
        if (inside(e.target, 'button, [role="button"], a')) return;
        act = () => transport.togglePlay();
      }
      else if (e.key === 'Escape') act = () => transport.stop();
      else if (e.key === '[') act = () => transport.nudgeTempo(-1);
      else if (e.key === ']') act = () => transport.nudgeTempo(1);
      else if (e.key === 'l' || e.key === 'L') act = () => transport.toggleBarLoop();
      else if (e.key === 'm' || e.key === 'M') act = () => transport.toggleMetronome();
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
