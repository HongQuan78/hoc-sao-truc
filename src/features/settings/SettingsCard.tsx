import type { ReactNode } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import type { AppError } from '../../core/errors';

/** A Settings section card: heading, controls, and the last failed write's notice. */
export function SettingsCard({
  id,
  title,
  error,
  children,
}: {
  id: string;
  title: string;
  error: AppError | null;
  children: ReactNode;
}) {
  return (
    <section className="stack" aria-labelledby={`${id}-title`} data-testid={id}>
      <h2 id={`${id}-title`} className="type-headline-md">
        {title}
      </h2>
      {children}
      {error && <ErrorNotice error={error} />}
    </section>
  );
}

export type ChoiceOption<T extends string> = { value: T; label: string };

/** One-of choices as `aria-pressed` buttons under a legend (Đô Rê Mi · C D E · Tắt and the like). */
export function ChoiceGroup<T extends string>({
  legend,
  options,
  value,
  onPick,
}: {
  legend: string;
  options: readonly ChoiceOption<T>[];
  value: T;
  onPick: (value: T) => void;
}) {
  return (
    <fieldset className="choice-group">
      <legend className="type-label">{legend}</legend>
      {options.map((o) => (
        <button key={o.value} type="button" className="choice" aria-pressed={value === o.value} onClick={() => onPick(o.value)}>
          {o.label}
        </button>
      ))}
    </fieldset>
  );
}

/** An on/off setting as one `aria-pressed` button. */
export function Toggle({ label, on, onToggle }: { label: string; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="choice" aria-pressed={on} onClick={onToggle}>
      {label}
    </button>
  );
}
