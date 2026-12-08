import { useT } from '../i18n';
import { selectShowUpdateBanner, usePwaStore } from '../stores/pwa-store';

/**
 * `app.update.ready` notice bar under the top bar (ui/Notice markup, tone ok);
 * hidden while a practice run or lesson is active (AD-15).
 */
export function UpdateBanner() {
  const t = useT();
  const show = usePwaStore(selectShowUpdateBanner);
  const applyUpdate = usePwaStore((s) => s.applyUpdate);
  const dismiss = usePwaStore((s) => s.dismiss);
  if (!show) return null;
  return (
    <div className="notice notice--ok notice--bar" role="status">
      <span className="notice__icon" aria-hidden="true" />
      <div className="notice__text">
        <p>{t('app.update.ready')}</p>
      </div>
      <div className="notice__actions">
        <button type="button" className="button button--ghost" onClick={dismiss}>
          {t('app.update.later')}
        </button>
        <button type="button" className="button button--primary" onClick={() => void applyUpdate()}>
          {t('app.update.reload')}
        </button>
      </div>
    </div>
  );
}
