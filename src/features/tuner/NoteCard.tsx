/**
 * The Tuner's note card (key-tuner mock, DESIGN.md → Note card): one slot
 * that shows exactly one state. Before the mic is allowed the whole card is
 * the mic invite (no inert ribbon or trail); while listening it is the idle
 * ripple or the detected note over the ribbon and the 5 s trail; a mic
 * failure (denied, no device, unsupported) replaces it with the shared
 * MicIssueCard (per-browser tabs when denied).
 */
import { ErrorNotice } from '../../app/error-boundary';
import { useT, type TFunction } from '../../app/i18n';
import { isMicIssue, MicIssueCard, type MicIssueCode } from '../../app/mic';
import { hrefs } from '../../app/router';
import { useSettingsStore } from '../../app/stores/settings-store';
import type { AppError } from '../../core/errors';
import { formatCents, RIBBON_RANGE_CENTS, TRAIL_WINDOW_S } from '../../core/pitch';
import type { TuneZone } from '../../core/scoring';
import { BreathRibbon, Button, FEEDBACK_STYLE, LevelMeter, MicIcon, NoteBadge, PitchTrail } from '../../ui';
import type { TunerStatus } from './tuner-model';
import { noteNameOf, octaveOf } from './tuner-text';
import type { RoomLevel, TunerRefs } from './use-tuner-loop';

/** Which state the note-card slot shows, from the mic state (TunerScreen decides). */
export type NoteCardView = 'error' | 'resume' | 'stopped' | 'invite' | 'live';

const META_SEPARATOR = ' · ';
const ARROW_UP = '↑';
const ARROW_DOWN = '↓';
const RIBBON_SCALE = [-RIBBON_RANGE_CENTS, -25, 0, 25, RIBBON_RANGE_CENTS].map(formatCents);

const HINT_KEY: Record<TunerStatus['hint'], string> = {
  idle: 'tuner.hint.idle',
  air: 'tuner.hint.air',
  silence: 'tuner.hint.silence',
  sharp: 'tuner.hint.sharp',
  flat: 'tuner.hint.flat',
  in: 'tuner.hint.in',
};

/** Words lead, numbers follow: "Hơi cao ↑" / "Thấp ↓" (the cents sit in the chip's detail). */
function zoneWord(t: TFunction, zone: TuneZone, dir: number): string {
  if (zone === 'in') return t(FEEDBACK_STYLE.in.wordKey);
  const arrow = dir > 0 ? ARROW_UP : ARROW_DOWN;
  if (zone === 'near') return `${t(dir > 0 ? 'tuner.zone.nearHigh' : 'tuner.zone.nearLow')} ${arrow}`;
  return `${t(dir > 0 ? 'tuner.zone.farHigh' : 'tuner.zone.farLow')} ${arrow}`;
}

/** The listening ripple: 3 animated rings, 2 static rings and a jade disc with a mic. `still` never animates. */
export function TunerRipple({ still = false }: { still?: boolean }) {
  return (
    <span className="tuner-ripple" data-still={still} aria-hidden="true" data-testid="tuner-ripple">
      <i className="tuner-ripple__ring" />
      <i className="tuner-ripple__ring" />
      <i className="tuner-ripple__ring" />
      <i className="tuner-ripple__static tuner-ripple__static--outer" />
      <i className="tuner-ripple__static tuner-ripple__static--inner" />
      <span className="tuner-ripple__disc">
        <MicIcon />
      </span>
    </span>
  );
}

/** "Phòng đang yên — sẵn sàng" / "Phòng hơi ồn — thử tăng Ngưỡng ồn" with the room meter. */
function RoomChip({ room, meterRef }: { room: RoomLevel; meterRef: TunerRefs['roomMeter'] }) {
  const t = useT();
  return (
    <p className="room-chip" data-room={room} data-testid="tuner-room">
      <LevelMeter rootRef={meterRef} />
      {room === 'quiet' ? (
        <span>{t('tuner.room.quiet')}</span>
      ) : (
        <span className="room-chip__text">
          <span>{t('tuner.room.noisy')}</span>
          <a className="room-chip__link" href={hrefs.settings()}>
            {t('tuner.room.noisyLink')}
          </a>
        </span>
      )}
    </p>
  );
}

function LiveCard({ status, room, refs }: { status: TunerStatus; room: RoomLevel; refs: TunerRefs }) {
  const t = useT();
  const namingSettings = useSettingsStore((s) => s.settings.naming);
  const note = status.note;
  const showNote = note !== null;
  return (
    <div className="tuner-card tuner-card--live" data-testid="tuner-card" data-faded={!showNote} data-zone={status.zone ?? ''} data-listening="true">
      <div className="tuner-card__top">
        {showNote ? (
          <div className="tuner-reading">
            <p className="tuner-reading__note">
              <span className="type-display-note tuner-reading__name" data-testid="tuner-note">
                {noteNameOf(t, note, namingSettings)}
              </span>
              <span className="tuner-reading__octave" data-testid="tuner-octave">
                {octaveOf(note)}
              </span>
            </p>
            <div className="tuner-reading__meta">
              <div className="tuner-reading__chip" data-testid="tuner-chip">
                {status.zone && (
                  <NoteBadge
                    key={status.zone === 'in' ? 'in' : 'off'}
                    kind={status.zone}
                    word={zoneWord(t, status.zone, status.dir)}
                    detailRef={status.zone === 'in' ? undefined : refs.chipCents}
                  />
                )}
              </div>
              <p className="tuner-reading__numbers">
                <span className="tuner-reading__hz" ref={refs.hz} data-testid="tuner-hz" />
                <span aria-hidden="true">{META_SEPARATOR}</span>
                <span ref={refs.cents} data-testid="tuner-cents" />
              </p>
              <p className="tuner-reading__tip" data-testid="tuner-hint" data-hint={status.hint}>
                {t(HINT_KEY[status.hint])}
              </p>
            </div>
          </div>
        ) : (
          <div className="tuner-idle">
            <TunerRipple />
            <div className="tuner-idle__text">
              <h2 className="tuner-idle__title" data-testid="tuner-hint" data-hint={status.hint}>
                {t(HINT_KEY[status.hint])}
              </h2>
              <p className="tuner-idle__sub">{t('tuner.idle.sub')}</p>
              <RoomChip room={room} meterRef={refs.roomMeter} />
            </div>
          </div>
        )}
      </div>
      <BreathRibbon rootRef={refs.ribbon} markerRef={refs.marker} scale={RIBBON_SCALE} />
      <div className="tuner-card__trail" data-faded={!showNote}>
        <PitchTrail canvasRef={refs.canvas} label={t('tuner.trail.label', { seconds: TRAIL_WINDOW_S })} hint={t('tuner.trail.hint')} />
        {!showNote && (
          <p className="tuner-card__trail-empty" data-testid="tuner-trail-empty">
            {t('tuner.trail.empty')}
          </p>
        )}
      </div>
    </div>
  );
}

function MicIssue({ code, onRetry }: { code: MicIssueCode; onRetry: () => void }) {
  return (
    <div className="tuner-card tuner-card--issue" data-testid="tuner-mic-error">
      <MicIssueCard code={code} onRetry={onRetry} testIds={{ retry: 'tuner-mic-retry' }} />
    </div>
  );
}

export type NoteCardProps = {
  view: NoteCardView;
  status: TunerStatus;
  room: RoomLevel;
  refs: TunerRefs;
  error: AppError | null;
  /** The engine is opening the mic ("Đang mở micro…"). */
  starting: boolean;
  /** Starts or resumes listening; must run inside the user gesture. */
  onListen: () => void;
};

export function NoteCard({ view, status, room, refs, error, starting, onListen }: NoteCardProps) {
  const t = useT();
  if (view === 'error' && error && isMicIssue(error.code)) return <MicIssue code={error.code} onRetry={onListen} />;
  if (view === 'error' && error) {
    return (
      <div className="tuner-card tuner-card--message" data-testid="tuner-mic-error">
        <ErrorNotice error={error} />
        <div className="tuner-card__actions">
          <Button variant="primary" onClick={onListen} data-testid="tuner-mic-retry">
            {t('tuner.mic.retry')}
          </Button>
        </div>
      </div>
    );
  }
  if (view === 'resume' || view === 'stopped') {
    const resume = view === 'resume';
    return (
      <div className="tuner-card tuner-card--message" data-testid={resume ? 'tuner-resume' : 'tuner-stopped'}>
        <TunerRipple still />
        <div className="tuner-card__message">
          <p className="tuner-card__lead">{t(resume ? 'tuner.mic.paused' : 'tuner.listen.stopped')}</p>
          <div className="tuner-card__actions">
            <Button variant="primary-lg" onClick={onListen}>
              {t(resume ? 'tuner.mic.resume' : 'tuner.listen.start')}
            </Button>
          </div>
        </div>
      </div>
    );
  }
  if (view === 'invite') {
    return (
      <div className="tuner-card tuner-card--message tuner-card--invite" data-testid="tuner-mic-invite">
        <TunerRipple still />
        <div className="tuner-card__message">
          <h2 className="tuner-card__title">{t('tuner.mic.prompt')}</h2>
          <p className="tuner-card__lead">{t('tuner.mic.privacy')}</p>
          <div className="tuner-card__actions">
            <Button variant="primary-lg" icon={<MicIcon />} onClick={onListen} disabled={starting} data-testid="tuner-mic-start">
              {starting ? t('tuner.mic.starting') : t('tuner.mic.start')}
            </Button>
          </div>
        </div>
      </div>
    );
  }
  return <LiveCard status={status} room={room} refs={refs} />;
}
