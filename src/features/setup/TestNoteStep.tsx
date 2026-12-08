import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { engine } from '../../app/audio-engine';
import { renderToken, useT, type TFunction } from '../../app/i18n';
import { createHeldSession, type HeldStatus } from '../../app/practice/held-session';
import { hrefs } from '../../app/router';
import { useSettingsStore } from '../../app/stores/settings-store';
import { fingeringFor, fingeringNameOf, lowestMidiOf, naming, rangeOf, registerOf } from '../../core/music';
import { clampCents, RIBBON_RANGE_CENTS, smoothToward, tuneZoneOf, tunerCentsOf, type PitchFrame } from '../../core/pitch';
import type { FingeringChart, InstrumentProfile, NamingSettings } from '../../core/schemas';
import {
  ArrowRightIcon,
  BreathRibbon,
  Button,
  ButtonLink,
  FEEDBACK_STYLE,
  FingeringDiagram,
  LevelMeter,
  levelOf,
  ListeningPill,
  NoteBadge,
} from '../../ui';
import { Calibration } from './Calibration';
import { SetupFooter, StepHeading } from './step-parts';

/** Live-region announcements are at most this often (EXPERIENCE.md → Accessibility). */
export const LIVE_INTERVAL_MS = 1000;
/** rAF gaps longer than this (a background tab) don't make the marker jump. */
const MAX_DT_S = 0.1;

/** Fingering for a note, with its name, register hint and the placeholder marker. */
export function NoteFingering({ midi, chart }: { midi: number; chart: FingeringChart }) {
  const t = useT();
  const entry = fingeringFor(midi, chart);
  if (!entry) return null;
  const name = renderToken(t, fingeringNameOf(entry));
  const register = registerOf(entry);
  return (
    <div className="setup-fingering" data-testid="setup-fingering">
      <FingeringDiagram holes={entry.holes} size={20} numbers label={t('fingering.aria', { name })} />
      <p className="setup-fingering__name">{name}</p>
      {register && <p className="setup-caption">{renderToken(t, register)}</p>}
      {chart.placeholder && <p className="setup-caption">{t('fingering.placeholder')}</p>}
    </div>
  );
}

const noteName = (t: TFunction, midi: number, settings: NamingSettings, chart: FingeringChart | null) =>
  renderToken(t, naming(midi, settings, chart));

/** The hint words for a status (the visible message line and its throttled announcement). */
function hintOf(t: TFunction, status: HeldStatus | null, noteText: string | null): string {
  if (status?.signal === 'air') return t('setup.test.air');
  if ((status?.signal === 'near' || status?.signal === 'in') && noteText) {
    const zone = status.signal;
    return `${noteText} ${t(FEEDBACK_STYLE[zone].wordKey)} ${t(zone === 'in' ? 'setup.test.in' : 'setup.test.near')}`;
  }
  if (status?.signal === 'far') return t('setup.test.far');
  if (status?.silenceHint) return t('setup.test.silence');
  return '';
}

/** `text`, updated at most once per `ms` (the last change always lands). */
function useThrottled(text: string, ms: number): string {
  const [shown, setShown] = useState(text);
  const last = useRef(-Infinity);
  useEffect(() => {
    const wait = last.current + ms - Date.now();
    const apply = () => {
      last.current = Date.now();
      setShown(text);
    };
    if (wait <= 0) {
      apply();
      return;
    }
    const id = setTimeout(apply, wait);
    return () => clearTimeout(id);
  }, [text, ms]);
  return shown;
}

/** Visible hint while the learner gets to a steady note (low-rate status only, AD-3). */
function Listening({ status, noteText }: { status: HeldStatus | null; noteText: string | null }) {
  const t = useT();
  let body: ReactNode = null;
  if (status?.signal === 'air') {
    body = <p>{t('setup.test.air')}</p>;
  } else if ((status?.signal === 'near' || status?.signal === 'in') && noteText) {
    const zone = status.signal;
    body = (
      <div className="setup-message__note">
        <span className="setup-message__name">{noteText}</span>
        <NoteBadge kind={zone} word={t(FEEDBACK_STYLE[zone].wordKey)} />
        <span>{t(zone === 'in' ? 'setup.test.in' : 'setup.test.near')}</span>
      </div>
    );
  } else if (status?.signal === 'far') {
    body = <p>{t('setup.test.far')}</p>;
  } else if (status?.silenceHint) {
    body = <p>{t('setup.test.silence')}</p>;
  }
  return (
    <div className="setup-message" data-testid="setup-listen" data-signal={status?.signal ?? 'none'}>
      {body}
    </div>
  );
}

function setAttr(el: Element | null, name: string, value: string): void {
  if (el && el.getAttribute(name) !== value) el.setAttribute(name, value);
}

const prefersReducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The step's one frame loop (AD-3, same pattern as the Tuner's): PitchFrames
 * are kept in a local, and each requestAnimationFrame writes the level meter
 * and the breath ribbon straight into the DOM through refs.
 */
function useLiveMeters(
  active: boolean,
  refs: { meter: RefObject<HTMLSpanElement | null>; ribbon: RefObject<HTMLDivElement | null>; marker: RefObject<HTMLDivElement | null> },
): void {
  useEffect(() => {
    if (!active) return;
    let frame: PitchFrame | null = null;
    const unsubscribe = engine.pitch.subscribe((f) => {
      frame = f;
    });
    let raf = 0;
    let lastTs: number | null = null;
    let shownCents = 0;
    let targetCents = 0;
    const reduced = prefersReducedMotion();

    const draw = (ts: number) => {
      raf = requestAnimationFrame(draw);
      const dt = lastTs === null ? 0 : Math.min(MAX_DT_S, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;
      const f: PitchFrame | null = frame;
      const gated = !f || f.rms < engine.config.gateRms;
      setAttr(refs.meter.current, 'data-level', String(f ? levelOf(f.rms) : 0));
      setAttr(refs.meter.current, 'data-gated', String(gated));

      const voiced = !gated && f !== null && f.midi !== null;
      const cents = voiced && f.midi !== null ? tunerCentsOf(f.midi) : null;
      if (cents !== null) targetCents = clampCents(cents);
      shownCents = smoothToward(shownCents, targetCents, dt, reduced);
      setAttr(refs.ribbon.current, 'data-idle', String(cents === null));
      setAttr(refs.ribbon.current, 'data-zone', cents === null ? '' : tuneZoneOf(cents));
      const marker = refs.marker.current;
      const left = `${(((shownCents + RIBBON_RANGE_CENTS) / (2 * RIBBON_RANGE_CENTS)) * 100).toFixed(2)}%`;
      if (marker && marker.style.left !== left) marker.style.left = left;
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      unsubscribe();
      // No live frames any more (success, paused): never leave the last frame frozen on screen.
      setAttr(refs.meter.current, 'data-level', '0');
      setAttr(refs.meter.current, 'data-gated', 'true');
      setAttr(refs.ribbon.current, 'data-idle', 'true');
      setAttr(refs.ribbon.current, 'data-zone', '');
      if (refs.marker.current) refs.marker.current.style.left = '50%';
    };
  }, [active, refs]);
}

/**
 * Step 3: the test note. Any in-range note held ≥ heldMinMs within 50c of a
 * semitone succeeds, judged by the pure held evaluator through
 * `createHeldSession` (AD-6, AD-14). While listening, the "Đang nghe" pill,
 * level meter, breath ribbon and a fingering are always on screen so the
 * learner sees the mic is live. A4 calibration is offered afterwards.
 */
export function TestNoteStep({ chart, profile, onBack }: { chart: FingeringChart; profile: InstrumentProfile; onBack: () => void }) {
  const t = useT();
  const namingSettings = useSettingsStore((s) => s.settings.naming);
  const engineState = useSyncExternalStore(engine.subscribeState, () => engine.state);
  const [status, setStatus] = useState<HeldStatus | null>(null);
  const [calibrating, setCalibrating] = useState(false);
  const result = status?.result ?? null;
  const paused = engineState === 'needsGesture';
  const meter = useRef<HTMLSpanElement>(null);
  const ribbon = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  const [refs] = useState(() => ({ meter, ribbon, marker }));

  useEffect(() => {
    const session = createHeldSession(engine, { target: 'any', range: rangeOf(chart), onStatus: setStatus });
    return () => session.stop();
  }, [chart]);
  // The meters follow the mic until the note is heard (the held session has ended too) or the engine pauses.
  useLiveMeters(!result && !paused, refs);

  const lowest = lowestMidiOf(chart);
  const voicedNote = status?.note ?? null;
  const voicedText = voicedNote !== null ? noteName(t, voicedNote, namingSettings, null) : null;
  const announced = useThrottled(paused ? t('setup.test.paused') : hintOf(t, status, voicedText), LIVE_INTERVAL_MS);

  const resultText = result ? noteName(t, result.note, namingSettings, chart) : null;
  const panelMidi = voicedNote !== null && fingeringFor(voicedNote, chart) ? voicedNote : lowest;
  const panelEntry = fingeringFor(panelMidi, chart);

  const pillLabel = paused ? t('setup.test.pausedPill') : t('setup.test.listening');

  return (
    <div className="setup-card" data-testid="setup-test">
      <div className="setup-card__body">
        <StepHeading
          kicker={t('setup.kicker', { step: 3, name: t('setup.steps.test') })}
          aside={result ? undefined : <ListeningPill label={pillLabel} paused={paused} />}
          title={result ? t('setup.test.successTitle') : t('setup.test.prompt')}
          lead={t('setup.test.lead')}
        />
        <div
          className="setup-live"
          data-state={result ? 'success' : 'listening'}
          data-testid={result ? 'setup-success' : 'setup-live'}
          data-evaluation={result?.evaluation.state}
        >
          <div className="setup-live__note">
            {result && <NoteBadge kind="correct" word={t(FEEDBACK_STYLE.correct.wordKey)} />}
            <p className="setup-live__big" data-voiced={result || voicedText ? 'true' : 'false'}>
              {resultText ?? voicedText ?? t('setup.test.noNote')}
            </p>
            <p className="setup-caption">
              {result
                ? t(result.evaluation.state === 'correct' ? 'setup.test.successCents' : 'setup.test.nearCents', {
                    cents: Math.abs(Math.round(tunerCentsOf(result.midi))),
                  })
                : t('setup.test.lowest', { note: noteName(t, lowest, namingSettings, chart) })}
            </p>
          </div>
          <div className="setup-live__panels">
            <div>
              <p className="setup-panel-label">{t('setup.test.level')}</p>
              <LevelMeter rootRef={meter} />
            </div>
            <div>
              <p className="setup-panel-label">{t('setup.test.accuracy')}</p>
              <BreathRibbon rootRef={ribbon} markerRef={marker} />
            </div>
            <div>
              <p className="setup-panel-label">{t('setup.test.fingering')}</p>
              {result ? (
                <NoteFingering midi={result.note} chart={chart} />
              ) : (
                panelEntry && (
                  <FingeringDiagram
                    holes={panelEntry.holes}
                    size={20}
                    numbers
                    label={t('fingering.aria', { name: renderToken(t, fingeringNameOf(panelEntry)) })}
                  />
                )
              )}
            </div>
          </div>
        </div>

        {result ? (
          <p className="setup-message setup-message--success">{t('setup.test.success', { note: resultText ?? '' })}</p>
        ) : paused ? (
          <div className="setup-message setup-message--paused">
            <p>{t('setup.test.paused')}</p>
            <Button variant="primary" onClick={() => void engine.resume()}>
              {t('setup.test.resume')}
            </Button>
          </div>
        ) : (
          <Listening status={status} noteText={voicedText} />
        )}
        {!result && (
          <p className="visually-hidden" role="status" aria-live="polite" data-testid="setup-announce">
            {announced}
          </p>
        )}
        {result && calibrating && <Calibration chart={chart} profile={profile} onClose={() => setCalibrating(false)} />}
      </div>
      {result ? (
        <SetupFooter
          onBack={onBack}
          actions={
            <>
              {!calibrating && (
                <Button variant="ghost" onClick={() => setCalibrating(true)}>
                  {t('setup.calibrate.offer')}
                </Button>
              )}
              {/* One primary per surface: while calibrating, the calibration card owns it. */}
              <ButtonLink variant={calibrating ? 'secondary' : 'primary-lg'} href={hrefs.library()} data-testid="setup-done">
                {t('setup.done')}
                <ArrowRightIcon />
              </ButtonLink>
            </>
          }
        />
      ) : (
        <SetupFooter
          onBack={onBack}
          note={t('setup.test.footerHint')}
          actions={
            <ButtonLink variant="secondary" href={hrefs.library()} data-testid="setup-skip-step">
              {t('setup.skipStep')}
            </ButtonLink>
          }
        />
      )}
    </div>
  );
}
