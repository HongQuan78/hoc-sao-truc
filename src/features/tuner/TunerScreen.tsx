/**
 * Tuner (CAP-2, EXPERIENCE.md → Tuner): note card with name, octave, Hz,
 * cents and fingering, the breath ribbon, the 5 s pitch trail, gate / air /
 * silence hints, and the tông and A4 selectors of the active flute.
 *
 * Frames never reach React state (AD-3): `useTunerLoop` reads them outside
 * React and draws through refs on requestAnimationFrame; React only renders
 * the low-rate status (shown note, zone, hint) when it changes.
 */
import { createRef, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { engine } from '../../app/audio-engine';
import { loadChart } from '../../app/content/fingering';
import { ErrorNotice } from '../../app/error-boundary';
import { formatHz, renderToken, useT, type TFunction } from '../../app/i18n';
import { MicDeniedHelp } from '../../app/mic';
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
  naming,
  registerOf,
  tongName,
  TONGS,
  type Tong,
} from '../../core/music';
import { formatCents, notePartsOf, RIBBON_RANGE_CENTS, TRAIL_WINDOW_S, tuneZoneOf } from '../../core/pitch';
import type { TuneZone } from '../../core/scoring';
import type { FingeringChart, NamingSettings } from '../../core/schemas';
import { BreathRibbon, FEEDBACK_STYLE, FingeringDiagram, NoteBadge, PitchTrail } from '../../ui';
import { IDLE_STATUS, type TunerStatus } from './tuner-model';
import { useTunerLoop, type TunerRefs, type TunerText } from './use-tuner-loop';

/** Stepper glyphs and the A4 name; the buttons' accessible names come from the catalog. */
const MINUS = '−';
const PLUS = '+';
const A4_NAME = 'A4';
const META_SEPARATOR = ' · ';
const RIBBON_SCALE = [-RIBBON_RANGE_CENTS, -25, 0, 25, RIBBON_RANGE_CENTS].map(formatCents);

const HINT_KEY: Record<TunerStatus['hint'], string> = {
  idle: 'tuner.hint.idle',
  air: 'tuner.hint.air',
  silence: 'tuner.hint.silence',
  sharp: 'tuner.hint.sharp',
  flat: 'tuner.hint.flat',
  in: 'tuner.hint.in',
};

const octaveOf = (note: number) => notePartsOf(note).octave;

/** The note name without its octave (the octave is shown on its own). */
const noteNameOf = (t: TFunction, note: number, settings: NamingSettings) =>
  renderToken(t, naming(note, { ...settings, octaveNumbers: false }, null));

/** Words lead, numbers follow: "Hơi cao" / "Thấp" (the cents sit in the chip's detail). */
function zoneWord(t: TFunction, zone: TuneZone, dir: number): string {
  if (zone === 'in') return t(FEEDBACK_STYLE.in.wordKey);
  if (zone === 'near') return t(dir > 0 ? 'tuner.zone.nearHigh' : 'tuner.zone.nearLow');
  return t(dir > 0 ? 'tuner.zone.farHigh' : 'tuner.zone.farLow');
}

function isFormControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'SUMMARY'].includes(target.tagName);
}

/** Fingering for the shown note; tapping the diagram toggles the fingering name. */
function TunerFingering({ note, chart }: { note: number | null; chart: FingeringChart | null }) {
  const t = useT();
  const fingeringNames = useSettingsStore((s) => s.settings.naming.fingeringNames);
  const [showName, setShowName] = useState(fingeringNames);
  if (!chart) return null;
  if (note === null) {
    return (
      <p className="type-caption muted" data-testid="tuner-fingering-none">
        {t('tuner.fingering.none')}
      </p>
    );
  }
  const entry = fingeringFor(note, chart);
  if (!entry) {
    return (
      <p className="type-caption muted" data-testid="tuner-fingering-none">
        {t('tuner.fingering.outOfRange')}
      </p>
    );
  }
  const name = renderToken(t, fingeringNameOf(entry));
  const register = registerOf(entry);
  return (
    <div className="tuner__fingering" data-testid="tuner-fingering">
      <button
        type="button"
        className="tuner__fingering-button"
        aria-pressed={showName}
        onClick={() => setShowName((v) => !v)}
        data-testid="tuner-fingering-toggle"
      >
        <FingeringDiagram holes={entry.holes} size={14} label={t('fingering.aria', { name })} />
      </button>
      {showName ? (
        <p className="type-body-md" data-testid="tuner-fingering-name">
          {name}
        </p>
      ) : (
        <p className="type-caption muted">{t('tuner.fingering.toggle')}</p>
      )}
      {register && <p className="type-caption muted">{renderToken(t, register)}</p>}
      {chart.placeholder && <p className="type-caption muted">{t('fingering.placeholder')}</p>}
    </div>
  );
}

/** Tông and A4 of the active flute; both write through the profile store (the config bridge follows). */
function TunerControls() {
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

  const a4 = profile?.a4Hz ?? null;
  const step = formatHz(A4_STEP_HZ, lang);

  return (
    <section className="tuner__controls stack" data-testid="tuner-controls">
      <fieldset className="choice-group" disabled={disabled} data-testid="tuner-tongs">
        <legend className="type-label">{t('tuner.tong.label')}</legend>
        {TONGS.map((code) => (
          <button
            key={code}
            type="button"
            className="choice"
            aria-pressed={shownTong === code}
            data-tong={code}
            disabled={disabled || pendingTong !== null}
            onClick={() => void pickTong(code)}
          >
            {renderToken(t, tongName(code, namingSettings))}
          </button>
        ))}
      </fieldset>
      <div className="row">
        <span className="type-label">{t('tuner.pitch.label', { name: A4_NAME })}</span>
        <span className="stepper">
          <button
            type="button"
            className="icon-button button--secondary"
            aria-label={t('tuner.pitch.down', { name: A4_NAME, step })}
            disabled={a4 === null || a4 <= A4_MIN_HZ}
            onClick={() => void stepA4(-A4_STEP_HZ)}
          >
            {MINUS}
          </button>
          <output className="type-numeric stepper__value" data-testid="tuner-a4">
            {a4 === null ? t('tuner.none') : t('tuner.pitch.value', { hz: formatHz(a4, lang) })}
          </output>
          <button
            type="button"
            className="icon-button button--secondary"
            aria-label={t('tuner.pitch.up', { name: A4_NAME, step })}
            disabled={a4 === null || a4 >= A4_MAX_HZ}
            onClick={() => void stepA4(A4_STEP_HZ)}
          >
            {PLUS}
          </button>
        </span>
      </div>
      {!profile && (
        <div className="row" data-testid="tuner-no-profile">
          <p className="type-body-md muted">{t('tuner.noProfile')}</p>
          <a className="button button--secondary" href={hrefs.setup()}>
            {t('tuner.noProfile.link')}
          </a>
        </div>
      )}
      {error && <ErrorNotice error={error} />}
    </section>
  );
}

export function TunerScreen() {
  const t = useT();
  const lang = useSettingsStore((s) => s.settings.language);
  const namingSettings = useSettingsStore((s) => s.settings.naming);
  const profile = useActiveProfile();
  const engineState = useSyncExternalStore(engine.subscribeState, () => engine.state);
  const [listening, setListening] = useState(true);
  const [startError, setStartError] = useState<AppError | null>(null);
  const [status, setStatus] = useState<TunerStatus>(IDLE_STATUS);
  const [refs] = useState<TunerRefs>(() => ({
    ribbon: createRef(),
    marker: createRef(),
    canvas: createRef(),
    hz: createRef(),
    cents: createRef(),
    chipCents: createRef(),
    live: createRef(),
  }));

  const tong = profile?.tong;
  const holes = profile?.holes;
  const chart = useMemo(() => {
    if (!tong || !holes) return null;
    const r = loadChart(tong, holes);
    return r.ok ? r.value : null;
  }, [tong, holes]);

  const text: TunerText = {
    none: t('tuner.none'),
    hz: (hz) => t('tuner.hz', { hz: formatHz(hz, lang) }),
    cents: (c) => t('tuner.cents', { cents: formatCents(c) }),
    live: (note, c) => {
      const zone = tuneZoneOf(c);
      const state = t(zone === 'in' ? 'tuner.live.in' : c > 0 ? 'tuner.live.high' : 'tuner.live.low');
      return t('tuner.live', { note: noteNameOf(t, note, namingSettings), octave: octaveOf(note), state });
    },
  };

  // Frames are read only while the mic runs: leaving 'running' resets the card, and a resume starts a fresh model.
  useTunerLoop({ active: listening && engineState === 'running', refs, text, onStatus: setStatus });

  /** Must run inside the user gesture: the engine creates or resumes the AudioContext here (AD-2). */
  const listen = () => {
    setListening(true);
    const s = engine.state;
    const pending = s === 'needsGesture' ? engine.resume() : s === 'running' || s === 'starting' ? null : engine.start();
    if (!pending) return;
    setStartError(null);
    void pending.then((r) => setStartError(r.ok ? null : r.error));
  };

  // Space toggles listening (EXPERIENCE.md → Interaction Primitives), never while in a form control.
  const listenRef = useLatest(listen);
  const runningAndListening = listening && engineState === 'running';
  const toggleRef = useLatest(() => {
    if (runningAndListening) setListening(false);
    else listenRef.current();
  });
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.key !== ' ') return;
      if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || isFormControl(e.target)) return;
      e.preventDefault();
      toggleRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleRef]);

  const error = startError ?? (engineState === 'error' ? engine.lastError : null);
  const micOn = engineState === 'running';
  const showNote = status.note !== null;

  let micCard: ReactNode = null;
  if (error) {
    micCard = (
      <div className="card" data-testid="tuner-mic-error">
        <ErrorNotice error={error} />
        {error.code === 'mic.denied' && <MicDeniedHelp />}
        <div className="row">
          <button type="button" className="button button--primary" onClick={listen} data-testid="tuner-mic-retry">
            {t('tuner.mic.retry')}
          </button>
        </div>
      </div>
    );
  } else if (engineState === 'needsGesture') {
    micCard = (
      <div className="card" data-testid="tuner-resume">
        <p className="type-body-lg">{t('tuner.mic.paused')}</p>
        <div className="row">
          <button type="button" className="button button--primary" onClick={listen}>
            {t('tuner.mic.resume')}
          </button>
        </div>
      </div>
    );
  } else if (!listening) {
    micCard = (
      <div className="card" data-testid="tuner-stopped">
        <p className="type-body-lg">{t('tuner.listen.stopped')}</p>
        <div className="row">
          <button type="button" className="button button--primary" onClick={listen}>
            {t('tuner.listen.start')}
          </button>
        </div>
      </div>
    );
  } else if (!micOn) {
    const starting = engineState === 'starting';
    micCard = (
      <div className="card" data-testid="tuner-mic-invite">
        <p className="type-headline-md">{t('tuner.mic.prompt')}</p>
        <p className="type-body-md muted">{t('tuner.mic.privacy')}</p>
        <div className="row">
          <button type="button" className="button button--primary" onClick={listen} disabled={starting} data-testid="tuner-mic-start">
            {starting ? t('tuner.mic.starting') : t('tuner.mic.start')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <section className="tuner" aria-labelledby="tuner-title">
      <h1 id="tuner-title" className="type-headline-lg">
        {t('tuner.title')}
      </h1>
      {micCard}
      <div
        className="tuner__card"
        data-testid="tuner-card"
        data-faded={!showNote}
        data-zone={status.zone ?? ''}
        data-listening={listening && micOn}
      >
        <div className="tuner__note">
          <span className="type-display-note tuner__name" data-testid="tuner-note">
            {showNote ? noteNameOf(t, status.note!, namingSettings) : t('tuner.none')}
          </span>
          <span className="type-headline-lg tuner__octave" data-testid="tuner-octave">
            {showNote ? octaveOf(status.note!) : null}
          </span>
        </div>
        <p className="tuner__meta type-numeric muted">
          <span ref={refs.hz} data-testid="tuner-hz">
            {text.none}
          </span>
          <span aria-hidden="true">{META_SEPARATOR}</span>
          <span ref={refs.cents} data-testid="tuner-cents">
            {text.none}
          </span>
        </p>
        <div className="tuner__chip" data-testid="tuner-chip">
          {status.zone && (
            <NoteBadge
              key={status.zone === 'in' ? 'in' : 'off'}
              kind={status.zone}
              word={zoneWord(t, status.zone, status.dir)}
              detailRef={status.zone === 'in' ? undefined : refs.chipCents}
            />
          )}
        </div>
        <BreathRibbon rootRef={refs.ribbon} markerRef={refs.marker} scale={RIBBON_SCALE} />
        <PitchTrail
          canvasRef={refs.canvas}
          label={t('tuner.trail.label', { seconds: TRAIL_WINDOW_S })}
          hint={t('tuner.trail.hint')}
        />
        <p className="type-body-lg tuner__hint" data-testid="tuner-hint" data-hint={status.hint}>
          {listening && micOn ? t(HINT_KEY[status.hint]) : null}
        </p>
        <TunerFingering note={status.note} chart={chart} />
        <p className="visually-hidden" aria-live="polite" ref={refs.live} data-testid="tuner-live" />
        {listening && micOn && (
          <div className="row">
            <button type="button" className="button button--secondary" onClick={() => setListening(false)}>
              {t('tuner.listen.stop')}
            </button>
            <span className="type-caption muted">{t('tuner.listen.shortcut')}</span>
          </div>
        )}
      </div>
      <TunerControls />
    </section>
  );
}

/** A ref that always holds the latest value (for listeners registered once). */
function useLatest<T>(value: T) {
  const [ref] = useState(() => ({ current: value }));
  ref.current = value;
  return ref;
}
