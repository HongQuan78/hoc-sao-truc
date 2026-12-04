import { useT } from '../../app/i18n';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useSettingsWriter } from '../../app/stores/use-settings-writer';
import type { NamingSettings } from '../../core/schemas';
import { ChoiceGroup, SettingsCard, Toggle } from './SettingsCard';

type BoolKey = 'octaveNumbers' | 'holeDiagram' | 'fingeringNames';

const TOGGLES: readonly { key: BoolKey; label: string }[] = [
  { key: 'octaveNumbers', label: 'settings.naming.octaveNumbers' },
  { key: 'holeDiagram', label: 'song.naming.diagram' },
  { key: 'fingeringNames', label: 'song.naming.fingeringNames' },
];

/**
 * "Tên nốt" (CAP-13): name style, octave numbers, hole diagram, fingering
 * names and accidentals. Settings owns them (AD-4); every name renderer,
 * the sheet included, follows the store.
 */
export function NamingCard() {
  const t = useT();
  const naming = useSettingsStore((s) => s.settings.naming);
  const { write, error } = useSettingsWriter();
  const patch = (change: (n: NamingSettings) => Partial<NamingSettings>) =>
    void write(({ naming: n }) => ({ naming: { ...n, ...change(n) } }));

  return (
    <SettingsCard id="settings-naming" title={t('song.naming.label')} error={error}>
      <ChoiceGroup
        legend={t('settings.naming.style')}
        value={naming.style}
        options={[
          { value: 'solfege', label: t('song.naming.solfege') },
          { value: 'letter', label: t('song.naming.letter') },
          { value: 'off', label: t('song.naming.off') },
        ]}
        onPick={(style) => patch(() => ({ style }))}
      />
      <fieldset className="choice-group">
        <legend className="type-label">{t('settings.naming.show')}</legend>
        {TOGGLES.map(({ key, label }) => (
          <Toggle key={key} label={t(label)} on={naming[key]} onToggle={() => patch((n) => ({ [key]: !n[key] }))} />
        ))}
      </fieldset>
      <ChoiceGroup
        legend={t('settings.naming.accidentals')}
        value={naming.accidentals}
        options={[
          { value: 'sharp', label: t('settings.naming.sharp') },
          { value: 'flat', label: t('settings.naming.flat') },
        ]}
        onPick={(accidentals) => patch(() => ({ accidentals }))}
      />
    </SettingsCard>
  );
}
