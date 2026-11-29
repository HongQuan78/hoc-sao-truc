/**
 * Song transport bar (CAP-7; DESIGN.md → Transport bar, EXPERIENCE.md →
 * Tempo stepper, Mode switch). One `role="toolbar"`: play/pause, stop,
 * tempo stepper, metronome, A–B loop and the Nghe · Chờ · Theo nhịp mode
 * switch. On phones (< 768px) it shows play, tempo, the mode switch and "⋯",
 * which opens a sheet with the rest. In Chờ, play starts / pauses listening
 * (the mic is opened from that gesture) and the metronome is hidden: nothing
 * sounds. In Theo nhịp, play opens the mic and starts the song from the same
 * gesture (through the practice controller), and a "Tiếng sáo" toggle sits
 * next to the metronome.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { useT, type TFunction } from '../../app/i18n';
import { waitPractice } from '../../app/practice';
import { transport, useTransportStore, type TransportMode, type TransportState } from '../../app/transport';
import { TEMPO_MAX_PCT, TEMPO_MIN_PCT } from '../../core/timing';
import { Dialog, LoopIcon, MetronomeIcon, MoreIcon, PauseIcon, PlayIcon, StopIcon, Toolbar } from '../../ui';

const MINUS = '−';
const PLUS = '+';
const PHONE_QUERY = '(max-width: 767.98px)';
const REPEAT_DELAY_MS = 400;
const REPEAT_EVERY_MS = 120;

function subscribePhone(cb: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => {};
  const mq = window.matchMedia(PHONE_QUERY);
  mq.addEventListener?.('change', cb);
  return () => mq.removeEventListener?.('change', cb);
}
const isPhone = () => typeof window.matchMedia === 'function' && window.matchMedia(PHONE_QUERY).matches;

/** True below 768px (EXPERIENCE.md → Responsive). */
function usePhone(): boolean {
  return useSyncExternalStore(subscribePhone, isPhone, () => false);
}

/** The A–B button's text and accessible name for the current loop state. */
function loopText(t: TFunction, s: Pick<TransportState, 'loop' | 'loopA' | 'bars'>): { label: string; aria: string } {
  const label = (i: number) => s.bars[i]?.measureLabel ?? String(i + 1);
  if (s.loop) {
    const params = { a: label(s.loop.startMeasure), b: label(s.loop.endMeasure) };
    return { label: t('song.transport.loop.on', params), aria: t('song.transport.loop.onAria', params) };
  }
  if (s.loopA !== null) return { label: t('song.transport.loop.setB', { a: label(s.loopA) }), aria: t('song.transport.loop.setBAria') };
  return { label: t('song.transport.loop.setA'), aria: t('song.transport.loop.setAAria') };
}

/** A − / + button: one step per press, repeating while held (pointer); keyboard presses step once. */
function StepButton({ label, glyph, direction, disabled }: { label: string; glyph: string; direction: -1 | 1; disabled: boolean }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clear = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clear, []);
  // At the tempo limit the button disables mid-hold and gets no pointerup: stop repeating.
  useEffect(() => {
    if (disabled) clear();
  }, [disabled]);
  const repeat = () => {
    transport.nudgeTempo(direction);
    timer.current = setTimeout(repeat, REPEAT_EVERY_MS);
  };
  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    transport.nudgeTempo(direction);
    clear();
    timer.current = setTimeout(repeat, REPEAT_DELAY_MS);
  };
  return (
    <button
      type="button"
      className="icon-button button--secondary"
      aria-label={label}
      title={label}
      disabled={disabled}
      onPointerDown={onPointerDown}
      onPointerUp={clear}
      onPointerLeave={clear}
      onPointerCancel={clear}
      // Pointer presses already stepped; only keyboard / assistive "clicks" (detail 0) step here.
      onClick={(e) => {
        if (e.detail === 0) transport.nudgeTempo(direction);
      }}
    >
      {glyph}
    </button>
  );
}

/** Stop, metronome and A–B: in the bar on wide screens, in the "⋯" sheet on phones. */
function ExtraControls({ t, s }: { t: TFunction; s: TransportState }) {
  const loop = loopText(t, s);
  const ready = s.songStatus === 'ready';
  return (
    <>
      <button type="button" className="icon-button button--secondary" aria-label={t('song.transport.stop')} title={t('song.transport.stop')} disabled={!ready} onClick={() => transport.stop()}>
        <StopIcon />
      </button>
      {s.mode !== 'wait' && (
        <button
          type="button"
          className="choice transport__toggle"
          aria-pressed={s.metronome}
          aria-label={t('song.transport.metronome')}
          title={t('song.transport.metronome')}
          onClick={() => transport.toggleMetronome()}
        >
          <MetronomeIcon />
        </button>
      )}
      {s.mode === 'tempo' && (
        <button type="button" className="choice transport__toggle" aria-pressed={s.flute} onClick={() => transport.toggleFlute()} data-testid="transport-flute">
          {t('song.tempo.flute')}
        </button>
      )}
      <button
        type="button"
        className="choice transport__loop"
        aria-pressed={s.loop !== null || s.loopA !== null}
        aria-label={loop.aria}
        title={loop.aria}
        disabled={!ready}
        onClick={() => transport.cycleLoop()}
        data-testid="transport-loop"
      >
        <LoopIcon />
        <span>{loop.label}</span>
      </button>
    </>
  );
}

const MODES: readonly TransportMode[] = ['listen', 'wait', 'tempo'];

/** Nghe · Chờ · Theo nhịp (DESIGN.md → Transport bar: mode segmented control). Switching stops playback. */
function ModeSwitch({ t, mode }: { t: TFunction; mode: TransportMode }) {
  return (
    <div className="mode-switch" role="group" aria-label={t('song.mode.aria')} data-testid="mode-switch">
      {MODES.map((m) => (
        <button key={m} type="button" className="choice" aria-pressed={mode === m} onClick={() => transport.setMode(m)} data-mode={m}>
          {t(`song.mode.${m}`)}
        </button>
      ))}
    </div>
  );
}

export function TransportBar() {
  const t = useT();
  const s = useTransportStore();
  const phone = usePhone();
  const [moreOpen, setMoreOpen] = useState(false);
  const ready = s.songStatus === 'ready';
  const busy = s.playing || s.preparing;
  const wait = s.mode === 'wait';
  const playLabel = wait
    ? t(s.playing ? 'song.wait.pause' : 'song.wait.listen')
    : s.preparing
      ? t('song.transport.preparing')
      : s.playing
        ? t('song.transport.pause')
        : t('song.transport.play');
  // Chờ and Theo nhịp go through the practice controller, which opens the mic from this gesture.
  const togglePlay = () => (s.mode === 'listen' ? transport.togglePlay() : waitPractice.togglePlay());

  return (
    <div className="transport" data-testid="transport">
      {s.error && (
        <div className="card transport__notice" data-testid="transport-error">
          <ErrorNotice error={s.error} />
        </div>
      )}
      {s.interrupted && !s.playing && s.mode === 'listen' && (
        <div className="card transport__notice row" data-testid="transport-interrupted">
          <p className="type-body-lg">{t('song.transport.interrupted')}</p>
          <button type="button" className="button button--primary" onClick={() => transport.play()}>
            {t('song.transport.resume')}
          </button>
        </div>
      )}
      <Toolbar label={t('song.transport.aria')} className="transport__bar">
        <button
          type="button"
          className="transport__play"
          aria-label={playLabel}
          title={playLabel}
          aria-busy={s.preparing}
          disabled={!ready}
          onClick={togglePlay}
          data-testid="transport-play"
        >
          {busy ? <PauseIcon /> : <PlayIcon />}
        </button>
        <div className="transport__tempo" role="group" aria-label={t('song.transport.tempo')}>
          <StepButton label={t('song.transport.slower')} glyph={MINUS} direction={-1} disabled={s.tempoPct <= TEMPO_MIN_PCT} />
          <output className="type-numeric transport__tempo-value" aria-live="polite" data-testid="transport-tempo">
            {t('song.transport.tempoValue', { pct: s.tempoPct })}
          </output>
          <StepButton label={t('song.transport.faster')} glyph={PLUS} direction={1} disabled={s.tempoPct >= TEMPO_MAX_PCT} />
        </div>
        <ModeSwitch t={t} mode={s.mode} />
        {phone ? (
          <button
            type="button"
            className="icon-button button--secondary"
            aria-label={t('song.transport.more')}
            title={t('song.transport.more')}
            aria-haspopup="dialog"
            onClick={() => setMoreOpen(true)}
          >
            <MoreIcon />
          </button>
        ) : (
          <ExtraControls t={t} s={s} />
        )}
      </Toolbar>
      {s.countingIn && (
        <p className="type-label muted transport__status" role="status">
          {t('song.transport.countIn')}
        </p>
      )}
      {phone && moreOpen && (
        <Dialog title={t('song.transport.moreTitle')} closeLabel={t('song.transport.close')} onClose={() => setMoreOpen(false)}>
          <div className="row transport__more">
            <ExtraControls t={t} s={s} />
          </div>
        </Dialog>
      )}
    </div>
  );
}
