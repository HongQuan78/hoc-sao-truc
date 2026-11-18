import { BackIcon, CloseIcon } from './icons';

export type TopBarProps = {
  href: string;
  /** Accessible label, e.g. t('nav.back'). */
  label: string;
  /** Song shows a back arrow, Lesson shows ✕ (EXPERIENCE.md). */
  variant?: 'back' | 'close';
};

export function TopBar({ href, label, variant = 'back' }: TopBarProps) {
  return (
    <div className="top-bar">
      <a className="icon-button" href={href} aria-label={label} title={label}>
        {variant === 'back' ? <BackIcon /> : <CloseIcon />}
      </a>
    </div>
  );
}
