/**
 * Form behaviour shared by the account forms (EXPERIENCE.md → Auth form):
 * errors show inline after a field is left or the form is submitted, a failed
 * submit moves focus to the first invalid field, and only one submit runs at a time.
 */
import { useMemo, useRef, useState, type FocusEvent, type FormEvent, type RefObject } from 'react';
import { isValidDisplayName, isValidEmail, isValidPassword } from '../../core/api/auth';

/** A catalog key saying what is wrong, or null. */
export type Rule = (value: string) => string | null;

export const emailRule: Rule = (v) => (isValidEmail(v.trim()) ? null : 'auth.field.emailInvalid');
export const nameRule: Rule = (v) => (isValidDisplayName(v) ? null : 'auth.field.nameInvalid');
/** Choosing a password. */
export const newPasswordRule: Rule = (v) => (isValidPassword(v) ? null : 'auth.field.passwordInvalid');
/** Typing an existing one: the server decides whether it is right. */
export const passwordRule: Rule = (v) => (v === '' ? 'auth.field.passwordMissing' : null);

export type FieldBinding = {
  value: string;
  onChange: (value: string) => void;
  onBlur: (e: FocusEvent<HTMLInputElement>) => void;
  inputRef: RefObject<HTMLInputElement | null>;
};

export type Form<K extends string> = {
  values: Record<K, string>;
  /** Catalog key of each field's error. */
  errors: Partial<Record<K, string>>;
  busy: boolean;
  bind: (name: K) => FieldBinding;
  /** Validates one field now; on failure shows its error and focuses it. */
  check: (name: K) => boolean;
  focus: (name: K) => void;
  /** Shows a server refusal on a field and focuses it. */
  fail: (name: K, messageKey: string) => void;
  onSubmit: (e: FormEvent) => void;
};

/** `rules` lists the fields in screen order. `submit` runs with valid values only. */
export function useForm<K extends string>(rules: Record<K, Rule>, submit: (values: Record<K, string>) => Promise<void>, initial?: Partial<Record<K, string>>): Form<K> {
  const names = Object.keys(rules) as K[];
  const refs = useMemo(() => Object.fromEntries(names.map((n) => [n, { current: null }])) as Record<K, RefObject<HTMLInputElement | null>>, []);
  const [values, setValues] = useState(() => Object.fromEntries(names.map((n) => [n, initial?.[n] ?? ''])) as Record<K, string>);
  const [errors, setErrors] = useState<Partial<Record<K, string>>>({});
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const setError = (name: K, message: string | null) =>
    setErrors(({ [name]: _old, ...rest }) => (message === null ? rest : { ...rest, [name]: message }) as Partial<Record<K, string>>);
  const focus = (name: K) => refs[name].current?.focus();

  return {
    values,
    errors,
    busy,
    focus,
    bind: (name) => ({
      value: values[name],
      inputRef: refs[name],
      onChange: (value) => {
        setValues((v) => ({ ...v, [name]: value }));
        // An error goes away while it is being fixed; the next blur or submit checks again.
        setError(name, null);
      },
      onBlur: (e) => {
        // Leaving an untouched field says nothing. Nor does a press on a button or link:
        // an error appearing then would move it from under the pointer.
        if (e.target.value === '' || e.relatedTarget instanceof HTMLButtonElement || e.relatedTarget instanceof HTMLAnchorElement) return;
        setError(name, rules[name](e.target.value));
      },
    }),
    check: (name) => {
      const message = rules[name](values[name]);
      setError(name, message);
      if (message !== null) focus(name);
      return message === null;
    },
    fail: (name, messageKey) => {
      setError(name, messageKey);
      focus(name);
    },
    onSubmit: (e) => {
      e.preventDefault();
      if (running.current) return;
      const found = names.map((n) => [n, rules[n](values[n])] as const).filter(([, message]) => message !== null);
      setErrors(Object.fromEntries(found) as Partial<Record<K, string>>);
      if (found.length > 0) {
        focus(found[0][0]);
        return;
      }
      running.current = true;
      setBusy(true);
      void submit(values).finally(() => {
        running.current = false;
        setBusy(false);
      });
    },
  };
}
