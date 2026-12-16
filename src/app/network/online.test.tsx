import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { selectCurrentToast, useToastStore } from '../toast/toast-store';
import { OFFLINE_TOAST_KEY, resetOfflineToast, useOfflineToast, useOnline } from './online';

let onLine = true;
beforeEach(() => {
  onLine = true;
  vi.spyOn(window.navigator, 'onLine', 'get').mockImplementation(() => onLine);
  resetOfflineToast();
});
afterEach(() => {
  vi.restoreAllMocks();
  useToastStore.setState({ queue: [], held: false });
});

const go = (online: boolean) =>
  act(() => {
    onLine = online;
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });

function useBoth() {
  const online = useOnline();
  useOfflineToast(online);
  return online;
}

const queue = () => useToastStore.getState().queue;

describe('offline indicator (story 34)', () => {
  it('follows navigator.onLine and the online / offline events', () => {
    const { result } = renderHook(() => useOnline());
    expect(result.current).toBe(true);
    go(false);
    expect(result.current).toBe(false);
    go(true);
    expect(result.current).toBe(true);
  });

  it('going offline queues the toast once per session; a second offline spell shows the chip only', () => {
    const { result } = renderHook(() => useBoth());
    go(false);
    expect(result.current).toBe(false);
    expect(queue()).toHaveLength(1);
    const item = selectCurrentToast(useToastStore.getState())!;
    expect(item.key).toBe(OFFLINE_TOAST_KEY);
    expect(`${item.message} ${item.detail}`).toBe('Bạn đang ngoại tuyến. Mọi bài đã lưu vẫn mở và luyện được như thường.');
    go(true);
    expect(queue()).toHaveLength(0); // back online: the toast goes, no "back online" toast
    go(false);
    expect(queue()).toHaveLength(0);
  });

  it('booting offline queues the toast; coming back dismisses one still waiting behind a hold, and the next spell shows it', () => {
    onLine = false;
    useToastStore.setState({ held: true });
    const { result } = renderHook(() => useBoth());
    expect(result.current).toBe(false);
    expect(queue().map((t) => t.key)).toEqual([OFFLINE_TOAST_KEY]);
    go(true);
    expect(queue()).toHaveLength(0);
    // It was never on screen, so the session's one toast is not used up.
    act(() => useToastStore.setState({ held: false }));
    go(false);
    expect(selectCurrentToast(useToastStore.getState())?.key).toBe(OFFLINE_TOAST_KEY);
  });
});
