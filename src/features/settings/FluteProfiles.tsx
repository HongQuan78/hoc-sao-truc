import { useState } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { formatHz, renderToken, useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import type { AppError } from '../../core/errors';
import { A4_MAX_HZ, A4_MIN_HZ, A4_STEP_HZ, tongName, TONGS, type Tong } from '../../core/music';
import type { InstrumentProfile } from '../../core/schemas';
import { Button, ButtonLink, FluteIcon, RefreshIcon } from '../../ui';
import { SettingsRow, SettingsSection, Stepper } from './SettingsCard';

function ProfileItem({ profile, active, only }: { profile: InstrumentProfile; active: boolean; only: boolean }) {
  const t = useT();
  const lang = useSettingsStore((s) => s.settings.language);
  const naming = useSettingsStore((s) => s.settings.naming);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(profile.name);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [nameEmpty, setNameEmpty] = useState(false);
  const store = useProfileStore.getState;

  const run = async (op: () => Promise<{ ok: boolean; error?: AppError }>) => {
    setError(null);
    const r = await op();
    if (!r.ok && r.error) setError(r.error);
    return r.ok;
  };

  const saveName = async () => {
    if (name.trim() === '') {
      setNameEmpty(true);
      return;
    }
    setNameEmpty(false);
    if (await run(() => store().rename(profile.id, name))) setEditing(false);
  };

  const a4 = profile.a4Hz;
  const nameId = `flute-name-${profile.id}`;

  return (
    <li className="settings-profile" data-active={active} data-testid="flute-profile" data-profile-id={profile.id}>
      <div className="settings-row">
        <div className="settings-profile__id">
          <span className="settings-profile__icon" data-active={active} aria-hidden="true">
            <FluteIcon width={20} height={20} />
          </span>
          <div className="settings-profile__text">
            <p className="settings-profile__name">{profile.name}</p>
            <span className="settings-row__help">
              {t('settings.flute.summary', { tong: renderToken(t, tongName(profile.tong, naming)), holes: profile.holes })}
            </span>
          </div>
          {active && (
            <span className="settings-tag settings-tag--on" data-testid="flute-active">
              {t('settings.flute.active')}
            </span>
          )}
        </div>
        <div className="settings-row__control settings-profile__actions">
          {!active && (
            <Button variant="secondary" onClick={() => void run(() => store().activate(profile.id))}>
              {t('settings.flute.use')}
            </Button>
          )}
          {!editing && !confirming && (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              {t('settings.flute.rename')}
            </Button>
          )}
          {!confirming && (
            <Button variant="ghost" disabled={only} disabledReason={t('settings.flute.deleteLast')} onClick={() => setConfirming(true)}>
              {t('settings.flute.delete')}
            </Button>
          )}
        </div>
      </div>

      {editing && (
        <div className="settings-row settings-profile__edit">
          <div className="settings-row__text">
            <label className="settings-row__label" htmlFor={nameId}>
              {t('settings.flute.nameLabel')}
            </label>
            <input
              id={nameId}
              className="settings-input"
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={nameEmpty}
            />
            {nameEmpty && (
              <p className="settings-row__help settings-row__help--error" role="alert">
                {t('settings.flute.nameEmpty')}
              </p>
            )}
          </div>
          <div className="settings-row__control">
            <Button
              variant="ghost"
              onClick={() => {
                setEditing(false);
                setName(profile.name);
                setNameEmpty(false);
              }}
            >
              {t('settings.flute.cancel')}
            </Button>
            <Button variant="primary" onClick={() => void saveName()}>
              {t('settings.flute.save')}
            </Button>
          </div>
        </div>
      )}

      {confirming && (
        <div className="settings-row settings-profile__confirm">
          <div className="settings-row__text">
            <p className="settings-row__label">{t('settings.flute.confirmDelete', { name: profile.name })}</p>
          </div>
          <div className="settings-row__control">
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              {t('settings.flute.cancel')}
            </Button>
            <Button variant="destructive" onClick={() => void run(() => store().remove(profile.id))}>
              {t('settings.flute.delete')}
            </Button>
          </div>
        </div>
      )}

      <SettingsRow
        labelAs="span"
        label={t('settings.flute.pitchLabel')}
        help={t('settings.flute.pitchHelp')}
        control={(ids) => (
          <Stepper
            value={t('settings.flute.pitchValue', { hz: formatHz(a4, lang) })}
            valueTestId="flute-a4"
            valueLabelledBy={ids.labelId}
            downLabel={t('settings.flute.pitchDown')}
            upLabel={t('settings.flute.pitchUp')}
            canDown={a4 > A4_MIN_HZ}
            canUp={a4 < A4_MAX_HZ}
            onStep={(dir) => void run(() => store().stepA4(profile.id, dir * A4_STEP_HZ))}
          />
        )}
      />
      {error && (
        <div className="settings-card__notice">
          <ErrorNotice error={error} />
        </div>
      )}
    </li>
  );
}

/** "Sáo của bạn": add, rename, delete, activate, A4 438–445 in 0.5 Hz steps, re-run Setup (CAP-13). */
export function FluteProfiles() {
  const t = useT();
  const profiles = useProfileStore((s) => s.profiles);
  const activeId = useSettingsStore((s) => s.settings.activeProfileId);
  const naming = useSettingsStore((s) => s.settings.naming);
  const [newTong, setNewTong] = useState<Tong>('D');
  const [error, setError] = useState<AppError | null>(null);

  const add = async () => {
    setError(null);
    const r = await useProfileStore.getState().create(
      { name: t('settings.flute.defaultName', { tong: renderToken(t, tongName(newTong, naming)) }), tong: newTong, holes: 6 },
      { activate: false },
    );
    if (!r.ok) setError(r.error);
  };

  return (
    <SettingsSection id="flute-profiles" testId="flute-profiles" title={t('settings.section.flute')} icon={<FluteIcon />} error={error}>
      <ul className="settings-profiles">
        {profiles.map((p) => (
          <ProfileItem key={p.id} profile={p} active={p.id === activeId} only={profiles.length <= 1} />
        ))}
      </ul>
      <SettingsRow
        stacked
        label={t('settings.flute.add')}
        help={t('settings.flute.addHelp')}
        control={(ids) => (
          <>
            <div className="settings-tiles" role="group" aria-label={t('settings.flute.addTong')} aria-describedby={ids.helpId}>
              {TONGS.map((code) => (
                <button
                  key={code}
                  type="button"
                  className="settings-tile"
                  aria-pressed={newTong === code}
                  data-tong={code}
                  onClick={() => setNewTong(code)}
                >
                  {renderToken(t, tongName(code, naming))}
                </button>
              ))}
            </div>
            <Button variant="secondary" onClick={() => void add()} data-testid="flute-add">
              {t('settings.flute.add')}
            </Button>
          </>
        )}
      />
      <SettingsRow
        label={t('settings.flute.rerunSetup')}
        help={t('settings.flute.rerunHelp')}
        control={() => (
          <ButtonLink variant="secondary" href={hrefs.setup()} icon={<RefreshIcon />}>
            {t('settings.flute.rerunSetup')}
          </ButtonLink>
        )}
      />
    </SettingsSection>
  );
}
