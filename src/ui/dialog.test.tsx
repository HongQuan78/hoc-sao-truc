import { act, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Dialog } from './Dialog';
import { DropZone } from './DropZone';

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        open
      </button>
      {open && (
        <Dialog title="Nhập bài" closeLabel="Đóng" onClose={() => setOpen(false)}>
          <button type="button">first</button>
          <button type="button">last</button>
        </Dialog>
      )}
    </>
  );
}

describe('ui/Dialog', () => {
  it('focuses inside, traps Tab, closes on Esc and returns focus to its opener', () => {
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'open' });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Nhập bài' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const close = screen.getByRole('button', { name: 'Đóng' });
    expect(document.activeElement).toBe(close);

    const last = screen.getByRole('button', { name: 'last' });
    last.focus();
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);

    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('Esc on the document still closes it after the focused button inside unmounts', () => {
    function Phased() {
      const [open, setOpen] = useState(true);
      const [phase, setPhase] = useState(0);
      if (!open) return null;
      return (
        <Dialog title="t" closeLabel="Đóng" onClose={() => setOpen(false)}>
          {phase === 0 ? (
            <button type="button" onClick={() => setPhase(1)}>
              choose
            </button>
          ) : (
            <p>reading</p>
          )}
        </Dialog>
      );
    }
    render(<Phased />);
    const choose = screen.getByRole('button', { name: 'choose' });
    choose.focus();
    fireEvent.click(choose);
    expect(screen.queryByRole('button', { name: 'choose' })).toBeNull();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Đóng' }));
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a backdrop click closes it only with closeOnBackdrop, and a click inside never does', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <Dialog title="t" closeLabel="Đóng" onClose={onClose} testId="d">
        <p>inside</p>
      </Dialog>,
    );
    fireEvent.click(screen.getByTestId('d-backdrop'));
    expect(onClose).not.toHaveBeenCalled();
    rerender(
      <Dialog title="t" closeLabel="Đóng" onClose={onClose} testId="d" closeOnBackdrop>
        <p>inside</p>
      </Dialog>,
    );
    fireEvent.click(screen.getByText('inside'));
    fireEvent.click(screen.getByTestId('d'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('d-backdrop'));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('a destructive dialog focuses "Huỷ" first (initialFocusRef) and renders its footer actions', () => {
    function Confirm() {
      const [open, setOpen] = useState(false);
      const cancel = useRef<HTMLButtonElement>(null);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            delete
          </button>
          {open && (
            <Dialog
              title="Xoá bài?"
              closeLabel="Đóng"
              onClose={() => setOpen(false)}
              initialFocusRef={cancel}
              footer={
                <>
                  <button ref={cancel} type="button" onClick={() => setOpen(false)}>
                    Huỷ
                  </button>
                  <button type="button">Xoá</button>
                </>
              }
            >
              <p>body</p>
            </Dialog>
          )}
        </>
      );
    }
    render(<Confirm />);
    const opener = screen.getByRole('button', { name: 'delete' });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Xoá bài?' });
    expect(dialog.querySelector('.dialog__title')?.tagName).toBe('H2');
    expect(dialog.querySelector('.dialog__footer')?.textContent).toBe('HuỷXoá');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Huỷ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('the ✕ button closes it', () => {
    const onClose = vi.fn();
    render(
      <Dialog title="t" closeLabel="Đóng" onClose={onClose}>
        <p>x</p>
      </Dialog>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

const drag = (type: string, files: File[] = [], relatedTarget: EventTarget | null = document.body) => {
  const e = new Event(type, { bubbles: true, cancelable: true }) as DragEvent;
  Object.defineProperty(e, 'dataTransfer', { value: { types: ['Files'], files, dropEffect: 'none' } });
  Object.defineProperty(e, 'relatedTarget', { value: relatedTarget });
  return e;
};

describe('ui/DropZone', () => {
  it('shows a full-window overlay while a file is dragged, hides on leave, hands over a dropped file', () => {
    const onFile = vi.fn();
    render(<DropZone title="Thả file vào đây" hint="MusicXML hoặc MIDI" onFile={onFile} />);
    expect(screen.queryByTestId('drop-zone')).toBeNull();

    act(() => {
      window.dispatchEvent(drag('dragenter'));
    });
    expect(screen.getByText('Thả file vào đây')).toBeTruthy();
    act(() => {
      window.dispatchEvent(drag('dragleave', [], null));
    });
    expect(screen.queryByTestId('drop-zone')).toBeNull();

    const file = new File(['x'], 'a.musicxml');
    act(() => {
      window.dispatchEvent(drag('dragenter'));
    });
    const over = drag('dragover');
    window.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);
    const drop = drag('drop', [file]);
    act(() => {
      window.dispatchEvent(drop);
    });
    expect(drop.defaultPrevented).toBe(true);
    expect(onFile).toHaveBeenCalledWith(file);
    expect(screen.queryByTestId('drop-zone')).toBeNull();
  });

  it('stays shown while the drag depth is above zero, whatever relatedTarget says', () => {
    render(<DropZone title="Thả file vào đây" hint="MusicXML hoặc MIDI" onFile={vi.fn()} />);
    act(() => {
      window.dispatchEvent(drag('dragenter'));
      window.dispatchEvent(drag('dragenter'));
      window.dispatchEvent(drag('dragleave', [], document.body));
    });
    expect(screen.getByTestId('drop-zone')).toBeTruthy();
    act(() => {
      window.dispatchEvent(drag('dragleave', [], document.body));
    });
    expect(screen.queryByTestId('drop-zone')).toBeNull();
  });

  describe('on a coarse pointer', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('shows no overlay on dragenter, but a drop still hands over the file', () => {
      vi.stubGlobal(
        'matchMedia',
        vi.fn((query: string) => ({ matches: query !== '(pointer: fine)', media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
      );
      const onFile = vi.fn();
      render(<DropZone title="Thả file vào đây" hint="MusicXML hoặc MIDI" onFile={onFile} />);
      act(() => {
        window.dispatchEvent(drag('dragenter'));
      });
      expect(screen.queryByTestId('drop-zone')).toBeNull();
      const file = new File(['x'], 'a.musicxml');
      const drop = drag('drop', [file]);
      act(() => {
        window.dispatchEvent(drop);
      });
      expect(drop.defaultPrevented).toBe(true);
      expect(onFile).toHaveBeenCalledWith(file);
      expect(screen.queryByTestId('drop-zone')).toBeNull();
    });
  });

  it('ignores drags that carry no files', () => {
    render(<DropZone title="Thả file vào đây" hint="MusicXML hoặc MIDI" onFile={vi.fn()} />);
    const e = new Event('dragenter', { bubbles: true }) as DragEvent;
    Object.defineProperty(e, 'dataTransfer', { value: { types: ['text/plain'], files: [] } });
    act(() => {
      window.dispatchEvent(e);
    });
    expect(screen.queryByTestId('drop-zone')).toBeNull();
  });
});
