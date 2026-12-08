import type { Ref } from 'react';

/** Bars in the meter (EXPERIENCE.md → Listening state). */
export const LEVEL_BARS = 5;

/** Quietest level that lights a bar (−60 dBFS) and the span the 5 bars cover up to 0 dBFS. */
const FLOOR_DB = -60;

/**
 * Bars lit (0–5) for a frame RMS, on a dB scale so quiet breath still moves
 * the meter: −60 dBFS → 0, each bar ≈ 12 dB, full scale → 5.
 */
export function levelOf(rms: number): number {
  if (!(rms > 0)) return 0;
  const db = 20 * Math.log10(rms);
  const level = Math.round(((db - FLOOR_DB) / -FLOOR_DB) * LEVEL_BARS);
  return Math.max(0, Math.min(LEVEL_BARS, level));
}

export type LevelMeterProps = {
  /**
   * The meter root: its owner writes `data-level` (0–5) and `data-gated`
   * ("true" below the noise gate) per frame through this ref, never React state (AD-3).
   */
  rootRef?: Ref<HTMLSpanElement>;
};

/**
 * Five-bar mic level meter (DESIGN.md → level meter). Lit bars are jade, or
 * faint grey while the input is below the noise gate. Decorative: the owner
 * says "Đang nghe" in words next to it.
 */
export function LevelMeter({ rootRef }: LevelMeterProps) {
  return (
    <span className="level-meter" ref={rootRef} aria-hidden="true" data-level="0" data-gated="true" data-testid="level-meter">
      {Array.from({ length: LEVEL_BARS }, (_, i) => (
        <span key={i} className="level-meter__bar" />
      ))}
    </span>
  );
}
