/**
 * The Tuner's frame loop (AD-3). Frames arrive through `engine.pitch.subscribe`
 * outside React; the model turns each into a low-rate status (passed to
 * `onStatus` only when it changes) and a reading that the requestAnimationFrame
 * loop draws straight into the DOM through refs, writing only what changed.
 * The same loop drives the header level meter and the room-level chip.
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
import { DEFAULT_SCORING_CONFIG, isAir } from '../../core/scoring';
import { drawPitchTrail, levelOf } from '../../ui';
import { createTunerModel, IDLE_STATUS, sameStatus, type TunerStatus } from './tuner-model';

export type TunerRefs = {
  ribbon: RefObject<HTMLDivElement | null>;
  marker: RefObject<HTMLDivElement | null>;
  canvas: RefObject<HTMLCanvasElement | null>;
  hz: RefObject<HTMLElement | null>;
  cents: RefObject<HTMLElement | null>;
  chipCents: RefObject<HTMLElement | null>;
  live: RefObject<HTMLParagraphElement | null>;
  /** The header level meter: `data-level` / `data-gated` from the latest frame. */
  meter: RefObject<HTMLElement | null>;
  /** The room chip's meter: `data-level` / `data-gated` from the room median. */
  roomMeter: RefObject<HTMLElement | null>;
};

/** Quiet: the room's background level is below the noise gate; noisy: at or above it. */
export type RoomLevel = 'quiet' | 'noisy';

/** Translated text builders, refreshed every render so the loop always speaks the current language. */
export type TunerText = {
  hz(hz: number): string;
  cents(cents: number): string;
  /** "{note} {octave}, chuẩn|cao|thấp" for the live region. */
  live(note: number, cents: number): string;
};

/** Live-region announcements are at most this often (EXPERIENCE.md → Accessibility). */
export const LIVE_INTERVAL_S = 1;
/** rAF gaps longer than this (a background tab) don't make the marker jump. */
const MAX_DT_S = 0.1;
/** The room level is the median RMS of the unvoiced, non-air frames of this last window. */
export const ROOM_WINDOW_S = 2;
/** The window's samples must span this long before the room can be called noisy (a short burst is not a noisy room). */
export const ROOM_MIN_SPAN_S = 1.5;
/** Hysteresis: once noisy, the room is quiet again only when the median falls below this fraction of the gate. */
export const ROOM_QUIET_FACTOR = 0.8;

/** Median of a non-empty list (copied, not sorted in place). */
export function medianOf(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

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
  /** Called only when the room level flips (low rate), never per frame. */
  onRoom?: (room: RoomLevel) => void;
}): void {
  const { active, refs } = opts;
  const textRef = useRef(opts.text);
  textRef.current = opts.text;
  const onStatusRef = useRef(opts.onStatus);
  onStatusRef.current = opts.onStatus;
  const onRoomRef = useRef(opts.onRoom);
  onRoomRef.current = opts.onRoom;

  useEffect(() => {
    if (!active) return;
    const model = createTunerModel();
    const trail = createPitchTrail();
    let reading: ReturnType<typeof model.step>['reading'] | null = null;
    let lastStatus: TunerStatus | null = null;
    let trailDirty = true;
    let trailDrawn = false;
    let latest: { rms: number; gated: boolean } | null = null;
    const roomT: number[] = [];
    const roomRms: number[] = [];
    let roomDirty = false;
    let room: RoomLevel = 'quiet';

    const unsubscribe = engine.pitch.subscribe((frame) => {
      const gateRms = engine.config.gateRms;
      const step = model.step(frame, gateRms);
      reading = step.reading;
      latest = { rms: frame.rms, gated: frame.rms < gateRms };
      // Room level: only while no note is shown, from unvoiced frames that aren't breath noise.
      if (step.reading.note === null && frame.midi === null && !isAir(frame, gateRms)) {
        roomT.push(frame.t);
        roomRms.push(frame.rms);
      }
      while (roomT.length > 0 && frame.t - roomT[0] > ROOM_WINDOW_S) {
        roomT.shift();
        roomRms.shift();
      }
      roomDirty = true;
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

      // Numbers on the card (only rendered while a note is shown).
      setText(refs.hz.current, r && shown && r.hz !== null ? tx.hz(r.hz) : '');
      setText(refs.cents.current, r && shown ? tx.cents(r.cents) : '');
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

      // Level meter: the latest frame, grey below the noise gate.
      const f = latest;
      setAttr(refs.meter.current, 'data-level', String(f ? levelOf(f.rms) : 0));
      setAttr(refs.meter.current, 'data-gated', String(!f || f.gated));

      // Room chip: median of the window against the gate; React hears only the flips.
      if (roomDirty) {
        roomDirty = false;
        const median = roomRms.length > 0 ? medianOf(roomRms) : 0;
        const gate = engine.config.gateRms;
        const span = roomT.length > 0 ? roomT[roomT.length - 1] - roomT[0] : 0;
        const next: RoomLevel =
          room === 'noisy' ? (median < ROOM_QUIET_FACTOR * gate ? 'quiet' : 'noisy') : span >= ROOM_MIN_SPAN_S && median >= gate ? 'noisy' : 'quiet';
        setAttr(refs.roomMeter.current, 'data-level', String(levelOf(median)));
        setAttr(refs.roomMeter.current, 'data-gated', String(next === 'quiet'));
        if (next !== room) {
          room = next;
          onRoomRef.current?.(room);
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
      setText(refs.hz.current, '');
      setText(refs.cents.current, '');
      setAttr(refs.ribbon.current, 'data-idle', 'true');
      setAttr(refs.ribbon.current, 'data-zone', '');
      setAttr(refs.ribbon.current, 'data-target', '0.0');
      if (refs.marker.current) refs.marker.current.style.left = '50%';
      setText(refs.chipCents.current, '');
      for (const meter of [refs.meter.current, refs.roomMeter.current]) {
        setAttr(meter, 'data-level', '0');
        setAttr(meter, 'data-gated', 'true');
      }
      const canvas = refs.canvas.current;
      if (canvas && trailDrawn) canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
      if (room !== 'quiet') onRoomRef.current?.('quiet');
      onStatusRef.current(IDLE_STATUS);
    };
  }, [active, refs]);
}
