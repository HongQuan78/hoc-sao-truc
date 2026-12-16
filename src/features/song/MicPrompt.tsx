/**
 * The mic prompt attached to the top of the dock (EXPERIENCE.md → Mic prompt
 * in view): in Chờ or Theo nhịp without a live mic, "Chế độ Chờ cần micro để
 * nghe bạn thổi." with "Bật micro" (the one primary) and a ghost "Chỉ nghe
 * mẫu" (back to Nghe). A mic failure (denied, no device, unsupported): the
 * shared MicIssueCard with "Thử lại" and "Nghe mẫu không cần micro". An
 * interrupted mic: "Nghe tiếp". Nothing renders below the score.
 */
import { ErrorNotice } from '../../app/error-boundary';
import { useT } from '../../app/i18n';
import { isMicIssue, MicIssueCard } from '../../app/mic';
import { usePracticeStore, waitPractice } from '../../app/practice';
import { transport, useTransportStore } from '../../app/transport';
import { Button, MicIcon } from '../../ui';
import { useMicNeeded } from './use-live-mic';

export function MicPrompt() {
  const t = useT();
  const needed = useMicNeeded();
  const micError = usePracticeStore((s) => s.micError);
  const interrupted = useTransportStore((s) => s.interrupted);
  const mode = useTransportStore((s) => s.mode);
  if (!needed) return null;

  const listenOnly = (
    <Button variant="ghost" onClick={() => transport.setMode('listen')} data-testid="wait-mic-listen-only">
      {t('song.mic.listenOnly')}
    </Button>
  );

  if (needed === 'error') {
    const error = micError ?? waitPractice.mic.lastError;
    if (error && isMicIssue(error.code)) {
      return (
        <div className="mic-prompt mic-prompt--card" role="region" aria-label={t('song.mic.region')} data-testid="wait-mic-error">
          <MicIssueCard
            code={error.code}
            onRetry={() => waitPractice.enableMic()}
            onListenOnly={() => transport.setMode('listen')}
            testIds={{ retry: 'wait-mic-retry', listenOnly: 'wait-mic-listen-only' }}
          />
        </div>
      );
    }
    return (
      <div className="mic-prompt" role="region" aria-label={t('song.mic.region')} data-testid="wait-mic-error">
        <div className="mic-prompt__body">
          {error && <ErrorNotice error={error} />}
          <p className="mic-prompt__note">{t('song.wait.mic.listenStill')}</p>
          <div className="mic-prompt__actions">
            <Button variant="primary" onClick={() => waitPractice.enableMic()} data-testid="wait-mic-retry">
              {t('song.wait.mic.retry')}
            </Button>
            {listenOnly}
          </div>
        </div>
      </div>
    );
  }

  if (needed === 'paused') {
    return (
      <div className="mic-prompt mic-prompt--row" role="region" aria-label={t('song.mic.region')} data-testid="wait-mic-paused">
        <p className="mic-prompt__text">{t('song.wait.mic.paused')}</p>
        <div className="mic-prompt__actions">
          <Button variant="primary" onClick={() => (interrupted ? waitPractice.play() : waitPractice.enableMic())}>
            {t('song.wait.mic.resume')}
          </Button>
          {listenOnly}
        </div>
      </div>
    );
  }

  const starting = needed === 'starting';
  return (
    <div className="mic-prompt" role="region" aria-label={t('song.mic.region')} data-testid="wait-mic-invite">
      <span className="mic-prompt__icon" aria-hidden="true">
        <MicIcon />
      </span>
      <div className="mic-prompt__body">
        <p className="mic-prompt__title">{t(mode === 'tempo' ? 'song.mic.need.tempo' : 'song.mic.need.wait')}</p>
        <p className="mic-prompt__note">{t('song.wait.mic.privacy')}</p>
        <div className="mic-prompt__actions">
          <Button variant="primary" disabled={starting} onClick={() => waitPractice.enableMic()} data-testid="wait-mic-start">
            {starting ? t('song.wait.mic.starting') : t('song.wait.mic.start')}
          </Button>
          {listenOnly}
        </div>
      </div>
    </div>
  );
}
