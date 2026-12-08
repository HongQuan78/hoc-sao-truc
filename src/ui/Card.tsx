import type { ReactNode } from 'react';

type CardBase = {
  children: ReactNode;
  /** Element to render (`li` inside a list). */
  as?: 'div' | 'article' | 'li' | 'section';
  className?: string;
  testId?: string;
};

export type CardProps =
  | (CardBase & { href?: undefined; linkLabel?: undefined })
  | (CardBase & {
      /**
       * Makes the whole card one target: a stretched link covers the card, while
       * buttons, links and menus inside stay above it and keep their own clicks
       * (DESIGN.md → song-card).
       */
      href: string;
      /** Accessible name of the stretched link (usually the card's title). */
      linkLabel: string;
    });

/** A flat, bordered card (DESIGN.md: cards are flat at rest; level 2 lift on hover when linked). */
export function Card({ children, as: Tag = 'div', href, linkLabel, className, testId }: CardProps) {
  const linked = href !== undefined;
  return (
    <Tag className={['ui-card', linked && 'ui-card--linked', className].filter(Boolean).join(' ')} data-testid={testId}>
      {linked && (
        <a className="ui-card__link" href={href}>
          <span className="visually-hidden">{linkLabel}</span>
        </a>
      )}
      {children}
    </Tag>
  );
}
