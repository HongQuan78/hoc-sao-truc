import { useT } from '../../app/i18n';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useSettingsWriter } from '../../app/stores/use-settings-writer';
import type { NamingSettings } from '../../core/schemas';
import { NoteNameIcon } from '../../ui';
import { ChoiceGroup, SettingsRow, SettingsSection, Toggle } from './SettingsCard';

type BoolKey = 'octaveNumbers' | 'holeDiagram' | 'fingeringNames';

const TOGGLES: readonly { key: BoolKey; label: string; help: string }[] = [
  { key: 'octaveNumbers', label: 'settings.naming.octaveNumbers', help: 'settings.naming.octaveNumbersHelp' },
  { key: 'holeDiagram', label: 'song.naming.diagram', help: 'song.naming.diagramHelp' },
  { key: 'fingeringNames', label: 'song.naming.fingeringNames', help: 'song.naming.fingeringNamesHelp' },
];

/**
 * "Tên nốt & thế bấm" (CAP-13): name style, accidentals, octave numbers, hole
 * diagram and fingering names. Settings owns them (AD-4); every name
 * renderer, the sheet included, follows the store.
 */
export function NamingCard({ id }: { id: string }) {
  const t = useT();
  const naming = useSettingsStore((s) => s.settings.naming);
  const { write, error } = useSettingsWriter();
  const patch = (change: (n: NamingSettings) => Partial<NamingSettings>) =>
    void write(({ naming: n }) => ({ naming: { ...n, ...change(n) } }));

  return (
    <SettingsSection id={id} testId="settings-naming" title={t('settings.section.naming')} icon={<NoteNameIcon />} error={error}>
      <SettingsRow
        label={t('settings.naming.style')}
        help={t('settings.naming.styleHelp')}
        control={(ids) => (
          <ChoiceGroup
            ids={ids}
            value={naming.style}
            options={[
              { value: 'solfege', label: t('song.naming.solfege') },
              { value: 'letter', label: t('song.naming.letter') },
              { value: 'off', label: t('song.naming.off') },
            ]}
            onPick={(style) => patch(() => ({ style }))}
          />
        )}
      />
      <SettingsRow
        label={t('settings.naming.accidentals')}
        help={t('settings.naming.accidentalsHelp')}
        control={(ids) => (
          <ChoiceGroup
            ids={ids}
            value={naming.accidentals}
            options={[
              { value: 'sharp', label: t('settings.naming.sharp') },
              { value: 'flat', label: t('settings.naming.flat') },
            ]}
            onPick={(accidentals) => patch(() => ({ accidentals }))}
          />
        )}
      />
      {TOGGLES.map(({ key, label, help }) => (
        <SettingsRow
          key={key}
          label={t(label)}
          help={t(help)}
          control={(ids) => <Toggle ids={ids} on={naming[key]} onToggle={() => patch((n) => ({ [key]: !n[key] }))} />}
        />
      ))}
    </SettingsSection>
  );
}
