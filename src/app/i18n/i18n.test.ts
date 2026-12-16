import { afterEach, describe, expect, it, vi } from 'vitest';
import { ERROR_CODES } from '../../core/errors';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import { useSettingsStore } from '../stores/settings-store';
import { catalogs, DEFAULT_LANGUAGE, t, translate } from './index';

afterEach(() => {
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS });
  vi.restoreAllMocks();
});

describe('i18n catalogs', () => {
  it('vi and en have exactly the same keys', () => {
    const viKeys = Object.keys(catalogs.vi).sort();
    const enKeys = Object.keys(catalogs.en).sort();
    expect(viKeys.filter((k) => !enKeys.includes(k))).toEqual([]);
    expect(enKeys.filter((k) => !viKeys.includes(k))).toEqual([]);
  });

  it('keys are namespaced (feature.key) and values are non-empty', () => {
    for (const [lang, catalog] of Object.entries(catalogs)) {
      for (const [key, value] of Object.entries(catalog)) {
        expect(key, `${lang}:${key}`).toMatch(/^[a-z][a-zA-Z]*(\.[a-zA-Z]+)+$/);
        expect(value.trim(), `${lang}:${key}`).not.toBe('');
      }
    }
  });

  it.each(ERROR_CODES)('error.%s has title and next in both catalogs', (code) => {
    for (const lang of ['vi', 'en'] as const) {
      expect(catalogs[lang][`error.${code}.title`], `${lang} error.${code}.title`).toBeTruthy();
      expect(catalogs[lang][`error.${code}.next`], `${lang} error.${code}.next`).toBeTruthy();
    }
  });

  it('defines the update toast copy', () => {
    expect(catalogs.vi['app.update.title']).toBeTruthy();
    expect(catalogs.vi['app.update.body']).toBeTruthy();
  });
});

describe('t()', () => {
  it('defaults to Vietnamese', () => {
    expect(DEFAULT_LANGUAGE).toBe('vi');
    expect(t('nav.library')).toBe('Bài nhạc');
  });

  it('fills params', () => {
    expect(translate('en', 'song.id', { id: 'abc' })).toBe('Song ID: abc');
  });

  it('fills {address} from settings', () => {
    expect(t('library.mine')).toBe('Bài của bạn');
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, address: 'bac' } });
    expect(t('library.mine')).toBe('Bài của bác');
  });

  it('fills a capitalised {Address} at the start of a sentence', () => {
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, address: 'bac' } });
    expect(t('setup.test.success', { note: 'Rê' })).toBe('Đây là nốt Rê. Bác vừa thổi được nốt đầu tiên.');
  });

  it('returns the key for a missing key and warns in dev', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(t('x.missing')).toBe('x.missing');
    expect(warn).toHaveBeenCalledOnce();
  });

  it('follows the language setting', () => {
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, language: 'en' } });
    expect(t('nav.library')).toBe('Songs');
  });
});
