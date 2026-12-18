/**
 * The default flute (EXPERIENCE.md Flow 1): "Sáo Rê · 6 lỗ" at A4 440. Setup's
 * "Bỏ qua thiết lập" creates it, and the offline `unknown` data mode starts on
 * an in-memory copy of it (AD-8).
 */
import { tongName, type Tong } from '../../core/music';
import { DEFAULT_A4_HZ } from '../../core/pitch';
import type { InstrumentProfile, NamingSettings } from '../../core/schemas';
import { renderToken, t } from '../i18n';

/** Gió Trúc draws 6-hole fingerings only (10 holes are out of scope). */
export const DEFAULT_HOLES = 6;
/** Rê is the most common beginner flute. */
export const DEFAULT_TONG: Tong = 'D';

/** "Sáo {tông}" in the current language and naming style. */
export function defaultProfileName(tong: Tong, naming: Pick<NamingSettings, 'style'>): string {
  return t('settings.flute.defaultName', { tong: renderToken(t, tongName(tong, naming)) });
}

/** A new "Sáo Rê" profile at A4 440 (not stored). */
export function defaultProfile(naming: Pick<NamingSettings, 'style'>, id: string = crypto.randomUUID()): InstrumentProfile {
  return { id, name: defaultProfileName(DEFAULT_TONG, naming), fluteType: 'sao-truc', tong: DEFAULT_TONG, holes: DEFAULT_HOLES, a4Hz: DEFAULT_A4_HZ };
}
