/**
 * `navigator.onLine` right now (EXPERIENCE.md → Offline indicator): no network
 * probing, and online wherever the browser does not say. Kept free of React so
 * boot can read it.
 */
export const isOnlineNow = (): boolean => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);
