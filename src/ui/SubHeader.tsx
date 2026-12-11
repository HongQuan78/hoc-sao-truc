import type { ReactNode } from 'react';
import { IconButton } from './Button';
import { BackIcon } from './icons';

export type SubHeaderProps = {
  /** Where the bordered back button goes, and its accessible name (t('nav.back')). */
  back: { href: string; label: string };
  /** Optional overline breadcrumb ("Bài nhạc / Bài mẫu"). */
  crumbs?: ReactNode;
  /** The surface title (headline-md, the page's h1); a skeleton while the surface loads. */
  title: ReactNode;
  /** Optional tag row (origin, key, time, tempo, difficulty). */
  tags?: ReactNode;
  /** Right-aligned slot (shortcut hint, panel toggle). */
  actions?: ReactNode;
};

/** The 76px workspace sub-header (DESIGN.md → sub-header). */
export function SubHeader({ back, crumbs, title, tags, actions }: SubHeaderProps) {
  return (
    <div className="sub-header">
      <IconButton href={back.href} label={back.label} bordered>
        <BackIcon />
      </IconButton>
      <div className="sub-header__heading">
        {crumbs && <p className="sub-header__crumbs">{crumbs}</p>}
        <h1 className="sub-header__title">{title}</h1>
      </div>
      {tags && <div className="sub-header__tags">{tags}</div>}
      {actions && <div className="sub-header__actions">{actions}</div>}
    </div>
  );
}
