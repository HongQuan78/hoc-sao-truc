import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSheetView, useSheetZoomStore, ZOOM_DEBOUNCE_MS } from './use-sheet';

const h = vi.hoisted(() => ({ setZoom: vi.fn(), render: vi.fn(), dispose: vi.fn() }));

vi.mock('../../adapters/score/osmd-renderer', () => ({
  createSheetRenderer: async () => ({
    ok: true,
    value: {
      render: h.render,
      setZoom: h.setZoom,
      measureAtPoint: () => null,
      keyAt: () => null,
      elementFor: () => null,
      measureElementFor: () => null,
      staffSpace: () => 10,
      staffBandFor: () => null,
      headFor: () => null,
      labelsFor: () => [],
      noteAtPoint: () => null,
      drawnNotes: () => [],
      dispose: h.dispose,
    },
  }),
}));

let drawn = -1;

function Harness() {
  const host = useRef<HTMLDivElement>(null);
  drawn = useSheetView(null, host).drawn;
  return <div ref={host} />;
}

beforeEach(() => {
  vi.useFakeTimers();
  h.setZoom.mockImplementation(async () => ({ ok: true, value: undefined }));
  useSheetZoomStore.setState({ zoom: 1 });
});
afterEach(() => {
  vi.useRealTimers();
  useSheetZoomStore.setState({ zoom: 1 });
});

describe('app/sheet zoom redraw (story 22)', () => {
  it('a burst of zoom changes redraws once, at the final value, and bumps drawn once', async () => {
    render(<Harness />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    // The renderer gets the session zoom before its first drawing.
    expect(h.setZoom).toHaveBeenCalledTimes(1);
    expect(h.setZoom).toHaveBeenLastCalledWith(1);
    const before = drawn;

    for (const z of [1.1, 1.2, 1.3]) {
      act(() => useSheetZoomStore.getState().setZoom(z));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ZOOM_DEBOUNCE_MS / 3);
      });
    }
    expect(h.setZoom).toHaveBeenCalledTimes(1); // still inside the burst
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ZOOM_DEBOUNCE_MS);
    });
    expect(h.setZoom).toHaveBeenCalledTimes(2);
    expect(h.setZoom).toHaveBeenLastCalledWith(1.3);
    expect(drawn).toBe(before + 1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(ZOOM_DEBOUNCE_MS * 4);
    });
    expect(h.setZoom).toHaveBeenCalledTimes(2);
    expect(drawn).toBe(before + 1);
  });

  it('a pinch that returns to the drawn zoom within the burst clears its live scale without a redraw', async () => {
    const { container } = render(<Harness />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    const canvas = container.firstChild as HTMLElement;
    canvas.style.transform = 'scale(1.5)';
    act(() => useSheetZoomStore.getState().setZoom(1.5));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ZOOM_DEBOUNCE_MS / 2);
    });
    canvas.style.transform = 'scale(1)';
    act(() => useSheetZoomStore.getState().setZoom(1));
    expect(canvas.style.transform).toBe('');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ZOOM_DEBOUNCE_MS * 2);
    });
    expect(h.setZoom).toHaveBeenCalledTimes(1); // only the initial one
  });

  it('a failed zoom redraw clears the live scale, bumps nothing, and the next change is tried', async () => {
    const { container } = render(<Harness />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    const before = drawn;
    const canvas = container.firstChild as HTMLElement;
    canvas.style.transform = 'scale(1.3)';
    h.setZoom.mockImplementationOnce(async () => ({ ok: false, error: { code: 'sheet.render', detail: 'boom' } }));
    act(() => useSheetZoomStore.getState().setZoom(1.3));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ZOOM_DEBOUNCE_MS);
    });
    expect(h.setZoom).toHaveBeenLastCalledWith(1.3);
    expect(canvas.style.transform).toBe('');
    expect(drawn).toBe(before);

    // Back to the zoom drawn before the failure: still redrawn, since the drawing scale is unknown.
    act(() => useSheetZoomStore.getState().setZoom(1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ZOOM_DEBOUNCE_MS);
    });
    expect(h.setZoom).toHaveBeenLastCalledWith(1);
    expect(drawn).toBe(before + 1);
  });
});
