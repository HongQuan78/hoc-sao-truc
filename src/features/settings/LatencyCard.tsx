import { useEffect, useRef, useState } from 'react';
import { useT } from '../../app/i18n';
import { defaultMicOffsetMs, latencyCalibration, useCalibrationStore } from '../../app/practice/latency-calibration';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useSettingsWriter } from '../../app/stores/use-settings-writer';
import { CALIBRATION_CLICKS } from '../../core/timing';
import { SettingsCard } from './SettingsCard';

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
 * "Độ trễ" (CAP-13, story 17): both device offsets, a tap-along calibration
 * over metronome clicks (4 lead-in + 8 counted at 100 BPM) and "Đặt lại".
 * The run itself is `app/practice/latency-calibration`; this card only shows
 * it. Results' "Hiệu chỉnh" lands here with the panel open.
 */
export function LatencyCard() {
  const t = useT();
  const device = useSettingsStore((s) => s.settings.device);
  const phase = useCalibrationStore((s) => s.phase);
  const beat = useCalibrationStore((s) => s.beat);
  const calibrationError = useCalibrationStore((s) => s.error);
  const { write, error } = useSettingsWriter();
  const [open, setOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const padRef = useRef<HTMLButtonElement>(null);
  const running = phase.kind === 'running';

  // Results' "Hiệu chỉnh": open the panel and bring the card into view.
  useEffect(() => {
    if (!latencyCalibration.consumeOpen()) return;
    setOpen(true);
    cardRef.current?.scrollIntoView?.({ block: 'start' });
  }, []);

  // Leaving Settings stops the clicks and writes nothing.
  useEffect(() => () => latencyCalibration.cancel(), []);

  useEffect(() => {
    if (running) padRef.current?.focus();
  }, [running]);

  const taps = running ? phase.taps : 0;
  const announced = useThrottled(running ? t('settings.latency.countAria', { n: taps }) : '');

  const fallback = device.micOffsetMs === null ? defaultMicOffsetMs() : null;
  const micText =
    device.micOffsetMs !== null
      ? t('settings.latency.ms', { n: device.micOffsetMs })
      : fallback !== null
        ? t('settings.latency.autoMs', { n: fallback })
        : t('settings.latency.auto');
  const isDefault = device.micOffsetMs === null && device.tapOffsetMs === 0;

  const reset = () => void write((s) => ({ device: { ...s.device, micOffsetMs: null, tapOffsetMs: 0 } }));
  const close = () => {
    latencyCalibration.cancel();
    setOpen(false);
  };

  return (
    <div ref={cardRef}>
      <SettingsCard id="settings-latency" title={t('settings.latency.title')} error={error ?? calibrationError}>
        <dl className="stack">
          <div className="row">
            <dt className="type-label">{t('settings.latency.mic')}</dt>
            <dd className="type-numeric" data-testid="settings-latency-mic">
              {micText}
            </dd>
          </div>
          <div className="row">
            <dt className="type-label">{t('settings.latency.tap')}</dt>
            <dd className="type-numeric" data-testid="settings-latency-tap">
              {t('settings.latency.ms', { n: device.tapOffsetMs })}
            </dd>
          </div>
        </dl>
        <p className="type-caption muted">{t('settings.latency.hint')}</p>
        <div className="row">
          {!open && (
            <button type="button" className="button button--secondary" onClick={() => setOpen(true)} data-testid="settings-latency-open">
              {t('settings.latency.calibrate')}
            </button>
          )}
          <button type="button" className="button button--secondary" disabled={isDefault || running} onClick={reset} data-testid="settings-latency-reset">
            {t('settings.latency.reset')}
          </button>
        </div>

        {open && (
          <div className="stack" data-testid="settings-latency-panel" data-phase={phase.kind}>
            <p className="type-body-md">{t('settings.latency.howTo')}</p>
            {running && (
              <p className="type-title" aria-hidden="true">
                {beat !== null && beat.index >= 0 ? t('settings.latency.go') : t('settings.latency.leadIn')}
              </p>
            )}
            {running && (
              <button
                ref={padRef}
                type="button"
                className="rhythm-pad type-headline-md"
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
                {t('settings.latency.pad')}
              </button>
            )}
            {running && (
              <p className="type-numeric" aria-hidden="true" data-testid="settings-latency-count">
                {t('settings.latency.count', { n: Math.min(taps, CALIBRATION_CLICKS) })}
              </p>
            )}
            <p className="visually-hidden" role="status" aria-live="polite">
              {announced}
            </p>
            {phase.kind === 'result' && (
              <p className="type-body-lg" role="status" data-testid="settings-latency-result">
                {t('settings.latency.done', { mic: phase.micOffsetMs, tap: phase.tapOffsetMs })}
              </p>
            )}
            {phase.kind === 'retry' && (
              <p className="type-body-lg" role="status" data-testid="settings-latency-retry" data-reason={phase.reason}>
                {t(`settings.latency.retry.${phase.reason}`)}
              </p>
            )}
            <div className="row">
              {running ? (
                <button type="button" className="button button--secondary" onClick={() => latencyCalibration.cancel()} data-testid="settings-latency-cancel">
                  {t('settings.latency.cancel')}
                </button>
              ) : (
                <>
                  <button type="button" className="button button--primary" onClick={() => void latencyCalibration.start()} data-testid="settings-latency-start">
                    {phase.kind === 'retry' || phase.kind === 'result' ? t('settings.latency.again') : t('settings.latency.start')}
                  </button>
                  <button type="button" className="button button--secondary" onClick={close}>
                    {t('settings.latency.close')}
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </SettingsCard>
    </div>
  );
}
