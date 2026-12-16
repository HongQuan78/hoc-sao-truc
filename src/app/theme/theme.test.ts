import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import { useSettingsStore } from '../stores/settings-store';
import { PAINT_HINT_KEY, readPaintHint, writePaintHint } from './paint-hint';
import { THEME_COLOR, applyLargeText, applyTheme, resolveTheme, useDocumentSync } from './theme';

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
  vi.restoreAllMocks();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.text;
  document.head.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  localStorage.clear();
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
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

  it('points both media-keyed theme-color metas at the resolved surface, live on the system setting', () => {
    document.head.insertAdjacentHTML(
      'beforeend',
      '<meta name="theme-color" content="#FFFFFF" media="(prefers-color-scheme: light)">' +
        '<meta name="theme-color" content="#0E1014" media="(prefers-color-scheme: dark)">',
    );
    const contents = () =>
      [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute('content'));
    mockMatchMedia(false);
    applyTheme('dark')();
    expect(contents()).toEqual([THEME_COLOR.dark, THEME_COLOR.dark]);
    expect(THEME_COLOR.dark).toBe('#0E1014');
    const os = mockMatchMedia(false);
    const cleanup = applyTheme('system');
    expect(contents()).toEqual(['#FFFFFF', '#FFFFFF']);
    os.setDark(true);
    expect(contents()).toEqual(['#0E1014', '#0E1014']);
    cleanup();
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
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, language: 'en', theme: 'dark' }, loaded: true });
    const { unmount } = renderHook(() => useDocumentSync());
    expect(document.documentElement.getAttribute('lang')).toBe('en');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    unmount();
  });

  it('before hydration leaves data-theme / data-text to the boot script and writes no hint', () => {
    mockMatchMedia(false);
    const root = document.documentElement;
    root.dataset.theme = 'dark';
    root.dataset.text = 'large';
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, language: 'en' }, loaded: false });
    const { unmount } = renderHook(() => useDocumentSync());
    expect(root.dataset.theme).toBe('dark');
    expect(root.dataset.text).toBe('large');
    expect(root.getAttribute('lang')).toBe('en'); // language is not gated
    expect(localStorage.getItem(PAINT_HINT_KEY)).toBeNull();
    unmount();
  });

  it('on hydration applies the stored look and writes the paint hint; later changes rewrite it', () => {
    mockMatchMedia(false);
    useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
    const { unmount } = renderHook(() => useDocumentSync());
    act(() => useSettingsStore.getState().hydrate({ ...DEFAULT_SETTINGS, theme: 'dark', largeText: true }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.dataset.text).toBe('large');
    expect(readPaintHint()).toEqual({ theme: 'dark', largeText: true });
    act(() => useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, theme: 'light' } }));
    expect(readPaintHint()).toEqual({ theme: 'light', largeText: false });
    unmount();
  });

  it('a hydration that yields defaults (DB failure) rewrites the hint to the defaults and shows them', () => {
    mockMatchMedia(false);
    writePaintHint({ theme: 'dark', largeText: true });
    const root = document.documentElement;
    root.dataset.theme = 'dark';
    root.dataset.text = 'large';
    useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
    const { unmount } = renderHook(() => useDocumentSync());
    act(() => useSettingsStore.getState().hydrate(DEFAULT_SETTINGS));
    expect(root.dataset.theme).toBe('light');
    expect(root.dataset.text).toBeUndefined();
    expect(readPaintHint()).toEqual({ theme: 'system', largeText: false });
    unmount();
  });
});

describe('paint hint', () => {
  it('round-trips theme and largeText', () => {
    writePaintHint({ theme: 'dark', largeText: true });
    expect(readPaintHint()).toEqual({ theme: 'dark', largeText: true });
    writePaintHint({ theme: 'system', largeText: false });
    expect(readPaintHint()).toEqual({ theme: 'system', largeText: false });
  });

  it('stores only theme and largeText', () => {
    writePaintHint({ ...DEFAULT_SETTINGS, theme: 'light', largeText: true } as never);
    expect(JSON.parse(localStorage.getItem(PAINT_HINT_KEY)!)).toEqual({ theme: 'light', largeText: true });
  });

  it('reads a missing, non-JSON or unknown-theme hint as null', () => {
    expect(readPaintHint()).toBeNull();
    localStorage.setItem(PAINT_HINT_KEY, '{not json');
    expect(readPaintHint()).toBeNull();
    localStorage.setItem(PAINT_HINT_KEY, JSON.stringify({ theme: 'sepia', largeText: true }));
    expect(readPaintHint()).toBeNull();
    localStorage.setItem(PAINT_HINT_KEY, 'null');
    expect(readPaintHint()).toBeNull();
  });

  it('a throwing localStorage is silent on write and read', () => {
    const boom = () => {
      throw new Error('SecurityError');
    };
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(boom);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(boom);
    expect(() => writePaintHint({ theme: 'dark', largeText: true })).not.toThrow();
    expect(readPaintHint()).toBeNull();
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
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, largeText: true }, loaded: true });
    const { unmount } = renderHook(() => useDocumentSync());
    expect(document.documentElement.dataset.text).toBe('large');
    act(() => useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, largeText: false } }));
    expect(document.documentElement.dataset.text).toBeUndefined();
    unmount();
  });
});
