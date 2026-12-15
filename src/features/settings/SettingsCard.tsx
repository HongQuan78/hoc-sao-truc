import { useId, type ReactNode } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import type { AppError } from '../../core/errors';

/**
 * A Settings section (key-settings mock): a jade icon tile and the h2, then one
 * white hairline card of rows, with the last failed write's notice at its foot.
 * `id` is the scroll target of the section index and `?section=` links; the
 * heading takes focus when the index or a deep link lands on it.
 */
export function SettingsSection({
  id,
  title,
  icon,
  error = null,
  testId,
  children,
}: {
  id: string;
  title: string;
  icon: ReactNode;
  error?: AppError | null;
  testId?: string;
  children: ReactNode;
}) {
  const headingId = `${id}-title`;
  return (
    <section id={id} className="settings-section" aria-labelledby={headingId} data-testid={testId}>
      <div className="settings-section__head">
        <span className="settings-section__icon" aria-hidden="true">
          {icon}
        </span>
        <h2 id={headingId} className="settings-section__title" tabIndex={-1}>
          {title}
        </h2>
      </div>
      <div className="settings-card">
        {children}
        {error && (
          <div className="settings-card__notice">
            <ErrorNotice error={error} />
          </div>
        )}
      </div>
    </section>
  );
}

/** The ids a row's control points at: its label (accessible name) and its help line (description). */
export type RowIds = { labelId: string; helpId: string | undefined };

/**
 * One Settings row: a label, one help line and exactly one control on the
 * right (`stacked` puts a wide control under the text). The label is an h3, so
 * a screen reader can walk the rows by heading; a row nested in a list item
 * passes `labelAs="span"`.
 */
export function SettingsRow({
  label,
  help,
  control,
  children,
  stacked = false,
  labelAs: Label = 'h3',
  testId,
}: {
  label: ReactNode;
  help?: ReactNode;
  control?: (ids: RowIds) => ReactNode;
  /** Extra content under the help line (a status line, a notice). */
  children?: ReactNode;
  stacked?: boolean;
  labelAs?: 'h3' | 'span';
  testId?: string;
}) {
  const labelId = useId();
  const helpId = useId();
  const ids: RowIds = { labelId, helpId: help ? helpId : undefined };
  return (
    <div className={['settings-row', stacked && 'settings-row--stacked'].filter(Boolean).join(' ')} data-testid={testId}>
      <div className="settings-row__text">
        <Label id={labelId} className="settings-row__label">
          {label}
        </Label>
        {help && (
          <p id={helpId} className="settings-row__help">
            {help}
          </p>
        )}
        {children}
      </div>
      {control && <div className="settings-row__control">{control(ids)}</div>}
    </div>
  );
}

export type ChoiceOption<T extends string> = { value: T; label: string };

/**
 * One-of choices as a segmented track of `aria-pressed` buttons (Đô Rê Mi ·
 * C D E · Tắt and the like), named by the row's label.
 */
export function ChoiceGroup<T extends string>({
  ids,
  options,
  value,
  onPick,
}: {
  ids: RowIds;
  options: readonly ChoiceOption<T>[];
  value: T;
  onPick: (value: T) => void;
}) {
  return (
    <div
      role="group"
      className="settings-seg"
      aria-labelledby={ids.labelId}
      aria-describedby={ids.helpId}
    >
      {options.map((o) => (
        <button key={o.value} type="button" className="settings-seg__option" aria-pressed={value === o.value} onClick={() => onPick(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** An on/off setting: one `aria-pressed` button drawn as a switch, named by the row's label. */
export function Toggle({ ids, on, onToggle }: { ids: RowIds; on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="settings-switch"
      aria-pressed={on}
      aria-labelledby={ids.labelId}
      aria-describedby={ids.helpId}
      onClick={onToggle}
    >
      <span className="settings-switch__knob" aria-hidden="true" />
    </button>
  );
}

/** Stepper glyphs; the buttons' accessible names come from the catalog. */
const MINUS = '−';
const PLUS = '+';

/** A − value + stepper (A4, noise gate): bordered, the value in tabular numerals. */
export function Stepper({
  value,
  downLabel,
  upLabel,
  canDown,
  canUp,
  onStep,
  valueTestId,
  valueLabelledBy,
}: {
  value: ReactNode;
  downLabel: string;
  upLabel: string;
  canDown: boolean;
  canUp: boolean;
  onStep: (dir: -1 | 1) => void;
  valueTestId?: string;
  valueLabelledBy?: string;
}) {
  return (
    <span className="settings-stepper">
      <button type="button" className="settings-stepper__button" aria-label={downLabel} disabled={!canDown} onClick={() => onStep(-1)}>
        {MINUS}
      </button>
      <output className="settings-stepper__value" aria-labelledby={valueLabelledBy} data-testid={valueTestId}>
        {value}
      </output>
      <button type="button" className="settings-stepper__button" aria-label={upLabel} disabled={!canUp} onClick={() => onStep(1)}>
        {PLUS}
      </button>
    </span>
  );
}
