import { useT } from '../../app/i18n';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useSettingsWriter } from '../../app/stores/use-settings-writer';
import { ChoiceGroup, SettingsCard, Toggle } from './SettingsCard';

/** "Giao diện": theme (Theo máy · Ngày · Đêm) and Chữ lớn (type ramp ×1.25). */
export function AppearanceCard() {
  const t = useT();
  const theme = useSettingsStore((s) => s.settings.theme);
  const largeText = useSettingsStore((s) => s.settings.largeText);
  const { write, error } = useSettingsWriter();

  return (
    <SettingsCard id="settings-appearance" title={t('settings.appearance.title')} error={error}>
      <ChoiceGroup
        legend={t('settings.appearance.theme')}
        value={theme}
        options={[
          { value: 'system', label: t('settings.appearance.system') },
          { value: 'light', label: t('settings.appearance.light') },
          { value: 'dark', label: t('settings.appearance.dark') },
        ]}
        onPick={(next) => void write(() => ({ theme: next }))}
      />
      <fieldset className="choice-group">
        <legend className="type-label">{t('settings.appearance.text')}</legend>
        <Toggle
          label={t('settings.appearance.largeText')}
          on={largeText}
          onToggle={() => void write((s) => ({ largeText: !s.largeText }))}
        />
      </fieldset>
    </SettingsCard>
  );
}
