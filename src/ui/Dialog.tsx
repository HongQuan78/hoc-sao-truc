import { useId, useRef, type ReactNode, type RefObject } from 'react';
import { IconButton } from './Button';
import { CloseIcon } from './icons';
import { useModalFocus } from './use-modal-focus';

export type DialogProps = {
  /** Visible heading (headline-md), also the dialog's accessible name. */
  title: string;
  /** Accessible label of the ✕ button, e.g. t('import.close'). */
  closeLabel: string;
  /** Esc and the ✕ button call this. A backdrop click does not (it would discard work in progress) unless `closeOnBackdrop`. */
  onClose: () => void;
  /** Opt in: a click on the backdrop outside the box also closes it. */
  closeOnBackdrop?: boolean;
  children: ReactNode;
  /** Actions row on surface-sunken, aligned right: secondary then primary, or ghost "Huỷ" then destructive "Xoá". */
  footer?: ReactNode;
  /** Extra header content between the title and the ✕ (tags, a keyboard hint). */
  meta?: ReactNode;
  /**
   * What takes focus on open. Destructive dialogs point it at "Huỷ" (EXPERIENCE.md);
   * by default the first focusable element (the ✕ button) does.
   */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Where focus goes on close; by default whatever opened it. */
  returnFocus?: () => HTMLElement | null;
  /** `sheet` slides up from the bottom (the Results sheet); `dialog` is centred. */
  variant?: 'dialog' | 'sheet';
  /** Extra class on the dialog box (a surface's own size). */
  className?: string;
  /** Test hook on the dialog box. */
  testId?: string;
};

/**
 * A modal dialog or bottom sheet (DESIGN.md → dialog; EXPERIENCE.md: at most
 * one level of dialogs or sheets). Mount it to open it and unmount it to
 * close it. Focus, Esc and the Tab trap: `useModalFocus`.
 */
export function Dialog({
  title,
  closeLabel,
  onClose,
  children,
  footer,
  meta,
  initialFocusRef,
  returnFocus,
  variant = 'dialog',
  className,
  testId,
  closeOnBackdrop = false,
}: DialogProps) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  useModalFocus(ref, onClose, { initialFocusRef, returnFocus });

  const boxClass = [variant === 'sheet' ? 'dialog dialog--sheet' : 'dialog', className].filter(Boolean).join(' ');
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
      <div ref={ref} className={boxClass} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} data-testid={testId}>
        <div className="dialog__header">
          <h2 id={titleId} className="dialog__title">
            {title}
          </h2>
          {meta && <div className="dialog__meta">{meta}</div>}
          <IconButton label={closeLabel} onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </div>
        <div className="dialog__body">{children}</div>
        {footer && <div className="dialog__footer">{footer}</div>}
      </div>
    </div>
  );
}
