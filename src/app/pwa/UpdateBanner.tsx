import { useT } from '../i18n';
import { selectShowUpdateBanner, usePwaStore } from '../stores/pwa-store';

/** `app.update.ready` banner; hidden while a practice run or lesson is active (AD-15). */
export function UpdateBanner() {
  const t = useT();
  const show = usePwaStore(selectShowUpdateBanner);
  const applyUpdate = usePwaStore((s) => s.applyUpdate);
  const dismiss = usePwaStore((s) => s.dismiss);
  if (!show) return null;
  return (
    <div className="banner" role="status">
      <p className="banner__text type-body-md">{t('app.update.ready')}</p>
      <div className="banner__actions">
        <button type="button" className="button button--secondary" onClick={dismiss}>
          {t('app.update.later')}
        </button>
        <button type="button" className="button button--primary" onClick={() => void applyUpdate()}>
          {t('app.update.reload')}
        </button>
      </div>
    </div>
  );
}
