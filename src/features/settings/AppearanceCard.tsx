import { useT } from '../../app/i18n';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useSettingsWriter } from '../../app/stores/use-settings-writer';
import { SunIcon } from '../../ui';
import { ChoiceGroup, SettingsRow, SettingsSection, Toggle } from './SettingsCard';

/** "Giao diện": theme (Theo máy · Ngày · Đêm) and Chữ lớn (type ramp ×1.25). */
export function AppearanceCard({ id }: { id: string }) {
  const t = useT();
  const theme = useSettingsStore((s) => s.settings.theme);
  const largeText = useSettingsStore((s) => s.settings.largeText);
  const { write, error } = useSettingsWriter();

  return (
    <SettingsSection id={id} testId="settings-appearance" title={t('settings.section.appearance')} icon={<SunIcon />} error={error}>
      <SettingsRow
        label={t('settings.appearance.theme')}
        help={t('settings.appearance.themeHelp')}
        control={(ids) => (
          <ChoiceGroup
            ids={ids}
            value={theme}
            options={[
              { value: 'system', label: t('settings.appearance.system') },
              { value: 'light', label: t('settings.appearance.light') },
              { value: 'dark', label: t('settings.appearance.dark') },
            ]}
            onPick={(next) => void write(() => ({ theme: next }))}
          />
        )}
      />
      <SettingsRow
        label={t('settings.appearance.largeText')}
        help={t('settings.appearance.largeTextHelp')}
        control={(ids) => <Toggle ids={ids} on={largeText} onToggle={() => void write((s) => ({ largeText: !s.largeText }))} />}
      />
    </SettingsSection>
  );
}
