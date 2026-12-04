/**
 * Live note colouring (CAP-8; DESIGN.md → sheet-canvas, EXPERIENCE.md → Live
 * note feedback): a read-only projection of `usePracticeStore` onto the
 * drawing. Each attempted note's SVG group gets a feedback-tone class (fill
 * and stroke from the `feedback-*` tokens, dark twins included), every
 * non-green note gets an absolutely placed glyph badge above it, and bars
 * showing the "Thử chậm hơn?" chip get an anchor above the bar.
 *
 * OSMD replaces its SVG on an autoResize redraw, so everything is reapplied
 * after a new drawing (`drawn`) and after a resize settles.
 *
 * The glyph / tone mapping is injected (`styleOf`): it lives in
 * `ui/feedback-style.ts`, which app/ may not import (AD-6, AD-1).
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { SheetRenderer } from '../../adapters/score/osmd-renderer';
import type { NoteKey, NoteResult, NoteState } from '../../core/schemas';
import { usePracticeStore, type ChipBar, type PracticeState } from '../practice/store';

export type FeedbackMark = { glyph: string; tone: string };
export type FeedbackStyler = (state: NoteState, octaveDir?: 1 | -1) => FeedbackMark;

export type SheetFeedbackRefs = {
  /** The positioned box the overlays live in (the same one as the cursor's). */
  stage: RefObject<HTMLElement | null>;
  /** An absolutely placed, pointer-transparent layer for the glyph badges. */
  badges: RefObject<HTMLElement | null>;
};

/** A chip and where its bar is drawn (stage coordinates: the bar's left edge and top). */
export type ChipPlacement = ChipBar & { left: number; top: number };

/** The tone class every coloured note group carries (`sheet-note--<tone>`). */
export const NOTE_TONE_CLASS = 'sheet-note';
/** Gap between a note's top and its badge (px). */
export const BADGE_GAP_PX = 4;

type Mark = { state: NoteState; octaveDir?: 1 | -1 };

const octaveDirOf = (r: NoteResult): 1 | -1 | undefined =>
  r.state === 'octave' && r.measuredMidi !== null ? (r.measuredMidi > r.expectedMidi ? 1 : -1) : undefined;

/** The drawn note a key belongs to (`measureIndex:beatInMeasure`, the pass dropped). */
const passless = (k: NoteKey) => k.split(':').slice(0, 2).join(':');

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
function marksOf(p: PracticeState): Map<string, Mark> {
  const marks = new Map<string, Mark>();
  for (const [k, r] of drawnResults(p)) marks.set(k, { state: r.state, octaveDir: octaveDirOf(r) });
  if (p.live) marks.set(passless(p.live.noteKey), { state: p.live.evaluation.state, octaveDir: p.live.evaluation.octaveDir });
  return marks;
}

const sameChips = (a: readonly ChipPlacement[], b: readonly ChipPlacement[]) =>
  a.length === b.length && a.every((c, i) => c.bar === b[i].bar && c.left === b[i].left && c.top === b[i].top);

/** Colours the drawing from the practice store and returns where the chips go. */
export function useSheetFeedback(renderer: SheetRenderer | null, drawn: number, refs: SheetFeedbackRefs, styleOf: FeedbackStyler): ChipPlacement[] {
  const { stage, badges } = refs;
  const [chips, setChips] = useState<ChipPlacement[]>([]);
  const styler = useRef(styleOf);
  styler.current = styleOf;

  useEffect(() => {
    const host = stage.current;
    const layer = badges.current;
    if (!host || !layer) return;
    /** Elements coloured by the last pass, with the class they got. */
    let marked: { el: Element; cls: string }[] = [];

    const clear = () => {
      for (const { el, cls } of marked) {
        el.classList.remove(NOTE_TONE_CLASS, cls);
        el.removeAttribute('data-feedback');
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
      const origin = host.getBoundingClientRect();
      for (const [key, mark] of marksOf(p)) {
        const el = renderer.elementFor(`${key}:0`);
        if (!el) continue;
        const { glyph, tone } = styler.current(mark.state, mark.octaveDir);
        const cls = `${NOTE_TONE_CLASS}--${tone}`;
        el.classList.add(NOTE_TONE_CLASS, cls);
        el.setAttribute('data-feedback', mark.state);
        marked.push({ el, cls });
        if (tone === 'correct') continue;
        const r = el.getBoundingClientRect();
        const badge = document.createElement('span');
        badge.className = `sheet-badge sheet-badge--${tone}`;
        badge.textContent = glyph;
        badge.dataset.key = key;
        badge.style.left = `${r.left - origin.left + r.width / 2}px`;
        badge.style.top = `${r.top - origin.top - BADGE_GAP_PX}px`;
        layer.append(badge);
      }
      const next: ChipPlacement[] = [];
      for (const chip of p.chips) {
        const bar = renderer.measureElementFor(chip.measureIndex);
        if (!bar) continue;
        const r = bar.getBoundingClientRect();
        next.push({ ...chip, left: Math.round(r.left - origin.left), top: Math.round(r.top - origin.top) });
      }
      setChips((prev) => (sameChips(prev, next) ? prev : next));
    };

    apply();
    const off = usePracticeStore.subscribe((s, prev) => {
      if (s.results !== prev.results || s.live !== prev.live || s.chips !== prev.chips || s.noteKeys !== prev.noteKeys) apply();
    });
    // OSMD redraws on resize (autoResize) and drops our classes with the old SVG: reapply after it settles.
    let frame = 0;
    let late: ReturnType<typeof setTimeout> | null = null;
    const reapply = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(apply);
      if (late) clearTimeout(late);
      late = setTimeout(apply, 400);
    };
    window.addEventListener('resize', reapply);
    return () => {
      off();
      window.removeEventListener('resize', reapply);
      cancelAnimationFrame(frame);
      if (late) clearTimeout(late);
      clear();
    };
  }, [renderer, drawn, stage, badges]);

  return chips;
}
