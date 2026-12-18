import { useEffect, useRef, useState } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { useT } from '../../app/i18n';
import { defaultMicOffsetMs, latencyCalibration, useCalibrationStore } from '../../app/practice/latency-calibration';
import { useDeviceSettingsStore } from '../../app/stores/device-settings-store';
import type { AppError } from '../../core/errors';
import { CALIBRATION_CLICKS } from '../../core/timing';
import { Button, Dialog, TapIcon } from '../../ui';
import { SettingsRow } from './SettingsCard';

/** The live tap count is announced at most this often (ms). */
const ANNOUNCE_MS = 1000;

/** Announces `text` politely, at most once per `ANNOUNCE_MS` (the last value always lands). */
function useThrottled(text: string): string {
  const [shown, setShown] = useState(text);
  const last = useRef(0);
  useEffect(() => {
    const wait = Math.max(0, last.current + ANNOUNCE_MS - Date.now());
    const id = setTimeout(() => {
      last.current = Date.now();
      setShown(text);
    }, wait);
    return () => clearTimeout(id);
  }, [text]);
  return shown;
}

/**
 * The "Gõ theo nhịp" dialog: 4 lead-in clicks then 8 counted ones at 100 BPM,
 * beat dots, the tap pad (pointer, Space or Enter) and the count. The run
 * itself is `app/practice/latency-calibration`; this only shows it.
 */
function CalibrationDialog({ onClose, returnFocus }: { onClose: () => void; returnFocus: () => HTMLElement | null }) {
  const t = useT();
  const phase = useCalibrationStore((s) => s.phase);
  const beat = useCalibrationStore((s) => s.beat);
  const padRef = useRef<HTMLButtonElement>(null);
  const running = phase.kind === 'running';

  useEffect(() => {
    if (running) padRef.current?.focus();
  }, [running]);

  const taps = running ? phase.taps : 0;
  const announced = useThrottled(running ? t('settings.latency.countAria', { n: taps }) : '');
  const counted = beat !== null && beat.index >= 0 ? beat.index : -1;

  return (
    <Dialog
      title={t('settings.latency.dialogTitle')}
      closeLabel={t('settings.latency.close')}
      onClose={onClose}
      returnFocus={returnFocus}
      className="settings-calibration"
      footer={
        running ? (
          <Button variant="secondary" onClick={() => latencyCalibration.cancel()} data-testid="settings-latency-cancel">
            {t('settings.latency.cancel')}
          </Button>
        ) : (
          <Button variant="primary" onClick={() => void latencyCalibration.start()} data-testid="settings-latency-start">
            {phase.kind === 'retry' || phase.kind === 'result' ? t('settings.latency.again') : t('settings.latency.start')}
          </Button>
        )
      }
    >
      <div className="settings-calibration__body" data-testid="settings-latency-panel" data-phase={phase.kind}>
        <p className="settings-calibration__how">{t('settings.latency.howTo')}</p>
        <span className="settings-calibration__beats" aria-hidden="true">
          {Array.from({ length: CALIBRATION_CLICKS }, (_, i) => (
            <i key={i} data-state={!running ? 'off' : i < counted ? 'on' : i === counted ? 'now' : 'off'} />
          ))}
        </span>
        {running && (
          <p className="settings-calibration__cue" aria-hidden="true">
            {counted >= 0 ? t('settings.latency.go') : t('settings.latency.leadIn')}
          </p>
        )}
        {running && (
          <button
            ref={padRef}
            type="button"
            className="rhythm-pad settings-calibration__pad"
            onPointerDown={(e) => {
              e.preventDefault();
              latencyCalibration.tap();
            }}
            onKeyDown={(e) => {
              if ((e.key === ' ' || e.key === 'Enter' || e.code === 'Space') && !e.repeat) {
                e.preventDefault();
                latencyCalibration.tap();
              }
            }}
            data-pulse={beat ? String(beat.index) : ''}
            data-accent={beat?.accent ? 'true' : 'false'}
            aria-keyshortcuts="Space Enter"
            data-testid="settings-latency-pad"
          >
            <span className="rhythm-pad__label">{t('settings.latency.pad')}</span>
          </button>
        )}
        {running && (
          <p className="settings-calibration__count" aria-hidden="true" data-testid="settings-latency-count">
            {t('settings.latency.count', { n: Math.min(taps, CALIBRATION_CLICKS) })}
          </p>
        )}
        <p className="visually-hidden" role="status" aria-live="polite">
          {announced}
        </p>
        {phase.kind === 'result' && (
          <p className="settings-calibration__result" role="status" data-testid="settings-latency-result">
            {t('settings.latency.done', { mic: phase.micOffsetMs, tap: phase.tapOffsetMs })}
          </p>
        )}
        {phase.kind === 'retry' && (
          <p className="settings-calibration__retry" role="status" data-testid="settings-latency-retry" data-reason={phase.reason}>
            {t(`settings.latency.retry.${phase.reason}`)}
          </p>
        )}
      </div>
    </Dialog>
  );
}

/**
 * "Độ trễ" row of "Micro & độ trễ" (CAP-13, story 17): both device offsets,
 * "Hiệu chỉnh" (the tap-along dialog) and "Đặt lại". Results' "Hiệu chỉnh"
 * lands here with the dialog open.
 */
export function LatencyCard() {
  const t = useT();
  const device = useDeviceSettingsStore((s) => s.device);
  const running = useCalibrationStore((s) => s.phase.kind === 'running');
  const calibrationError = useCalibrationStore((s) => s.error);
  const [error, setError] = useState<AppError | null>(null);
  const [open, setOpen] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);

  // Results' "Hiệu chỉnh": open the dialog and bring the row into view.
  useEffect(() => {
    if (!latencyCalibration.consumeOpen()) return;
    setOpen(true);
    rowRef.current?.scrollIntoView?.({ block: 'start' });
  }, []);

  // Leaving Settings stops the clicks and writes nothing.
  useEffect(() => () => latencyCalibration.cancel(), []);

  const fallback = device.micOffsetMs === null ? defaultMicOffsetMs() : null;
  const micText =
    device.micOffsetMs !== null
      ? t('settings.latency.ms', { n: device.micOffsetMs })
      : fallback !== null
        ? t('settings.latency.autoMs', { n: fallback })
        : t('settings.latency.auto');
  const isDefault = device.micOffsetMs === null && device.tapOffsetMs === 0;
  const shownError = error ?? calibrationError;

  // On failure the store (and so the row) keeps the stored offsets, and the error shows under the row.
  const reset = () => {
    setError(null);
    void useDeviceSettingsStore
      .getState()
      .update({ micOffsetMs: null, tapOffsetMs: 0 })
      .then((r) => setError(r.ok ? null : r.error));
  };
  const close = () => {
    latencyCalibration.cancel();
    setOpen(false);
  };

  return (
    <div ref={rowRef} className="settings-latency" data-testid="settings-latency">
      <SettingsRow
        label={t('settings.latency.title')}
        help={t('settings.latency.hint')}
        control={() => (
          <>
            <dl className="settings-kv">
              <div>
                <dt>{t('settings.latency.mic')}</dt>
                <dd data-testid="settings-latency-mic">{micText}</dd>
              </div>
              <div>
                <dt>{t('settings.latency.tap')}</dt>
                <dd data-testid="settings-latency-tap">{t('settings.latency.ms', { n: device.tapOffsetMs })}</dd>
              </div>
            </dl>
            <span className="settings-latency__actions">
              <Button variant="secondary" icon={<TapIcon />} onClick={() => setOpen(true)} data-testid="settings-latency-open">
                {t('settings.latency.calibrate')}
              </Button>
              <Button
                variant="ghost"
                disabled={isDefault || running}
                disabledReason={isDefault ? t('settings.latency.resetReason') : undefined}
                onClick={reset}
                data-testid="settings-latency-reset"
              >
                {t('settings.latency.reset')}
              </Button>
            </span>
          </>
        )}
      >
        {shownError && <ErrorNotice error={shownError} />}
      </SettingsRow>
      {open && <CalibrationDialog onClose={close} returnFocus={() => rowRef.current?.querySelector<HTMLElement>('[data-testid="settings-latency-open"]') ?? null} />}
    </div>
  );
}
