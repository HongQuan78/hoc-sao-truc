import { useT } from '../../app/i18n';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useSettingsWriter } from '../../app/stores/use-settings-writer';
import { GATE_LEVELS, nearestGateLevel } from '../../core/settings/noise-gate';
import { SettingsCard } from './SettingsCard';

/** Stepper glyphs; the buttons' accessible names come from the catalog. */
const MINUS = '−';
const PLUS = '+';

/**
 * "Micro": the noise gate as a 5-level stepper (Rất nhạy … Rất chặt). The
 * engine follows Settings.noiseGateRms through the config bridge (AD-2).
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
    <SettingsCard id="settings-mic" title={t('settings.mic.title')} error={error}>
      <div className="row">
        <span className="type-label" id="settings-gate-label">
          {t('settings.mic.gate')}
        </span>
        <span className="stepper">
          <button
            type="button"
            className="icon-button button--secondary"
            aria-label={t('settings.mic.gateDown')}
            disabled={level <= 0}
            onClick={() => step(-1)}
          >
            {MINUS}
          </button>
          <output className="type-numeric stepper__value" aria-labelledby="settings-gate-label" data-testid="settings-gate">
            {t(`settings.mic.level.${GATE_LEVELS[level].id}`)}
          </output>
          <button
            type="button"
            className="icon-button button--secondary"
            aria-label={t('settings.mic.gateUp')}
            disabled={level >= GATE_LEVELS.length - 1}
            onClick={() => step(1)}
          >
            {PLUS}
          </button>
        </span>
      </div>
      <p className="type-caption muted">{t('settings.mic.gateHint')}</p>
    </SettingsCard>
  );
}
