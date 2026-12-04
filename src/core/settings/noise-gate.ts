/**
 * Noise-gate stepper levels (CAP-13): five named steps over Settings.noiseGateRms.
 * Pure mapping only; the label is an i18n key rendered by the UI (AD-4).
 */
export type GateLevel = { readonly id: 'veryLoose' | 'loose' | 'medium' | 'strict' | 'veryStrict'; readonly rms: number };

/** Rất nhạy · Nhạy · Vừa · Chặt · Rất chặt, from most to least sensitive. */
export const GATE_LEVELS: readonly GateLevel[] = [
  { id: 'veryLoose', rms: 0.005 },
  { id: 'loose', rms: 0.0075 },
  { id: 'medium', rms: 0.01 },
  { id: 'strict', rms: 0.02 },
  { id: 'veryStrict', rms: 0.04 },
];

/**
 * Index into GATE_LEVELS of the level nearest to `rms` (a stored value that
 * matches no level shows as the nearest; exact ties go to the more sensitive level).
 * A non-finite value reads as the default level (Vừa).
 */
export function nearestGateLevel(rms: number): number {
  if (!Number.isFinite(rms)) return 2;
  let best = 0;
  for (let i = 1; i < GATE_LEVELS.length; i++) {
    if (Math.abs(GATE_LEVELS[i].rms - rms) < Math.abs(GATE_LEVELS[best].rms - rms)) best = i;
  }
  return best;
}
