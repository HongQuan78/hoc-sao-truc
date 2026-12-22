import { useId, useState, type FocusEvent, type ReactNode, type RefObject } from 'react';
import { AlertIcon, EyeIcon, EyeOffIcon } from './icons';

export type TextFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: (e: FocusEvent<HTMLInputElement>) => void;
  type?: 'text' | 'email' | 'password';
  /** The form field name and `autocomplete` token, so password managers fill it. */
  name: string;
  autoComplete: string;
  /** What is wrong: a red border and this message under the field, linked by `aria-describedby`. */
  error?: string | null;
  /** Red border without a message of its own (the message is under another field, see `describedBy`). */
  invalid?: boolean;
  /** The rule, shown before typing; the error takes its place. */
  hint?: string;
  /** A link opposite the label ("Quên mật khẩu?"). */
  labelEnd?: ReactNode;
  /** Password fields: the labels of the show/hide button. */
  reveal?: { show: string; hide: string };
  /** Ids of more describing text elsewhere. */
  describedBy?: string;
  /** The id of this field's error message, when another field points at it. */
  errorId?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  testId?: string;
};

/** A labelled text field (DESIGN.md → auth-card fields): label above, 44px box, then the hint and the error under it. */
export function TextField({
  label,
  value,
  onChange,
  onBlur,
  type = 'text',
  name,
  autoComplete,
  error,
  invalid = false,
  hint,
  labelEnd,
  reveal,
  describedBy,
  errorId: givenErrorId,
  inputRef,
  testId,
}: TextFieldProps) {
  const id = useId();
  const ownErrorId = useId();
  const hintId = useId();
  const [shown, setShown] = useState(false);
  const errorId = givenErrorId ?? ownErrorId;
  const describing = [error && errorId, hint && !error && hintId, describedBy].filter(Boolean).join(' ') || undefined;
  return (
    <div className="text-field" data-testid={testId}>
      <div className="text-field__head">
        <label className="text-field__label" htmlFor={id}>
          {label}
        </label>
        {labelEnd}
      </div>
      <div className="text-field__box" data-invalid={Boolean(error) || invalid || undefined}>
        <input
          ref={inputRef}
          id={id}
          className="text-field__input"
          type={type === 'password' && shown ? 'text' : type}
          name={name}
          autoComplete={autoComplete}
          autoCapitalize={type === 'text' ? undefined : 'none'}
          spellCheck={type === 'text' ? undefined : false}
          value={value}
          aria-invalid={Boolean(error) || invalid || undefined}
          aria-describedby={describing}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
        />
        {type === 'password' && reveal && (
          <button type="button" className="icon-button text-field__reveal" aria-label={shown ? reveal.hide : reveal.show} title={shown ? reveal.hide : reveal.show} onClick={() => setShown((s) => !s)}>
            {shown ? <EyeOffIcon /> : <EyeIcon />}
          </button>
        )}
      </div>
      {hint && !error && (
        <p id={hintId} className="text-field__hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-field__error">
          <AlertIcon />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
