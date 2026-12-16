/**
 * public/theme-boot.js (story 18), evaluated in jsdom as the browser would
 * run it from <head>: one case per row of the story's I/O matrix.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import source from '../../../public/theme-boot.js?raw';
import designMd from '../../../_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/DESIGN.md?raw';
import { THEME_SETTINGS } from '../../core/schemas';
import { PAINT_HINT_KEY, writePaintHint } from './paint-hint';
import { THEME_COLOR, resolveTheme } from './theme';

const boot = () => new Function(source)();
const root = document.documentElement;

function mockOsDark(dark: boolean) {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: dark, addEventListener() {}, removeEventListener() {} })));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  delete root.dataset.theme;
  delete root.dataset.text;
  document.head.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
});

describe('theme-boot.js', () => {
  it('stored dark + large: data-theme="dark" and data-text="large"', () => {
    mockOsDark(false);
    writePaintHint({ theme: 'dark', largeText: true });
    boot();
    expect(root.getAttribute('data-theme')).toBe('dark');
    expect(root.getAttribute('data-text')).toBe('large');
  });

  it('stored light ignores an OS dark preference', () => {
    mockOsDark(true);
    writePaintHint({ theme: 'light', largeText: false });
    boot();
    expect(root.getAttribute('data-theme')).toBe('light');
    expect(root.hasAttribute('data-text')).toBe(false);
  });

  it('stored system follows the OS', () => {
    mockOsDark(true);
    writePaintHint({ theme: 'system', largeText: false });
    boot();
    expect(root.getAttribute('data-theme')).toBe('dark');
    mockOsDark(false);
    boot();
    expect(root.getAttribute('data-theme')).toBe('light');
  });

  it('no hint (first visit): system theme, normal text', () => {
    mockOsDark(true);
    boot();
    expect(root.getAttribute('data-theme')).toBe('dark');
    expect(root.hasAttribute('data-text')).toBe(false);
  });

  it.each([['{not json'], [JSON.stringify({ theme: 'sepia', largeText: true })], ['null'], ['42']])('a bad hint %s is ignored', (raw) => {
    mockOsDark(false);
    localStorage.setItem(PAINT_HINT_KEY, raw);
    expect(boot).not.toThrow();
    expect(root.getAttribute('data-theme')).toBe('light');
    expect(root.hasAttribute('data-text')).toBe(false);
  });

  it('a throwing localStorage still boots with the defaults', () => {
    mockOsDark(true);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(boot).not.toThrow();
    expect(root.getAttribute('data-theme')).toBe('dark');
    expect(root.hasAttribute('data-text')).toBe(false);
  });

  it('accepts every THEME_SETTINGS value and resolves it like resolveTheme', () => {
    for (const theme of THEME_SETTINGS) {
      for (const osDark of [true, false]) {
        mockOsDark(osDark);
        writePaintHint({ theme, largeText: false });
        boot();
        expect(root.getAttribute('data-theme'), `${theme}, OS dark ${osDark}`).toBe(resolveTheme(theme, osDark));
      }
    }
  });

  it('sets every meta theme-color to the resolved surface (same values as THEME_COLOR)', () => {
    document.head.insertAdjacentHTML(
      'beforeend',
      '<meta name="theme-color" content="#FFFFFF" media="(prefers-color-scheme: light)">' +
        '<meta name="theme-color" content="#0E1014" media="(prefers-color-scheme: dark)">',
    );
    const contents = () =>
      [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute('content'));
    mockOsDark(false);
    writePaintHint({ theme: 'dark', largeText: false });
    boot();
    expect(contents()).toEqual([THEME_COLOR.dark, THEME_COLOR.dark]);
    writePaintHint({ theme: 'light', largeText: false });
    mockOsDark(true);
    boot();
    expect(contents()).toEqual([THEME_COLOR.light, THEME_COLOR.light]);
  });

  it('THEME_COLOR and the boot script use the surface token of each theme (DESIGN.md frontmatter)', () => {
    const token = (name: string) => new RegExp(`^ {2}${name}: '(#[0-9A-Fa-f]{6})'`, 'm').exec(designMd)?.[1];
    expect(token('surface')).toMatch(/^#/);
    expect(THEME_COLOR.light).toBe(token('surface'));
    expect(THEME_COLOR.dark).toBe(token('surface-dark'));
    expect(source).toContain(`'${THEME_COLOR.light}'`);
    expect(source).toContain(`'${THEME_COLOR.dark}'`);
  });

  it('no matchMedia: system resolves to light', () => {
    vi.stubGlobal('matchMedia', undefined);
    boot();
    expect(root.getAttribute('data-theme')).toBe('light');
  });
});
