import { IconButton } from './Button';
import { BackIcon, CloseIcon } from './icons';

export type BackLinkProps = {
  href: string;
  /** Accessible label, e.g. t('nav.back'). */
  label: string;
  /** A back arrow, or ✕ for the Lesson bar (EXPERIENCE.md). */
  variant?: 'back' | 'close';
};

/** A single back / ✕ link in its own bar (the Lesson bar until story 32 redraws it). */
export function BackLink({ href, label, variant = 'back' }: BackLinkProps) {
  return (
    <div className="back-link">
      <IconButton href={href} label={label}>
        {variant === 'back' ? <BackIcon /> : <CloseIcon />}
      </IconButton>
    </div>
  );
}
