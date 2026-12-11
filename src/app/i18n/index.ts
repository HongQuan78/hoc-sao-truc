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
 * `params`. `{address}` (xưng hô) is filled from Settings unless passed;
 * `{Address}` is the same word capitalised, for the start of a sentence.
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
    // Sentence-initial form of address ("Bạn vừa thổi…").
    if (name === 'Address') {
      const word = catalogs[lang][`address.${address}`];
      return word ? word.charAt(0).toLocaleUpperCase(lang) + word.slice(1) : slot;
    }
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

/** Renders a core `{ key, params }` name token (AD-4) through t(). */
export const renderToken = (tr: TFunction, token: { key: string; params: TParams }): string => tr(token.key, token.params);

/** A key signature as words from its circle-of-fifths position ("2 dấu thăng"); Library import and Song share it. */
export function keyLabel(tr: TFunction, fifths: number): string {
  if (fifths > 0) return tr('import.keySharps', { n: fifths });
  if (fifths < 0) return tr('import.keyFlats', { n: -fifths });
  return tr('import.keyNone');
}

/** Hz with one decimal in the UI language's number format (e.g. 445,0 in vi). */
export const formatHz = (hz: number, lang: string): string =>
  new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(hz);

/** A date (e.g. 24/11/2026 in vi) in the UI language. */
export const formatDate = (at: number, lang: string): string =>
  new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(at);

/** A date and time (e.g. 24/11/2026, 18:05 in vi) in the UI language. */
export const formatDateTime = (at: number, lang: string): string =>
  new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(at);
