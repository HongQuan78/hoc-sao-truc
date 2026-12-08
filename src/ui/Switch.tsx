import { useId } from 'react';

export type SwitchProps = {
  /** Visible label; also the switch's accessible name. */
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Optional one line of help text, wired by `aria-describedby`. */
  description?: string;
  disabled?: boolean;
  testId?: string;
};

/** An on/off setting (DESIGN.md → switch): a 36×21 track, jade when on. */
export function Switch({ label, checked, onChange, description, disabled, testId }: SwitchProps) {
  const labelId = useId();
  const helpId = useId();
  return (
    <div className="switch-field">
      <div className="switch-field__text">
        <span id={labelId} className="switch-field__label">
          {label}
        </span>
        {description && (
          <span id={helpId} className="switch-field__help">
            {description}
          </span>
        )}
      </div>
      <button
        type="button"
        role="switch"
        className="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={description ? helpId : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        data-testid={testId}
      >
        <span className="switch__knob" />
      </button>
    </div>
  );
}
