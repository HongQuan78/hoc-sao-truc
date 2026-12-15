import type { ReactNode } from 'react';
import { MicIcon, MicOffIcon } from './icons';

export type ListeningPillProps = {
  /** "Đang nghe" / "Đã tạm dừng" / "Micro bị chặn", already translated. */
  label: string;
  /** Paused: grey pill, the dot stops pulsing. */
  paused?: boolean;
  /** Blocked: the mic is denied; a struck mic on the wrong-tone container, no dot. */
  blocked?: boolean;
  /** Trailing content inside the pill, e.g. the level meter (Tuner header). */
  children?: ReactNode;
};

/**
 * "Đang nghe" pill (EXPERIENCE.md → Listening state): a mic icon, the word and
 * a pulsing jade dot (no pulse under reduced motion). Shape, word and colour
 * always come together.
 */
export function ListeningPill({ label, paused = false, blocked = false, children }: ListeningPillProps) {
  const state = blocked ? 'blocked' : paused ? 'paused' : 'live';
  return (
    <span className="listening-pill" data-state={state} data-testid="listening-pill">
      {blocked ? <MicOffIcon /> : <MicIcon />}
      <span>{label}</span>
      {!blocked && <span className="listening-pill__dot" aria-hidden="true" />}
      {children}
    </span>
  );
}
