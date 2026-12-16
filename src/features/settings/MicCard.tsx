import { useT } from '../../app/i18n';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useSettingsWriter } from '../../app/stores/use-settings-writer';
import { GATE_LEVELS, nearestGateLevel } from '../../core/settings/noise-gate';
import { ErrorNotice } from '../../app/error-boundary';
import { SettingsRow, Stepper } from './SettingsCard';

/**
 * "Ngưỡng ồn" row of "Micro & độ trễ": the noise gate as a 5-level stepper
 * (Rất nhạy … Rất chặt) over a 5-step scale. The engine follows
 * Settings.noiseGateRms through the config bridge (AD-2).
 */
export function MicCard() {
  const t = useT();
  const level = useSettingsStore((s) => nearestGateLevel(s.settings.noiseGateRms));
  const { write, error } = useSettingsWriter();

  /** Steps from the stored value at write time, so quick taps compose. */
  const step = (by: number) =>
    void write((s) => {
      const i = Math.min(GATE_LEVELS.length - 1, Math.max(0, nearestGateLevel(s.noiseGateRms) + by));
      return { noiseGateRms: GATE_LEVELS[i].rms };
    });

  return (
    <SettingsRow
      testId="settings-mic"
      label={t('settings.mic.gate')}
      help={t('settings.mic.gateHint')}
      control={(ids) => (
        <div className="settings-gate">
          <Stepper
            value={t(`settings.mic.level.${GATE_LEVELS[level].id}`)}
            valueTestId="settings-gate"
            valueLabelledBy={ids.labelId}
            downLabel={t('settings.mic.gateDown')}
            upLabel={t('settings.mic.gateUp')}
            canDown={level > 0}
            canUp={level < GATE_LEVELS.length - 1}
            onStep={step}
          />
          <span className="settings-gate__scale" aria-hidden="true">
            {GATE_LEVELS.map((g, i) => (
              <i key={g.id} data-on={i <= level} />
            ))}
          </span>
          <span className="settings-gate__ends" aria-hidden="true">
            <span>{t('settings.mic.gateDown')}</span>
            <span>{t('settings.mic.gateUp')}</span>
          </span>
        </div>
      )}
    >
      {error && <ErrorNotice error={error} />}
    </SettingsRow>
  );
}
