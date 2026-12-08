import { loadChart } from '../../app/content/fingering';
import { renderToken, t } from '../../app/i18n';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import type { AppError } from '../../core/errors';
import { tongName, type Tong } from '../../core/music';
import { ok, type Result } from '../../core/result';
import type { InstrumentProfile } from '../../core/schemas';

/** Gió Trúc draws 6-hole fingerings only (10 holes are out of scope). */
export const SETUP_HOLES = 6;
/** The flute "Xem bài nhạc trước" / "Bỏ qua thiết lập" creates: Rê is the most common beginner flute. */
export const DEFAULT_TONG: Tong = 'D';

/**
 * Activates the profile for (tông, 6 holes), preferring the active one when it
 * already matches (there may be several of that tông), or creates one at A4
 * 440 named "Sáo {tông}" and activates it (EXPERIENCE.md Flow 1, step 1).
 */
export async function ensureProfile(tong: Tong): Promise<Result<InstrumentProfile, AppError>> {
  const chart = loadChart(tong, SETUP_HOLES);
  if (!chart.ok) return chart;
  const store = useProfileStore.getState();
  const activeId = useSettingsStore.getState().settings.activeProfileId;
  const matches = (p: InstrumentProfile) => p.tong === tong && p.holes === SETUP_HOLES;
  const active = store.profiles.find((p) => p.id === activeId);
  const existing = active && matches(active) ? active : store.profiles.find(matches);
  if (existing) {
    const r = await store.activate(existing.id);
    return r.ok ? ok(existing) : r;
  }
  const naming = useSettingsStore.getState().settings.naming;
  return store.create({
    name: t('settings.flute.defaultName', { tong: renderToken(t, tongName(tong, naming)) }),
    tong,
    holes: SETUP_HOLES,
  });
}

/**
 * Skip from Welcome or any step: keeps the existing flutes untouched (returns
 * null), and only when none exists creates and activates "Sáo Rê · 6 lỗ".
 */
export async function ensureDefaultProfile(): Promise<Result<InstrumentProfile | null, AppError>> {
  if (useProfileStore.getState().profiles.length > 0) return ok(null);
  return ensureProfile(DEFAULT_TONG);
}
