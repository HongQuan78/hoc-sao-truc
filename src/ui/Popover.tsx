import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { IconButton } from './Button';
import { CloseIcon } from './icons';
import { useModalFocus } from './use-modal-focus';

export type AnchorRect = { top: number; bottom: number; left: number; right: number };
export type PopoverPlacement = 'below' | 'above' | 'center';
export type PopoverPosition = {
  top: number;
  left: number;
  placement: PopoverPlacement;
  arrowX: number;
  /** The box width: the asked width, narrowed to the viewport minus its margins. */
  width: number;
  /** The room on the chosen side; the box never grows past it (its body scrolls). */
  maxHeight: number;
};

/** Space between the anchor and the box, which the arrow spans (px). */
export const POPOVER_GAP = 10;
/** Minimum distance from the viewport edges (px). */
export const POPOVER_MARGIN = 12;
/** The arrow never sits closer than this to the box's corners (px). */
const ARROW_INSET = 18;

/**
 * Where an anchored popover goes (pure): below the anchor, flipped above when
 * it does not fit below and fits (or fits better) above; centred on the
 * anchor horizontally and clamped into the viewport, the arrow pointing at
 * the anchor's centre. No anchor: centred in the viewport, without an arrow.
 * The width narrows to fit the viewport, and the height is capped at the
 * room on the chosen side.
 */
export function placePopover(
  anchor: AnchorRect | null,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
): PopoverPosition {
  const width = Math.max(0, Math.min(size.width, viewport.width - 2 * POPOVER_MARGIN));
  const clampX = (x: number) => Math.max(POPOVER_MARGIN, Math.min(x, viewport.width - width - POPOVER_MARGIN));
  if (!anchor) {
    const maxHeight = Math.max(0, viewport.height - 2 * POPOVER_MARGIN);
    const height = Math.min(size.height, maxHeight);
    return {
      top: Math.max(POPOVER_MARGIN, (viewport.height - height) / 2),
      left: clampX((viewport.width - width) / 2),
      placement: 'center',
      arrowX: width / 2,
      width,
      maxHeight,
    };
  }
  const centre = (anchor.left + anchor.right) / 2;
  const left = clampX(centre - width / 2);
  const arrowX = Math.max(ARROW_INSET, Math.min(centre - left, width - ARROW_INSET));
  const below = anchor.bottom + POPOVER_GAP;
  // Raw (possibly negative) room, so an anchor at the very bottom never counts as fitting below.
  const roomBelow = viewport.height - POPOVER_MARGIN - below;
  const roomAbove = anchor.top - POPOVER_GAP - POPOVER_MARGIN;
  const spaceBelow = Math.max(0, roomBelow);
  const spaceAbove = Math.max(0, roomAbove);
  if ((roomBelow >= size.height && roomBelow > 0) || roomBelow >= roomAbove) {
    return { top: below, left, placement: 'below', arrowX, width, maxHeight: spaceBelow };
  }
  const height = Math.min(size.height, spaceAbove);
  return { top: Math.max(POPOVER_MARGIN, anchor.top - POPOVER_GAP - height), left, placement: 'above', arrowX, width, maxHeight: spaceAbove };
}

/** The anchor's viewport rect, or null when it is gone or not laid out. */
function rectOf(el: Element | null): AnchorRect | null {
  if (!el || !el.isConnected) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
}

export type PopoverProps = {
  /** Visible title, also the popover's accessible name. */
  title: string;
  /** Header content after the title (e.g. the lead sentence). */
  header?: ReactNode;
  /** Accessible label of the ✕ button. */
  closeLabel: string;
  /** Esc, the ✕ button and a click outside call this. */
  onClose: () => void;
  /** The element it points at; null (or not laid out) centres it. Read on open, resize and scroll. */
  getAnchor: () => Element | null;
  children: ReactNode;
  /** Box width (px). */
  width?: number;
  /** Where focus goes on close; by default whatever opened it. */
  returnFocus?: () => HTMLElement | null;
  /** Extra class on the box (a surface's own header tone). */
  className?: string;
  /** Test hook on the box; `${testId}-backdrop` on the outside-click layer. */
  testId?: string;
};

/**
 * An anchored popover (DESIGN.md → Elevation level 4, "Vì sao?"): a box
 * under (or, without room, above) its anchor with an arrow pointing at it,
 * centred when there is no anchor. Modal like `Dialog`: focus moves inside
 * and is trapped, Esc and a click outside close it, and focus returns to the
 * opener. The outside layer is transparent, so the note it explains stays
 * visible.
 */
export function Popover({ title, header, closeLabel, onClose, getAnchor, children, width = 356, returnFocus, className, testId }: PopoverProps) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const anchorRef = useRef(getAnchor);
  const [pos, setPos] = useState<PopoverPosition | null>(null);
  useModalFocus(ref, onClose, { returnFocus });

  useLayoutEffect(() => {
    anchorRef.current = getAnchor;
  }, [getAnchor]);

  useLayoutEffect(() => {
    const place = () => {
      const box = ref.current;
      if (!box) return;
      // The natural height (the body's scroll height uncapped), so a cap never feeds back into the flip.
      const body = box.querySelector<HTMLElement>('.popover__body');
      const height = box.offsetHeight + (body ? Math.max(0, body.scrollHeight - body.clientHeight) : 0);
      const next = placePopover(rectOf(anchorRef.current()), { width, height }, { width: window.innerWidth, height: window.innerHeight });
      setPos((p) =>
        p && p.top === next.top && p.left === next.left && p.placement === next.placement && p.arrowX === next.arrowX && p.width === next.width && p.maxHeight === next.maxHeight
          ? p
          : next,
      );
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
    if (ref.current) ro?.observe(ref.current);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      ro?.disconnect();
    };
  }, [width]);

  // Before it is placed the box is transparent, not hidden, so focus can still move inside.
  const style = {
    width: pos ? `${pos.width}px` : `min(${width}px, calc(100vw - ${2 * POPOVER_MARGIN}px))`,
    maxHeight: pos ? `${pos.maxHeight}px` : undefined,
    top: pos ? `${pos.top}px` : undefined,
    left: pos ? `${pos.left}px` : undefined,
    opacity: pos ? undefined : 0,
    '--popover-arrow-x': pos ? `${pos.arrowX}px` : undefined,
  } as CSSProperties;

  return (
    <div
      className="popover-layer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid={testId ? `${testId}-backdrop` : undefined}
    >
      <div
        ref={ref}
        className={['popover', className].filter(Boolean).join(' ')}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={style}
        data-placement={pos?.placement}
        data-testid={testId}
      >
        <div className="popover__head">
          <div className="popover__heading">
            <h2 id={titleId} className="popover__title">
              {title}
            </h2>
            {header}
          </div>
          <IconButton label={closeLabel} onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </div>
        <div className="popover__body">{children}</div>
      </div>
    </div>
  );
}
