import { useLayoutEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Class of the empty end slot the `lockup` top bar renders. */
export const TOP_BAR_SLOT_CLASS = 'app-top-bar__slot';

/**
 * Portals its children into the lockup top bar's end slot, so a screen (Setup)
 * can own the bar's content while the bar stays the one `banner` landmark.
 * Renders nothing when there is no slot on the page.
 */
export function TopBarSlot({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<Element | null>(null);
  useLayoutEffect(() => {
    setSlot(document.querySelector(`.${TOP_BAR_SLOT_CLASS}`));
  }, []);
  return slot ? createPortal(children, slot) : null;
}
