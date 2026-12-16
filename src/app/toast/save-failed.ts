import { t } from '../i18n';
import { useStorageStore } from '../stores/storage-store';
import { toast } from './toast-store';

export const SAVE_FAILED_KEY = 'save-failed';

type Retry = () => Promise<{ ok: boolean }>;

/**
 * A failed settings, profile or library write (`storage.write`) as one sticky
 * toast (key-states-errors mock → "Chưa lưu được"): "Thử lại" re-runs that
 * write. A successful retry dismisses it; a failed one shows it again as a new
 * toast (a fresh id, so it is re-announced), still only one (keyed: no
 * stacking). While any storage issue shows the storage bar, the bar already
 * says what to do, so nothing is toasted.
 */
export function reportSaveFailed(retry: Retry): void {
  if (useStorageStore.getState().issue) return;
  toast.show({
    key: SAVE_FAILED_KEY,
    sticky: true,
    tone: 'error',
    message: t('app.saveFailed.title'),
    detail: t('error.storage.write.next'),
    action: {
      label: t('app.saveFailed.retry'),
      run: () => {
        void retry().then((r) => {
          if (r.ok) toast.dismissKey(SAVE_FAILED_KEY);
          else {
            toast.dismissKey(SAVE_FAILED_KEY);
            reportSaveFailed(retry);
          }
        });
      },
    },
  });
}
