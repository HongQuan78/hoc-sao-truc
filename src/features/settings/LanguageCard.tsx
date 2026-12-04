import { useRef, type KeyboardEvent } from 'react';
import { useT } from '../../app/i18n';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useSettingsWriter } from '../../app/stores/use-settings-writer';
import type { Address } from '../../core/schemas';
import { ChoiceGroup, SettingsCard } from './SettingsCard';

const ADDRESSES: readonly Address[] = ['ban', 'anh', 'chi', 'bac', 'em'];

/**
 * "Ngôn ngữ & xưng hô": UI language, and the form of address that fills every
 * `{address}` slot. The address group shows only in Vietnamese (in English
 * every form reads "you").
 */
export function LanguageCard() {
  const t = useT();
  const language = useSettingsStore((s) => s.settings.language);
  const address = useSettingsStore((s) => s.settings.address);
  const { write, error } = useSettingsWriter();
  const radios = useRef<(HTMLButtonElement | null)[]>([]);

  const pick = (next: Address) => void write(() => ({ address: next }));

  /** Radio-group keys: arrows move (and pick) the previous / next form of address. */
  const onKeyDown = (e: KeyboardEvent, i: number) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const j = (i + step + ADDRESSES.length) % ADDRESSES.length;
    radios.current[j]?.focus();
    pick(ADDRESSES[j]);
  };

  return (
    <SettingsCard id="settings-language" title={t('settings.language.title')} error={error}>
      <ChoiceGroup
        legend={t('settings.language.language')}
        value={language}
        options={[
          { value: 'vi', label: t('settings.language.vi') },
          { value: 'en', label: t('settings.language.en') },
        ]}
        onPick={(next) => void write(() => ({ language: next }))}
      />
      {language === 'vi' && (
        <div className="stack">
          <span id="settings-address-label" className="type-label">
            {t('settings.language.address')}
          </span>
          <div className="choice-group" role="radiogroup" aria-labelledby="settings-address-label">
            {ADDRESSES.map((a, i) => (
              <button
                key={a}
                ref={(el) => {
                  radios.current[i] = el;
                }}
                type="button"
                className="choice"
                role="radio"
                aria-checked={address === a}
                tabIndex={address === a ? 0 : -1}
                onClick={() => pick(a)}
                onKeyDown={(e) => onKeyDown(e, i)}
              >
                {t(`address.${a}`)}
              </button>
            ))}
          </div>
          <p className="type-caption muted">{t('settings.language.addressHint')}</p>
        </div>
      )}
    </SettingsCard>
  );
}
