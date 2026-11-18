import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePwaStore } from '../stores/pwa-store';
import { UpdateBanner } from './UpdateBanner';

const initial = usePwaStore.getState();
afterEach(() => usePwaStore.setState(initial, true));

describe('UpdateBanner', () => {
  it('is hidden until a new worker is waiting', () => {
    render(<UpdateBanner />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('appears for a waiting worker and reloads only on tap', async () => {
    const updateSW = vi.fn().mockResolvedValue(undefined);
    usePwaStore.getState().setNeedRefresh(updateSW);
    render(<UpdateBanner />);
    expect(screen.getByRole('status')).toBeTruthy();
    expect(updateSW).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByText('Tải lại'));
    });
    expect(updateSW).toHaveBeenCalledWith(true);
  });

  it('"Để sau" hides the banner without updating; a new waiting worker shows it again', () => {
    const updateSW = vi.fn().mockResolvedValue(undefined);
    usePwaStore.getState().setNeedRefresh(updateSW);
    render(<UpdateBanner />);
    act(() => {
      fireEvent.click(screen.getByText('Để sau'));
    });
    expect(screen.queryByRole('status')).toBeNull();
    expect(updateSW).not.toHaveBeenCalled();
    act(() => usePwaStore.getState().setNeedRefresh(updateSW));
    expect(screen.getByRole('status')).toBeTruthy();
  });

  it('is suppressed while practising', () => {
    usePwaStore.getState().setNeedRefresh(vi.fn());
    usePwaStore.getState().setPracticeActive(true);
    render(<UpdateBanner />);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
