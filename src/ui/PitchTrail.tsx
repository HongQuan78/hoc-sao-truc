import type { Ref } from 'react';
import type { TrailSegment } from '../core/pitch';
import type { TuneZone } from '../core/scoring';

export type PitchTrailProps = {
  canvasRef?: Ref<HTMLCanvasElement>;
  /** Caption above the canvas, already translated (e.g. "5 giây gần nhất"). */
  label?: string;
  /** Secondary caption, already translated. */
  hint?: string;
};

/**
 * Pitch trail (DESIGN.md → Pitch trail): a 76 px canvas of the last 5 s,
 * newest on the right, drawn by its owner with `drawPitchTrail` on
 * requestAnimationFrame. Purely visual, so hidden from assistive tech.
 */
export function PitchTrail({ canvasRef, label, hint }: PitchTrailProps) {
  return (
    <div className="trail" aria-hidden="true">
      {(label || hint) && (
        <div className="trail__label type-caption">
          <span>{label}</span>
          <span>{hint}</span>
        </div>
      )}
      <canvas className="trail__canvas" ref={canvasRef} />
    </div>
  );
}

type TrailColors = Record<TuneZone, string> & { inBand: string; nearBand: string };

/** Zone colours come from the CSS tokens, so the trail follows the theme (in = correct, near = offpitch-fill, far = wrong). */
function readColors(el: Element): TrailColors {
  const cs = getComputedStyle(el);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    in: v('--color-feedback-correct', '#237A4B'),
    near: v('--color-feedback-offpitch-fill', '#E5A23A'),
    far: v('--color-feedback-wrong', '#B83227'),
    inBand: v('--color-feedback-correct-container', '#DCF2E4'),
    nearBand: v('--color-feedback-offpitch-container', '#FCEBCB'),
  };
}

const COLOR_REFRESH_MS = 500;
const colorCache = new WeakMap<HTMLCanvasElement, { at: number; colors: TrailColors }>();

function colorsFor(canvas: HTMLCanvasElement, wallMs: number): TrailColors {
  const hit = colorCache.get(canvas);
  if (hit && wallMs - hit.at < COLOR_REFRESH_MS) return hit.colors;
  const colors = readColors(canvas);
  colorCache.set(canvas, { at: wallMs, colors });
  return colors;
}

export type DrawTrailOptions = {
  /** Time (s) at the right edge: the newest sample. */
  now: number;
  /** Seconds shown across the width. */
  windowS: number;
  /** Cents at the top and bottom edges (±). */
  rangeCents: number;
  /** Zone edges for the background bands. */
  zones: { in: number; near: number };
};

/** Draws the segments onto the canvas, resizing its backing store to the CSS size × devicePixelRatio. */
export function drawPitchTrail(canvas: HTMLCanvasElement, segments: readonly TrailSegment[], opts: DrawTrailOptions): void {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  const dpr = globalThis.devicePixelRatio || 1;
  const bw = Math.round(w * dpr);
  const bh = Math.round(h * dpr);
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const g = canvas.getContext('2d');
  if (!g) return;
  const c = colorsFor(canvas, performance.now());
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);

  const pad = 6;
  const y = (cents: number) => h / 2 - (Math.max(-opts.rangeCents, Math.min(opts.rangeCents, cents)) / opts.rangeCents) * (h / 2 - pad);
  const x = (t: number) => w - ((opts.now - t) / opts.windowS) * w;

  g.globalAlpha = 0.7;
  g.fillStyle = c.nearBand;
  g.fillRect(0, y(opts.zones.near), w, y(-opts.zones.near) - y(opts.zones.near));
  g.globalAlpha = 1;
  g.fillStyle = c.inBand;
  g.fillRect(0, y(opts.zones.in), w, y(-opts.zones.in) - y(opts.zones.in));
  g.strokeStyle = c.in;
  g.globalAlpha = 0.35;
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(0, h / 2);
  g.lineTo(w, h / 2);
  g.stroke();
  g.globalAlpha = 1;

  g.lineCap = 'round';
  for (const s of segments) {
    // Far is a thin red line (SPEC: red beyond 25c); DESIGN forbids a red wall.
    g.lineWidth = s.zone === 'far' ? 1.5 : 2.5;
    g.strokeStyle = c[s.zone];
    g.beginPath();
    g.moveTo(x(s.t0), y(s.c0));
    g.lineTo(x(s.t1), y(s.c1));
    g.stroke();
  }
}
