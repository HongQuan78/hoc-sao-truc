import { useEffect } from 'react';
import type { Language, ThemeSetting } from '../../core/schemas';
import { useSettingsStore } from '../stores/settings-store';
import { writePaintHint } from './paint-hint';

export type ResolvedTheme = 'light' | 'dark';

export const DARK_QUERY = '(prefers-color-scheme: dark)';

/**
 * The browser chrome colour per resolved theme: the `surface` token of each
 * (DESIGN.md frontmatter, surface / surface-dark). Kept in step with
 * public/theme-boot.js, which sets it before first paint.
 */
export const THEME_COLOR: Record<ResolvedTheme, string> = { light: '#FFFFFF', dark: '#0E1014' };

export function resolveTheme(setting: ThemeSetting, prefersDark: boolean): ResolvedTheme {
  if (setting === 'system') return prefersDark ? 'dark' : 'light';
  return setting;
}

/**
 * Points every `<meta name="theme-color">` at the resolved theme's surface, so
 * a forced theme (OS light, setting Đêm) still colours the browser chrome to match.
 * index.html ships two media-keyed tags for no-JS; both are rewritten.
 */
export function applyThemeColor(theme: ResolvedTheme, doc: Document = document): void {
  const metas = doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  metas.forEach((meta) => meta.setAttribute('content', THEME_COLOR[theme]));
}

/**
 * Applies `[data-theme]` to <html> (Ngày = light, Đêm = dark) and the matching
 * meta theme-color. With the `system` setting it follows the OS and keeps
 * following it. Returns a cleanup.
 */
export function applyTheme(setting: ThemeSetting, root: HTMLElement = document.documentElement): () => void {
  const mql = typeof window.matchMedia === 'function' ? window.matchMedia(DARK_QUERY) : null;
  const apply = () => {
    const resolved = resolveTheme(setting, mql?.matches ?? false);
    root.dataset.theme = resolved;
    applyThemeColor(resolved, root.ownerDocument);
  };
  apply();
  if (setting !== 'system' || !mql) return () => {};
  mql.addEventListener('change', apply);
  return () => mql.removeEventListener('change', apply);
}

export function applyLanguage(language: Language, root: HTMLElement = document.documentElement): void {
  root.lang = language;
}

/**
 * Chữ lớn: `<html data-text="large">` scales the type ramp ×1.25 (base.css),
 * except display-note. Off removes the attribute.
 */
export function applyLargeText(largeText: boolean, root: HTMLElement = document.documentElement): void {
  if (largeText) root.dataset.text = 'large';
  else delete root.dataset.text;
}

/**
 * Keeps <html data-theme>, <html lang> and <html data-text> in sync with Settings.
 * Until the Settings hydrate, data-theme and data-text are left to
 * `public/theme-boot.js` (the paint hint), so the defaults never overwrite
 * the stored look; after that they follow the store and refresh the hint.
 */
export function useDocumentSync(): void {
  const loaded = useSettingsStore((s) => s.loaded);
  const theme = useSettingsStore((s) => s.settings.theme);
  const language = useSettingsStore((s) => s.settings.language);
  const largeText = useSettingsStore((s) => s.settings.largeText);
  useEffect(() => (loaded ? applyTheme(theme) : undefined), [loaded, theme]);
  useEffect(() => applyLanguage(language), [language]);
  useEffect(() => {
    if (loaded) applyLargeText(largeText);
  }, [loaded, largeText]);
  useEffect(() => {
    if (loaded) writePaintHint({ theme, largeText });
  }, [loaded, theme, largeText]);
}
