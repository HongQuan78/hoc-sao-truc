import { useState } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { formatHz, renderToken, useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import type { AppError } from '../../core/errors';
import { A4_MAX_HZ, A4_MIN_HZ, A4_STEP_HZ, tongName, TONGS, type Tong } from '../../core/music';
import type { InstrumentProfile } from '../../core/schemas';

/** Stepper glyphs; the buttons' accessible names come from the catalog. */
const MINUS = '−';
const PLUS = '+';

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
    <li className="profile" data-active={active} data-testid="flute-profile" data-profile-id={profile.id}>
      <div className="row">
        <p className="type-title">{profile.name}</p>
        <span className="type-caption muted">
          {t('settings.flute.summary', { tong: renderToken(t, tongName(profile.tong, naming)), holes: profile.holes })}
        </span>
        {active ? (
          <span className="type-label" data-testid="flute-active">
            {t('settings.flute.active')}
          </span>
        ) : (
          <button type="button" className="button button--secondary" onClick={() => void run(() => store().activate(profile.id))}>
            {t('settings.flute.use')}
          </button>
        )}
      </div>

      {editing ? (
        <div className="row">
          <label className="type-label" htmlFor={nameId}>
            {t('settings.flute.nameLabel')}
          </label>
          <input
            id={nameId}
            className="text-input"
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={nameEmpty}
          />
          <button type="button" className="button button--secondary" onClick={() => void saveName()}>
            {t('settings.flute.save')}
          </button>
          <button
            type="button"
            className="button button--secondary"
            onClick={() => {
              setEditing(false);
              setName(profile.name);
              setNameEmpty(false);
            }}
          >
            {t('settings.flute.cancel')}
          </button>
          {nameEmpty && (
            <p className="type-caption" role="alert">
              {t('settings.flute.nameEmpty')}
            </p>
          )}
        </div>
      ) : null}

      <div className="row">
        <span className="type-label">{t('settings.flute.pitchLabel')}</span>
        <span className="stepper">
          <button
            type="button"
            className="icon-button button--secondary"
            aria-label={t('settings.flute.pitchDown')}
            disabled={a4 <= A4_MIN_HZ}
            onClick={() => void run(() => store().stepA4(profile.id, -A4_STEP_HZ))}
          >
            {MINUS}
          </button>
          <output className="type-numeric stepper__value" data-testid="flute-a4">
            {t('settings.flute.pitchValue', { hz: formatHz(a4, lang) })}
          </output>
          <button
            type="button"
            className="icon-button button--secondary"
            aria-label={t('settings.flute.pitchUp')}
            disabled={a4 >= A4_MAX_HZ}
            onClick={() => void run(() => store().stepA4(profile.id, A4_STEP_HZ))}
          >
            {PLUS}
          </button>
        </span>
      </div>

      <div className="row">
        {!editing && (
          <button type="button" className="button button--secondary" onClick={() => setEditing(true)}>
            {t('settings.flute.rename')}
          </button>
        )}
        {confirming ? (
          <>
            <span className="type-body-md">{t('settings.flute.confirmDelete', { name: profile.name })}</span>
            <button type="button" className="button button--secondary" onClick={() => void run(() => store().remove(profile.id))}>
              {t('settings.flute.delete')}
            </button>
            <button type="button" className="button button--secondary" onClick={() => setConfirming(false)}>
              {t('settings.flute.cancel')}
            </button>
          </>
        ) : (
          <button type="button" className="button button--secondary" disabled={only} onClick={() => setConfirming(true)}>
            {t('settings.flute.delete')}
          </button>
        )}
        {only && <span className="type-caption muted">{t('settings.flute.deleteLast')}</span>}
      </div>
      {error && <ErrorNotice error={error} />}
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
    <section id="flute-profiles" className="stack" aria-labelledby="flute-profiles-title" data-testid="flute-profiles">
      <h2 id="flute-profiles-title" className="type-headline-md" tabIndex={-1}>
        {t('settings.flute.title')}
      </h2>
      <ul className="profile-list">
        {profiles.map((p) => (
          <ProfileItem key={p.id} profile={p} active={p.id === activeId} only={profiles.length <= 1} />
        ))}
      </ul>
      <div className="row">
        <label className="type-label" htmlFor="new-flute-tong">
          {t('settings.flute.addTong')}
        </label>
        <select
          id="new-flute-tong"
          className="select"
          value={newTong}
          onChange={(e) => setNewTong(e.target.value as Tong)}
        >
          {TONGS.map((code) => (
            <option key={code} value={code}>
              {renderToken(t, tongName(code, naming))}
            </option>
          ))}
        </select>
        <button type="button" className="button button--secondary" onClick={() => void add()} data-testid="flute-add">
          {t('settings.flute.add')}
        </button>
      </div>
      {error && <ErrorNotice error={error} />}
      <p>
        <a className="button button--secondary" href={hrefs.setup()}>
          {t('settings.flute.rerunSetup')}
        </a>
      </p>
    </section>
  );
}
