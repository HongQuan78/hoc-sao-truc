import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDiagnostics, clearErrorCodes, recentErrorCodes, recordErrorCode } from './diagnostics';
import { ErrorBoundary } from './ErrorBoundary';

function Boom(): never {
  throw new Error('kaboom');
}

afterEach(() => {
  clearErrorCodes();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ErrorBoundary', () => {
  it('shows the i18n error screen and copies diagnostics locally', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { userAgent: 'test-agent', clipboard: { writeText } });
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('Có lỗi xảy ra')).toBeTruthy();
    expect(screen.queryByText(/kaboom/)).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByText('Sao chép thông tin lỗi'));
    });
    expect(writeText).toHaveBeenCalledOnce();
    const payload = JSON.parse(writeText.mock.calls[0][0] as string);
    expect(payload.lastErrorCodes).toEqual(['app.unknown']);
    expect(payload).toHaveProperty('appVersion');
    expect(payload).toHaveProperty('userAgent');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('diagnostics', () => {
  it('keeps only the last 20 codes', () => {
    for (let i = 0; i < 25; i++) recordErrorCode(i % 2 ? 'storage.blocked' : 'app.unknown');
    expect(recentErrorCodes()).toHaveLength(20);
    expect(buildDiagnostics().lastErrorCodes).toHaveLength(20);
  });
});
