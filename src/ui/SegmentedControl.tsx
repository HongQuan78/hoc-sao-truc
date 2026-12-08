import { useRef, type KeyboardEvent } from 'react';

export type SegmentOption<V extends string> = { value: V; label: string; disabled?: boolean };

export type SegmentedControlProps<V extends string> = {
  /** Accessible name of the radio group. */
  label: string;
  /** 2–4 always-visible options. */
  options: readonly SegmentOption<V>[];
  value: V;
  onChange: (value: V) => void;
  className?: string;
  testId?: string;
};

/**
 * Single choice among 2–4 visible options (DESIGN.md → segmented-control):
 * a `radiogroup` with a roving tabindex; arrow keys, Home and End move and select.
 */
export function SegmentedControl<V extends string>({ label, options, value, onChange, className, testId }: SegmentedControlProps<V>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const enabled = options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0);
  const selected = options.findIndex((o) => o.value === value);
  const tabStop = selected >= 0 && !options[selected].disabled ? selected : (enabled[0] ?? -1);

  const move = (to: number) => {
    const option = options[to];
    if (!option || option.disabled) return;
    refs.current[to]?.focus();
    if (option.value !== value) onChange(option.value);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const at = enabled.indexOf(index);
    let next: number | undefined;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = enabled[(at + 1) % enabled.length];
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = enabled[(at - 1 + enabled.length) % enabled.length];
    else if (e.key === 'Home') next = enabled[0];
    else if (e.key === 'End') next = enabled[enabled.length - 1];
    if (next === undefined) return;
    e.preventDefault();
    move(next);
  };

  return (
    <div role="radiogroup" aria-label={label} className={['segmented', className].filter(Boolean).join(' ')} data-testid={testId}>
      {options.map((o, i) => (
        <button
          key={o.value}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          className="segmented__option"
          aria-checked={o.value === value}
          tabIndex={i === tabStop ? 0 : -1}
          disabled={o.disabled}
          onClick={() => move(i)}
          onKeyDown={(e) => onKeyDown(e, i)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
