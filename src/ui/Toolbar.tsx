import { useEffect, useRef, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react';

export type ToolbarProps = {
  /** Accessible name, e.g. t('song.transport.aria'). */
  label: string;
  className?: string;
  children: ReactNode;
};

const ITEMS = 'button:not([disabled]), [role="button"]:not([aria-disabled="true"])';

/**
 * One `role="toolbar"` with a single tab stop and arrow-key navigation
 * inside it (EXPERIENCE.md → Accessibility Floor). Left/Right (and Up/Down)
 * move focus, Home/End jump to the ends; the last focused item keeps the tab stop.
 */
export function Toolbar({ label, className, children }: ToolbarProps) {
  const ref = useRef<HTMLDivElement>(null);
  const current = useRef(0);

  const items = (): HTMLElement[] => Array.from(ref.current?.querySelectorAll<HTMLElement>(ITEMS) ?? []);

  const sync = () => {
    const all = items();
    if (all.length === 0) return;
    if (current.current >= all.length) current.current = all.length - 1;
    all.forEach((el, i) => (el.tabIndex = i === current.current ? 0 : -1));
  };

  // Children change (a button appears or becomes disabled): keep exactly one tab stop.
  useEffect(() => {
    sync();
  });

  const onFocus = (e: FocusEvent<HTMLDivElement>) => {
    const i = items().indexOf(e.target as HTMLElement);
    if (i >= 0 && i !== current.current) {
      current.current = i;
      sync();
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const all = items();
    if (all.length === 0) return;
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (current.current + 1) % all.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (current.current - 1 + all.length) % all.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = all.length - 1;
    if (next === null) return;
    e.preventDefault();
    current.current = next;
    sync();
    all[next].focus();
  };

  return (
    <div ref={ref} role="toolbar" aria-label={label} aria-orientation="horizontal" className={className} onKeyDown={onKeyDown} onFocus={onFocus}>
      {children}
    </div>
  );
}
