/**
 * The Tuner's frame loop (AD-3). Frames arrive through `engine.pitch.subscribe`
 * outside React; the model turns each into a low-rate status (passed to
 * `onStatus` only when it changes) and a reading that the requestAnimationFrame
 * loop draws straight into the DOM through refs, writing only what changed.
 */
import { useEffect, useRef, type RefObject } from 'react';
import { engine } from '../../app/audio-engine';
import {
  clampCents,
  createPitchTrail,
  formatCents,
  RIBBON_RANGE_CENTS,
  smoothToward,
  trailSegments,
  TRAIL_WINDOW_S,
  tuneZoneOf,
  tunerCentsOf,
} from '../../core/pitch';
import { DEFAULT_SCORING_CONFIG } from '../../core/scoring';
import { drawPitchTrail } from '../../ui';
import { createTunerModel, IDLE_STATUS, sameStatus, type TunerStatus } from './tuner-model';

export type TunerRefs = {
  ribbon: RefObject<HTMLDivElement | null>;
  marker: RefObject<HTMLDivElement | null>;
  canvas: RefObject<HTMLCanvasElement | null>;
  hz: RefObject<HTMLElement | null>;
  cents: RefObject<HTMLElement | null>;
  chipCents: RefObject<HTMLElement | null>;
  live: RefObject<HTMLParagraphElement | null>;
};

/** Translated text builders, refreshed every render so the loop always speaks the current language. */
export type TunerText = {
  none: string;
  hz(hz: number): string;
  cents(cents: number): string;
  /** "{note} {octave}, chuẩn|cao|thấp" for the live region. */
  live(note: number, cents: number): string;
};

/** Live-region announcements are at most this often (EXPERIENCE.md → Accessibility). */
export const LIVE_INTERVAL_S = 1;
/** rAF gaps longer than this (a background tab) don't make the marker jump. */
const MAX_DT_S = 0.1;

function setText(el: HTMLElement | null, text: string): void {
  if (el && el.textContent !== text) el.textContent = text;
}

function setAttr(el: HTMLElement | null, name: string, value: string): void {
  if (el && el.getAttribute(name) !== value) el.setAttribute(name, value);
}

const prefersReducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function useTunerLoop(opts: {
  active: boolean;
  refs: TunerRefs;
  text: TunerText;
  onStatus: (status: TunerStatus) => void;
}): void {
  const { active, refs } = opts;
  const textRef = useRef(opts.text);
  textRef.current = opts.text;
  const onStatusRef = useRef(opts.onStatus);
  onStatusRef.current = opts.onStatus;

  useEffect(() => {
    if (!active) return;
    const model = createTunerModel();
    const trail = createPitchTrail();
    let reading: ReturnType<typeof model.step>['reading'] | null = null;
    let lastStatus: TunerStatus | null = null;
    let trailDirty = true;
    let trailDrawn = false;

    const unsubscribe = engine.pitch.subscribe((frame) => {
      const step = model.step(frame, engine.config.gateRms);
      reading = step.reading;
      trail.push({ t: frame.t, cents: frame.midi === null ? null : tunerCentsOf(frame.midi) });
      trailDirty = true;
      if (sameStatus(lastStatus, step.status)) return;
      lastStatus = step.status;
      onStatusRef.current(step.status);
    });

    let raf = 0;
    let lastTs: number | null = null;
    let shownCents = 0;
    let targetCents = 0;
    let lastLiveT = -Infinity;
    let lastLiveText = '';
    const reduced = prefersReducedMotion();

    const draw = (ts: number) => {
      raf = requestAnimationFrame(draw);
      const dt = lastTs === null ? 0 : Math.min(MAX_DT_S, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;
      const tx = textRef.current;
      const r = reading;
      const shown = r !== null && r.note !== null;

      // Ribbon: glide toward the clamped cents; idle (faded) once nothing is shown.
      if (r && shown) targetCents = clampCents(r.cents);
      shownCents = smoothToward(shownCents, targetCents, dt, reduced);
      const ribbon = refs.ribbon.current;
      setAttr(ribbon, 'data-idle', String(!shown));
      setAttr(ribbon, 'data-zone', r && shown ? tuneZoneOf(r.cents) : '');
      setAttr(ribbon, 'data-target', targetCents.toFixed(1));
      const marker = refs.marker.current;
      const left = `${(((shownCents + RIBBON_RANGE_CENTS) / (2 * RIBBON_RANGE_CENTS)) * 100).toFixed(2)}%`;
      if (marker && marker.style.left !== left) marker.style.left = left;

      // Numbers on the card.
      setText(refs.hz.current, r && shown && r.hz !== null ? tx.hz(r.hz) : tx.none);
      setText(refs.cents.current, r && shown ? tx.cents(r.cents) : tx.none);
      setText(refs.chipCents.current, r && shown ? formatCents(r.cents) : '');

      // Live region: only while voiced, at most once per second, only when the text changes.
      if (r && r.voiced && r.note !== null && r.t - lastLiveT >= LIVE_INTERVAL_S) {
        const text = tx.live(r.note, r.cents);
        if (text !== lastLiveText) {
          setText(refs.live.current, text);
          lastLiveText = text;
          lastLiveT = r.t;
        }
      }

      // Trail: redrawn only when frames arrived.
      const canvas = refs.canvas.current;
      if (trailDirty && canvas && trail.newestT !== null) {
        trailDirty = false;
        trailDrawn ||= canvas.clientWidth > 0;
        drawPitchTrail(canvas, trailSegments(trail), {
          now: trail.newestT,
          windowS: TRAIL_WINDOW_S,
          rangeCents: RIBBON_RANGE_CENTS,
          zones: DEFAULT_SCORING_CONFIG.zones,
        });
      }
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      unsubscribe();
      const tx = textRef.current;
      setText(refs.hz.current, tx.none);
      setText(refs.cents.current, tx.none);
      setAttr(refs.ribbon.current, 'data-idle', 'true');
      setAttr(refs.ribbon.current, 'data-zone', '');
      setAttr(refs.ribbon.current, 'data-target', '0.0');
      if (refs.marker.current) refs.marker.current.style.left = '50%';
      setText(refs.chipCents.current, '');
      const canvas = refs.canvas.current;
      if (canvas && trailDrawn) canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
      onStatusRef.current(IDLE_STATUS);
    };
  }, [active, refs]);
}
