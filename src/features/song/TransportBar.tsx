/**
 * The Song dock (DESIGN.md → Transport dock; EXPERIENCE.md → Transport dock,
 * Tempo stepper, Mode switch): one floating dark `role="toolbar"` with
 * arrow-key navigation. Left to right: Về đầu bài | play | tempo −, "♩ 96"
 * over the "Gốc ♩ 96" reset, + | Nghe · Chờ · Theo nhịp | the loop toggle, the metronome,
 * "Tiếng sáo" (Theo nhịp only) and, while the mic is live in Chờ or Theo
 * nhịp, the mic chip with its level meter. Every icon has an accessible name
 * and a tooltip with its shortcut. While the song loads every control is
 * disabled, with the reason. On phones (< 768px) it shows play, tempo, the
 * mode switch and "⋯", which opens a sheet with the rest. In Chờ, play
 * starts / pauses listening (the mic is opened from that gesture) and the
 * metronome is hidden: nothing sounds. In Theo nhịp, play opens the mic and
 * starts the song from the same gesture (through the practice controller).
 */
import { useEffect, useId, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { useT, type TFunction } from '../../app/i18n';
import { waitPractice } from '../../app/practice';
import { transport, useTransportStore, type TransportMode, type TransportState } from '../../app/transport';
import { TEMPO_DEFAULT_PCT, tempoBpm, tempoRangePct } from '../../core/timing';
import { Button, CloseIcon, Dialog, LevelMeter, LoopIcon, MetronomeIcon, MicIcon, MoreIcon, PauseIcon, PlayIcon, StopIcon, Toolbar } from '../../ui';
import { useLevelMeter, useMicLive } from './use-live-mic';

const MINUS = '−';
const PLUS = '+';
const PHONE_QUERY = '(max-width: 767.98px)';
const REPEAT_DELAY_MS = 400;
const REPEAT_EVERY_MS = 120;
/** The song's base tempo when the dock has none yet (the parser's default for a file without a tempo mark). */
const FALLBACK_BPM = 100;
/** Float noise allowed when comparing a tempo ratio with its bounds. */
const PCT_EPS = 1e-6;

/** The keys named in the dock tooltips (EXPERIENCE.md → Interaction Primitives). */
const KEYS = { play: 'Space', stop: 'Esc', slower: '[', faster: ']', loop: 'L', metronome: 'M', listen: '1', wait: '2', tempo: '3' } as const;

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

/** "Máy đếm nhịp · M": the tooltip with its shortcut. */
const tip = (t: TFunction, label: string, key?: string) => (key ? t('song.transport.tip', { label, key }) : label);

/** The loop toggle's text, accessible name and state (off → set A → set B → on). */
function loopText(t: TFunction, s: Pick<TransportState, 'loop' | 'loopA' | 'bars'>): { label: string; aria: string; state: 'off' | 'pending' | 'on' } {
  const label = (i: number) => s.bars[i]?.measureLabel ?? String(i + 1);
  if (s.loop) {
    const params = { a: label(s.loop.startMeasure), b: label(s.loop.endMeasure) };
    return { label: t('song.transport.loop.on', params), aria: t('song.transport.loop.onAria', params), state: 'on' };
  }
  if (s.loopA !== null) return { label: t('song.transport.loop.setB', { a: label(s.loopA) }), aria: t('song.transport.loop.setBAria'), state: 'pending' };
  return { label: t('song.transport.loop.setA'), aria: t('song.transport.loop.setAAria'), state: 'off' };
}

type Common = { disabled: boolean; describedBy: string | undefined };

/** A − / + button: one step per press, repeating while held (pointer); keyboard presses step once. */
function StepButton({ label, tooltip, glyph, direction, disabled, describedBy }: { label: string; tooltip: string; glyph: string; direction: -1 | 1 } & Common) {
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
      className="dock__icon dock__icon--sm"
      aria-label={label}
      aria-describedby={describedBy}
      data-tip={tooltip}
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

function StartButton({ t, disabled, describedBy }: { t: TFunction } & Common) {
  const label = t('song.transport.stop');
  return (
    <button
      type="button"
      className="dock__icon"
      aria-label={label}
      aria-describedby={describedBy}
      data-tip={tip(t, label, KEYS.stop)}
      disabled={disabled}
      onClick={() => transport.stop()}
    >
      <StopIcon />
    </button>
  );
}

/** The loop toggle, metronome and "Tiếng sáo": in the dock on wide screens, in the "⋯" sheet on phones. */
function ToggleControls({ t, s, disabled, describedBy }: { t: TFunction; s: TransportState } & Common) {
  const loop = loopText(t, s);
  const metronome = t('song.transport.metronome');
  return (
    <>
      <button
        type="button"
        className="dock__toggle dock__loop"
        aria-pressed={loop.state !== 'off'}
        aria-label={loop.aria}
        aria-describedby={describedBy}
        data-tip={tip(t, loop.aria, KEYS.loop)}
        data-state={loop.state}
        disabled={disabled}
        onClick={() => transport.cycleLoop()}
        data-testid="transport-loop"
      >
        <LoopIcon />
        <span>{loop.label}</span>
        {loop.state === 'on' && <CloseIcon className="dock__clear" />}
      </button>
      {s.mode !== 'wait' && (
        <button
          type="button"
          className="dock__icon dock__toggle"
          aria-pressed={s.metronome}
          aria-label={metronome}
          aria-describedby={describedBy}
          data-tip={tip(t, metronome, KEYS.metronome)}
          disabled={disabled}
          onClick={() => transport.toggleMetronome()}
        >
          <MetronomeIcon />
        </button>
      )}
      {s.mode === 'tempo' && (
        <button
          type="button"
          className="dock__toggle"
          aria-pressed={s.flute}
          aria-describedby={describedBy}
          disabled={disabled}
          onClick={() => transport.toggleFlute()}
          data-testid="transport-flute"
        >
          {t('song.tempo.flute')}
        </button>
      )}
    </>
  );
}

const MODES: readonly TransportMode[] = ['listen', 'wait', 'tempo'];

/**
 * Nghe · Chờ · Theo nhịp (DESIGN.md → dock-segmented). Toggle buttons with
 * `aria-pressed` and `data-mode` inside the toolbar's roving focus. Switching stops playback.
 */
function ModeSwitch({ t, mode, disabled, describedBy }: { t: TFunction; mode: TransportMode } & Common) {
  return (
    <div className="dock__modes" role="group" aria-label={t('song.mode.aria')} data-testid="mode-switch">
      {MODES.map((m) => (
        <button
          key={m}
          type="button"
          className="dock__mode"
          aria-pressed={mode === m}
          aria-describedby={describedBy}
          data-tip={tip(t, t(`song.mode.${m}`), KEYS[m])}
          disabled={disabled}
          onClick={() => transport.setMode(m)}
          data-mode={m}
        >
          {t(`song.mode.${m}`)}
        </button>
      ))}
    </div>
  );
}

/** "Đang nghe" with the level meter, drawn in on-dock colours; only while the mic is live. */
function MicChip({ t }: { t: TFunction }) {
  const meter = useRef<HTMLSpanElement>(null);
  useLevelMeter(meter, true);
  return (
    <span className="dock__mic" data-testid="dock-mic">
      <MicIcon />
      <LevelMeter rootRef={meter} />
      <span>{t('song.listening')}</span>
    </span>
  );
}

const Sep = () => <span className="dock__sep" aria-hidden="true" />;

/** The cards that sit in the dock's prompt slot: a playback error and the "Phát tiếp" prompt after an interruption. */
export function TransportNotices() {
  const t = useT();
  const error = useTransportStore((s) => s.error);
  const resume = useTransportStore((s) => s.interrupted && !s.playing && s.mode === 'listen');
  return (
    <>
      {error && (
        <div className="mic-prompt" data-testid="transport-error">
          <ErrorNotice error={error} />
        </div>
      )}
      {resume && (
        <div className="mic-prompt mic-prompt--row" data-testid="transport-interrupted">
          <p className="mic-prompt__text">{t('song.transport.interrupted')}</p>
          <Button variant="primary" onClick={() => transport.play()}>
            {t('song.transport.resume')}
          </Button>
        </div>
      )}
    </>
  );
}

export function TransportBar({ bpm }: { bpm?: number }) {
  const t = useT();
  const s = useTransportStore();
  const phone = usePhone();
  const live = useMicLive();
  const reasonId = useId();
  const [moreOpen, setMoreOpen] = useState(false);
  const ready = s.songStatus === 'ready';
  const disabled = !ready;
  const describedBy = disabled ? reasonId : undefined;
  const common: Common = { disabled, describedBy };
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
  const slower = t('song.transport.slower');
  const faster = t('song.transport.faster');
  // Tempo is learner-facing in BPM only: the ratio stays internal (story 36).
  const base = bpm ?? FALLBACK_BPM;
  const range = tempoRangePct(base);
  const baseBpm = Math.round(base);
  const atBase = Math.abs(s.tempoPct - TEMPO_DEFAULT_PCT) < PCT_EPS;

  return (
    <>
      <Toolbar label={t('song.transport.aria')} className="dock">
        {!phone && <StartButton t={t} {...common} />}
        <button
          type="button"
          className="dock__play"
          aria-label={playLabel}
          aria-describedby={describedBy}
          data-tip={tip(t, playLabel, KEYS.play)}
          aria-busy={s.preparing}
          disabled={disabled}
          onClick={togglePlay}
          data-testid="transport-play"
        >
          {busy ? <PauseIcon /> : <PlayIcon />}
        </button>
        <Sep />
        <div className="dock__tempo" role="group" aria-label={t('song.transport.tempo')}>
          <StepButton label={slower} tooltip={tip(t, slower, KEYS.slower)} glyph={MINUS} direction={-1} disabled={disabled || s.tempoPct <= range.minPct + PCT_EPS} describedBy={describedBy} />
          <span className="dock__tempo-value">
            <output className="dock__pct" aria-live="polite" data-testid="transport-tempo">
              {t('song.transport.tempoValue', { bpm: Math.round(tempoBpm(base, s.tempoPct)) })}
            </output>
            <button
              type="button"
              className="dock__original"
              aria-label={t('song.transport.originalAria', { bpm: baseBpm })}
              aria-describedby={describedBy}
              // aria-disabled (not disabled) at the base: it keeps focus and its place in the toolbar's roving order.
              aria-disabled={atBase || undefined}
              disabled={disabled}
              onClick={() => {
                if (!atBase) transport.resetTempo();
              }}
              data-testid="transport-tempo-original"
            >
              {t('song.transport.original', { bpm: baseBpm })}
            </button>
          </span>
          <StepButton label={faster} tooltip={tip(t, faster, KEYS.faster)} glyph={PLUS} direction={1} disabled={disabled || s.tempoPct >= range.maxPct - PCT_EPS} describedBy={describedBy} />
        </div>
        <Sep />
        <ModeSwitch t={t} mode={s.mode} {...common} />
        {phone ? (
          <button
            type="button"
            className="dock__icon"
            aria-label={t('song.transport.more')}
            data-tip={t('song.transport.more')}
            aria-haspopup="dialog"
            onClick={() => setMoreOpen(true)}
          >
            <MoreIcon />
          </button>
        ) : (
          <>
            <Sep />
            <ToggleControls t={t} s={s} {...common} />
          </>
        )}
        {live && <MicChip t={t} />}
        {disabled && (
          <span id={reasonId} className="visually-hidden">
            {t(s.songStatus === 'error' ? 'song.unavailable' : 'song.preparing')}
          </span>
        )}
      </Toolbar>
      {phone && moreOpen && (
        <Dialog title={t('song.transport.moreTitle')} closeLabel={t('song.transport.close')} onClose={() => setMoreOpen(false)}>
          <div className="row dock-more">
            <StartButton t={t} {...common} />
            <ToggleControls t={t} s={s} {...common} />
          </div>
        </Dialog>
      )}
    </>
  );
}
