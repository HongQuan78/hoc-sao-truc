import { useT } from '../i18n';
import { useStorageStore } from '../stores/storage-store';

/** i18n reload prompt for `storage.blocked` / `storage.version` (AD-8, AD-12). */
export function StorageNotice() {
  const t = useT();
  const issue = useStorageStore((s) => s.issue);
  if (!issue) return null;
  return (
    <div className="banner banner--warning" role="alert">
      <div className="banner__text">
        <p className="type-title">{t(`error.${issue.code}.title`)}</p>
        <p className="type-body-md">{t(`error.${issue.code}.next`)}</p>
      </div>
      <div className="banner__actions">
        <button type="button" className="button button--primary" onClick={() => window.location.reload()}>
          {t('app.storage.reload')}
        </button>
      </div>
    </div>
  );
}
