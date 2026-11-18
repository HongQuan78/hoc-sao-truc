import { useEffect } from 'react';
import type { Language, ThemeSetting } from '../../core/schemas';
import { useSettingsStore } from '../stores/settings-store';

export type ResolvedTheme = 'light' | 'dark';

export const DARK_QUERY = '(prefers-color-scheme: dark)';

export function resolveTheme(setting: ThemeSetting, prefersDark: boolean): ResolvedTheme {
  if (setting === 'system') return prefersDark ? 'dark' : 'light';
  return setting;
}

/**
 * Applies `[data-theme]` to <html> (Ngày = light, Đêm = dark). With the
 * `system` setting it follows the OS and keeps following it. Returns a cleanup.
 */
export function applyTheme(setting: ThemeSetting, root: HTMLElement = document.documentElement): () => void {
  const mql = typeof window.matchMedia === 'function' ? window.matchMedia(DARK_QUERY) : null;
  const apply = () => {
    root.dataset.theme = resolveTheme(setting, mql?.matches ?? false);
  };
  apply();
  if (setting !== 'system' || !mql) return () => {};
  mql.addEventListener('change', apply);
  return () => mql.removeEventListener('change', apply);
}

export function applyLanguage(language: Language, root: HTMLElement = document.documentElement): void {
  root.lang = language;
}

/** Keeps <html data-theme> and <html lang> in sync with Settings. */
export function useDocumentSync(): void {
  const theme = useSettingsStore((s) => s.settings.theme);
  const language = useSettingsStore((s) => s.settings.language);
  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => applyLanguage(language), [language]);
}
