import { useRef, useState } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { useT } from '../../app/i18n';
import { useSettingsStore } from '../../app/stores/settings-store';
import type { AppError } from '../../core/errors';
import type { NamingSettings } from '../../core/schemas';

/** A change computed from the naming settings current when the write runs (so queued taps compose). */
type NamingChange = (current: NamingSettings) => Partial<NamingSettings>;

const STYLES: readonly { value: NamingSettings['style']; key: string }[] = [
  { value: 'solfege', key: 'song.naming.solfege' },
  { value: 'letter', key: 'song.naming.letter' },
  { value: 'off', key: 'song.naming.off' },
];

/**
 * "Tên nốt" row on the Song screen: name style (Đô Rê Mi · C D E · Tắt) and
 * the "Thế bấm" / "Tên thế bấm" toggles. Every change writes Settings, the
 * only owner of naming options (AD-4); the sheet follows the store.
 */
export function NamingControls() {
  const t = useT();
  const naming = useSettingsStore((s) => s.settings.naming);
  const [error, setError] = useState<AppError | null>(null);

  /** Writes run one after another: each starts from the result of the previous one. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const write = (change: NamingChange) => {
    setError(null);
    const next = queue.current.then(async () => {
      const current = useSettingsStore.getState().settings.naming;
      const r = await useSettingsStore.getState().update({ naming: { ...current, ...change(current) } });
      if (!r.ok) setError(r.error);
    });
    queue.current = next;
    return next;
  };

  return (
    <div className="stack naming-controls">
      <div className="row naming-controls__row">
        <fieldset className="choice-group">
          <legend className="type-label">{t('song.naming.label')}</legend>
          {STYLES.map(({ value, key }) => (
            <button
              key={value}
              type="button"
              className="choice"
              aria-pressed={naming.style === value}
              onClick={() => void write(() => ({ style: value }))}
            >
              {t(key)}
            </button>
          ))}
        </fieldset>
        <div className="choice-group naming-controls__toggles">
          <button
            type="button"
            className="choice"
            aria-pressed={naming.holeDiagram}
            onClick={() => void write((n) => ({ holeDiagram: !n.holeDiagram }))}
          >
            {t('song.naming.diagram')}
          </button>
          <button
            type="button"
            className="choice"
            aria-pressed={naming.fingeringNames}
            onClick={() => void write((n) => ({ fingeringNames: !n.fingeringNames }))}
          >
            {t('song.naming.fingeringNames')}
          </button>
        </div>
      </div>
      {error && <ErrorNotice error={error} />}
    </div>
  );
}
