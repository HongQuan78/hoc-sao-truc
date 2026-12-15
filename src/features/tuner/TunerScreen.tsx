/**
 * Tuner (CAP-2, EXPERIENCE.md → Tuner, key-tuner mock): a header (title,
 * lead, the listening pill with the level meter, "Dừng nghe") over a 12-column
 * grid: the note card (8) and the right column (4: "Thế bấm", "Sáo của bạn",
 * keyboard hint).
 *
 * Frames never reach React state (AD-3): `useTunerLoop` reads them outside
 * React and draws through refs on requestAnimationFrame; React only renders
 * the low-rate status (shown note, zone, hint, room level) when it changes.
 */
import { createRef, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { engine } from '../../app/audio-engine';
import { loadChart } from '../../app/content/fingering';
import { formatHz, useT } from '../../app/i18n';
import { useActiveProfile } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import type { AppError } from '../../core/errors';
import { formatCents, tuneZoneOf } from '../../core/pitch';
import { Button, LevelMeter, ListeningPill, PauseIcon } from '../../ui';
import { NoteCard, type NoteCardView } from './NoteCard';
import { IDLE_STATUS, type TunerStatus } from './tuner-model';
import { noteNameOf, octaveOf } from './tuner-text';
import { TunerSide } from './TunerSide';
import { useTunerLoop, type RoomLevel, type TunerRefs, type TunerText } from './use-tuner-loop';

function isFormControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'SUMMARY'].includes(target.tagName);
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
  const [room, setRoom] = useState<RoomLevel>('quiet');
  const [refs] = useState<TunerRefs>(() => ({
    ribbon: createRef(),
    marker: createRef(),
    canvas: createRef(),
    hz: createRef(),
    cents: createRef(),
    chipCents: createRef(),
    live: createRef(),
    meter: createRef(),
    roomMeter: createRef(),
  }));

  const tong = profile?.tong;
  const holes = profile?.holes;
  const chart = useMemo(() => {
    if (!tong || !holes) return null;
    const r = loadChart(tong, holes);
    return r.ok ? r.value : null;
  }, [tong, holes]);

  const text: TunerText = {
    hz: (hz) => t('tuner.hz', { hz: formatHz(hz, lang) }),
    cents: (c) => t('tuner.cents', { cents: formatCents(c) }),
    live: (note, c) => {
      const zone = tuneZoneOf(c);
      const state = t(zone === 'in' ? 'tuner.live.in' : c > 0 ? 'tuner.live.high' : 'tuner.live.low');
      return t('tuner.live', { note: noteNameOf(t, note, namingSettings), octave: octaveOf(note), state });
    },
  };

  // Frames are read only while the mic runs: leaving 'running' resets the card, and a resume starts a fresh model.
  useTunerLoop({ active: listening && engineState === 'running', refs, text, onStatus: setStatus, onRoom: setRoom });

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
  const denied = error?.code === 'mic.denied';
  const view: NoteCardView = error
    ? 'error'
    : engineState === 'needsGesture'
      ? 'resume'
      : !listening
        ? 'stopped'
        : engineState !== 'running'
          ? 'invite'
          : 'live';

  let pill = null;
  if (view === 'live') {
    pill = (
      <ListeningPill label={t('tuner.pill.live')}>
        <LevelMeter rootRef={refs.meter} />
      </ListeningPill>
    );
  } else if (view === 'stopped' || view === 'resume') {
    pill = <ListeningPill label={t('tuner.pill.paused')} paused />;
  } else if (denied) {
    pill = <ListeningPill label={t('tuner.pill.blocked')} blocked />;
  }

  return (
    <section className="tuner" aria-labelledby="tuner-title">
      <div className="tuner__head">
        <div className="tuner__heading">
          <h1 id="tuner-title" className="tuner__title">
            {t('tuner.title')}
          </h1>
          <p className="tuner__lead">{t('tuner.lead')}</p>
        </div>
        {(pill || view === 'live') && (
          <div className="tuner__actions">
            {pill}
            {view === 'live' && (
              <Button variant="secondary" icon={<PauseIcon />} onClick={() => setListening(false)}>
                {t('tuner.listen.stop')}
              </Button>
            )}
          </div>
        )}
      </div>
      <div className="tuner__grid">
        <div className="tuner__main">
          <NoteCard
            view={view}
            status={status}
            room={room}
            refs={refs}
            error={error}
            starting={engineState === 'starting'}
            onListen={listen}
          />
        </div>
        <TunerSide note={view === 'live' ? status.note : null} chart={chart} denied={denied} />
      </div>
      <p className="visually-hidden" aria-live="polite" ref={refs.live} data-testid="tuner-live" />
    </section>
  );
}

/** A ref that always holds the latest value (for listeners registered once). */
function useLatest<T>(value: T) {
  const [ref] = useState(() => ({ current: value }));
  ref.current = value;
  return ref;
}
