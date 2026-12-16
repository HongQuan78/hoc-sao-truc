import type { ErrorCode } from '../../core/errors';
import { RefreshGlyph } from '../error-boundary/glyphs';
import { useT } from '../i18n';
import { useStorageStore } from '../stores/storage-store';

/** Issues where another tab owns (or has upgraded) the data: the content waits, dimmed and inert, until reload. */
const DIMMING: ReadonlySet<ErrorCode> = new Set<ErrorCode>(['storage.blocked', 'storage.version']);

/** True while a storage issue must keep the content area dimmed and `inert` (AppShell `dimmed`). */
export function useStorageDim(): boolean {
  return useStorageStore((s) => (s.issue ? DIMMING.has(s.issue.code) : false));
}

/**
 * The i18n reload prompt for a storage issue (AD-8, AD-12; key-states-errors
 * mock → "Thông báo lưu trữ"): the amber bar under the top bar, with the
 * warn icon, what happened in bold, what to do, and "Tải lại trang".
 * Hand-copied ui/Notice markup (app/ cannot import ui/).
 */
export function StorageNotice() {
  const t = useT();
  const issue = useStorageStore((s) => s.issue);
  if (!issue) return null;
  return (
    <div className="notice notice--warn notice--bar notice--banner" role="alert" data-code={issue.code}>
      <span className="notice__icon" aria-hidden="true" />
      <p className="notice__text">
        <b className="notice__title">{t(`error.${issue.code}.title`)}</b>
        <span>{t(`error.${issue.code}.next`)}</span>
      </p>
      <div className="notice__actions">
        <button type="button" className="button button--primary" onClick={() => window.location.reload()}>
          <RefreshGlyph />
          {t('app.storage.reload')}
        </button>
      </div>
    </div>
  );
}
