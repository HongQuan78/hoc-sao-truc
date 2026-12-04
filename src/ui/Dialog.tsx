import { useEffect, useId, useRef, type ReactNode } from 'react';
import { CloseIcon } from './icons';

export type DialogProps = {
  /** Visible heading, also the dialog's accessible name. */
  title: string;
  /** Accessible label of the ✕ button, e.g. t('import.close'). */
  closeLabel: string;
  /** Esc and the ✕ button call this. A backdrop click does not (it would discard work in progress) unless `closeOnBackdrop`. */
  onClose: () => void;
  /** Opt in: a click on the backdrop outside the box also closes it (for read-only popovers such as "Vì sao?"). */
  closeOnBackdrop?: boolean;
  children: ReactNode;
  /** `sheet` slides up from the bottom (the Results sheet); `dialog` is centred. */
  variant?: 'dialog' | 'sheet';
  /** Test hook on the dialog box. */
  testId?: string;
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * A modal dialog or bottom sheet (EXPERIENCE.md: at most one level of dialogs or sheets). Mount it to
 * open it and unmount it to close it. While open, keys are handled on the
 * document, so Esc and the Tab trap keep working even when the focused
 * element inside unmounts and focus falls to <body>; on close, focus returns
 * to whatever opened it.
 */
export function Dialog({ title, closeLabel, onClose, children, variant = 'dialog', testId, closeOnBackdrop = false }: DialogProps) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const box = ref.current;
    (box?.querySelector<HTMLElement>(FOCUSABLE) ?? box)?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !box) return;
      const items = Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE));
      const active = document.activeElement;
      const outside = !box.contains(active);
      if (items.length === 0) {
        e.preventDefault();
        box.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (active === first || outside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || outside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  return (
    <div
      className={variant === 'sheet' ? 'dialog-backdrop dialog-backdrop--sheet' : 'dialog-backdrop'}
      onClick={
        closeOnBackdrop
          ? (e) => {
              if (e.target === e.currentTarget) onClose();
            }
          : undefined
      }
      data-testid={testId ? `${testId}-backdrop` : undefined}
    >
      <div
        ref={ref}
        className={variant === 'sheet' ? 'dialog dialog--sheet' : 'dialog'}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-testid={testId}
      >
        <div className="dialog__header">
          <h2 id={titleId} className="type-headline-md">
            {title}
          </h2>
          <button type="button" className="icon-button" aria-label={closeLabel} title={closeLabel} onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        <div className="dialog__body">{children}</div>
      </div>
    </div>
  );
}
