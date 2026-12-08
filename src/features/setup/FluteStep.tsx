import { useRef, useState, type KeyboardEvent } from 'react';
import { renderToken, useT } from '../../app/i18n';
import { useActiveProfile } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import type { AppError } from '../../core/errors';
import { isTong, tongName, TONGS, type Tong } from '../../core/music';
import { ErrorNotice } from '../../app/error-boundary';
import { ArrowRightIcon, CheckIcon, InfoIcon } from '../../ui';
import { DEFAULT_TONG, ensureProfile } from './ensure-profile';
import { SetupFooter, StepHeading } from './step-parts';

/** "Bb" → "B♭": the letter shown under the tông name. */
const letterOf = (code: Tong): string => (code.length === 2 ? `${code[0]}♭` : code);

const NEXT_KEYS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * Step 1: the flute's tông, on 7 choice tiles (a radio group with arrow keys;
 * Rê is tagged "Phổ biến"); holes are a fixed 6. "Tiếp" activates the
 * matching profile or creates one at A4 440 (`ensureProfile`).
 */
export function FluteStep({ onNext, onBack }: { onNext: () => void; onBack?: () => void }) {
  const t = useT();
  const naming = useSettingsStore((s) => s.settings.naming);
  const active = useActiveProfile();
  const [tong, setTong] = useState<Tong | null>(() => (active && isTong(active.tong) ? active.tong : null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const tiles = useRef<(HTMLButtonElement | null)[]>([]);

  const onSubmit = async () => {
    if (!tong) return;
    setError(null);
    setBusy(true);
    const r = await ensureProfile(tong);
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    onNext();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const step = NEXT_KEYS[e.key];
    const from = tong ? TONGS.indexOf(tong) : -1;
    let to: number | null = null;
    if (step) to = from < 0 ? (step > 0 ? 0 : TONGS.length - 1) : (from + step + TONGS.length) % TONGS.length;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = TONGS.length - 1;
    if (to === null) return;
    e.preventDefault();
    setTong(TONGS[to]);
    tiles.current[to]?.focus();
  };

  const stepName = t('setup.steps.flute');
  return (
    <div className="setup-card" data-testid="setup-flute">
      <div className="setup-card__body">
        <StepHeading kicker={t('setup.kicker', { step: 1, name: stepName })} title={t('setup.flute.greeting')} lead={t('setup.flute.lead')} />
        <p className="setup-label" id="setup-tong-label">
          {t('setup.flute.tongLabel')}
        </p>
        <div className="tong-tiles" role="radiogroup" aria-labelledby="setup-tong-label" data-testid="tong-choices" onKeyDown={onKeyDown}>
          {TONGS.map((code, i) => {
            const checked = tong === code;
            const name = renderToken(t, tongName(code, naming));
            // Roving tab stop: the checked tile, or the first one while nothing is picked.
            const tabbable = checked || (!tong && i === 0);
            return (
              <button
                key={code}
                ref={(el) => {
                  tiles.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={checked}
                tabIndex={tabbable ? 0 : -1}
                className="tong-tile"
                data-tong={code}
                onClick={() => setTong(code)}
              >
                <span className="tong-tile__name">{name}</span>
                {letterOf(code) !== name && (
                  <span className="tong-tile__letter" aria-hidden="true">
                    {letterOf(code)}
                  </span>
                )}
                {checked && (
                  <span className="tong-tile__tick" aria-hidden="true">
                    <CheckIcon />
                  </span>
                )}
                {code === DEFAULT_TONG && <span className="tong-tile__tag">{t('setup.flute.popular')}</span>}
              </button>
            );
          })}
        </div>
        <div className="setup-hint">
          <span className="setup-hint__icon" aria-hidden="true">
            <InfoIcon />
          </span>
          <p>
            <strong>{t('setup.flute.hintTitle')}</strong> {t('setup.flute.hintBody')}
          </p>
        </div>
        <p className="setup-label">{t('setup.flute.holesLabel')}</p>
        <div className="setup-holes">
          <span className="setup-tag">{t('setup.flute.holesSix')}</span>
          <span className="setup-caption">{t('setup.flute.holesNote')}</span>
        </div>
        {error && <ErrorNotice error={error} />}
      </div>
      <SetupFooter
        onBack={onBack}
        backDisabled={busy}
        note={tong ? t('setup.flute.changeLater') : null}
        primary={{
          label: busy ? t('setup.flute.saving') : t('setup.flute.next'),
          icon: busy ? null : <ArrowRightIcon />,
          onClick: () => void onSubmit(),
          disabled: !tong || busy,
          disabledReason: !tong ? t('setup.flute.pickFirst') : undefined,
          testId: 'setup-next',
        }}
      />
    </div>
  );
}
