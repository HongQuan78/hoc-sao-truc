import { useId, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ReactNode } from 'react';

/** DESIGN.md → button-*: one ink `primary` per surface; jade `accent` only for a hovered card action. */
export type ButtonVariant = 'primary' | 'primary-lg' | 'accent' | 'secondary' | 'ghost' | 'destructive' | 'link';

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

export function buttonClass(variant: ButtonVariant, className?: string): string {
  return cx('button', `button--${variant}`, variant === 'primary-lg' && 'button--primary', className);
}

export type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> & {
  variant?: ButtonVariant;
  type?: 'button' | 'submit' | 'reset';
  /** Optional leading icon. */
  icon?: ReactNode;
  /**
   * Why the button is disabled. Shown as visible text next to it and wired by
   * `aria-describedby` (DESIGN.md: a disabled button always shows its reason).
   * Only rendered while `disabled`.
   */
  disabledReason?: string;
  /**
   * Working on it: a spinner replaces the label at the same width, and
   * `busyLabel` is read out. The button keeps focus (`aria-disabled`, not
   * `disabled`); the caller ignores presses meanwhile.
   */
  busy?: boolean;
  busyLabel?: string;
};

export function Button({ variant = 'secondary', type = 'button', icon, disabledReason, busy = false, busyLabel, className, children, ...rest }: ButtonProps) {
  const reasonId = useId();
  const showReason = Boolean(rest.disabled && disabledReason);
  const describedBy = cx(rest['aria-describedby'], showReason && reasonId) || undefined;
  const button = (
    <button {...rest} type={type} className={buttonClass(variant, className)} aria-describedby={describedBy} data-busy={busy || undefined} aria-disabled={busy || undefined}>
      {busy ? (
        <>
          <span className="button__hidden-label" aria-hidden="true">
            {icon}
            {children}
          </span>
          <span className="button__spinner" aria-hidden="true" />
          <span className="visually-hidden">{busyLabel}</span>
        </>
      ) : (
        <>
          {icon}
          {children}
        </>
      )}
    </button>
  );
  if (!showReason) return button;
  return (
    <span className="button-field">
      {button}
      <span id={reasonId} className="button-field__reason">
        {disabledReason}
      </span>
    </span>
  );
}

export type ButtonLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  variant?: ButtonVariant;
  icon?: ReactNode;
};

/** A link styled as a button. Never underlined (DESIGN.md → Buttons). */
export function ButtonLink({ variant = 'secondary', icon, className, children, ...rest }: ButtonLinkProps) {
  return (
    <a {...rest} className={buttonClass(variant, className)}>
      {icon}
      {children}
    </a>
  );
}

type IconButtonBase = {
  /** Accessible name and tooltip (required: the button has no visible text). */
  label: string;
  /** The 16px icon. */
  children: ReactNode;
  /** 1px outline-variant border (the sub-header back button). */
  bordered?: boolean;
  className?: string;
};

export type IconButtonProps = IconButtonBase &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'children' | 'aria-label'> & { href?: undefined };
export type IconLinkProps = IconButtonBase & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'children' | 'aria-label'> & { href: string };

/** A 32px square icon button (DESIGN.md → icon-button). With `href` it renders a link. */
export function IconButton(props: IconButtonProps | IconLinkProps) {
  const cls = cx('icon-button', props.bordered && 'icon-button--bordered', props.className);
  if (props.href !== undefined) {
    const { label, children, bordered: _b, className: _c, ...rest } = props;
    return (
      <a {...rest} className={cls} aria-label={label} title={label}>
        {children}
      </a>
    );
  }
  const { label, children, bordered: _b, className: _c, ...rest } = props;
  return (
    <button {...rest} type="button" className={cls} aria-label={label} title={label}>
      {children}
    </button>
  );
}
