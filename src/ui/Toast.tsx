import { useEffect, useRef, type ReactNode } from 'react';
import { CloseIcon } from './icons';

export const TOAST_DURATION_MS = 5000;

export type ToastProps = {
  message: string;
  /** At most one text action ("Mở bài", "Tải lại"). Running it also dismisses the toast. */
  action?: { label: string; onAction: () => void } | null;
  /** Accessible name of the ✕ button (t('shell.toastDismiss')). */
  dismissLabel: string;
  onDismiss: () => void;
  /** Auto-dismiss delay; paused while hovered or focused. */
  duration?: number;
};

/**
 * One toast (DESIGN.md → toast): an ink bar with one sentence, at most one
 * action and a ✕. It dismisses itself after 5s; the countdown pauses while
 * the pointer is over it or focus is inside it, and resumes with the time left.
 */
export function Toast({ message, action, dismissLabel, onDismiss, duration = TOAST_DURATION_MS }: ToastProps) {
  const onDismissRef = useRef(onDismiss);
  const root = useRef<HTMLDivElement>(null);
  const remaining = useRef(duration);
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hovered = useRef(false);
  const focused = useRef(false);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  /** Unmounting with focus inside would drop it to <body>: hand it to main first. */
  const dismiss = () => {
    if (root.current?.contains(document.activeElement)) document.getElementById('main')?.focus();
    onDismissRef.current();
  };

  const pause = () => {
    if (timer.current === null) return;
    clearTimeout(timer.current);
    timer.current = null;
    remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt.current));
  };
  const resume = () => {
    if (timer.current !== null || hovered.current || focused.current) return;
    startedAt.current = Date.now();
    timer.current = setTimeout(dismiss, remaining.current);
  };

  useEffect(() => {
    resume();
    return () => {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
    };
    // The countdown starts once per mounted toast (the host keys it by id).
  }, []);

  return (
    <div
      ref={root}
      className="toast"
      onMouseEnter={() => {
        hovered.current = true;
        pause();
      }}
      onMouseLeave={() => {
        hovered.current = false;
        resume();
      }}
      onFocus={() => {
        focused.current = true;
        pause();
      }}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        focused.current = false;
        resume();
      }}
    >
      <p className="toast__message">{message}</p>
      {action && (
        <button
          type="button"
          className="toast__action"
          onClick={() => {
            action.onAction();
            dismiss();
          }}
        >
          {action.label}
        </button>
      )}
      <button type="button" className="toast__close" aria-label={dismissLabel} title={dismissLabel} onClick={dismiss}>
        <CloseIcon />
      </button>
    </div>
  );
}

/**
 * The polite live region toasts appear in, bottom-centre. It stays mounted
 * so screen readers announce each toast as it is inserted.
 */
export function ToastViewport({ children }: { children?: ReactNode }) {
  return (
    <div className="toast-viewport" role="status" aria-live="polite">
      {children}
    </div>
  );
}
