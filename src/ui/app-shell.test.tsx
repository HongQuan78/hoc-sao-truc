import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AppShell } from './AppShell';
import { LibraryIcon, SettingsIcon, TheoryIcon, TunerIcon } from './icons';
import type { NavItem } from './NavRail';

const items: NavItem[] = [
  { id: 'library', href: '#/library', label: 'Bài nhạc', icon: <LibraryIcon />, active: true },
  { id: 'tuner', href: '#/tuner', label: 'Máy đo nốt', icon: <TunerIcon />, active: false },
  { id: 'theory', href: '#/theory', label: 'Nhạc lý', icon: <TheoryIcon />, active: false },
  { id: 'settings', href: '#/settings', label: 'Cài đặt', icon: <SettingsIcon />, active: false },
];

describe('AppShell', () => {
  it('renders the rail and the bottom bar with the same 4 items', () => {
    const { container } = render(
      <AppShell nav={{ label: 'Điều hướng chính', items }}>
        <p>content</p>
      </AppShell>,
    );
    const rail = container.querySelector('.nav-rail') as HTMLElement;
    const bar = container.querySelector('.bottom-bar') as HTMLElement;
    const names = (el: HTMLElement) => within(el).getAllByRole('link').map((a) => a.textContent);
    expect(names(rail)).toEqual(['Bài nhạc', 'Máy đo nốt', 'Nhạc lý', 'Cài đặt']);
    expect(names(bar)).toEqual(names(rail));
    expect(within(rail).getByRole('link', { current: 'page' }).getAttribute('href')).toBe('#/library');
  });

  it('hides all navigation on full-height surfaces', () => {
    const { container } = render(
      <AppShell nav={null}>
        <p>song</p>
      </AppShell>,
    );
    expect(screen.queryAllByRole('navigation')).toHaveLength(0);
    expect(container.querySelector('.app-shell')?.getAttribute('data-nav')).toBe('hidden');
  });
});
