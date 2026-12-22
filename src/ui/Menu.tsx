import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { MoreIcon } from './icons';

export type MenuItem = {
  id: string;
  label: string;
  onSelect: () => void;
  /** `destructive` items use the wrong-text colour (DESIGN.md → menu). */
  tone?: 'default' | 'destructive';
  disabled?: boolean;
  /** A divider above this item. */
  separated?: boolean;
};

export type MenuProps = {
  /** Accessible name and tooltip of the ⋯ button ("Thêm tuỳ chọn"). */
  label: string;
  items: readonly MenuItem[];
  /** Which edge of the button the list lines up with. */
  align?: 'start' | 'end';
  /** Replaces the ⋯ icon. */
  icon?: ReactNode;
  /** Replaces the button's `icon-button` class (the account avatar). */
  buttonClassName?: string;
  /** Tooltip of the button when it says more than the label. */
  tooltip?: string;
  /** Lines above the items (the account's name and email). Not an item: put what matters in `label` too. */
  header?: ReactNode;
  testId?: string;
};

/**
 * The ⋯ menu button (DESIGN.md → menu). Enter, Space or ArrowDown opens it and
 * focuses the first item; arrows, Home and End move; Esc, Tab or a click
 * outside closes it and Esc returns focus to the button. Clicks never
 * propagate, so a menu inside a linked card never opens the card.
 */
export function Menu({ label, items, align = 'end', icon, buttonClassName = 'icon-button', tooltip, header, testId }: MenuProps) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const pendingFocus = useRef<'first' | 'last' | null>(null);
  const enabled = items.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i >= 0);

  const focusItem = (index: number | undefined) => {
    if (index !== undefined) itemRefs.current[index]?.focus();
  };

  const openMenu = (focus: 'first' | 'last') => {
    pendingFocus.current = focus;
    setOpen(true);
  };

  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) button.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    if (pendingFocus.current) {
      focusItem(pendingFocus.current === 'first' ? enabled[0] : enabled[enabled.length - 1]);
      pendingFocus.current = null;
    }
    const onPointerDown = (e: PointerEvent | MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  const onButtonKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openMenu('first');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      openMenu('last');
    }
  };

  const onMenuKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const current = itemRefs.current.findIndex((el) => el === document.activeElement);
    const at = enabled.indexOf(current);
    let next: number | undefined;
    if (e.key === 'ArrowDown') next = enabled[(at + 1) % enabled.length];
    else if (e.key === 'ArrowUp') next = enabled[at <= 0 ? enabled.length - 1 : at - 1];
    else if (e.key === 'Home') next = enabled[0];
    else if (e.key === 'End') next = enabled[enabled.length - 1];
    else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
      return;
    } else if (e.key === 'Tab') {
      close(false);
      return;
    } else return;
    e.preventDefault();
    focusItem(next);
  };

  return (
    <div
      ref={root}
      className="menu"
      data-align={align}
      data-testid={testId}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        ref={button}
        type="button"
        className={buttonClassName}
        aria-label={label}
        title={tooltip ?? label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={(e) => {
          e.preventDefault();
          if (open) close(false);
          else openMenu('first');
        }}
        onKeyDown={onButtonKeyDown}
      >
        {icon ?? <MoreIcon />}
      </button>
      {open && (
        <ul id={menuId} role="menu" aria-label={label} className="menu__list" onKeyDown={onMenuKeyDown}>
          {header && (
            <li role="none" className="menu__header">
              {header}
            </li>
          )}
          {items.map((it, i) => (
            <li key={it.id} role="none" className={it.separated ? 'menu__separated' : undefined}>
              <button
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className="menu__item"
                data-tone={it.tone ?? 'default'}
                disabled={it.disabled}
                onClick={(e) => {
                  e.preventDefault();
                  close(true);
                  it.onSelect();
                }}
              >
                {it.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
