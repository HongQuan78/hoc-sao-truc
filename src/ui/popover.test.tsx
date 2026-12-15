import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { placePopover, POPOVER_GAP, POPOVER_MARGIN, Popover } from './Popover';

const VIEW = { width: 1440, height: 900 };
const SIZE = { width: 356, height: 300 };
const rect = (left: number, top: number, w = 20, h = 30) => ({ left, top, right: left + w, bottom: top + h });

describe('placePopover', () => {
  it('goes below the anchor, centred on it, the arrow at its centre', () => {
    const p = placePopover(rect(600, 100), SIZE, VIEW);
    expect(p).toEqual({ placement: 'below', top: 130 + POPOVER_GAP, left: 610 - 178, arrowX: 178, width: 356, maxHeight: 900 - POPOVER_MARGIN - 140 });
  });

  it('flips above when it does not fit below', () => {
    const p = placePopover(rect(600, 800), SIZE, VIEW);
    expect(p.placement).toBe('above');
    expect(p.top).toBe(800 - POPOVER_GAP - SIZE.height);
    expect(p.maxHeight).toBe(800 - POPOVER_GAP - POPOVER_MARGIN);
  });

  it('stays below when neither side fits but below has more room, capped to that room', () => {
    const p = placePopover(rect(600, 300), { width: 356, height: 800 }, VIEW);
    expect(p.placement).toBe('below');
    expect(p.maxHeight).toBe(900 - POPOVER_MARGIN - (330 + POPOVER_GAP));
    expect(p.top + p.maxHeight).toBe(900 - POPOVER_MARGIN); // never past the viewport
  });

  it('above when neither side fits but above has more room: capped, and kept inside the top margin', () => {
    const p = placePopover(rect(600, 600), { width: 356, height: 800 }, VIEW);
    expect(p.placement).toBe('above');
    expect(p.maxHeight).toBe(600 - POPOVER_GAP - POPOVER_MARGIN);
    expect(p.top).toBe(POPOVER_MARGIN);
  });

  it('narrows to a viewport smaller than its width (phones)', () => {
    const p = placePopover(rect(100, 100), SIZE, { width: 360, height: 700 });
    expect(p.width).toBe(360 - 2 * POPOVER_MARGIN);
    expect(p.left).toBe(POPOVER_MARGIN);
    expect(p.left + p.width).toBe(360 - POPOVER_MARGIN);
  });

  it('clamps into the viewport near an edge; the arrow still points at the anchor', () => {
    const p = placePopover(rect(4, 100), SIZE, VIEW);
    expect(p.left).toBe(POPOVER_MARGIN);
    expect(p.arrowX).toBe(18); // never into the corner
    const r = placePopover(rect(1400, 100), SIZE, VIEW);
    expect(r.left).toBe(VIEW.width - SIZE.width - POPOVER_MARGIN);
    expect(r.arrowX).toBeCloseTo(1410 - r.left);
  });

  it('centres in the viewport without an anchor', () => {
    expect(placePopover(null, SIZE, VIEW)).toEqual({ placement: 'center', top: 300, left: 542, arrowX: 178, width: 356, maxHeight: 900 - 2 * POPOVER_MARGIN });
  });
});

function Harness({ anchor }: { anchor?: () => Element | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        open
      </button>
      <span data-testid="note">note</span>
      {open && (
        <Popover title="Vì sao?" closeLabel="Đóng gợi ý" onClose={() => setOpen(false)} getAnchor={anchor ?? (() => null)} testId="pop">
          <p>inside</p>
          <a href="#/x">link</a>
        </Popover>
      )}
    </>
  );
}

const openIt = () => {
  const opener = screen.getByRole('button', { name: 'open' });
  opener.focus();
  fireEvent.click(opener);
  return opener;
};

describe('ui/Popover', () => {
  it('is a named modal dialog: focus inside, Tab trapped, Esc closes and returns focus', () => {
    render(<Harness />);
    const opener = openIt();
    const pop = screen.getByRole('dialog', { name: 'Vì sao?' });
    expect(pop.getAttribute('aria-modal')).toBe('true');
    const close = screen.getByRole('button', { name: 'Đóng gợi ý' });
    expect(document.activeElement).toBe(close);
    screen.getByRole('link', { name: 'link' }).focus();
    fireEvent.keyDown(pop, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(pop, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('a click outside closes it; a click inside does not', () => {
    render(<Harness />);
    const opener = openIt();
    fireEvent.click(screen.getByText('inside'));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByTestId('pop-backdrop'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('the ✕ closes it', () => {
    render(<Harness />);
    openIt();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng gợi ý' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('sits under a laid-out anchor with an arrow; without one it is centred', () => {
    const { unmount } = render(<Harness anchor={() => screen.getByTestId('note')} />);
    const note = screen.getByTestId('note');
    note.getBoundingClientRect = () => ({ ...rect(500, 100), width: 20, height: 30, x: 500, y: 100, toJSON: () => ({}) }) as DOMRect;
    openIt();
    const pop = screen.getByRole('dialog');
    expect(pop.getAttribute('data-placement')).toBe('below');
    expect(pop.style.top).toBe(`${130 + POPOVER_GAP}px`);
    expect(pop.style.getPropertyValue('--popover-arrow-x')).toBe('178px');
    unmount();

    render(<Harness />);
    openIt();
    expect(screen.getByRole('dialog').getAttribute('data-placement')).toBe('center');
  });
});
