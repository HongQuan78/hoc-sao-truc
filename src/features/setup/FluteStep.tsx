import { useState } from 'react';
import { loadChart } from '../../app/content/fingering';
import { renderToken, useT } from '../../app/i18n';
import { useActiveProfile, useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import type { AppError } from '../../core/errors';
import { isTong, tongName, TONGS, type Tong } from '../../core/music';
import { ErrorNotice } from '../../app/error-boundary';

const HOLES = 6;

/**
 * Step 1: tông and holes (EXPERIENCE.md Flow 1). "Tiếp" activates an existing
 * profile for that (tông, holes), or creates one at A4 440 and activates it.
 */
export function FluteStep({ onNext }: { onNext: () => void }) {
  const t = useT();
  const naming = useSettingsStore((s) => s.settings.naming);
  const active = useActiveProfile();
  const [tong, setTong] = useState<Tong | null>(() => (active && isTong(active.tong) ? active.tong : null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  const onSubmit = async () => {
    if (!tong) return;
    setError(null);
    const chart = loadChart(tong, HOLES);
    if (!chart.ok) {
      setError(chart.error);
      return;
    }
    setBusy(true);
    const store = useProfileStore.getState();
    const matches = (p: { tong: string; holes: number }) => p.tong === tong && p.holes === HOLES;
    // Prefer the active flute when it already matches (there may be several of that tông).
    const existing = active && matches(active) ? active : store.profiles.find(matches);
    const r = existing
      ? await store.activate(existing.id)
      : await store.create({
          name: t('settings.flute.defaultName', { tong: renderToken(t, tongName(tong, naming)) }),
          tong,
          holes: HOLES,
        });
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    onNext();
  };

  return (
    <div className="stack">
      <h2 className="type-headline-md">{t('setup.flute.greeting')}</h2>
      <fieldset className="choice-group" data-testid="tong-choices">
        <legend className="type-label">{t('setup.flute.tongLabel')}</legend>
        {TONGS.map((code) => (
          <button
            key={code}
            type="button"
            className="choice"
            aria-pressed={tong === code}
            data-tong={code}
            onClick={() => setTong(code)}
          >
            {renderToken(t, tongName(code, naming))}
          </button>
        ))}
      </fieldset>
      <fieldset className="choice-group">
        <legend className="type-label">{t('setup.flute.holesLabel')}</legend>
        <button type="button" className="choice" aria-pressed="true">
          {t('setup.flute.holesSix')}
        </button>
        <button type="button" className="choice" disabled aria-pressed="false">
          {t('setup.flute.holesTen')}
          <span className="type-caption muted">{t('setup.flute.soon')}</span>
        </button>
      </fieldset>
      {error && <ErrorNotice error={error} />}
      <div className="row">
        <button
          type="button"
          className="button button--primary"
          disabled={!tong || busy}
          onClick={() => void onSubmit()}
          data-testid="setup-next"
        >
          {busy ? t('setup.flute.saving') : t('setup.flute.next')}
        </button>
      </div>
    </div>
  );
}
