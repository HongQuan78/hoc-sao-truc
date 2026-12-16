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

    expect(screen.getByTestId('error-screen')).toBeTruthy();
    expect(screen.getByRole('alert').getAttribute('data-code')).toBe('app.unknown');
    expect(screen.getByRole('heading', { level: 1, name: 'Có lỗi khi mở trang này.' })).toBeTruthy();
    expect(screen.getByText('Bài nhạc và lịch sử luyện tập của bạn vẫn được giữ.')).toBeTruthy();
    expect(screen.getByText('Dữ liệu của bạn vẫn an toàn trên máy này')).toBeTruthy();
    expect(screen.getByText('Gió Trúc')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tải lại trang' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Về thư viện' })).toBeTruthy();
    // The technical details start closed and carry the code and the version, never the message.
    const details = screen.getByText('Chi tiết kỹ thuật').closest('details')!;
    expect(details.open).toBe(false);
    expect(details.textContent).toContain('app.unknown');
    expect(details.textContent).toContain(buildDiagnostics().appVersion);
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
    expect(screen.getByText('Đã sao chép. Thông tin này chỉ nằm trên máy bạn.')).toBeTruthy();
  });

  it('a failed copy says so; "Về thư viện" goes to the Library route and reloads', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('navigator', { userAgent: 'test-agent', clipboard: { writeText: vi.fn().mockRejectedValue(new Error('no')) } });
    const reload = vi.fn();
    const location = { hash: '#/song/x', reload };
    vi.stubGlobal('location', location);
    vi.spyOn(window, 'location', 'get').mockReturnValue(location as unknown as Location);
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    await act(async () => {
      fireEvent.click(screen.getByText('Sao chép thông tin lỗi'));
    });
    expect(screen.getByText('Không sao chép được. Hãy thử lại.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Về thư viện' }));
    expect(location.hash).toBe('#/library');
    expect(reload).toHaveBeenCalledOnce();
  });
});

describe('diagnostics', () => {
  it('keeps only the last 20 codes', () => {
    for (let i = 0; i < 25; i++) recordErrorCode(i % 2 ? 'storage.blocked' : 'app.unknown');
    expect(recentErrorCodes()).toHaveLength(20);
    expect(buildDiagnostics().lastErrorCodes).toHaveLength(20);
  });
});
