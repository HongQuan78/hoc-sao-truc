import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';

export type TabItem<V extends string> = {
  value: V;
  /** The visible tab label (also its accessible name). */
  label: string;
  /** The panel shown while this tab is selected. */
  content: ReactNode;
};

export type TabsProps<V extends string> = {
  /** Accessible name of the tablist. */
  label: string;
  tabs: readonly TabItem<V>[];
  value: V;
  onChange: (value: V) => void;
  className?: string;
  /** Optional id prefix (stable ids for aria-controls in tests); defaults to a React id. */
  idPrefix?: string;
};

/**
 * Panel tabs (DESIGN.md → panel-tabs): a `tablist` underlined with a 2px ink
 * indicator. Roving tabindex: only the selected tab is a tab stop; Left /
 * Right (and Home / End) move and select (automatic activation). Every panel
 * stays mounted and the unselected ones are `hidden`, so their state (a
 * loaded history list) survives a switch.
 */
export function Tabs<V extends string>({ label, tabs, value, onChange, className, idPrefix }: TabsProps<V>) {
  const reactId = useId();
  const prefix = idPrefix ?? reactId;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selected = Math.max(
    0,
    tabs.findIndex((tab) => tab.value === value),
  );

  const select = (i: number) => {
    const tab = tabs[i];
    if (!tab) return;
    refs.current[i]?.focus();
    if (tab.value !== value) onChange(tab.value);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    let next: number | null = null;
    if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    if (next === null) return;
    e.preventDefault();
    select(next);
  };

  return (
    <div className={['tabs', className].filter(Boolean).join(' ')}>
      <div role="tablist" aria-label={label} className="tabs__list">
        {tabs.map((tab, i) => (
          <button
            key={tab.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${prefix}-tab-${tab.value}`}
            className="tabs__tab"
            aria-selected={i === selected}
            aria-controls={`${prefix}-panel-${tab.value}`}
            tabIndex={i === selected ? 0 : -1}
            onClick={() => select(i)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab, i) => (
        <div
          key={tab.value}
          role="tabpanel"
          id={`${prefix}-panel-${tab.value}`}
          className="tabs__panel"
          aria-labelledby={`${prefix}-tab-${tab.value}`}
          hidden={i !== selected}
          tabIndex={0}
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
