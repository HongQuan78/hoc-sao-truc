import { describe, expect, it } from 'vitest';
import { allNoteKeys, rangeOf, TONGS } from '../../core/music';
import { validateFingeringChart } from '../../core/schemas';
import { catalogs } from '../i18n';
import { chartFileName, loadChart, parseChart, rawCharts } from './fingering';

/** Lowest note (all holes covered), sounding MIDI — 2026-11-18 decision. */
const LOWEST: Record<string, number> = { C: 72, D: 74, E: 76, F: 77, G: 67, A: 69, Bb: 70 };

describe('content/fingering (AD-9)', () => {
  it('every chart file validates against the core schema', () => {
    const files = Object.entries(rawCharts());
    expect(files.length).toBeGreaterThanOrEqual(TONGS.length);
    for (const [path, raw] of files) {
      const r = validateFingeringChart(raw);
      expect(r.ok, `${path}: ${r.ok ? '' : r.error.detail}`).toBe(true);
      if (r.ok) expect(path.endsWith(`/${chartFileName(r.value.tong, r.value.holes)}`), path).toBe(true);
    }
  });

  it.each(TONGS)('tông %s: a 6-hole placeholder chart covering two octaves from its lowest note', (tong) => {
    const r = loadChart(tong, 6);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const chart = r.value;
    expect(chart.placeholder).toBe(true);
    expect(chart.entries).toHaveLength(25);
    expect(rangeOf(chart)).toEqual({ low: LOWEST[tong], high: LOWEST[tong] + 24 });
    expect(chart.entries[0].holes.every((h) => h === 'closed')).toBe(true);
    expect(chart.entries.map((e) => e.register)).toEqual([
      ...Array(12).fill('base'),
      ...Array(12).fill('high'),
      'high2',
    ]);
  });

  it('every fingering nameKey and register exists in both catalogs', () => {
    for (const tong of TONGS) {
      const r = loadChart(tong, 6);
      if (!r.ok) throw new Error(tong);
      for (const e of r.value.entries) {
        for (const lang of ['vi', 'en'] as const) expect(catalogs[lang][e.nameKey], `${lang}:${e.nameKey}`).toBeTruthy();
      }
    }
    for (const key of ['fingering.register.low', 'fingering.register.high', 'fingering.register.highest', 'fingering.placeholder']) {
      expect(catalogs.vi[key] && catalogs.en[key], key).toBeTruthy();
    }
  });

  it('every note-name token key exists in both catalogs', () => {
    for (const key of allNoteKeys()) {
      expect(catalogs.vi[key], key).toBeTruthy();
      expect(catalogs.en[key], key).toBeTruthy();
    }
  });

  it('an invalid chart fails with content.schema, never a throw', () => {
    const good = rawCharts()[Object.keys(rawCharts())[0]] as { entries: unknown[] };
    const cases: unknown[] = [
      null,
      { ...good, schemaVersion: 2 },
      { ...good, holes: 7 },
      { ...good, entries: [] },
      { ...good, entries: [{ ...(good.entries[0] as object), holes: ['closed'] }] },
      { ...good, entries: [{ ...(good.entries[0] as object), register: 'mid' }] },
      { ...good, entries: [{ ...(good.entries[0] as object), nameKey: 'x' }] },
      { ...good, entries: [good.entries[1], good.entries[0]] },
      { ...good, extra: true },
    ];
    for (const c of cases) {
      const r = validateFingeringChart(c);
      expect(r.ok, JSON.stringify(c)?.slice(0, 80)).toBe(false);
      if (!r.ok) expect(r.error.code).toBe('content.schema');
    }
  });

  it('a missing chart or one whose tông does not match its file is content.schema', () => {
    expect(loadChart('C', 10)).toMatchObject({ ok: false, error: { code: 'content.schema' } });
    const d = rawCharts()[Object.keys(rawCharts()).find((p) => p.endsWith('/d-6.json'))!];
    expect(parseChart(d, 'C', 6)).toMatchObject({ ok: false, error: { code: 'content.schema' } });
    expect(loadChart('C', 6, { '/x/c-6.json': { bad: true } })).toMatchObject({ ok: false, error: { code: 'content.schema' } });
  });
});
