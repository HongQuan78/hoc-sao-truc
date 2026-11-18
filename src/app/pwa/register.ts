import { registerSW } from 'virtual:pwa-register';
import { usePwaStore } from '../stores/pwa-store';

/**
 * Registers the service worker in prompt mode (AD-15): a waiting worker only
 * raises the `app.update.ready` banner; the page reloads only when the learner taps it.
 */
export function registerPwa(): void {
  if (!('serviceWorker' in navigator)) return;
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      usePwaStore.getState().setNeedRefresh(updateSW);
    },
  });
}
