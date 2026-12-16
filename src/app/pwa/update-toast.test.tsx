import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_PRACTICE_STATE, usePracticeStore } from '../practice/store';
import { usePwaStore } from '../stores/pwa-store';
import { selectCurrentToast, useToastStore } from '../toast/toast-store';
import { useToastHold } from './toast-hold';
import { UPDATE_TOAST_KEY, useUpdateToast } from './update-toast';

const initial = usePwaStore.getState();
afterEach(() => {
  usePwaStore.setState(initial, true);
  usePracticeStore.setState(INITIAL_PRACTICE_STATE);
  useToastStore.setState({ queue: [], held: false });
});

const current = () => selectCurrentToast(useToastStore.getState());

function useBoth() {
  useUpdateToast();
  useToastHold();
}

describe('update toast (story 34)', () => {
  it('is absent until a new worker is waiting', () => {
    renderHook(() => useBoth());
    expect(current()).toBeNull();
  });

  it('a waiting worker shows the sticky toast; "Tải lại" reloads only on tap', async () => {
    const updateSW = vi.fn().mockResolvedValue(undefined);
    renderHook(() => useBoth());
    act(() => usePwaStore.getState().setNeedRefresh(updateSW));
    const item = current()!;
    expect(item).toMatchObject({ key: UPDATE_TOAST_KEY, sticky: true, tone: 'update', dismissLabel: 'Để sau' });
    expect(`${item.message} ${item.detail}`).toBe('Đã có phiên bản mới. Tải lại khi bạn sẵn sàng.');
    expect(updateSW).not.toHaveBeenCalled();
    await act(async () => item.action!.run());
    expect(updateSW).toHaveBeenCalledWith(true);
  });

  it('"Để sau" sets dismissed; a new waiting worker shows it again', () => {
    const updateSW = vi.fn().mockResolvedValue(undefined);
    renderHook(() => useBoth());
    act(() => usePwaStore.getState().setNeedRefresh(updateSW));
    act(() => {
      const item = current()!;
      useToastStore.getState().dismiss(item.id);
      item.onDismiss?.();
    });
    expect(usePwaStore.getState().dismissed).toBe(true);
    expect(current()).toBeNull();
    expect(updateSW).not.toHaveBeenCalled();
    act(() => usePwaStore.getState().setNeedRefresh(updateSW));
    expect(current()?.key).toBe(UPDATE_TOAST_KEY);
  });

  it('waits while a practice run is running or a lesson is open, then shows', () => {
    renderHook(() => useBoth());
    act(() => usePracticeStore.setState({ status: 'running' }));
    expect(usePwaStore.getState().practiceActive).toBe(true);
    act(() => usePwaStore.getState().setNeedRefresh(vi.fn()));
    expect(current()).toBeNull();
    // Other toasts wait too.
    act(() => void useToastStore.getState().show({ message: 'Đã thêm bài.' }));
    expect(current()).toBeNull();
    act(() => usePracticeStore.setState({ status: 'finished' }));
    expect(usePwaStore.getState().practiceActive).toBe(false);
    expect(current()?.message).toBe('Đã thêm bài.');
    act(() => usePwaStore.getState().setLessonActive(true));
    expect(current()).toBeNull();
    act(() => usePwaStore.getState().setLessonActive(false));
    expect(useToastStore.getState().queue.map((t) => t.key)).toContain(UPDATE_TOAST_KEY);
  });
});
