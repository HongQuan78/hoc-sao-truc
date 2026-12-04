import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import { useSettingsStore } from '../stores/settings-store';
import { applyLargeText, applyTheme, resolveTheme, useDocumentSync } from './theme';

type Listener = () => void;

function mockMatchMedia(initialDark: boolean) {
  const listeners = new Set<Listener>();
  const mql = {
    matches: initialDark,
    media: '(prefers-color-scheme: dark)',
    addEventListener: (_: string, l: Listener) => listeners.add(l),
    removeEventListener: (_: string, l: Listener) => listeners.delete(l),
  };
  vi.stubGlobal('matchMedia', vi.fn(() => mql));
  return {
    setDark(dark: boolean) {
      mql.matches = dark;
      listeners.forEach((l) => l());
    },
    listenerCount: () => listeners.size,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.text;
});

describe('theme', () => {
  it('resolves system / light / dark', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('sets data-theme="dark" on <html> when the OS prefers dark', () => {
    mockMatchMedia(true);
    const cleanup = applyTheme('system');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    cleanup();
  });

  it('follows OS changes while on the system setting, and stops after cleanup', () => {
    const os = mockMatchMedia(false);
    const cleanup = applyTheme('system');
    expect(document.documentElement.dataset.theme).toBe('light');
    os.setDark(true);
    expect(document.documentElement.dataset.theme).toBe('dark');
    cleanup();
    expect(os.listenerCount()).toBe(0);
  });

  it('an explicit setting ignores the OS', () => {
    mockMatchMedia(true);
    applyTheme('light')();
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});

describe('useDocumentSync', () => {
  it('applies lang and data-theme from the settings store to <html>', () => {
    mockMatchMedia(false);
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, language: 'en', theme: 'dark' } });
    const { unmount } = renderHook(() => useDocumentSync());
    expect(document.documentElement.getAttribute('lang')).toBe('en');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    unmount();
    useSettingsStore.setState({ settings: DEFAULT_SETTINGS });
  });
});

describe('large text (Chữ lớn)', () => {
  it('sets and removes data-text="large" on <html>', () => {
    applyLargeText(true);
    expect(document.documentElement.getAttribute('data-text')).toBe('large');
    applyLargeText(false);
    expect(document.documentElement.hasAttribute('data-text')).toBe(false);
  });

  it('useDocumentSync follows Settings.largeText', () => {
    mockMatchMedia(false);
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, largeText: true } });
    const { unmount } = renderHook(() => useDocumentSync());
    expect(document.documentElement.dataset.text).toBe('large');
    act(() => useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, largeText: false } }));
    expect(document.documentElement.dataset.text).toBeUndefined();
    unmount();
    useSettingsStore.setState({ settings: DEFAULT_SETTINGS });
  });
});
