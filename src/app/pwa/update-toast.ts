import { useEffect } from 'react';
import { useT } from '../i18n';
import { selectShowUpdateToast, usePwaStore } from '../stores/pwa-store';
import { toast } from '../toast/toast-store';

export const UPDATE_TOAST_KEY = 'update';

/**
 * The update-ready toast (key-states-errors mock → "Có phiên bản mới"): "Đã
 * có phiên bản mới. Tải lại khi bạn sẵn sàng." with "Tải lại" and "Để sau".
 * Sticky until one of them is chosen: "Tải lại" activates the waiting worker
 * and reloads; "Để sau" sets `dismissed`. Never during a practice run or a
 * lesson (AD-15): the selector is false then, and toasts are held anyway.
 */
export function useUpdateToast(): void {
  const t = useT();
  const show = usePwaStore(selectShowUpdateToast);
  useEffect(() => {
    if (!show) {
      toast.dismissKey(UPDATE_TOAST_KEY);
      return;
    }
    toast.show({
      key: UPDATE_TOAST_KEY,
      sticky: true,
      tone: 'update',
      message: t('app.update.title'),
      detail: t('app.update.body'),
      dismissLabel: t('app.update.later'),
      onDismiss: () => usePwaStore.getState().dismiss(),
      action: { label: t('app.update.reload'), run: () => void usePwaStore.getState().applyUpdate() },
    });
  }, [show, t]);
}
