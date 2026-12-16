import { useEffect, useRef, type ReactNode } from 'react';
import { AlertIcon, CloseIcon, OfflineIcon, RefreshIcon } from './icons';

export const TOAST_DURATION_MS = 5000;

/** The leading icon tile: jade for an update, neutral for offline, red for a failure. */
export type ToastIconTone = 'update' | 'offline' | 'error';

const TOAST_ICON = { update: RefreshIcon, offline: OfflineIcon, error: AlertIcon } as const;

function ToastGlyph({ tone }: { tone: ToastIconTone }) {
  const Glyph = TOAST_ICON[tone];
  return <Glyph />;
}

export type ToastProps = {
  /** What happened, in one sentence. */
  message: string;
  /** Optional muted second sentence: what to do next. */
  detail?: string;
  /** At most one text action ("Mở bài", "Tải lại"). Running it also dismisses the toast unless it is sticky. */
  action?: { label: string; onAction: () => void } | null;
  /** Accessible name of the ✕ button (t('shell.toastDismiss')). */
  dismissLabel: string;
  /** A visible text dismiss control ("Để sau") in place of the ✕. */
  dismissText?: string;
  onDismiss: () => void;
  /** Auto-dismiss delay; paused while hovered or focused. */
  duration?: number;
  /** No countdown, and the action leaves it open: its owner dismisses it. */
  sticky?: boolean;
  /** Leading icon tile; none when absent. */
  icon?: ToastIconTone;
};

/**
 * One toast (DESIGN.md → toast; key-states-errors mock): the dock's ink
 * material with an optional icon tile, one sentence (plus a muted next step),
 * at most one action and a dismiss control. It dismisses itself after 5s; the
 * countdown pauses while the pointer is over it or focus is inside it, and
 * resumes with the time left. A sticky toast has no countdown.
 */
export function Toast({ message, detail, action, dismissLabel, dismissText, onDismiss, duration = TOAST_DURATION_MS, sticky = false, icon }: ToastProps) {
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
    if (sticky || timer.current !== null || hovered.current || focused.current) return;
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
      data-sticky={sticky || undefined}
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
      {icon && (
        <span className="toast__icon" data-tone={icon} aria-hidden="true">
          <ToastGlyph tone={icon} />
        </span>
      )}
      <p className="toast__message">
        {message}
        {detail && <span className="toast__detail">{detail}</span>}
      </p>
      <span className="toast__controls">
        {dismissText && (
          <button type="button" className="toast__later" onClick={dismiss}>
            {dismissText}
          </button>
        )}
        {action && (
          <button
            type="button"
            className="toast__action"
            data-tone={icon === 'update' ? 'accent' : undefined}
            onClick={() => {
              action.onAction();
              if (!sticky) dismiss();
            }}
          >
            {action.label}
          </button>
        )}
        {!dismissText && (
          <button type="button" className="toast__close" aria-label={dismissLabel} title={dismissLabel} onClick={dismiss}>
            <CloseIcon />
          </button>
        )}
      </span>
    </div>
  );
}

/**
 * The polite live region toasts appear in, bottom-centre (just above the dock
 * on Song). It stays mounted so screen readers announce each toast as it is inserted.
 */
export function ToastViewport({ children }: { children?: ReactNode }) {
  return (
    <div className="toast-viewport" role="status" aria-live="polite">
      {children}
    </div>
  );
}
