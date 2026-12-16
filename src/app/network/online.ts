import { useEffect, useSyncExternalStore } from 'react';
import { useT } from '../i18n';
import { toast, useToastStore } from '../toast/toast-store';

export const OFFLINE_TOAST_KEY = 'offline';

/**
 * Online state from `navigator.onLine` and the `online` / `offline` events
 * only: no network probing (EXPERIENCE.md → Offline indicator). Assumes online
 * where the browser does not say.
 */
function subscribe(onChange: () => void): () => void {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}
const snapshot = (): boolean => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);

/** True unless the browser reports it is offline (also at boot). */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => true);
}

/** Once per session (page load): later offline spells show the chip only. */
let offlineToastShown = false;

/** Test seam: forget that the offline toast was shown this session. */
export function resetOfflineToast(): void {
  offlineToastShown = false;
}

/**
 * The offline toast ("Bạn đang ngoại tuyến. Mọi bài đã lưu vẫn mở và luyện
 * được như thường."): queued the first time the browser is offline this
 * session, and dismissed (shown or still waiting) when the connection returns.
 * There is no "back online" toast.
 */
export function useOfflineToast(online: boolean): void {
  const t = useT();
  useEffect(() => {
    if (online) {
      // Still waiting (held, or behind another toast): it was never seen, so the next spell may show it.
      const { queue, held } = useToastStore.getState();
      const at = queue.findIndex((x) => x.key === OFFLINE_TOAST_KEY);
      if (at >= 0 && (held || at > 0)) offlineToastShown = false;
      toast.dismissKey(OFFLINE_TOAST_KEY);
      return;
    }
    if (offlineToastShown) return;
    offlineToastShown = true;
    toast.show({
      key: OFFLINE_TOAST_KEY,
      tone: 'offline',
      message: t('shell.offline.toastTitle'),
      detail: t('shell.offline.toastBody'),
    });
    // `t` is left out on purpose: a language change must not re-queue the toast.
  }, [online]);
}
