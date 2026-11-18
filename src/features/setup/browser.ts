export type BrowserFamily = 'chrome' | 'safari' | 'firefox';

export const BROWSERS: readonly BrowserFamily[] = ['chrome', 'safari', 'firefox'];

/**
 * Best guess at the browser family, to show its mic-permission steps first.
 * On iPhone and iPad every browser (CriOS, FxiOS, EdgiOS…) follows Safari's
 * site settings, so iOS always gets the Safari steps.
 */
export function detectBrowser(userAgent: string): BrowserFamily {
  const ua = userAgent.toLowerCase();
  if (/iphone|ipad|ipod|crios|fxios|edgios/.test(ua)) return 'safari';
  if (ua.includes('firefox')) return 'firefox';
  if (ua.includes('chrome') || ua.includes('edg') || ua.includes('chromium')) return 'chrome';
  if (ua.includes('safari')) return 'safari';
  return 'chrome';
}
