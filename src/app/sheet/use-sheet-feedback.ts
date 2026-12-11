/**
 * Live note feedback on the staff (CAP-8; DESIGN.md → feedback-mark,
 * EXPERIENCE.md → Live note feedback): a read-only projection of
 * `usePracticeStore` onto the drawing. Shape, colour and word always come
 * together. For each scored note:
 * - the note's SVG group gets a feedback-tone class (its notehead in the base tone);
 * - a 17px mark (circle / diamond / rounded square / octave pill) is centred
 *   3.2sp above the top staff line over it;
 * - its name label turns the `*-text` tone at weight 600;
 * - a caption under its label rows names the result ("Đúng", "Phô +22c",
 *   "Sai · Mi", "Quãng tám").
 *
 * A bar whose notes are more than 40% wrong (wrong, missed or octave) shows
 * no note tones, marks, label tones or captions (until its chip is taken): one "Thử chậm hơn?" chip instead
 * (DESIGN.md → Do's and Don'ts: no red sea). The scoring chips (`chips` in
 * the store) are placed the same way.
 *
 * OSMD replaces its SVG on an autoResize redraw, so everything is reapplied
 * after a new drawing (`drawn`) and after a resize settles.
 *
 * The glyph / tone / word mapping is injected (`styleOf`): it lives in
 * `ui/feedback-style.ts`, which app/ may not import (AD-6, AD-1).
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { SheetRenderer, StaffBand } from '../../adapters/score/osmd-renderer';
import { naming } from '../../core/music';
import type { NamingSettings, NoteKey, NoteResult, NoteState } from '../../core/schemas';
import { renderToken, useT, type TFunction } from '../i18n';
import { usePracticeStore, type ChipBar, type PracticeState } from '../practice/store';
import { useSettingsStore } from '../stores/settings-store';
import { useTransportStore } from '../transport';

/** What the injected styler gives per state: the glyph, the tone (colour), the word's i18n key and the mark's shape. */
export type FeedbackMark = { glyph: string; tone: string; wordKey?: string; shape?: string };
export type FeedbackStyler = (state: NoteState, octaveDir?: 1 | -1) => FeedbackMark;

export type SheetFeedbackRefs = {
  /** The positioned box the overlays live in (the same one as the cursor's). */
  stage: RefObject<HTMLElement | null>;
  /** An absolutely placed, pointer-transparent layer for the marks and captions. */
  badges: RefObject<HTMLElement | null>;
};

export type SheetFeedbackOptions = {
  /** The label line holding the note name (null when names are off): it takes the result's text tone. */
  nameLine?: number | null;
};

/** A chip and where it goes (stage coordinates: the centre of its bar, at the marks' height). */
export type ChipPlacement = ChipBar & { left: number; top: number };

export type SheetFeedback = {
  chips: ChipPlacement[];
  /** Hides a bar's chip for the rest of the run (after "Thử chậm hơn?" was taken). */
  dismissChip: (measureIndex: number) => void;
};

/** The tone class every coloured note group carries (`sheet-note--<tone>`). */
export const NOTE_TONE_CLASS = 'sheet-note';
/** The class a scored note's name label gets (`sheet-label--<tone>`). */
export const LABEL_TONE_CLASS = 'sheet-label';
/** DESIGN.md → feedback-mark, in staff spaces: marks centred 3.2sp above the top line; captions just under the label rows. */
export const MARK_SP = { above: 3.2, captionGap: 0.3 } as const;
/** The red-sea rule: a bar with more than this share of its notes wrong gets one chip and no marks. */
export const RED_SEA_SHARE = 0.4;
/** Fallback gap between a note's top and its mark when the staff band is unknown (px). */
export const BADGE_GAP_PX = 4;

type Mark = { state: NoteState; octaveDir?: 1 | -1; cents?: number | null; heard?: number | null };

const octaveDirOf = (r: NoteResult): 1 | -1 | undefined =>
  r.state === 'octave' && r.measuredMidi !== null ? (r.measuredMidi > r.expectedMidi ? 1 : -1) : undefined;

/** The drawn note a key belongs to (`measureIndex:beatInMeasure`, the pass dropped). */
const passless = (k: NoteKey) => k.split(':').slice(0, 2).join(':');
const measureOf = (k: string) => Number(k.split(':')[0]);
const isMiss = (s: NoteState) => s === 'wrong' || s === 'missed' || s === 'octave';

/** Passless key → the recorded result drawn there: first attempts in play order, a later pass winning its drawn note. */
function drawnResults(p: Pick<PracticeState, 'results' | 'noteKeys'>): Map<string, NoteResult> {
  const out = new Map<string, NoteResult>();
  const keys = p.noteKeys.length > 0 ? p.noteKeys : Object.keys(p.results);
  for (const k of keys) {
    const r = p.results[k];
    if (r) out.set(passless(k), r);
  }
  return out;
}

/**
 * The recorded result the drawing shows for a note key (any pass; the same
 * rule as the colouring), or null when the note has none. The live, not yet
 * recorded attempt is never returned.
 */
export function resultAt(p: Pick<PracticeState, 'results' | 'noteKeys'>, key: NoteKey): NoteResult | null {
  return drawnResults(p).get(passless(key)) ?? null;
}

/** Passless key → what to show: the recorded results, then the live attempt. */
function marksOf(p: Pick<PracticeState, 'results' | 'noteKeys' | 'live'>): Map<string, Mark> {
  const marks = new Map<string, Mark>();
  for (const [k, r] of drawnResults(p)) marks.set(k, { state: r.state, octaveDir: octaveDirOf(r), cents: r.centsFromTarget, heard: r.measuredMidi });
  if (p.live) marks.set(passless(p.live.noteKey), { state: p.live.evaluation.state, octaveDir: p.live.evaluation.octaveDir, cents: p.live.evaluation.cents ?? null });
  return marks;
}

/**
 * The bars (source measures) where more than 40% of the drawn notes are
 * wrong, missed or an octave off (DESIGN.md: never a red sea of marks).
 * Recorded results only: a live attempt still being played never counts.
 */
export function redSeaBars(p: Pick<PracticeState, 'results' | 'noteKeys'>): Set<number> {
  const notes = new Map<number, Set<string>>();
  const keys = p.noteKeys.length > 0 ? p.noteKeys : Object.keys(p.results);
  for (const k of keys) {
    const short = passless(k);
    const m = measureOf(short);
    notes.set(m, (notes.get(m) ?? new Set()).add(short));
  }
  const misses = new Map<number, number>();
  for (const [k, result] of drawnResults(p)) {
    if (isMiss(result.state)) misses.set(measureOf(k), (misses.get(measureOf(k)) ?? 0) + 1);
  }
  const out = new Set<number>();
  for (const [m, n] of misses) {
    const total = Math.max(notes.get(m)?.size ?? 0, n);
    if (n / total > RED_SEA_SHARE) out.add(m);
  }
  return out;
}

/** The caption under a scored note's label: the word, with the cents ("Phô +22c") or what was heard ("Sai · Mi"). */
export function captionOf(mark: Mark, word: string, t: TFunction, names: NamingSettings): string {
  if (mark.state === 'offpitch' && typeof mark.cents === 'number' && Number.isFinite(mark.cents)) {
    const c = Math.round(mark.cents);
    return t('song.sheet.caption.cents', { word, cents: `${c > 0 ? '+' : c < 0 ? '−' : '±'}${Math.abs(c)}` });
  }
  if (mark.state === 'wrong' && typeof mark.heard === 'number' && Number.isFinite(mark.heard)) {
    const settings = { ...names, style: names.style === 'off' ? 'solfege' : names.style, fingeringNames: false } as NamingSettings;
    return t('song.sheet.caption.heard', { word, note: renderToken(t, naming(Math.round(mark.heard), settings, null)) });
  }
  return word;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
/** White glyph paths in a 17px box (DESIGN.md → feedback-mark). */
const GLYPH_PATH: Record<string, string> = {
  correct: 'M4.6 8.9 L7.3 11.6 L12.4 5.6',
  offpitch: 'M3.5 9 q2.5 -4.5 5 0 t5 0',
  wrong: 'M5.3 5.3 L11.7 11.7 M11.7 5.3 L5.3 11.7',
};

/** A 17px mark: the shape comes from CSS (per tone), the white glyph is drawn (text for the octave pill). */
function markElement(tone: string, glyph: string, shape: string | undefined): HTMLElement {
  const el = document.createElement('span');
  el.className = `sheet-mark sheet-mark--${tone}`;
  el.dataset.glyph = glyph;
  if (shape) el.dataset.shape = shape;
  const path = GLYPH_PATH[tone];
  if (!path) {
    el.textContent = glyph;
    return el;
  }
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 17 17');
  svg.setAttribute('class', 'sheet-mark__glyph');
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', path);
  svg.append(p);
  el.append(svg);
  return el;
}

const sameChips = (a: readonly ChipPlacement[], b: readonly ChipPlacement[]) =>
  a.length === b.length && a.every((c, i) => c.bar === b[i].bar && c.left === b[i].left && c.top === b[i].top);

/** Colours the drawing from the practice store and returns where the chips go. */
export function useSheetFeedback(
  renderer: SheetRenderer | null,
  drawn: number,
  refs: SheetFeedbackRefs,
  styleOf: FeedbackStyler,
  options: SheetFeedbackOptions = {},
): SheetFeedback {
  const { stage, badges } = refs;
  const t = useT();
  const names = useSettingsStore((s) => s.settings.naming);
  const [chips, setChips] = useState<ChipPlacement[]>([]);
  const latest = useRef({ styleOf, t, names, nameLine: options.nameLine ?? null });
  latest.current = { styleOf, t, names, nameLine: options.nameLine ?? null };
  /** Chips taken this run (by source measure), and the run they belong to. */
  const dismissed = useRef<{ runId: string | null; bars: Set<number> }>({ runId: null, bars: new Set() });
  const reapply = useRef<() => void>(() => {});

  useEffect(() => {
    const host = stage.current;
    const layer = badges.current;
    if (!host || !layer) return;
    /** Elements coloured by the last pass, with the class they got. */
    let marked: { el: Element; cls: string }[] = [];

    const clear = () => {
      for (const { el, cls } of marked) {
        el.classList.remove(cls);
        if (cls.startsWith(`${NOTE_TONE_CLASS}--`)) {
          el.classList.remove(NOTE_TONE_CLASS);
          el.removeAttribute('data-feedback');
        } else el.classList.remove(LABEL_TONE_CLASS);
      }
      marked = [];
      layer.replaceChildren();
    };

    const apply = () => {
      clear();
      const p = usePracticeStore.getState();
      if (!renderer) {
        setChips((prev) => (prev.length === 0 ? prev : []));
        return;
      }
      const { styleOf: style, t: tr, names: naming_, nameLine } = latest.current;
      if (dismissed.current.runId !== p.runId) dismissed.current = { runId: p.runId, bars: new Set() };
      const origin = host.getBoundingClientRect();
      const sp = renderer.staffSpace() || 10;
      const bands = new Map<number, StaffBand | null>();
      const bandOf = (m: number) => {
        if (!bands.has(m)) bands.set(m, renderer.staffBandFor(m));
        return bands.get(m) ?? null;
      };
      // A bar whose chip was taken this run shows its marks again.
      const red = redSeaBars(p);
      for (const m of dismissed.current.bars) red.delete(m);

      for (const [key, mark] of marksOf(p)) {
        // A red-sea bar shows only its chip: no note tone, mark, label tone or caption.
        if (red.has(measureOf(key))) continue;
        const el = renderer.elementFor(`${key}:0`);
        if (!el) continue;
        const { glyph, tone, wordKey, shape } = style(mark.state, mark.octaveDir);
        const cls = `${NOTE_TONE_CLASS}--${tone}`;
        el.classList.add(NOTE_TONE_CLASS, cls);
        el.setAttribute('data-feedback', mark.state);
        marked.push({ el, cls });

        const head = (renderer.headFor(`${key}:0`) ?? el).getBoundingClientRect();
        const x = (head.left + head.right) / 2 - origin.left;
        const band = bandOf(measureOf(key));
        const badge = markElement(tone, glyph, shape);
        badge.dataset.key = key;
        badge.dataset.state = mark.state;
        badge.style.left = `${Math.round(x * 10) / 10}px`;
        badge.style.top = `${Math.round((band ? band.top - MARK_SP.above * sp : el.getBoundingClientRect().top - BADGE_GAP_PX - 8.5) - origin.top)}px`;
        layer.append(badge);

        const label = nameLine !== null ? renderer.labelsFor(`${key}:0`)[nameLine] : undefined;
        if (label) {
          const labelCls = `${LABEL_TONE_CLASS}--${tone}`;
          label.classList.add(LABEL_TONE_CLASS, labelCls);
          marked.push({ el: label, cls: labelCls });
        }
        const caption = document.createElement('span');
        caption.className = `sheet-caption sheet-caption--${tone}`;
        caption.dataset.key = key;
        caption.textContent = captionOf(mark, wordKey ? tr(wordKey) : '', tr, naming_);
        const below = band ? band.labelsBottom + MARK_SP.captionGap * sp : el.getBoundingClientRect().bottom + MARK_SP.captionGap * sp;
        caption.style.left = badge.style.left;
        caption.style.top = `${Math.round(below - origin.top)}px`;
        if (caption.textContent) layer.append(caption);
      }

      // Chips: the scoring's, then one per red-sea bar it doesn't already have; none taken this run.
      const wanted: ChipBar[] = [...p.chips];
      const bars = useTransportStore.getState().bars;
      for (const m of red) {
        if (wanted.some((c) => c.measureIndex === m)) continue;
        wanted.push({ bar: `${m}:0`, measureIndex: m, measureLabel: bars.find((b) => b.measureIndex === m)?.measureLabel ?? String(m + 1) });
      }
      const next: ChipPlacement[] = [];
      for (const chip of wanted) {
        if (dismissed.current.bars.has(chip.measureIndex)) continue;
        const band = bandOf(chip.measureIndex);
        const r = band ?? renderer.measureElementFor(chip.measureIndex)?.getBoundingClientRect();
        if (!r) continue;
        const top = band ? band.top - MARK_SP.above * sp : r.top;
        next.push({ ...chip, left: Math.round((r.left + r.right) / 2 - origin.left), top: Math.round(top - origin.top) });
      }
      setChips((prev) => (sameChips(prev, next) ? prev : next));
    };

    reapply.current = apply;
    apply();
    const off = usePracticeStore.subscribe((s, prev) => {
      if (s.results !== prev.results || s.live !== prev.live || s.chips !== prev.chips || s.noteKeys !== prev.noteKeys || s.runId !== prev.runId) apply();
    });
    // OSMD redraws on resize (autoResize) and drops our classes with the old SVG: reapply after it settles.
    let frame = 0;
    let late: ReturnType<typeof setTimeout> | null = null;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(apply);
      if (late) clearTimeout(late);
      late = setTimeout(apply, 400);
    };
    window.addEventListener('resize', later);
    return () => {
      off();
      reapply.current = () => {};
      window.removeEventListener('resize', later);
      cancelAnimationFrame(frame);
      if (late) clearTimeout(late);
      clear();
    };
  }, [renderer, drawn, stage, badges, t, names, options.nameLine]);

  const dismissChip = useCallback((measureIndex: number) => {
    dismissed.current.bars.add(measureIndex);
    reapply.current();
  }, []);

  return { chips, dismissChip };
}
