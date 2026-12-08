import { MicIcon } from './icons';

export type ListeningPillProps = {
  /** "Đang nghe" / "Đã tạm dừng", already translated. */
  label: string;
  /** Paused: grey pill, the dot stops pulsing. */
  paused?: boolean;
};

/**
 * "Đang nghe" pill (EXPERIENCE.md → Listening state): a mic icon, the word and
 * a pulsing jade dot (no pulse under reduced motion). Shape, word and colour
 * always come together.
 */
export function ListeningPill({ label, paused = false }: ListeningPillProps) {
  return (
    <span className="listening-pill" data-state={paused ? 'paused' : 'live'} data-testid="listening-pill">
      <MicIcon />
      <span>{label}</span>
      <span className="listening-pill__dot" aria-hidden="true" />
    </span>
  );
}
