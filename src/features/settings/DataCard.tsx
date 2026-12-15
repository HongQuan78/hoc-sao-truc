import { useEffect, useState } from 'react';
import { copyDiagnostics } from '../../app/error-boundary/diagnostics';
import { useT } from '../../app/i18n';
import { readPersistState, readStorageUsage, requestPersist, type StorageUsage } from '../../app/storage/estimate';
import { useSettingsStore } from '../../app/stores/settings-store';
import { Button, CheckIcon, CopyIcon, ShieldIcon, StorageIcon } from '../../ui';
import { SettingsRow, SettingsSection } from './SettingsCard';

/** What the persistent-storage row shows: `denied` is "off" after a refused ask. */
type PersistView = 'on' | 'off' | 'denied' | 'unsupported';

const BYTES_PER_MB = 1_000_000;

/** Resolves `read()` once on mount; `null` until then. */
function useOnce<T>(read: () => Promise<T>): [T | null, (next: T) => void] {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    let alive = true;
    void read().then((v) => {
      if (alive) setValue(v);
    });
    return () => {
      alive = false;
    };
  }, [read]);
  return [value, setValue];
}

/** "Lưu trên máy này": "Đang dùng 2,4 MB" over a 220×6 bar, or the browser-does-not-say line. */
function StorageRow() {
  const t = useT();
  const lang = useSettingsStore((s) => s.settings.language);
  const [usage] = useOnce<StorageUsage>(readStorageUsage);

  const shown = (() => {
    if (usage === null) return null;
    if (usage.kind === 'unknown') {
      return (
        <span className="settings-data__muted" data-testid="settings-storage-used" data-state="unknown">
          {t('settings.data.storageUnknown')}
        </span>
      );
    }
    const mb = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(usage.usage / BYTES_PER_MB);
    const pct = usage.quota > 0 ? Math.min(100, (usage.usage / usage.quota) * 100) : 0;
    return (
      <span className="settings-data__usage" data-testid="settings-storage-used" data-state="known">
        <b>{t('settings.data.storageUsed', { mb })}</b>
        {usage.quota > 0 && (
          <span className="settings-data__bar" aria-hidden="true">
            <i style={{ width: `${pct}%` }} />
          </span>
        )}
      </span>
    );
  })();

  return <SettingsRow label={t('settings.data.storage')} help={t('settings.data.storageHelp')} control={() => shown} />;
}

/** "Lưu trữ lâu dài": the state as a tag, with "Bật lưu trữ lâu dài" while it is off; a refused ask adds one line. */
function PersistRow() {
  const t = useT();
  const [state, setState] = useOnce<PersistView>(readPersistState);
  const [asking, setAsking] = useState(false);

  const ask = async () => {
    setAsking(true);
    const r = await requestPersist();
    setAsking(false);
    setState(r);
  };

  return (
    <SettingsRow
      label={t('settings.data.persist')}
      help={t('settings.data.persistHelp')}
      control={() =>
        state && (
          <span className="settings-data__persist" data-testid="settings-persist" data-state={state}>
            {state === 'on' && (
              <span className="settings-tag settings-tag--on">
                <CheckIcon width={13} height={13} />
                {t('settings.data.persistOn')}
              </span>
            )}
            {(state === 'off' || state === 'denied') && (
              <>
                <span className="settings-tag">{t('settings.data.persistOff')}</span>
                <Button variant="secondary" disabled={asking} onClick={() => void ask()} data-testid="settings-persist-request">
                  {t('settings.data.persistRequest')}
                </Button>
              </>
            )}
            {state === 'unsupported' && <span className="settings-data__muted">{t('settings.data.persistUnsupported')}</span>}
          </span>
        )
      }
    >
      {state === 'denied' && <p className="settings-row__status">{t('settings.data.persistDenied')}</p>}
    </SettingsRow>
  );
}

/** "Báo lỗi": copies the diagnostics to the clipboard; nothing leaves the device unless the learner pastes it. */
function ReportRow() {
  const t = useT();
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <SettingsRow
      label={t('settings.data.report')}
      help={t('settings.data.reportHelp')}
      control={() => (
        <Button variant="secondary" icon={<CopyIcon />} onClick={async () => {
            setCopied(null);
            setCopied(await copyDiagnostics());
          }} data-testid="settings-report">
          {t('app.diagnostics.copy')}
        </Button>
      )}
    >
      <p className="settings-row__status" role="status">
        {copied === true ? t('app.diagnostics.copied') : copied === false ? t('app.diagnostics.copyFailed') : ''}
      </p>
    </SettingsRow>
  );
}

/**
 * "Dữ liệu & giới thiệu" (CAP-13, EXPERIENCE → Public-release Additions):
 * storage used, persistent storage (with a request while it is off), "Báo lỗi"
 * (copy diagnostics), the app version and the privacy note. No analytics, and
 * nothing is sent anywhere.
 */
export function DataCard({ id }: { id: string }) {
  const t = useT();
  return (
    <SettingsSection id={id} testId="settings-data" title={t('settings.section.data')} icon={<StorageIcon />}>
      <StorageRow />
      <PersistRow />
      <ReportRow />
      <SettingsRow label={t('app.name')} help={<span data-testid="settings-version">{t('settings.data.version', { version: __APP_VERSION__ })}</span>}>
        <p className="settings-data__privacy" data-testid="settings-privacy">
          <ShieldIcon />
          {t('settings.data.privacy')}
        </p>
      </SettingsRow>
    </SettingsSection>
  );
}
