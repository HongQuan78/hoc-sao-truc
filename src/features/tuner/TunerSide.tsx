/**
 * The Tuner's right column (key-tuner mock): the "Thế bấm" card for the shown
 * note (or "Không cần micro" while the mic is denied), the "Sáo của bạn" card
 * with the tông tiles and A4, and the keyboard hint.
 */
import { useState } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { formatHz, renderToken, useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { useActiveProfile, useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import type { AppError } from '../../core/errors';
import {
  A4_MAX_HZ,
  A4_MIN_HZ,
  A4_STEP_HZ,
  fingeringFor,
  fingeringNameOf,
  registerOf,
  tongName,
  TONGS,
  type Tong,
} from '../../core/music';
import { DEFAULT_A4_HZ } from '../../core/pitch';
import type { FingeringChart, HoleState } from '../../core/schemas';
import { ButtonLink, ChevronIcon, FingeringDiagram, FluteIcon, LibraryIcon, SettingsIcon, TheoryIcon } from '../../ui';
import { noteNameOf } from './tuner-text';

/** Stepper glyphs and the A4 name; the buttons' accessible names come from the catalog. */
const MINUS = '−';
const PLUS = '+';
const A4_NAME = 'A4';
/** The ghost diagram before a note is heard: six open holes, drawn faded. */
const GHOST_HOLES: readonly HoleState[] = ['open', 'open', 'open', 'open', 'open', 'open'];

/** Fingering for the shown note; tapping the diagram toggles the fingering name. */
function FingeringCard({ note, chart }: { note: number | null; chart: FingeringChart | null }) {
  const t = useT();
  const namingSettings = useSettingsStore((s) => s.settings.naming);
  const fingeringNames = useSettingsStore((s) => s.settings.naming.fingeringNames);
  const [showName, setShowName] = useState(fingeringNames);
  const entry = note !== null && chart ? fingeringFor(note, chart) : null;

  let body;
  if (note === null || !chart) {
    body = (
      <>
        <p className="tuner-fingering__head">
          <span className="tuner-fingering__note" data-ghost={note === null}>
            {note === null ? t('tuner.fingering.empty') : noteNameOf(t, note, namingSettings)}
          </span>
        </p>
        <div className="tuner-fingering__ghost" aria-hidden="true" data-testid="tuner-fingering-ghost">
          <FingeringDiagram holes={GHOST_HOLES} size={20} numbers label="" />
        </div>
        <p className="tuner-panel__caption" data-testid="tuner-fingering-none">
          {t(chart ? 'tuner.fingering.none' : 'tuner.fingering.noFlute')}
        </p>
      </>
    );
  } else if (!entry) {
    body = (
      <>
        <p className="tuner-fingering__head">
          <span className="tuner-fingering__note">{noteNameOf(t, note, namingSettings)}</span>
        </p>
        <p className="tuner-panel__caption" data-testid="tuner-fingering-none">
          {t('tuner.fingering.outOfRange')}
        </p>
      </>
    );
  } else {
    const name = renderToken(t, fingeringNameOf(entry));
    const register = registerOf(entry);
    body = (
      <div className="tuner-fingering__body" data-testid="tuner-fingering">
        <p className="tuner-fingering__head">
          <span className="tuner-fingering__note">{noteNameOf(t, note, namingSettings)}</span>
          {register && <span className="tuner-fingering__register">{renderToken(t, register)}</span>}
        </p>
        <button
          type="button"
          className="tuner-fingering__button"
          aria-pressed={showName}
          onClick={() => setShowName((v) => !v)}
          data-testid="tuner-fingering-toggle"
        >
          <FingeringDiagram holes={entry.holes} size={20} numbers label={t('fingering.aria', { name })} />
        </button>
        {showName ? (
          <p className="tuner-fingering__name" data-testid="tuner-fingering-name">
            {name}
          </p>
        ) : (
          <p className="tuner-panel__caption">{t('tuner.fingering.toggle')}</p>
        )}
        {chart.placeholder && <p className="tuner-panel__caption">{t('fingering.placeholder')}</p>}
      </div>
    );
  }

  return (
    <section className="tuner-panel tuner-fingering" aria-labelledby="tuner-fingering-title" data-testid="tuner-fingering-card">
      <h2 className="tuner-panel__title" id="tuner-fingering-title">
        <FluteIcon />
        {t('tuner.fingering.title')}
      </h2>
      {body}
    </section>
  );
}

/** While the mic is denied: what still works without it. */
function NoMicCard() {
  const t = useT();
  const links = [
    { href: hrefs.library(), icon: <LibraryIcon />, title: t('tuner.noMic.library'), hint: t('tuner.noMic.libraryHint') },
    { href: hrefs.theory(), icon: <TheoryIcon />, title: t('tuner.noMic.theory'), hint: t('tuner.noMic.theoryHint') },
  ];
  return (
    <section className="tuner-panel" aria-labelledby="tuner-nomic-title" data-testid="tuner-no-mic">
      <h2 className="tuner-panel__title" id="tuner-nomic-title">
        {t('tuner.noMic.title')}
      </h2>
      <ul className="tuner-links">
        {links.map((l) => (
          <li key={l.href}>
            <a className="tuner-links__link" href={l.href}>
              <span className="tuner-links__tile" aria-hidden="true">
                {l.icon}
              </span>
              <span className="tuner-links__text">
                <span className="tuner-links__title">{l.title}</span>
                <span className="tuner-links__hint">{l.hint}</span>
              </span>
              <ChevronIcon className="tuner-links__chevron" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Tông and A4 of the active flute; both write through the profile store (the config bridge follows). */
function FluteCard() {
  const t = useT();
  const lang = useSettingsStore((s) => s.settings.language);
  const namingSettings = useSettingsStore((s) => s.settings.naming);
  const profile = useActiveProfile();
  const [pendingTong, setPendingTong] = useState<Tong | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const disabled = !profile;
  const shownTong = pendingTong ?? profile?.tong ?? null;

  const pickTong = async (tong: Tong) => {
    if (!profile || pendingTong || tong === profile.tong) return;
    setError(null);
    setPendingTong(tong);
    const store = useProfileStore.getState();
    // Switch flutes: never edit an existing profile's tông, so each flute keeps its own A4.
    const existing = store.profiles.find((p) => p.tong === tong && p.holes === profile.holes);
    const r = existing
      ? await store.activate(existing.id)
      : await store.create({
          name: t('settings.flute.defaultName', { tong: renderToken(t, tongName(tong, namingSettings)) }),
          tong,
          holes: profile.holes,
        });
    setPendingTong(null);
    if (!r.ok) setError(r.error);
  };

  const stepA4 = async (delta: number) => {
    if (!profile) return;
    setError(null);
    const r = await useProfileStore.getState().stepA4(profile.id, delta);
    if (!r.ok) setError(r.error);
  };

  // Without a profile the tuner runs on the default A4, so that is what it shows.
  const a4 = profile?.a4Hz ?? DEFAULT_A4_HZ;
  const step = formatHz(A4_STEP_HZ, lang);

  return (
    <section
      className="tuner-panel tuner-flute"
      aria-labelledby="tuner-flute-title"
      data-disabled={disabled}
      data-testid="tuner-controls"
    >
      <h2 className="tuner-panel__title" id="tuner-flute-title">
        <SettingsIcon />
        {t('tuner.flute.title')}
      </h2>
      <fieldset className="tuner-flute__tongs" disabled={disabled} data-testid="tuner-tongs">
        <legend className="tuner-flute__label">{t('tuner.tong.label')}</legend>
        <div className="tuner-flute__tiles">
          {TONGS.map((code) => (
            <button
              key={code}
              type="button"
              className="tuner-tile"
              aria-pressed={shownTong === code}
              data-tong={code}
              disabled={disabled || pendingTong !== null}
              onClick={() => void pickTong(code)}
            >
              {renderToken(t, tongName(code, namingSettings))}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="tuner-flute__a4">
        <div className="tuner-flute__a4-text">
          <span className="tuner-flute__label">{t('tuner.pitch.label', { name: A4_NAME })}</span>
          <span className="tuner-panel__caption">{t('tuner.pitch.hint')}</span>
        </div>
        <span className="stepper">
          <button
            type="button"
            className="icon-button icon-button--bordered"
            aria-label={t('tuner.pitch.down', { name: A4_NAME, step })}
            disabled={disabled || a4 <= A4_MIN_HZ}
            onClick={() => void stepA4(-A4_STEP_HZ)}
          >
            {MINUS}
          </button>
          <output className="type-numeric stepper__value" data-testid="tuner-a4">
            {t('tuner.pitch.value', { hz: formatHz(a4, lang) })}
          </output>
          <button
            type="button"
            className="icon-button icon-button--bordered"
            aria-label={t('tuner.pitch.up', { name: A4_NAME, step })}
            disabled={disabled || a4 >= A4_MAX_HZ}
            onClick={() => void stepA4(A4_STEP_HZ)}
          >
            {PLUS}
          </button>
        </span>
      </div>
      {!profile && (
        <div className="tuner-flute__setup" data-testid="tuner-no-profile">
          <p className="tuner-panel__caption">{t('tuner.noProfile')}</p>
          <ButtonLink variant="secondary" href={hrefs.setup()}>
            {t('tuner.noProfile.link')}
          </ButtonLink>
        </div>
      )}
      {error && <ErrorNotice error={error} />}
    </section>
  );
}

export function TunerSide({ note, chart, denied }: { note: number | null; chart: FingeringChart | null; denied: boolean }) {
  const t = useT();
  return (
    <div className="tuner__side">
      {denied ? <NoMicCard /> : <FingeringCard note={note} chart={chart} />}
      <FluteCard />
      {!denied && (
        <p className="kbd-hint tuner__keys">
          <kbd className="kbd">{t('tuner.kbd.space')}</kbd>
          <span>{t('tuner.keys.space')}</span>
        </p>
      )}
    </div>
  );
}
