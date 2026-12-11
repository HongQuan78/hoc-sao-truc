/**
 * The panel's one callout slot (DESIGN.md → Right panel; EXPERIENCE.md →
 * Right panel): "what is happening now", in priority order — the mic is
 * needed or denied > "Đang nghe" > "Đang lặp ô X–Y" > nothing. The listening
 * callout shows the mic icon, "Đang nghe", the level meter (grey below the
 * noise gate), the target note's name and fingering, and after 8 s of silence
 * the silence hint. "Đang nghe" is announced once each time the mic goes live.
 */
import { useEffect, useRef } from 'react';
import { renderToken, useT, type TFunction } from '../../app/i18n';
import { useSettingsStore } from '../../app/stores/settings-store';
import { transport, useTransportStore, type TransportState } from '../../app/transport';
import { fingeringFor, fingeringNameOf, naming } from '../../core/music';
import { FingeringDiagram, LevelMeter, MicIcon } from '../../ui';
import { useActiveChart } from './song-meta';
import { useLevelMeter, useMicLive, useMicNeeded, useSilenceHint } from './use-live-mic';

export type CalloutKind = 'mic' | 'listening' | 'loop' | null;

/** The callout to show (EXPERIENCE.md → panel callout priority). */
export function useCalloutKind(): CalloutKind {
  const needed = useMicNeeded();
  const live = useMicLive();
  const playing = useTransportStore((s) => s.playing);
  const looping = useTransportStore((s) => s.loop !== null);
  if (needed) return 'mic';
  if (live && playing) return 'listening';
  if (looping) return 'loop';
  return null;
}

const barLabel = (s: Pick<TransportState, 'bars'>, i: number) => s.bars[i]?.measureLabel ?? String(i + 1);

function MicCallout({ t }: { t: TFunction }) {
  const needed = useMicNeeded();
  const tempo = useTransportStore((s) => s.mode === 'tempo');
  const [title, body] =
    needed === 'error'
      ? ['song.callout.micDenied.title', 'song.callout.micDenied.body']
      : needed === 'paused'
        ? ['song.callout.micPaused.title', 'song.wait.mic.paused']
        : [tempo ? 'song.callout.mic.title.tempo' : 'song.callout.mic.title.wait', 'song.callout.mic.body'];
  return (
    <div className="callout" data-kind="mic" data-testid="panel-callout">
      <p className="callout__title">
        <MicIcon />
        {t(title)}
      </p>
      <p className="callout__body">{t(body)}</p>
    </div>
  );
}

function LoopCallout({ t }: { t: TFunction }) {
  const loop = useTransportStore((s) => s.loop);
  const bars = useTransportStore((s) => s.bars);
  if (!loop) return null;
  const a = barLabel({ bars }, loop.startMeasure);
  const b = barLabel({ bars }, loop.endMeasure);
  return (
    <div className="callout" data-kind="loop" data-testid="panel-callout">
      <p className="callout__title">{a === b ? t('song.callout.loop.titleOne', { a }) : t('song.callout.loop.title', { a, b })}</p>
      <p className="callout__body">{t('song.callout.loop.body')}</p>
    </div>
  );
}

function ListeningCallout({ t }: { t: TFunction }) {
  const meter = useRef<HTMLSpanElement>(null);
  useLevelMeter(meter, true);
  const silent = useSilenceHint(true);
  const tempo = useTransportStore((s) => s.mode === 'tempo');
  // Re-render on each new cursor note; the note itself is read from the transport.
  useTransportStore((s) => s.currentNoteKey);
  const note = transport.currentNote();
  const namingSettings = useSettingsStore((s) => s.settings.naming);
  const chart = useActiveChart();
  const name = note ? renderToken(t, naming(note.midi, { ...namingSettings, fingeringNames: false }, null)) : null;
  const entry = note && chart ? fingeringFor(note.midi, chart) : null;

  return (
    <div className="callout callout--live" data-kind="listening" data-testid="panel-callout">
      <p className="callout__title">
        <MicIcon />
        {t('song.listening')}
        <LevelMeter rootRef={meter} />
      </p>
      {note && name && (
        <div className="callout__target" data-testid="callout-target">
          <div>
            <p className="callout__key">{t('song.callout.target', { bar: note.measureLabel })}</p>
            <p className="callout__note">{name}</p>
          </div>
          {entry && <FingeringDiagram holes={entry.holes} size={14} label={t('fingering.aria', { name: renderToken(t, fingeringNameOf(entry)) })} />}
        </div>
      )}
      {silent ? (
        <p className="callout__body callout__body--hint" data-testid="silence-hint">
          {t('song.callout.silence')}
        </p>
      ) : (
        <p className="callout__body" data-testid="wait-hint">
          {t(tempo ? 'song.tempo.hint' : 'song.wait.hint')}
        </p>
      )}
    </div>
  );
}

/**
 * Announces "Đang nghe" once into its own polite region each time listening
 * starts on a live mic (Accessibility Floor: the listening state announces
 * once); it stays quiet while the mic stays live.
 */
function useListeningAnnouncement(listening: boolean, t: TFunction) {
  const region = useRef<HTMLParagraphElement>(null);
  const live = useMicLive();
  const announced = useRef(false);
  useEffect(() => {
    if (!live) {
      announced.current = false;
      if (region.current) region.current.textContent = '';
      return;
    }
    if (listening && !announced.current) {
      announced.current = true;
      if (region.current) region.current.textContent = t('song.listening');
    }
  }, [live, listening, t]);
  return region;
}

/**
 * The "Đang nghe" live region. Rendered outside the panel, which is hidden
 * while the 1024–1279px drawer is closed, so the announcement always lands.
 */
export function ListeningAnnouncer() {
  const t = useT();
  const kind = useCalloutKind();
  const region = useListeningAnnouncement(kind === 'listening', t);
  return <p ref={region} className="visually-hidden" aria-live="polite" data-testid="listening-live" />;
}

export function PanelCallout() {
  const t = useT();
  const kind = useCalloutKind();
  return (
    <div className="song-panel__callout">
      {kind === 'mic' && <MicCallout t={t} />}
      {kind === 'listening' && <ListeningCallout t={t} />}
      {kind === 'loop' && <LoopCallout t={t} />}
    </div>
  );
}
