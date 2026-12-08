import { useT } from '../i18n';
import { useStorageStore } from '../stores/storage-store';

/**
 * i18n reload prompt for `storage.blocked` / `storage.version` (AD-8, AD-12):
 * a warn notice bar under the top bar (ui/Notice markup).
 */
export function StorageNotice() {
  const t = useT();
  const issue = useStorageStore((s) => s.issue);
  if (!issue) return null;
  return (
    <div className="notice notice--warn notice--bar" role="alert">
      <span className="notice__icon" aria-hidden="true" />
      <div className="notice__text">
        <p className="notice__title">{t(`error.${issue.code}.title`)}</p>
        <p>{t(`error.${issue.code}.next`)}</p>
      </div>
      <div className="notice__actions">
        <button type="button" className="button button--primary" onClick={() => window.location.reload()}>
          {t('app.storage.reload')}
        </button>
      </div>
    </div>
  );
}
