/**
 * Paint hint (story 18): a disposable localStorage copy of Settings.theme and
 * Settings.largeText, written whenever the hydrated Settings change. Only
 * `public/theme-boot.js` reads it, before first paint, so a reload does not
 * flash the default theme and type ramp. IndexedDB stays the source of truth
 * (AD-8): app code never reads the hint back into the store. Losing it only
 * brings back the flash. Keep the key and shape in step with theme-boot.js.
 */
import { THEME_SETTINGS, type ThemeSetting } from '../../core/schemas';

export const PAINT_HINT_KEY = 'flutepractice.paint-hint';

export type PaintHint = { theme: ThemeSetting; largeText: boolean };

/** Stores the hint; a missing or blocked localStorage is ignored. */
export function writePaintHint(hint: PaintHint): void {
  try {
    localStorage.setItem(PAINT_HINT_KEY, JSON.stringify({ theme: hint.theme, largeText: hint.largeText }));
  } catch {
    // Private mode, quota or disabled storage: the page just flashes as before.
  }
}

/** The stored hint, or null when it is missing, malformed or unreadable. */
export function readPaintHint(): PaintHint | null {
  try {
    const raw = localStorage.getItem(PAINT_HINT_KEY);
    if (raw === null) return null;
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return null;
    const { theme, largeText } = v as Record<string, unknown>;
    if (!(THEME_SETTINGS as readonly unknown[]).includes(theme)) return null;
    return { theme: theme as ThemeSetting, largeText: largeText === true };
  } catch {
    return null;
  }
}
