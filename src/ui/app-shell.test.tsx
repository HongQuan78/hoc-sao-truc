import type { ReactNode } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AppShell, type AppShellProps } from './AppShell';
import type { NavItem } from './AppTopBar';
import { LibraryIcon, SettingsIcon, TheoryIcon, TunerIcon } from './icons';
import { SubHeader } from './SubHeader';

const items: NavItem[] = [
  { id: 'library', href: '#/library', label: 'Bài nhạc', icon: <LibraryIcon />, active: true },
  { id: 'tuner', href: '#/tuner', label: 'Máy đo nốt', icon: <TunerIcon />, active: false },
  { id: 'theory', href: '#/theory', label: 'Nhạc lý', icon: <TheoryIcon />, active: false },
  { id: 'settings', href: '#/settings', label: 'Cài đặt', icon: <SettingsIcon />, active: false },
];

function renderShell(layout: AppShellProps['layout'], onImport = vi.fn(), children: ReactNode = <p>content</p>) {
  return render(
    <AppShell
      layout={layout}
      skipLinkLabel="Bỏ qua tới nội dung chính"
      topBar={{
        brandName: 'Gió Trúc',
        homeHref: '#/library',
        nav: { label: 'Điều hướng chính', items },
        flute: { label: 'Sáo Rê · 6 lỗ', href: '#/settings?section=flute' },
        importAction: { label: 'Nhập bài', onClick: onImport },
      }}
    >
      {children}
    </AppShell>,
  );
}

describe('AppShell', () => {
  it('a page: banner with lockup, 4 tabs (current one aria-current), flute chip and "Nhập bài"; content in the page container', () => {
    const onImport = vi.fn();
    const { container } = renderShell('page', onImport);
    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('link', { name: 'Gió Trúc' }).getAttribute('href')).toBe('#/library');
    const [topNav] = within(banner).getAllByRole('navigation', { name: 'Điều hướng chính' });
    const names = (el: HTMLElement) => within(el).getAllByRole('link').map((a) => a.textContent);
    expect(names(topNav)).toEqual(['Bài nhạc', 'Máy đo nốt', 'Nhạc lý', 'Cài đặt']);
    expect(within(topNav).getByRole('link', { current: 'page' }).getAttribute('href')).toBe('#/library');
    expect(within(banner).getByRole('link', { name: 'Sáo Rê · 6 lỗ' }).getAttribute('href')).toBe('#/settings?section=flute');
    fireEvent.click(within(banner).getByRole('button', { name: 'Nhập bài' }));
    expect(onImport).toHaveBeenCalledOnce();

    const main = screen.getByRole('main');
    expect(main.id).toBe('main');
    expect(main.querySelector('.page')?.textContent).toBe('content');
    // Below 1024px the bottom bar carries the same tabs (CSS shows one per breakpoint).
    const bar = container.querySelector('.bottom-bar') as HTMLElement;
    expect(names(bar)).toEqual(names(topNav));
  });

  it('the skip link comes first and moves focus to main without touching the hash route', () => {
    window.location.hash = '#/library';
    const { container } = renderShell('page');
    const skip = screen.getByRole('link', { name: 'Bỏ qua tới nội dung chính' });
    const focusables = container.querySelectorAll('a[href], button');
    expect(focusables[0]).toBe(skip);
    fireEvent.click(skip);
    expect(document.activeElement).toBe(screen.getByRole('main'));
    expect(window.location.hash).toBe('#/library');
  });

  it('workspace keeps the top bar, has no page container and no bottom bar', () => {
    const { container } = renderShell('workspace');
    expect(screen.getByRole('banner')).toBeTruthy();
    expect(screen.getAllByRole('navigation')).toHaveLength(1);
    expect(container.querySelector('.page')).toBeNull();
    expect(container.querySelector('.app-shell')?.getAttribute('data-layout')).toBe('workspace');
  });

  it('workspace: the screen owns main — exactly one main landmark, and the skip link focuses it', () => {
    renderShell(
      'workspace',
      vi.fn(),
      <main id="main" tabIndex={-1}>
        sheet
      </main>,
    );
    const mains = screen.getAllByRole('main');
    expect(mains).toHaveLength(1);
    expect(mains[0].textContent).toBe('sheet');
    fireEvent.click(screen.getByRole('link', { name: 'Bỏ qua tới nội dung chính' }));
    expect(document.activeElement).toBe(mains[0]);
  });

  it('focus (Lesson) shows no top bar and no navigation', () => {
    renderShell('focus');
    expect(screen.queryByRole('banner')).toBeNull();
    expect(screen.queryAllByRole('navigation')).toHaveLength(0);
    expect(screen.getByRole('main').textContent).toBe('content');
  });

  it('setup shows the lockup only', () => {
    renderShell('setup');
    const banner = screen.getByRole('banner');
    expect(within(banner).getAllByRole('link').map((a) => a.textContent)).toEqual(['Gió Trúc']);
    expect(within(banner).queryByRole('button')).toBeNull();
    expect(screen.queryAllByRole('navigation')).toHaveLength(0);
  });

  it('a status node sits in the end slot before the flute chip (story 34)', () => {
    render(
      <AppShell
        layout="page"
        skipLinkLabel="Bỏ qua tới nội dung chính"
        topBar={{
          brandName: 'Gió Trúc',
          homeHref: '#/library',
          nav: { label: 'Điều hướng chính', items },
          flute: { label: 'Sáo Rê · 6 lỗ', href: '#/settings?section=flute' },
          status: <span data-testid="status">Ngoại tuyến</span>,
          importAction: { label: 'Nhập bài', onClick: vi.fn() },
        }}
      >
        <p>content</p>
      </AppShell>,
    );
    const end = screen.getByRole('banner').querySelector('.app-top-bar__end')!;
    expect([...end.children].map((c) => c.textContent)).toEqual(['Ngoại tuyến', 'Sáo Rê · 6 lỗ', 'Nhập bài']);
  });

  it('the lockup bar (Setup) also renders a passed status node (story 34)', () => {
    render(
      <AppShell
        layout="setup"
        skipLinkLabel="Bỏ qua tới nội dung chính"
        topBar={{ brandName: 'Gió Trúc', homeHref: '#/library', nav: { label: 'Điều hướng chính', items }, status: <span data-testid="status">Ngoại tuyến</span> }}
      >
        <p>content</p>
      </AppShell>,
    );
    const banner = screen.getByRole('banner');
    expect(banner.getAttribute('data-variant')).toBe('lockup');
    expect(within(banner).getByTestId('status').textContent).toBe('Ngoại tuyến');
    expect(screen.queryAllByRole('navigation')).toHaveLength(0);
  });

  it('dimmed: the content area is inert and dimmed; the top bar stays live (story 34)', () => {
    const onImport = vi.fn();
    render(
      <AppShell
        layout="page"
        skipLinkLabel="Bỏ qua tới nội dung chính"
        topBar={{ brandName: 'Gió Trúc', homeHref: '#/library', nav: { label: 'Điều hướng chính', items }, importAction: { label: 'Nhập bài', onClick: onImport } }}
        banners={<div role="alert">bar</div>}
        dimmed
      >
        <button type="button">inside</button>
      </AppShell>,
    );
    const main = document.getElementById('main')!;
    expect(main.hasAttribute('inert')).toBe(true);
    expect(main.hasAttribute('data-dimmed')).toBe(true);
    expect(screen.getByRole('alert').closest('#main')).toBeNull();
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Nhập bài' }));
    expect(onImport).toHaveBeenCalledOnce();
  });
});

describe('SubHeader', () => {
  it('a bordered back link, an h1 title and optional crumbs / tags / actions', () => {
    render(<SubHeader back={{ href: '#/library', label: 'Quay lại' }} crumbs="Bài nhạc / Bài mẫu" title="Trống cơm" actions={<button type="button">x</button>} />);
    const back = screen.getByRole('link', { name: 'Quay lại' });
    expect(back.getAttribute('href')).toBe('#/library');
    expect(back.className).toContain('icon-button--bordered');
    expect(screen.getByRole('heading', { level: 1, name: 'Trống cơm' })).toBeTruthy();
    expect(screen.getByText('Bài nhạc / Bài mẫu')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'x' })).toBeTruthy();
  });
});
