/**
 * The Song's listening state (EXPERIENCE.md → Listening state): whether the
 * mic is live for practice, the level meters driven straight from PitchFrames
 * on requestAnimationFrame through refs (AD-3, never React state), and the
 * 8 s silence hint (gated against the engine's `gateRms`).
 */
import { useEffect, useState, useSyncExternalStore, type RefObject } from 'react';
import { SILENCE_HINT_MS, usePracticeStore, waitPractice } from '../../app/practice';
import { useTransportStore } from '../../app/transport';
import type { PitchFrame } from '../../core/pitch';
import { levelOf } from '../../ui';

const subscribeMic = (fn: () => void) => waitPractice.mic.subscribeState(fn);
const micState = () => waitPractice.mic.state;

/** The practice mic's engine state ('idle' | 'starting' | 'running' | 'needsGesture' | 'error' …). */
export function useMicState(): string {
  return useSyncExternalStore(subscribeMic, micState, micState);
}

/** The mic needs the learner (Chờ / Theo nhịp without a running mic): invite, starting, denied or paused. */
export function useMicNeeded(): 'invite' | 'starting' | 'error' | 'paused' | null {
  const state = useMicState();
  const micError = usePracticeStore((s) => s.micError);
  const interrupted = useTransportStore((s) => s.interrupted);
  const live = useTransportStore((s) => s.mode !== 'listen');
  if (!live) return null;
  if (micError || state === 'error') return 'error';
  if (state === 'needsGesture' || interrupted) return 'paused';
  if (state === 'running') return null;
  return state === 'starting' ? 'starting' : 'invite';
}

/** The mic is live for practice: Chờ or Theo nhịp with the mic running. */
export function useMicLive(): boolean {
  const state = useMicState();
  const practice = useTransportStore((s) => s.mode !== 'listen');
  return practice && state === 'running';
}

function setAttr(el: Element | null, name: string, value: string): void {
  if (el && el.getAttribute(name) !== value) el.setAttribute(name, value);
}

const gatedOf = (f: PitchFrame | null): boolean => !f || f.rms < waitPractice.mic.config.gateRms;

/**
 * Writes `data-level` (0–5) and `data-gated` on the meter each animation
 * frame from the latest PitchFrame while `active`; resets it when inactive.
 */
export function useLevelMeter(meter: RefObject<HTMLElement | null>, active: boolean): void {
  useEffect(() => {
    if (!active) return;
    let frame: PitchFrame | null = null;
    const off = waitPractice.mic.pitch.subscribe((f) => {
      frame = f;
    });
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const f: PitchFrame | null = frame;
      setAttr(meter.current, 'data-level', String(f ? levelOf(f.rms) : 0));
      setAttr(meter.current, 'data-gated', String(gatedOf(f)));
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      off();
      setAttr(meter.current, 'data-level', '0');
      setAttr(meter.current, 'data-gated', 'true');
    };
  }, [meter, active]);
}

/**
 * True once nothing above the noise gate has been heard for SILENCE_HINT_MS
 * while `active`; any frame above the gate clears it. React state changes
 * only when the hint flips, never per frame.
 */
export function useSilenceHint(active: boolean): boolean {
  const [silent, setSilent] = useState(false);
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let shown = false;
    const arm = () => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        shown = true;
        setSilent(true);
      }, SILENCE_HINT_MS);
    };
    arm();
    const off = waitPractice.mic.pitch.subscribe((f) => {
      if (gatedOf(f)) return;
      if (shown) {
        shown = false;
        setSilent(false);
      }
      arm();
    });
    return () => {
      if (timer !== null) clearTimeout(timer);
      off();
      setSilent(false);
    };
  }, [active]);
  return active && silent;
}
