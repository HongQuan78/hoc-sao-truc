import { useCallback } from 'react';
import type { Address, Language } from '../../core/schemas';
import en from '../../content/i18n/en.json';
import vi from '../../content/i18n/vi.json';
import { useSettingsStore } from '../stores/settings-store';

export type Catalog = Record<string, string>;
export type TParams = Record<string, string | number>;
export type TFunction = (key: string, params?: TParams) => string;

export const catalogs: Record<Language, Catalog> = { vi, en };
export const DEFAULT_LANGUAGE: Language = 'vi';

/**
 * Looks `key` up in the catalog for `lang` and fills `{name}` slots from
 * `params`. `{address}` (xưng hô) is filled from Settings unless passed.
 * A missing key returns the key itself and logs a dev warning.
 */
export function translate(lang: Language, key: string, params: TParams = {}, address: Address = 'ban'): string {
  const template = catalogs[lang][key];
  if (template === undefined) {
    if (import.meta.env.DEV) console.warn(`[i18n] missing key "${key}" in "${lang}"`);
    return key;
  }
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => {
    if (name in params) return String(params[name]);
    if (name === 'address') return catalogs[lang][`address.${address}`] ?? slot;
    return slot;
  });
}

/** Non-hook translate for code outside React render (reads the current settings). */
export const t: TFunction = (key, params) => {
  const { language, address } = useSettingsStore.getState().settings;
  return translate(language, key, params, address);
};

/** Hook form: re-renders when the language or form of address changes. */
export function useT(): TFunction {
  const language = useSettingsStore((s) => s.settings.language);
  const address = useSettingsStore((s) => s.settings.address);
  return useCallback<TFunction>((key, params) => translate(language, key, params, address), [language, address]);
}
