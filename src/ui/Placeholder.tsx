import type { ReactNode } from 'react';

export type PlaceholderProps = {
  title: string;
  blurb: string;
  children?: ReactNode;
};

/** Temporary screen body: a title and a short i18n blurb. */
export function Placeholder({ title, blurb, children }: PlaceholderProps) {
  return (
    <section className="placeholder">
      <h1 className="type-headline-lg">{title}</h1>
      <p className="type-body-lg placeholder__blurb">{blurb}</p>
      {children}
    </section>
  );
}
