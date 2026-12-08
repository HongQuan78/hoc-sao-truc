import type { HTMLAttributes, ReactNode } from 'react';

export type NoticeTone = 'ok' | 'warn' | 'err';

export type NoticeProps = Omit<HTMLAttributes<HTMLDivElement>, 'title'> & {
  tone: NoticeTone;
  /** Bold first line (what happened). */
  title?: string;
  /** The body (what to do next). */
  children?: ReactNode;
  /** Buttons aligned right. */
  action?: ReactNode;
  /** `bar` is the full-width strip under the top bar; `inline` sits in content. */
  variant?: 'inline' | 'bar';
};

/** The class list of a notice; app/ components (which cannot import ui/) render the same markup with it. */
export const noticeClass = (tone: NoticeTone, variant: 'inline' | 'bar' = 'inline', className?: string): string =>
  ['notice', `notice--${tone}`, `notice--${variant}`, className].filter(Boolean).join(' ');

/**
 * A notice in three tones (key-states-errors mock): a tone icon, a bold title
 * and a body on the tone's container colour, so shape, word and colour always
 * come together. The icon is drawn by CSS (`.notice__icon`), so the markup can
 * be reproduced outside ui/. Pass `role="status"` or `role="alert"` as needed.
 */
export function Notice({ tone, title, children, action, variant = 'inline', className, ...rest }: NoticeProps) {
  return (
    <div {...rest} className={noticeClass(tone, variant, className)}>
      <span className="notice__icon" aria-hidden="true" />
      <div className="notice__text">
        {title && <p className="notice__title">{title}</p>}
        {children}
      </div>
      {action && <div className="notice__actions">{action}</div>}
    </div>
  );
}
