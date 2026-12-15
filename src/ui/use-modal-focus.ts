import { useEffect, useRef, type RefObject } from 'react';

export const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export type ModalFocusOptions = {
  /** What takes focus on open; by default the first focusable element, else the box. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Where focus goes on close; by default whatever was focused when it opened. */
  returnFocus?: () => HTMLElement | null;
};

/**
 * The shared modal behaviour of `Dialog` and `Popover`: focus moves inside on
 * open; while open, keys are handled on the document, so Esc and the Tab trap
 * keep working even when the focused element inside unmounts and focus falls
 * to <body>; on close, focus returns to the opener (or `returnFocus`).
 */
export function useModalFocus(box: RefObject<HTMLElement | null>, onClose: () => void, { initialFocusRef, returnFocus }: ModalFocusOptions = {}): void {
  const onCloseRef = useRef(onClose);
  const initialFocus = useRef(initialFocusRef);
  const returnTo = useRef(returnFocus);

  useEffect(() => {
    onCloseRef.current = onClose;
    returnTo.current = returnFocus;
  }, [onClose, returnFocus]);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const el = box.current;
    (initialFocus.current?.current ?? el?.querySelector<HTMLElement>(FOCUSABLE) ?? el)?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !el) return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE));
      const active = document.activeElement;
      const outside = !el.contains(active);
      if (items.length === 0) {
        e.preventDefault();
        el.focus();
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
      const target = returnTo.current?.() ?? opener;
      if (target?.isConnected) target.focus();
    };
    // Mount-only (`box` is a stable ref): the box opens once and closes by unmounting.
  }, [box]);
}
