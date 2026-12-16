import { useRef, type KeyboardEvent } from 'react';
import { useT } from '../../app/i18n';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useSettingsWriter } from '../../app/stores/use-settings-writer';
import type { Address } from '../../core/schemas';
import { PersonIcon } from '../../ui';
import { ChoiceGroup, SettingsRow, SettingsSection } from './SettingsCard';

const ADDRESSES: readonly Address[] = ['ban', 'anh', 'chi', 'bac', 'em'];

/**
 * "Xưng hô & ngôn ngữ": the form of address that fills every `{address}` slot,
 * and the UI language. The address row shows only in Vietnamese (in English
 * every form reads "you").
 */
export function LanguageCard({ id }: { id: string }) {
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
    <SettingsSection id={id} testId="settings-language" title={t('settings.section.language')} icon={<PersonIcon />} error={error}>
      {language === 'vi' && (
        <SettingsRow
          label={t('settings.language.address')}
          help={t('settings.language.addressHint')}
          control={(ids) => (
            <div className="settings-seg settings-seg--wide" role="radiogroup" aria-labelledby={ids.labelId} aria-describedby={ids.helpId}>
              {ADDRESSES.map((a, i) => (
                <button
                  key={a}
                  ref={(el) => {
                    radios.current[i] = el;
                  }}
                  type="button"
                  className="settings-seg__option"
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
          )}
        />
      )}
      <SettingsRow
        label={t('settings.language.language')}
        help={t('settings.language.languageHelp')}
        control={(ids) => (
          <ChoiceGroup
            ids={ids}
            value={language}
            options={[
              { value: 'vi', label: t('settings.language.vi') },
              { value: 'en', label: t('settings.language.en') },
            ]}
            onPick={(next) => void write(() => ({ language: next }))}
          />
        )}
      />
    </SettingsSection>
  );
}
